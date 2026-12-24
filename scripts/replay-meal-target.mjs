#!/usr/bin/env node
// Decide which *other* grain to follow before the first payment is learned.
// An ordinary ocean can serve all subjects. Every omission needs its own.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { CHANGE_RULES } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { currentPulse } from './current-pulse.mjs';
import { mealMotorKeys } from './meal-motor-keys.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { issued } from './replay-bearing.mjs';
import { armSettlement, mealRoster } from './replay-meal-cohort.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { createSightTrack } from './sight-track.mjs';

const usage = `node scripts/replay-meal-target.mjs --resume WORLD.ngz [--native-gpu]
  [--window 240] [--ticks 120] [--through END_TICK] [--expect ORDINARY_END_HASH]
  [--id ID [--film] [--motor-key UINT32] [--pulse-rms SIGNED_RMS]]

Select the nearest other untouched loose particle at the end of each
animal's first paid tick within the opening window. Follow that same
particle for --ticks more steps, toggling only the scalar reward for
that meal in that animal. Optional changes to draws and water start
after selection and apply to both branches. --through sets the absolute
ordinary verification tick. Omit --expect to repeat the control locally.`;

function distance(w,b,m,q) {
  return Math.hypot(wrapDelta(m.pos.x-q.pos.x,w.width),wrapDelta(m.pos.y-q.pos.y,w.height))-mouthRadius(w,b,m)-q.radius;
}

export function chooseMealTarget(w,b,contacts) {
  const mouths=b.massPoints.filter(p=>p.nodeType===NodeType.EATER && !p.detached);
  let best;
  for (const [i,q] of w.state.particles.entries()) {
    if (!(q.life>0) || q.isEaten || contacts.has(q)) continue;
    // Reject an overlap with ANY mouth, even if another has positive gap.
    let gap=Infinity, mouth;
    for (const m of mouths) {
      const d=distance(w,b,m,q);
      if (d<gap) { gap=d; mouth=m; }
    }
    if (mouth && gap>0 && (!best || gap<best.gap)) best={q,mouth,gap,number:i+1};
  }
  if (!best) return null;
  const {q,mouth,gap,number}=best;
  return {q,target:{tick:w.tick,number,walkKey:q.walkKey,age:q.walkAge,x:q.pos.x,y:q.pos.y,
    radius:q.radius,detritus:q.detritusEnergy!==undefined,gap,cell:b.massPoints.indexOf(mouth)+1,
    mouth:[mouth.pos.x,mouth.pos.y,mouthRadius(w,b,mouth)],reserve:b.creatureEnergy,capacity:b.currentMaxEnergy}};
}

// Hold only fresh propulsion pairs, tagged by the actual tissue port.
// The sampler checks all draws even on ticks with no new thrust.
function commands(brain,seed) {
  const nd=brain.brainNode.neuronData, {noise}=issued(brain,seed), out=[];
  for (const [i,z] of noise) {
    const port=nd.policyLayout.outputs[i];
    if (!/\/(JET|SWIMMER)\/0$/.test(port)) continue;
    const yaw=noise.find(n=>n[0]===i+2);
    assert.ok(yaw);
    out.push({port,z,yaw:yaw[1],x:nd.commandFeedback[i/2],y:nd.commandFeedback[i/2+1]});
  }
  return out;
}

function compare(a,b) {
  const r={matched:0,unmatched:0,changed:0,first:null,firstStrong:null,max:0};
  for (const tick of new Set([...a.keys(),...b.keys()])) {
    const left=a.get(tick)??[], right=b.get(tick)??[];
    r.unmatched+=left.length+right.length;
    for (const m of left) {
      const n=right.find(o=>o.port===m.port);
      if (!n) continue;
      assert.equal(m.z,n.z);
      assert.equal(m.yaw,n.yaw);
      r.unmatched-=2;
      r.matched++;
      const shift=Math.hypot(m.x-n.x,m.y-n.y);
      if (shift===0) continue;
      r.changed++;
      r.first??=tick;
      if (shift>=.05) r.firstStrong??=tick;
      r.max=Math.max(r.max,shift);
    }
  }
  return r;
}

function summarize(r) {
  const a=r.track.summary();
  // createSightTrack starts at the next scan. Our opening geometry was
  // taken at the preceding completed tick, before any decisions or drift.
  a.start=a.opening.tick=r.first.tick;
  if (a.frames) a.frames[0].tick=a.start;
  const closest=[a.opening,a.closest,r.contact].filter(Boolean).sort((a,b)=>a.gap-b.gap)[0];
  return {...a,closest,contact:r.contact??null,sight:r.sight??null,first:r.first,
    closure:r.target.gap-Math.max(0,closest.gap),pulse:r.pulse};
}

