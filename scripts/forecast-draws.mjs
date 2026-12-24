#!/usr/bin/env node
// With the pre-action history held fixed, which part of an immediate
// forecast error varies across the animal's own exploration draws?
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { blendForecast } from '../sim-server/public/full-sim/js/classes/expectation.mjs';
import { CHANGE_RULES } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { mealMotorKeys } from './meal-motor-keys.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { issued } from './replay-bearing.mjs';
import { mealRoster } from './replay-meal-cohort.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage=`node scripts/forecast-draws.mjs --resume WORLD.ngz [--native-gpu] [--window 240]
  [--through END_TICK] [--expect END_SHA256] [--keys 0,1,2] [--id N] [--exchanges]
  [--follow N]

Follow opening mobile mouth learners. Replay the first decision issuing any
fresh action, and separately the first tick with loose food income. Change
only one animal's draws for that tick. Measure its next actual reward.
The paid panel is selected on the ordinary outcome. Panels can overlap.
--exchanges logs real fang transfers after choice and before settlement.
With --id, --follow N measures the first paid grain at the feeding pass
and watches that same object for N further ticks under ordinary draws.`;

const motion=b=>b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes+
  (b.energyCostFromMuscleTension??0)+(b.energyCostFromMuscleWork??0);

async function observe(w,food,until,exchange) {
  const grid=w.state.spatialGrid;
  assert.ok(!('observeFood' in grid || exchange && 'observeExchange' in grid));
  Object.defineProperty(grid,'observeFood',{configurable:true,value:food});
  if (exchange) Object.defineProperty(grid,'observeExchange',{configurable:true,value:exchange});
  try {
    while (w.tick<until) await advance(w,!!w.fluid.solver);
  } finally {
    delete grid.observeFood;
    if (exchange) delete grid.observeExchange;
  }
}

// The first fresh choice does not depend on any receipt, shift or survival
// after that choice. Include paid ticks with only held commands separately.
async function screen(w,roster,cutoff,follow) {
  const rows=new Map(roster.map(({id})=>[id,{id,fresh:null,paid:null,loose:0}]));
  await observe(w,{
    sight(){},
    decision(brain) {
      const r=rows.get(brain.softBody.id);
      if (r && !r.fresh) return ()=>{
        if (brain.brainNode.neuronData.currentFrameActionDetails.length) r.fresh=w.tick;
      };
    },
    bite(b,m,q,amount) {
      const r=rows.get(b.id);
      if (!r) return;
      if (!r.paid && follow) r.grain={key:q.walkKey,age:q.walkAge,cell:b.massPoints.indexOf(m)+1};
      r.paid??=w.tick;
      if (r.paid===w.tick) r.loose+=amount;
    }
  },cutoff);
  const visits=[];
  for (const r of rows.values()) for (const tick of new Set([r.fresh,r.paid])) {
    if (tick===null) continue;
    const paid=r.paid===tick;
    visits.push({id:r.id,tick,fresh:r.fresh===tick,paid,receipt:paid?r.loose:null,
      ...(paid && follow && {grain:r.grain})});
  }
  return visits.sort((a,b)=>a.tick-b.tick||a.id-b.id);
}

function fingerprint(input,nd) {
  const hash=createHash('sha256');
  // Hash actual numbers before the next gather can reuse a memory row.
  for (const v of [input,nd.hiddenState,nd.localMemory?.now,nd.rawOutputs]) {
    const d=Float64Array.from(v??[]);
    hash.update(String(d.length)+'/').update(d);
  }
  return hash.update(JSON.stringify([nd.policyLayout.outputs,
    nd.currentFrameActionDetails.map(a=>[a.outputIndex,a.mean,a.stdDev])])).digest('hex');
}

// One optional observer for a grain identified in the ordinary replay.
// The pose just before the contact pass can differ from the choice pose.
function watchGrain(w,b,{key,age,cell},out) {
  const matches=w.state.particles.filter(q=>q.walkKey===key && q.walkAge===age);
  assert.equal(matches.length,1,'Cannot identify the paid grain uniquely before movement');
  const q=matches[0], m=b.massPoints[cell-1];
  const gap=()=>Math.hypot(wrapDelta(q.pos.x-m.pos.x,w.width),wrapDelta(q.pos.y-m.pos.y,w.height))-q.radius-mouthRadius(w,b,m);
  const f=out.follow={choiceGap:gap(),feedingGap:null,bites:[]};
  const hook='_finalizeUpdateAndCheckStability', finish=b[hook];
  assert.ok(!Object.hasOwn(b,hook));
  const clear=()=>{ delete b[hook]; };
  Object.defineProperty(b,hook,{configurable:true,value(...args) {
    clear();
    f.feedingGap=gap();
    return finish.apply(this,args);
  }});
  return {q,clear,bites:f.bites,finish(){
    f.remaining=q.life>0 && !q.isEaten;
  }};
}

// One original fork may observe several subjects at the same tick. Each
// alternate fork changes exactly one subject, during one synchronous call.
async function sample(w,visits,key,exchanges,follow) {
  const tick=w.tick+1, active=new Map();
  if (key!==undefined) assert.equal(visits.length,1);
  for (const v of visits) {
    assert.equal(v.tick,tick);
    const body=w.living.get(v.id);
    assert.ok(body,'Lost the pre-action animal');
    active.set(body,{out:{key:key??w.seed,reward:null,loose:0,receipts:[],motion:null,
      ...(exchanges && {exchanges:[]})}});
  }
  // A later opponent can bite on the decision tick. An earlier opponent
  // can also bite next tick before this subject's next turn in the solver.
  function exchange(attacker,prey,amount) {
    for (const b of [attacker,prey]) {
      const r=active.get(b);
      if (r?.state && !r.settling && w.tick<=tick+1)
        r.out.exchanges.push({tick:w.tick,from:prey.id,to:attacker.id,amount});
    }
  }
  const keys=key===undefined?null:mealMotorKeys(w,{id:visits[0].id,from:tick,key});
  const target=visits[0].grain;
  let witness;
  const food={
    sight(){},
    bite(body,m,p,amount) {
      if (witness?.q===p) witness.bites.push({tick:w.tick,id:body.id,cell:body.massPoints.indexOf(m)+1,amount});
      const r=active.get(body);
      if (!r || w.tick!==tick) return;
      r.out.loose+=amount;
      r.out.receipts.push([p.walkKey,p.walkAge,body.massPoints.indexOf(m)+1,amount]);
    },
    settling(brain) {
      const b=brain.softBody,r=active.get(b);
      if (!r?.state || w.tick!==tick+1) return;
      const nd=brain.brainNode.neuronData;
      if (r.brain!==brain || r.nd!==nd || r.layout!==nd.policyLayout || nd.pendingState!==r.state) return;
      r.settling=true;
      r.out.motion=motion(b)-r.bill;
    },
    decision(brain,input) {
      const b=brain.softBody, r=active.get(b);
      if (!r) return;
      if (w.tick>tick+1) return;
      const nd=brain.brainNode.neuronData;
      if (w.tick===tick+1) {
        if (!r.settling || r.nd!==nd) return;
        assert.equal(nd.expectation.count,r.before.count+1);
        assert.equal(nd.lastForecast,r.before.base);
        assert.equal(nd.expectation.last,r.before.learned);
        assert.ok(Number.isFinite(nd.lastReward));
        r.out.reward=nd.lastReward;
        return;
      }
      if (!nd.weightsHH || !nd.outputVectorSize || !nd.expectation) return;
      if (target) witness=watchGrain(w,b,target,r.out);
      const seed=keys?.before(brain)??w.seed;
      const base=nd.pendingForecast, learned=nd.expectation.pending, weight=b.temporalGene.anticipation;
      r.before={base,learned,weight,applied:blendForecast(base,learned,weight),
        prior:nd.lastReward??0,count:nd.expectation.count,reserve:b.creatureEnergy};
      Object.assign(r,{brain,nd,layout:nd.policyLayout,state:input,bill:motion(b)});
      return ()=>{
        keys?.after(brain);
        const {noise,motors}=issued(brain,seed);
        Object.assign(r.before,{hash:fingerprint(input,nd),draws:noise.length,thrust:motors.length});
        r.out.commands=motors.map(m=>[m.cell,m.effort,m.angle]);
      };
    }
  };
  try {
    await observe(w,food,tick+(target?follow:1),exchanges && exchange);
    witness?.finish();
  } finally {
    witness?.clear();
    keys?.clear();
  }
  return [...active.values()].map(r=>({before:r.before??null,out:r.out}));
}

const mean=v=>v.reduce((s,x)=>s+x,0)/v.length;
const square=x=>x*x;

// Finite-draw decomposition. Each history has equal weight, as does
// each draw within it. The in-sample mean is unavailable to the animal.
export function forecastStats(rows) {
  const complete=rows.filter(r=>r.before && r.samples.every(a=>a.reward!==null));
  const out={selected:rows.length,complete:complete.length,changedReward:0,changedReceipt:0,
    changedSource:0,changedThrust:0,strongThrust:0,changedPaidStatus:0,held:0,paid:0};
  if (!complete.length) return out;
  let within=0, state=0, mse=0, base=0, learned=0, zero=0, afterMotion=0;
  const grandMean=mean(complete.map(r=>mean(r.samples.map(a=>a.reward))));
  let variance=0;
  const range=[];
  for (const r of complete) {
    const {before,samples}=r;
    const y=samples.map(a=>a.reward), avg=mean(y), span=Math.max(...y)-Math.min(...y);
    const adjusted=samples.map(a=>a.reward+a.motion), center=mean(adjusted);
    range.push(span);
    if (!before.draws) out.held++;
    if (samples[0].loose>0) out.paid++;
    if (span>0) out.changedReward++;
    if (samples.some(a=>a.loose!==samples[0].loose)) out.changedReceipt++;
    if (samples.some(a=>(a.loose>0)!==(samples[0].loose>0))) out.changedPaidStatus++;
    const sources=a=>JSON.stringify(a.receipts.map(p=>p.slice(0,3)));
    if (samples.some(a=>sources(a)!==sources(samples[0]))) out.changedSource++;
    let shift=0;
    for (const a of samples.slice(1)) {
      assert.equal(a.commands.length,samples[0].commands.length);
      for (const [i,[cell,u,angle]] of a.commands.entries()) {
        const [other,v,b]=samples[0].commands[i];
        assert.equal(cell,other);
        shift=Math.max(shift,Math.hypot(u*Math.cos(angle)-v*Math.cos(b),u*Math.sin(angle)-v*Math.sin(b)));
      }
    }
    if (shift>0) out.changedThrust++;
    if (shift>=.05) out.strongThrust++;
    within+=mean(y.map(a=>square(a-avg)));
    variance+=mean(y.map(a=>square(a-grandMean)));
    state+=square(avg-before.applied);
    mse+=mean(y.map(a=>square(a-before.applied)));
    base+=mean(y.map(a=>square(a-before.base)));
    learned+=mean(y.map(a=>square(a-before.learned)));
    zero+=mean(y.map(square));
    afterMotion+=mean(adjusted.map(a=>square(a-center)));
  }
  assert.ok(Math.abs(mse-state-within)<1e-9*Math.max(1,mse));
  const n=complete.length;
  range.sort((a,b)=>a-b);
  return {...out,variance:variance/n,withinVarianceShare:variance?within/variance:null,
    mse:mse/n,within:within/n,stateError:state/n,withinShare:mse?within/mse:null,
    addingMotionBack:afterMotion/n,baseMse:base/n,learnedMse:learned/n,zeroMse:zero/n,
    medianRange:(range[Math.floor((n-1)/2)]+range[Math.floor(n/2)])/2,maxRange:range.at(-1)};
}

export async function forecastDraws({source,gpu=false,window=240,through,keys=[0,1,2],expect,id,exchanges=false,follow=0,progress}) {
  const settings={gpu,maxScale:MAX_HEADLESS_SCALE};
  const open=()=>readWorld(source,undefined,settings);
  const w=await open();
  let study,visits;
  try {
    assert.ok(w.rules>=CHANGE_RULES && !!w.fluid.solver===!!gpu,'Use matching R134+ solver');
    assert.ok(keys.length && new Set(keys).size===keys.length &&
      keys.every(k=>Number.isInteger(k)&&k>=0&&k<=0xffffffff&&k!==(w.seed>>>0)),'Choose distinct alternate uint32 keys');
    const roster=mealRoster(w).filter(r=>id===undefined || r.id===id);
    assert.ok(roster.length,'No matching opening learners');
    const cutoff=w.tick+window;
    assert.ok(Number.isSafeInteger(follow)&&follow>=0&&(!follow||id!==undefined),'Use --follow with one --id');
    through??=cutoff+Math.max(1,follow);
    assert.ok(Number.isSafeInteger(window)&&window>0&&Number.isSafeInteger(through)&&through>=cutoff+Math.max(1,follow),'Invalid horizon');
    study={seed:w.seed,scale:w.scale,rules:w.rules,start:w.tick,cutoff,through,keys,roster,
      initial:await digest(w),rows:[]};
    visits=await screen(w,roster,cutoff,follow);
    while(w.tick<through) await advance(w,!!gpu);
    study.end=await digest(w);
    if (expect!==undefined) assert.equal(study.end,expect,'Unexpected screening digest');
  } finally {w.dispose();}
  // One advancing untouched world. Retain only the current pre-action
  // snapshot and dispose each two-step replay before opening the next.
  const control=await open();
  try {
    assert.equal(await digest(control),study.initial);
    for (let i=0;i<visits.length;) {
      const start=i,tick=visits[i].tick;
      while (i<visits.length && visits[i].tick===tick) i++;
      const group=visits.slice(start,i);
      while (control.tick<tick-1) await advance(control,!!gpu);
      const blocks=[], opening=await digest(control,blocks);
      async function fork(selected,key) {
        const copy=await loadFrames(ReadableStream.from(blocks),undefined,settings);
        try {
          assert.equal(copy.tick,tick-1);
          assert.equal(!!copy.fluid.solver,!!gpu);
          return await sample(copy,selected,key,exchanges,follow);
        } finally {copy.dispose();}
      }
      const ordinary=await fork(group);
      for (const [j,visit] of group.entries()) {
        const {before,out}=ordinary[j];
        if (visit.paid) assert.equal(out.loose,visit.receipt,'First receipt did not replay');
        if (visit.fresh) assert.ok(before?.draws,'Missing opening action');
        const row={...visit,opening,before,samples:[out]};
        for (const key of keys) {
          const [trial]=await fork([visit],key);
          assert.deepEqual(trial.before,before,'Unmatched decision history, policy or forecast');
          row.samples.push(trial.out);
        }
        study.rows.push(row);
        progress?.(study.rows.length,visits.length,row);
      }
    }
    while (control.tick<through) await advance(control,!!gpu);
    assert.equal(await digest(control),study.end,'Observation or fork changed the ordinary world');
  } finally {control.dispose();}
  study.fresh=forecastStats(study.rows.filter(r=>r.fresh));
  study.paid=forecastStats(study.rows.filter(r=>r.paid));
  return study;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    ...Object.fromEntries(['resume','window','through','expect','id','keys','follow'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},exchanges:{type:'boolean'},help:{type:'boolean',short:'h'}
  }});
  if (v.help) console.log(usage);
  else {
    if (!v.resume) throw new Error(usage);
    const num=k=>v[k]===undefined?undefined:Number(v[k]);
    const study=await forecastDraws({source:v.resume,window:num('window'),through:num('through'),id:num('id'),
      expect:v.expect,exchanges:v.exchanges,follow:num('follow'),keys:v.keys?.split(',').map(k=>k.trim()?Number(k):NaN),
      gpu:v['native-gpu']?await nativeFlowProvider():false,
      progress:(i,n,r)=>console.error(i,'of',n,r.tick,r.id,r.paid?'paid':'fresh',...r.samples.map(a=>a.reward))});
    console.log(JSON.stringify(study));
  }
}
