#!/usr/bin/env node
// One whole-world continuation per paid learner. Other animals keep their
// ordinary feedback, and can still interact with the animal being tested.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { CHANGE_RULES } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { seedState } from '../sim-server/public/observatory/seed-state.mjs';
import { follow, mealRoster } from './replay-meal-cohort.mjs';
import { admission } from './replay-learning.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

// Follow each still-dormant seed from a transfer in the measured interval.
// A transfer alone is not a birth. Keep the original mote until it leaves
// the water or germinates. Its state can be read without decoding the body.
export async function followSeeds(w, row, ticks) {
  const paid = new Set(row.transfers.filter(t=>t.seeds.length).map(t=>t.tick));
  const seeds=w.dispersal.motes.filter(m=>m.kind==='seed' && paid.has(m.journey?.[3]) &&
    (seedState(m).seedParents?.[0]?.id ?? seedState(m).parentBodyId)===row.id);
  const records=seeds.map(m=>({transfer:m.journey[3], donor:seedState(m).pollenParentId,
    reserve:seedState(m).creatureEnergy, admitted:null, died:null, children:[]}));
  const start=w.tick, stop=start+ticks, young=new Map(), children=[];
  // Follow the parent for the same duration even if it made no seed.
  // Later direct births and older pollen can both change the comparison.
  while (w.tick<stop) {
    const births=w.births;
    await advance(w,!!w.fluid.solver);
    for (const [i,m] of seeds.entries()) {
      const r=records[i];
      if (r.removed || r.died) continue;
      if (r.admitted===null && !w.dispersal.motes.includes(m)) {
        // Only a germination appends the last three journey entries.
        const b=m.journey.length===15 && w.population.find(b=>b===seedState(m));
        if (!b) { r.removed=w.tick; continue; }
        r.admitted=w.tick;
        r.id=b.id;
        r.parentOfPolicy=b.policyParentId ?? null;
        young.set(b.id,r);
      }
      if (r.admitted!==null && !w.living.has(r.id)) r.died=w.tick;
    }
    if (w.births!==births) for (const b of w.population) {
      if (b.observation.tick!==w.tick) continue;
      const child=admission(b,row.id,w.tick);
      if (child) children.push({...child,parentOfPolicy:b.policyParentId ?? null});
      for (const id of [b.parentBodyId,b.pollenParentId]) young.get(id)?.children.push({tick:w.tick,id:b.id});
    }
  }
  return {start,until:w.tick,parentAlive:w.living.has(row.id),children,seeds:records.map((r,i)=>{
    const m=seeds[i], b=r.admitted===null ? null : w.living.get(r.id);
    return {...r,journey:m.journey.slice(),remaining:b?.creatureEnergy ??
      (r.admitted===null && !r.removed ? seedState(m).creatureEnergy : null)};
  })};
}

export async function replayIndividuals({source, ticks=600, window=240, gpu=false, expect, progress, id, seedTicks=0}) {
  const open=()=>readWorld(source,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
  const w=await open(), schedules=new Map(), pairs=[];
  let study, ordinary;
  try {
    assert.ok(w.rules>=CHANGE_RULES && !!gpu===!!w.fluid.solver,'Check rules and water solver');
    assert.ok(Number.isSafeInteger(window) && Number.isSafeInteger(ticks) && window>0 &&
      window<ticks && Number.isSafeInteger(w.tick+ticks),'Invalid observation window');
    assert.ok(Number.isSafeInteger(seedTicks) && seedTicks>=0 && Number.isSafeInteger(w.tick+ticks+seedTicks) &&
      (!seedTicks || id!==undefined),'A seed follow-up requires a single animal and a valid duration');
    study={start:w.tick,cutoff:w.tick+window,until:w.tick+ticks,initial:await digest(w),
      seed:w.seed,rules:w.rules,scale:w.scale,opening:mealRoster(w)};
    if (id!==undefined) {
      study.opening=study.opening.filter(b=>b.id===id);
      assert.equal(study.opening.length,1,'Choose an eligible opening learner');
      study.detail=id;
    }
    ordinary=await follow(w,study,schedules,0,false);
    if (seedTicks) ordinary.followUp=await followSeeds(w,ordinary.rows[0],seedTicks);
  } finally {w.dispose();}
  if (!expect) {
    const check=await open();
    try {
      while(check.tick<study.until) await advance(check,!!gpu);
      expect=await digest(check);
    } finally {check.dispose();}
  }
  assert.equal(ordinary.end,expect,'Observation changed the world');
  const paid=ordinary.rows.filter(r=>r.first?.status==='settled');
  for (const actual of paid) {
    const copy=await open();
    try {
      assert.equal(await digest(copy),study.initial,'Different start');
      const opening=study.opening.filter(r=>r.id===actual.id);
      const alt=await follow(copy,{...study,opening},schedules,0,true);
      const [without]=alt.rows, a=actual.first, b=without.first;
      assert.equal(alt.rows.length,1);
      assert.equal(without.id,actual.id);
      assert.equal(b?.status,'settled');
      for (const field of ['tick','amount','bites','grains','actual','forecast','prediction','reserve','updates'])
        assert.equal(b[field],a[field],'Different first payment or pre-treatment state');
      assert.equal(b.withheld,a.amount);
      assert.ok(!without.comparison.first || without.comparison.first>a.tick,'Thrust changed before settlement');
      const pair={id:actual.id,end:alt.end,without};
      if (seedTicks) pair.followUp=await followSeeds(copy,without,seedTicks);
      pairs.push(pair);
      progress?.(study.seed,pairs.length,paid.length);
    } finally {copy.dispose();}
  }
  return {...study,reference:expect,ordinary,pairs};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    ...Object.fromEntries(['resume','ticks','window','expect','id','seed-ticks'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},help:{type:'boolean',short:'h'}
  }});
  if (v.help || !v.resume) {
    console.error('node scripts/replay-meal-individuals.mjs --resume WORLD.ngz [--id N [--seed-ticks N]] [--window 240] [--ticks 600] [--native-gpu] [--expect UNTREATED_END]');
    if (!v.help) process.exitCode=1;
  } else console.log(JSON.stringify(await replayIndividuals({source:v.resume,id:v.id===undefined?undefined:Number(v.id),ticks:Number(v.ticks??600),
    seedTicks:Number(v['seed-ticks']??0),
    window:Number(v.window??240),expect:v.expect,gpu:v['native-gpu']?await nativeFlowProvider():false,
    progress:(seed,n,total)=>console.error(seed,n,'of',total)})));
}
