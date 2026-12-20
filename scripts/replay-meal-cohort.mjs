#!/usr/bin/env node
// Suppress one reinforcement signal per animal. No physical transfer is
// changed. Everyone enrolled shares one ocean, so effects can propagate.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { RLRewardStrategy } from '../sim-server/public/full-sim/js/classes/constants.js';
import { CHANGE_RULES } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { seedState } from '../sim-server/public/observatory/seed-state.mjs';
import { currentPulse } from './current-pulse.mjs';
import { recordAdmission } from './expectation-cohort.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { issued } from './replay-bearing.mjs';
import { eligibleRoster } from './replay-trace-cohort.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/replay-meal-cohort.mjs --resume WORLD.ngz [--native-gpu]
  [--window 240] [--ticks 600] [--shear] [--expect-initial HASH] [--expect UNTREATED_END]

Enroll every mobile recurrent mouth with chemical receptors and energy-change
reward at opening. Omit all loose food on its first paid tick within the
window from the very next scalar reward. Keep actual meals and all senses.
Follow everybody to the same end, even those with no meal. With --shear,
repeat both ways under opposite water impulses just after the window.`;

const eligible = b => b.rewardStrategy === RLRewardStrategy.ENERGY_CHANGE;
export const mealRoster = w => eligibleRoster(w).filter(r => eligible(w.living.get(r.id)));

const near = (a,b) => Math.abs(a-b) < 1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const controller = b => b.brain?.brainNode?.neuronData;

// Arm only after this tick's final bite. Any reset, remap or replacement
// between feeding and settlement invalidates this sample. Do not substitute
// a later meal. The hook runs after the *real* energy inputs were gathered.
export function armSettlement(b, pending, meal, withhold) {
  const { brain, nd, layout, state } = pending;
  function lost() {
    if (b.brain !== brain || controller(b) !== nd) return 'replaced';
    if (nd.policyLayout !== layout) return 'remapped';
    if (!state || nd.pendingState !== state || !nd.weightsHH || !nd.outputVectorSize || !eligible(b)) return 'reset';
    return null;
  }
  meal.status = lost() ?? 'pending';
  if (meal.status !== 'pending') return () => {};
  assert.ok(!Object.hasOwn(brain,'_updateBrainTrainingBuffer'));
  const settle = brain._updateBrainTrainingBuffer;
  Object.defineProperty(brain,'_updateBrainTrainingBuffer',{ configurable:true, value(input,previousChange) {
    delete brain._updateBrainTrainingBuffer;
    const reason = lost();
    if (reason || input !== state) {
      meal.status = reason ?? 'reset';
      return settle.call(this,input,previousChange);
    }
    const reserve = b.creatureEnergy, previous = nd.previousEnergyForReward;
    const transfer = (b.energyTransferredToOffspring ?? 0)-nd.previousTransfer;
    const investment = (b.autonomousInvestment ?? 0)-nd.previousInvestment;
    const actual = reserve-previous+transfer+investment;
    const forecast = nd.pendingForecast, prediction = nd.expectation.pending;
    const withheld = withhold ? meal.amount : 0;
    nd.previousEnergyForReward = previous+withheld;
    try {
      const result = settle.call(this,input,previousChange);
      assert.equal(nd.previousEnergyForReward,reserve,'Energy baseline did not advance');
      assert.equal(b.creatureEnergy,reserve);
      assert.equal(nd.lastForecast,forecast);
      assert.equal(nd.expectation.last,prediction);
      assert.ok(near(nd.lastReward,actual-withheld),'Unexpected settled reward');
      Object.assign(meal,{ status:'settled', actual, withheld, reward:nd.lastReward, forecast, prediction,
        reserve, updates:nd.learningUpdates });
      return result;
    } catch (error) {
      nd.previousEnergyForReward = previous;
      throw error;
    }
  }});
  return () => {
    delete brain._updateBrainTrainingBuffer;
    if (meal.status === 'pending') meal.status = lost() ?? 'skipped';
  };
}

function counters(b) {
  const seeds = b.observation.seedIntake ?? 0;
  const motion = b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes +
    (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0);
  // Actuation upkeep and event counters already occur in these organ bills.
  let spent = motion;
  for (const name of ['Base','Neuron','Photosynthetic','Eye','Eater','Predator','Grabbing','Emitter','Attractor','Repulsor'])
    spent += b['energyCostFrom'+name+'Nodes'];
  return { spent, motion, light:b.energyGainedFromPhotosynthesis, prey:b.energyGainedFromPredation,
    seeds, loose:b.energyGainedFromEating-seeds, transfer:b.energyTransferredToOffspring ?? 0,
    investment:b.autonomousInvestment ?? 0, updates:b.observation.experience.updates };
}

function closeInterval(b, before, out) {
  const now = counters(b);
  for (const key of Object.keys(now)) {
    const value = now[key]-before[key];
    if (key === 'loose') assert.ok(near(value,out.loose),'Unreconciled loose receipts');
    else out[key] = value;
  }
}

const interval = () => ({ loose:0, bites:0, taken:0 });
function subject(b, ordinary) {
  const row = { id:b.id, death:null, children:[], openingReserve:b.creatureEnergy, first:null,
    later:0, sameGrains:0, otherGrains:0, ...interval(), post:interval() };
  if (ordinary) row.comparison = { paired:0, unmatched:0, changed:0, strong:0, max:0, first:null };
  return { row, before:counters(b), paid:new WeakSet(), schedule:ordinary ?? [] };
}

// Compare freshly sampled thrust vectors in body coordinates. Retain one
// opening roster's schedule for one flow at a time. Never align by array
// position after development. No paired data after the first death.
function motors(w, brain) {
  const sample = issued(brain,w.seed); // Verify every keyed exploration draw.
  const b = brain.softBody, nd = brain.brainNode.neuronData;
  const out = [];
  for (const [j,z] of sample.noise) {
    const key = nd.policyLayout.outputs[j];
    if (!/\/(JET|SWIMMER)\/0$/.test(key)) continue;
    const yaw = sample.noise.find(a=>a[0]===j+2);
    assert.ok(yaw);
    out.push(key,z,yaw[1],nd.commandFeedback[j/2],nd.commandFeedback[j/2+1]);
  }
  return out;
}

function compare(tick, a, b, pair) {
  pair.unmatched += (a.length+b.length)/5;
  for (let i=0;i<a.length;i+=5) {
    const j=b.indexOf(a[i]);
    if (j<0) continue;
    assert.equal(a[i+1],b[j+1]);
    assert.equal(a[i+2],b[j+2]);
    pair.unmatched-=2;
    pair.paired++;
    const d = Math.hypot(a[i+3]-b[j+3],a[i+4]-b[j+4]);
    if (!d) continue;
    pair.first ??= tick;
    pair.changed++;
    if (d>=.05) pair.strong++;
    pair.max = Math.max(pair.max,d);
  }
}

function hooks(w, active, until) {
  const food = {
    sight(){},
    contact(b,m,q) {
      const r=active.get(b);
      if (!r?.objects) return;
      if (!r.objects.has(q)) r.objects.set(q,++r.objectsCount);
      r.row.contacts.push({tick:w.tick,cell:b.massPoints.indexOf(m)+1,grain:r.objects.get(q),
        room:b.currentMaxEnergy-b.creatureEnergy, paid:0});
    },
    decision(brain) {
      const r=active.get(brain.softBody);
      if (!r) return;
      const nd=brain.brainNode.neuronData;
      r.decision={ tick:w.tick, brain, nd, layout:nd.policyLayout };
      return () => { r.draws=motors(w,brain); };
    },
    bite(b,m,q,amount) {
      const r=active.get(b);
      if (!r) return;
      const {row}=r;
      if (r.objects) {
        const hit=row.contacts.at(-1);
        assert.ok(hit && hit.tick===w.tick && hit.grain===r.objects.get(q) && !hit.paid);
        hit.paid=amount;
      }
      row.loose+=amount;
      row.bites++;
      if (w.tick>until) { row.post.loose+=amount; row.post.bites++; }
      if (!row.first && w.tick<=until) {
        const d=r.decision;
        const valid=d?.tick===w.tick && b.brain===d.brain && controller(b)===d.nd && d.nd.policyLayout===d.layout;
        row.first={ tick:w.tick, amount:0, bites:0, grains:0, status:valid?'pending':'noDecision' };
        if (valid) r.pending={...d,state:d.nd.pendingState};
      }
      if (!row.first) return;
      if (w.tick===row.first.tick) {
        if (!r.paid.has(q)) row.first.grains++;
        r.paid.add(q);
        row.first.amount+=amount;
        row.first.bites++;
      } else {
        row.later+=amount;
        if (r.paid.has(q)) row.sameGrains+=amount;
        else row.otherGrains+=amount;
      }
    },
  };
  return { observeFood:food, observeExchange(attacker,prey,amount) {
    const r=active.get(prey);
    if (!r) return;
    r.row.taken+=amount;
    if (w.tick>until) r.row.post.taken+=amount;
  }};
}

function totals(rows) {
  const result={enrolled:rows.length,survived:0,parents:0,firstPaid:0,settled:0,reasons:{},firstLoose:0,
    withheld:0,later:0,sameGrains:0,otherGrains:0,post:{}};
  const children=new Set();
  for (const r of rows) {
    if (r.death===null) result.survived++;
    if (r.children.length) result.parents++;
    for (const c of r.children) children.add(c.id);
    if (r.first) {
      const a=r.first;
      assert.notEqual(a.status,'pending');
      result.firstPaid++;
      result.firstLoose+=a.amount;
      if (a.status==='settled') { result.settled++; result.withheld+=a.withheld; }
      else result.reasons[a.status]=(result.reasons[a.status]??0)+1;
      assert.ok(near(a.amount+r.later,r.loose) && near(r.sameGrains+r.otherGrains,r.later));
    }
    for (const key of ['later','sameGrains','otherGrains']) result[key]+=r[key];
    for (const key of Object.keys(r.post)) {
      result[key]=(result[key]??0)+r[key];
      result.post[key]=(result.post[key]??0)+r.post[key];
    }
  }
  result.admissions=children.size;
  return result;
}

export async function follow(w, study, schedules, sign, withhold) {
  const {start,cutoff,until,opening}=study, grid=w.state.spatialGrid;
  const active=new Map(), records=new Map();
  for (const {id} of opening) {
    const b=w.living.get(id),r=subject(b,withhold ? schedules.get(id) : null);
    if (study.detail===id) {
      r.objects=new WeakMap();
      r.row.contacts=[];
      r.row.transfers=[];
      r.transferred=b.energyTransferredToOffspring ?? 0;
      r.objectsCount=0;
    }
    active.set(b,r);
    records.set(id,r.row);
    if (!withhold) schedules.set(id,r.schedule);
  }
  const listeners=hooks(w,active,cutoff);
  for (const [k,value] of Object.entries(listeners)) {
    assert.ok(!(k in grid));
    Object.defineProperty(grid,k,{configurable:true,value});
  }
  let firstPaid=null, pulse=null, cut;
  const armed=[];
  try {
    while(w.tick<until) {
      const births=w.births;
      // A meal on T is settled only on T+1. Disarm even if a controller
      // disappeared or failed to run. Never reassign it to a later tick.
      for (const [b,r] of active) if (r.pending) {
        assert.equal(r.row.first.tick,w.tick);
        armed.push(armSettlement(b,r.pending,r.row.first,withhold));
        r.pending=null;
      }
      await advance(w,!!w.fluid.solver);
      while (armed.length) armed.pop()();
      for (const [b,r] of active) {
        const {row}=r, alive=w.living.get(b.id)===b;
        if (r.objects && (b.energyTransferredToOffspring ?? 0)>r.transferred) {
          const seeds=w.dispersal.motes.filter(m=>m.kind==='seed' && m.journey?.[3]===w.tick &&
            (seedState(m).seedParents?.[0]?.id ?? seedState(m).parentBodyId)===b.id);
          row.transfers.push({tick:w.tick,amount:b.energyTransferredToOffspring-r.transferred,
            reserve:b.creatureEnergy,capacity:b.currentMaxEnergy,
            seeds:seeds.map(m=>[b.id,seedState(m).pollenParentId])});
          r.transferred=b.energyTransferredToOffspring;
        }
        const j=w.tick-start-1;
        if (!withhold) r.schedule.push(r.draws ?? []);
        else if (j<r.schedule.length) compare(w.tick,r.schedule[j],r.draws ?? [],row.comparison);
        r.draws=null;
        if (!firstPaid && row.first) firstPaid={tick:w.tick};
        if (w.tick===cutoff || (!alive && w.tick<cutoff)) r.cut=counters(b);
        if (!alive || w.tick===until) {
          if (!alive) {
            row.death=w.tick;
            if (r.pending) row.first.status='death';
          }
          row.reserve=alive ? b.creatureEnergy : null;
          row.reserveDelta=b.creatureEnergy-row.openingReserve;
          closeInterval(b,r.before,row);
          closeInterval(b,r.cut,row.post);
          active.delete(b);
        }
      }
      if (w.births!==births) for (const c of w.population)
        if (c.observation.tick===w.tick) recordAdmission(records,c,start,w.tick);
      if (firstPaid?.tick===w.tick) firstPaid.hash=await digest(w);
      if (w.tick===cutoff) {
        cut=await digest(w);
        if (sign) pulse=await currentPulse(w,{sign});
      }
    }
  } finally {
    while (armed.length) armed.pop()();
    for (const k of Object.keys(listeners)) delete grid[k];
  }
  const rows=[...records.values()];
  return {firstPaid,cut,pulse,end:await digest(w),totals:totals(rows),rows};
}

export async function replayMealCohort({ source, gpu=false, ticks=600, window=240, shear=false, expect, expectInitial }) {
  assert.ok(Number.isSafeInteger(window) && Number.isSafeInteger(ticks) && window>0 && window<ticks,
    'Use a positive window shorter than the horizon');
  const report={flows:{}};
  for (const sign of (shear ? [0,1,-1] : [0])) {
    const name=sign===0?'original':sign===1?'positive':'negative';
    const flow=report.flows[name]={}, schedules=new Map();
    for (const mode of ['reference','ordinary','withheld']) {
      const w=await readWorld(source,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
      try {
        assert.ok(w.rules>=CHANGE_RULES && !!gpu===!!w.fluid.solver,'Match the R134+ solver');
        const opening=mealRoster(w), initial=await digest(w);
        if (!report.initial) {
          assert.ok(opening.length,'No eligible energy-change learners');
          assert.ok(Number.isSafeInteger(ticks+w.tick));
          Object.assign(report,{seed:w.seed,rules:w.rules,scale:w.scale,start:w.tick,cutoff:w.tick+window,
            until:w.tick+ticks,initial,opening});
          if (expectInitial!==undefined) assert.equal(initial,expectInitial,'Unexpected opening digest');
        }
        assert.equal(initial,report.initial);
        assert.deepEqual(opening,report.opening,'Different opening roster');
        if (mode==='reference') {
          while (w.tick<report.until) {
            await advance(w,!!gpu);
            if (sign && w.tick===report.cutoff) await currentPulse(w,{sign});
          }
          flow.reference=await digest(w);
          if (!sign && expect!==undefined) assert.equal(flow.reference,expect,'Unexpected end digest');
          continue;
        }
        const arm=flow[mode]=await follow(w,report,schedules,sign,mode==='withheld');
        if (mode==='ordinary' || !arm.totals.withheld) assert.equal(arm.end,flow.reference,'Observer changed the world');
        if (mode==='withheld') assert.deepEqual(arm.firstPaid,flow.ordinary.firstPaid,'Pre-intervention state changed');
        if (sign) assert.equal(arm.cut,report.flows.original[mode].cut,'Different pre-pulse world');
      } finally { w.dispose(); }
    }
  }
  return report;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    ...Object.fromEntries(['resume','ticks','window','expect','expect-initial'].map(k=>[k,{type:'string'}])),
    shear:{type:'boolean'},'native-gpu':{type:'boolean'},help:{type:'boolean',short:'h'},
  }});
  if (v.help) console.log(usage);
  else {
    if (!v.resume) throw new Error(usage);
    console.log(JSON.stringify(await replayMealCohort({source:v.resume,ticks:Number(v.ticks??600),
      window:Number(v.window??240),shear:v.shear,expect:v.expect,expectInitial:v['expect-initial'],
      gpu:v['native-gpu'] ? await nativeFlowProvider() : false})));
  }
}