async function watch(w,study,opening,withhold) {
  const {ticks,cutoff,through,motorKey,pulseRms,film}=study;
  const active=new Map(), following=new Set(), records=[], armed=[];
  for (const {id} of opening) {
    const b=w.living.get(id);
    assert.ok(b);
    const r={id,contacts:new WeakSet(),seen:new WeakSet(),draws:new Map()};
    active.set(b,r);
    records.push(r);
  }
  const grid=w.state.spatialGrid;
  const food={
    sight(b,m,q) {
      const r=active.get(b);
      if (!r) return;
      if (r.q===q) r.sight??=w.tick;
      else if (!r.track) r.seen.add(q);
    },
    contact(b,m,q) {
      const r=active.get(b);
      if (!r) return;
      if (!r.track) r.contacts.add(q);
      else if (r.q===q) r.contact??={tick:w.tick,cell:b.massPoints.indexOf(m)+1,
        gap:distance(w,b,m,q),room:b.currentMaxEnergy-b.creatureEnergy};
    },
    decision(brain) {
      const r=active.get(brain.softBody);
      if (!r) return;
      const nd=brain.brainNode.neuronData;
      if (!r.track) {
        r.decision={brain,nd,tick:w.tick,layout:nd.policyLayout};
        return;
      }
      const seed=r.keys?.before(brain)??w.seed;
      return ()=>{
        r.keys?.after(brain);
        const fresh=commands(brain,seed);
        if (fresh.length) r.draws.set(w.tick,fresh);
      };
    },
    bite(b,m,q,amount) {
      for (const f of following) if (b.id===f.id || q===f.q) f.track.bite(w,b,m,q,amount);
      const r=active.get(b);
      if (!r || r.track) return;
      assert.ok(r.contacts.has(q),'Missing contact before payment');
      if (!r.first) {
        const d=r.decision;
        const valid=d?.tick===w.tick && b.brain===d.brain && d.nd===b.brain.brainNode.neuronData &&
          d.nd.policyLayout===d.layout;
        r.first={tick:w.tick,amount:0,bites:0,status:valid?'pending':'noDecision'};
        if (valid) r.pending={...d,state:d.nd.pendingState};
      }
      r.first.bites++;
      r.first.amount+=amount;
    }
  };
  assert.ok(!('observeFood' in grid));
  Object.defineProperty(grid,'observeFood',{configurable:true,value:food});
  try {
    while (w.tick<through) {
      for (const [b,r] of active) if (r.pending) {
        armed.push(armSettlement(b,r.pending,r.first,withhold));
        r.pending=null;
      }
      await advance(w,!!w.fluid.solver);
      while (armed.length) armed.pop()();
      for (const [b,r] of active) {
        if (r.track) {
          r.track.step(w);
          if (w.tick===r.first.tick+ticks) {
            r.result=summarize(r);
            following.delete(r);
            active.delete(b);
          }
          continue;
        }
        if (!r.first && w.tick<cutoff && w.living.get(b.id)===b) continue;
        const choice=r.first && w.living.get(b.id)===b && chooseMealTarget(w,b,r.contacts);
        if (!choice) {
          if (r.first?.status==='pending') r.first.status='untried';
          r.excluded=!r.first?'unpaid':w.living.get(b.id)!==b?'diedOnPayment':'noTarget';
          active.delete(b);
          continue;
        }
        r.q=choice.q;
        r.target={...choice.target,seenBefore:r.seen.has(r.q)};
        // One scan-pose sample at M+1, then a step for each completed tick.
        r.track=createSightTrack({width:w.width,height:w.height,living:w.living,tick:w.tick+1},b,r.q,{film});
        following.add(r);
        if (motorKey!==undefined) r.keys=mealMotorKeys(w,{id:r.id,from:w.tick+1,key:motorKey});
        if (pulseRms) r.pulse=await currentPulse(w,{sign:Math.sign(pulseRms),amplitude:Math.abs(pulseRms)/10});
      }
    }
  } finally {
    while (armed.length) armed.pop()();
    for (const r of records) r.keys?.clear();
    delete grid.observeFood;
  }
  // Do not retain controllers, targets or the world while restoring a fork.
  return records.map(({id,first,target,result,draws,pulse,excluded})=>
    ({id,first,target,result,draws,pulse,excluded}));
}

async function reference(w,study,selection) {
  const {motorKey,pulseRms,through}=study, grid=w.state.spatialGrid;
  let keys;
  try {
    while (w.tick<through) {
      await advance(w,!!w.fluid.solver);
      if (keys && w.tick===selection.tick+study.ticks) {
        keys.clear();
        keys=undefined;
        delete grid.observeFood;
      }
      if (w.tick!==selection?.tick) continue;
      if (pulseRms) await currentPulse(w,{sign:Math.sign(pulseRms),amplitude:Math.abs(pulseRms)/10});
      if (motorKey!==undefined) {
        keys=mealMotorKeys(w,{id:study.id,from:w.tick+1,key:motorKey});
        Object.defineProperty(grid,'observeFood',{configurable:true,value:{
          sight(){},bite(){},decision(brain){ keys.before(brain); }
        }});
      }
    }
    return digest(w);
  } finally {
    keys?.clear();
    if (keys) delete grid.observeFood;
  }
}

