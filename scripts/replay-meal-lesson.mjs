#!/usr/bin/env node
// Does the preview in Meal & thrust match a second complete ocean?
// Take the first loose-food payment tick in a training batch. The second
// ocean receives and senses the same energy, but the amount is absent
// from the scalar reinforcement used at the following settlement.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { CHANGE_RULES } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { startFoodHistory, stopFoodHistory } from '../sim-server/public/observatory/foodHistory.mjs';
import { armSettlement } from './replay-meal-cohort.mjs';
import { currentPulse } from './current-pulse.mjs';
import { issued } from './replay-bearing.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const usage = `node scripts/replay-meal-lesson.mjs --resume WORLD.ngz --id N --meal TICK --until TICK
  [--native-gpu] [--pulse-rms=SIGNED_SPEED] [--expect UNTREATED_END] [--film]
Choose a receipt shown in Meal & thrust and a save preceding it. Compare
the next update and follow the same animal to a fixed tick. An optional
water pulse follows the compared decision in all arms. With --film the
pose and reserves follow each step. Commands precede physical integration.`;

const motion = b => b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes +
  (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0);
const position = p => [p.pos.x,p.pos.y,p.radius,p.nodeType];

function pose(b) {
  const ids = new Map(b.massPoints.map((p,i)=>[p,i]));
  return { cells:b.massPoints.map(position), links:b.springs.filter(s=>
    !s.detached && ids.has(s.p1) && ids.has(s.p2)).map(s=>[ids.get(s.p1),ids.get(s.p2)]) };
}

async function follow(w, study, control, film, withhold) {
  const { id, meal, until, pulseRms } = study, b=w.living.get(id);
  assert.ok(b,'Missing opening animal');
  const row={ payment:{amount:0,payments:0}, meals:[], later:0, other:0, died:null, commands:[] };
  const first=new Set(), draws=control.draws;
  let pending, release, compared, bill, opening;
  if (film) row.frames=[];
  const grid=w.state.spatialGrid;
  if (!withhold) assert.ok(startFoodHistory(w,{onLesson(who,r) {
    if (who===b && r.meal===meal) study.preview=r;
  }}));
  const observer=withhold ? { sight(){}, contact(){} } : grid.observeFood;
  const watch=observer.decision, bite=observer.bite;
  observer.decision=(brain,input)=>{
    const done=watch?.(brain,input);
    if (brain.softBody!==b || w.tick<meal) return done;
    const nd=brain.brainNode.neuronData;
    if (w.tick===meal) pending={brain,nd,layout:nd.policyLayout};
    const before=!compared;
    if (before) {
      const sample=[b.creatureEnergy,Array.from(input)];
      if (withhold) assert.deepEqual(sample,control.inputs.get(w.tick),'Different senses or reserves before training');
      else control.inputs.set(w.tick,sample);
    }
    return ()=>{
      done?.();
      const {motors,noise}=issued(brain,w.seed);
      const key=w.tick-meal;
      if (!withhold && before) draws.set(key,noise);
      else if (before) assert.deepEqual(noise,draws.get(key),'Different motor draws');
      const decision={tick:w.tick,motors};
      if (before || film) row.commands.push(decision);
      if (study.preview?.tick===w.tick) {
        const r=study.preview, m=motors.find(a=>a.jet===r.jet && a.cell===r.cell);
        assert.ok(m,'Missing compared motor');
        assert.equal(m.angle,withhold ? r.reversedAngle : r.angle,'Angle differs from inspector');
        assert.equal(m.effort,withhold ? r.reversed : r.actual,'Effort differs from inspector');
        assert.ok(nd===pending.nd && nd.policyLayout===pending.layout && !nd.experienceBuffer.length);
        row.decision={...decision, reserve:b.creatureEnergy, updates:nd.learningUpdates};
        compared=true;
      } else if (before && withhold) {
        assert.deepEqual(motors,study.ordinary.commands[key].motors,'Different command before the update');
      }
    };
  };
  observer.bite=(who,m,p,amount)=>{
    bite?.(who,m,p,amount);
    if (who!==b || w.tick<meal) return;
    if (w.tick===meal) {
      assert.ok(pending?.nd.pendingState,'Meal has no pending decision');
      pending.state=pending.nd.pendingState;
      row.payment.amount+=amount;
      row.payment.payments++;
      first.add(p);
    } else {
      row.later+=amount;
      if (!first.has(p)) row.other+=amount;
    }
    row.meals.push({tick:w.tick,cell:b.massPoints.indexOf(m)+1,amount,same:first.has(p),
      kind:p.detritusEnergy===undefined?'plankton':'remains', x:p.pos.x, y:p.pos.y});
  };
  if (withhold) Object.defineProperty(grid,'observeFood',{value:observer,configurable:true});
  try {
    while (w.tick<until) {
      await advance(w,!!w.fluid.solver);
      if (w.tick===meal) {
        assert.ok(row.payment.amount>0,'No loose payment at that tick');
        opening=b.creatureEnergy;
        bill=motion(b);
        if (withhold) {
          assert.equal(opening,study.ordinary.opening);
          assert.deepEqual(row.meals,study.ordinary.meals.filter(m=>m.tick===meal));
          release=armSettlement(b,pending,row.payment,true);
        }
      }
      if (w.tick===meal+1) {
        release?.();
        if (withhold) assert.equal(row.payment.status,'settled');
        row.reward=pending.nd.lastReward;
      }
      if (w.tick===study.preview?.tick && pulseRms)
        row.pulse=await currentPulse(w,{sign:Math.sign(pulseRms),amplitude:Math.abs(pulseRms)/10});
      if (!w.living.has(id)) row.died ??= w.tick;
      if (film && !row.died) row.frames.push({tick:w.tick,reserve:b.creatureEnergy,later:row.later,
        motion:bill===undefined?0:motion(b)-bill,...pose(b)});
    }
    assert.ok(compared,'No fresh push comparison. Select a first paid tick with a stable controller through its update.');
    assert.equal(row.reward,withhold?study.preview.without:study.preview.feedback);
    assert.equal(row.payment.amount,study.preview.amount);
    assert.equal(row.payment.payments,study.preview.payments);
    return {...row,opening,motion:motion(b)-bill,reserve:b.creatureEnergy,end:await digest(w)};
  } finally {
    release?.();
    if (withhold) delete grid.observeFood;
    else stopFoodHistory(w);
  }
}

export async function replayMealLesson({source,id,meal,until,expect,pulseRms=0,film=false,gpu=false}) {
  assert.ok([id,meal,until].every(Number.isSafeInteger) && id>=0 && until>meal && Number.isFinite(pulseRms));
  const study={id,meal,until,pulseRms}, control={draws:new Map(),inputs:new Map()};
  for (const arm of ['ordinary','without','reference']) {
    const w=await readWorld(source,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.ok(w.rules>=CHANGE_RULES && !!w.fluid.solver===!!gpu && w.tick<meal,'Check save, solver and tick');
      const initial=await digest(w);
      if (arm==='ordinary') Object.assign(study,{seed:w.seed,rules:w.rules,start:w.tick,initial});
      else assert.equal(initial,study.initial,'Different start');
      if (arm!=='reference') {
        study[arm]=await follow(w,study,control,film,arm==='without');
      } else {
        if (!expect) {
          while (w.tick<until) {
            await advance(w,!!gpu);
            if (w.tick===study.preview.tick && pulseRms)
              await currentPulse(w,{sign:Math.sign(pulseRms),amplitude:Math.abs(pulseRms)/10});
          }
        }
        study.reference=expect ?? await digest(w);
        assert.equal(study.reference,study.ordinary.end,'Observation changed the world');
      }
    } finally { w.dispose(); }
  }
  return study;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    ...Object.fromEntries(['resume','id','meal','until','pulse-rms','expect'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},film:{type:'boolean'},help:{type:'boolean'} }});
  if (v.help || !v.resume || !v.id || !v.meal || !v.until) {
    console.error(usage);
    if (!v.help) process.exitCode=1;
  } else console.log(JSON.stringify(await replayMealLesson({source:v.resume,id:Number(v.id),meal:Number(v.meal),
    until:Number(v.until),expect:v.expect,pulseRms:Number(v['pulse-rms']??0),film:v.film,
    gpu:v['native-gpu']?await nativeFlowProvider():false})));
}