// Across withdrawals this is a sum over individual, separate oceans.
// A first touch can yield no payment, including when reserves are full.
export function summarizeTargets(pairs) {
  const count=fn=>pairs.filter(fn).length;
  const totals={selected:pairs.length,settled:count(p=>p.without.first.status==='settled'),
    ordinaryOnly:count(p=>p.ordinary.caught && !p.without.caught),
    withoutOnly:count(p=>p.without.caught && !p.ordinary.caught),
    both:count(p=>p.ordinary.caught && p.without.caught),
    neither:count(p=>!p.ordinary.caught && !p.without.caught),
    changed:count(p=>p.comparison.first),strong:count(p=>p.comparison.firstStrong)};
  for (const name of ['ordinary','without']) {
    const a=totals[name]={touches:0,catches:0,finishedByOthers:0,expired:0,amount:0,loose:0,closure:0};
    for (const pair of pairs) {
      const r=pair[name];
      if (r.contact) a.touches++;
      if (r.caught) a.catches++;
      if (r.consumedBy!==null && r.consumedBy!==r.id) a.finishedByOthers++;
      if (r.lostAt && r.consumedBy===null) a.expired++;
      a.amount+=r.amount;
      a.loose+=r.loose;
      a.closure+=r.closure;
    }
  }
  return totals;
}

export async function replayMealTarget({source,gpu=false,window=240,ticks=120,through,expect,id,
  motorKey,pulseRms=0,film=false,progress}) {
  assert.ok([window,ticks].every(n=>Number.isSafeInteger(n) && n>0),'Invalid study duration');
  assert.ok(id!==undefined || (!film && motorKey===undefined && !pulseRms),'Use --id for film or sensitivity trials');
  assert.ok(Number.isFinite(pulseRms) && (motorKey===undefined ||
    (Number.isInteger(motorKey) && motorKey>=0 && motorKey<=0xffffffff)),'Check pulse and motor key');
  const open=()=>readWorld(source,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
  const w=await open();
  let study, baseline;
  try {
    assert.ok(w.rules>=CHANGE_RULES && !!w.fluid.solver===!!gpu,'Use matching R134+ solver');
    const cutoff=w.tick+window;
    through??=cutoff+ticks;
    assert.ok(Number.isSafeInteger(through) && through>=cutoff+ticks,'End before full follow-up');
    const opening=mealRoster(w).filter(o=>id===undefined || o.id===id);
    assert.ok(opening.length,'No matching opening learners');
    study={seed:w.seed,rules:w.rules,start:w.tick,scale:w.scale,initial:await digest(w),
      opening,cutoff,through,ticks,id,motorKey,pulseRms,film,excluded:[],pairs:[]};
    baseline=await watch(w,study,opening,false);
    study.end=await digest(w);
  } finally { w.dispose(); }
  if (expect===undefined) {
    const control=await open();
    try {
      assert.equal(await digest(control),study.initial);
      expect=await reference(control,study,baseline[0]?.target);
    } finally { control.dispose(); }
  }
  assert.equal(study.end,expect,'Observer changed ordinary world or unexpected digest');
  for (const r of baseline) {
    if (r.excluded) {
      study.excluded.push({id:r.id,reason:r.excluded,first:r.first});
      continue;
    }
    const trial=await open();
    try {
      assert.equal(await digest(trial),study.initial);
      const [f]=await watch(trial,{...study,through:r.first.tick+ticks},[{id:r.id}],true);
      assert.deepEqual(f.target,r.target,'Different pre-settlement target');
      for (const k of ['tick','amount','bites','status','actual','prediction','reserve','forecast','updates'])
        assert.equal(f.first[k],r.first[k],k);
      if (r.first.status==='settled') assert.equal(f.first.withheld,r.first.amount);
      assert.deepEqual(f.pulse,r.pulse);
      const pair={id:r.id,target:r.target,ordinary:r.result,without:f.result,comparison:compare(r.draws,f.draws)};
      study.pairs.push(pair);
      progress?.(pair,study.pairs.length);
    } finally { trial.dispose(); }
  }
  return {...study,totals:summarizeTargets(study.pairs)};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({allowNegative:true,options:{
    ...Object.fromEntries(['resume','id','window','ticks','through','expect','motor-key','pulse-rms'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},film:{type:'boolean'},help:{type:'boolean',short:'h'}
  }});
  if (v.help) console.log(usage);
  else {
    if (!v.resume) throw new Error(usage);
    const num=k=>v[k]===undefined?undefined:Number(v[k]);
    const study=await replayMealTarget({source:v.resume,id:num('id'),window:num('window'),ticks:num('ticks'),
      through:num('through'),expect:v.expect,film:v.film,pulseRms:num('pulse-rms'),motorKey:num('motor-key'),
      gpu:v['native-gpu']?await nativeFlowProvider():false,
      progress:({id,target:t,ordinary:a,without:b},i)=>console.error(i,id,t.tick,t.walkKey,t.gap,a.caught,b.caught,a.closest.gap,b.closest.gap)});
    console.log(JSON.stringify(study));
  }
}
