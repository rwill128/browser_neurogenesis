import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NodeType as N, RLRewardStrategy } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { armSettlement, mealRoster, replayMealCohort } from '../../scripts/replay-meal-cohort.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function world(t, ticks=24) {
  const w=await createBasin({seed:6,scale:1,habitat:'archipelago',rules:134,gpu:false});
  t.after(()=>w.dispose());
  for (let i=0;i<ticks;i++) w.step();
  return w;
}

async function fixture(t,w) {
  const dir=await mkdtemp(join(tmpdir(),'meal-cohort-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=join(dir,'start.ngz');
  const bytes=new Uint8Array(await new Response(saveStream(w)).arrayBuffer());
  await writeFile(source,bytes);
  return {source,bytes,expectInitial:await digest(w)};
}

function pending(b) {
  const brain=b.brain, nd=brain.brainNode.neuronData;
  return {brain,nd,layout:nd.policyLayout,state:nd.pendingState};
}

test('settle only the original pending action after a real meal, preserving sensed energy and forecast',async t=>{
  const a=await world(t,29), b=await world(t,29);
  const rows=[];
  for (const w of [a,b]) {
    const body=w.living.get(3), meal={amount:0};
    body.onParticleBite=(mouth,q,amount)=>{ meal.amount+=amount; };
    w.step();
    delete body.onParticleBite;
    assert.ok(meal.amount>0);
    const prior=pending(body), nd=prior.nd, expected=nd.expectation.pending, reserve=body.creatureEnergy;
    const release=armSettlement(body,prior,meal,w===b);
    w.step();
    release();
    assert.equal(meal.status,'settled');
    assert.equal(meal.prediction,expected);
    assert.equal(meal.reserve,reserve);
    assert.equal(nd.previousEnergyForReward,reserve);
    assert.ok(!Object.hasOwn(prior.brain,'_updateBrainTrainingBuffer'));
    assert.equal(nd.lastReward,meal.reward);
    rows.push({meal,input:nd.pendingState.slice(),delta:nd.previousEnergyChangeForNN});
  }
  const [x,y]=rows;
  assert.deepEqual(x.input,y.input);
  assert.equal(x.delta,y.delta);
  assert.equal(x.meal.prediction,y.meal.prediction);
  assert.equal(x.meal.actual,y.meal.actual);
  assert.equal(x.meal.reward,x.meal.actual);
  assert.ok(Math.abs(x.meal.reward-y.meal.reward-y.meal.amount)<1e-10);
});

test('complete first-tick receipts include two grains, preserve physical income and never suppress the next tick',async t=>{
  const w=await world(t), b=w.living.get(3), mouth=b.massPoints.find(p=>p.nodeType===N.EATER);
  b.creatureEnergy=400;
  for (const p of w.state.particles.slice(0,2)) Object.assign(p.pos,{x:mouth.pos.x,y:mouth.pos.y});
  const file=await fixture(t,w);
  const opening=mealRoster(w);
  for (let i=0;i<30;i++) w.step();
  const result=await replayMealCohort({...file,window:10,ticks:30,expect:await digest(w),shear:true});
  assert.deepEqual(result.opening,opening);
  assert.deepEqual(new Uint8Array(await readFile(file.source)),file.bytes);
  const {original,positive,negative}=result.flows;
  assert.notEqual(positive.reference,negative.reference);
  for (const flow of Object.values(result.flows)) {
    const a=flow.ordinary, b=flow.withheld;
    assert.equal(a.end,flow.reference);
    assert.deepEqual(a.firstPaid,b.firstPaid);
    assert.equal(a.firstPaid.tick,25);
    assert.equal(a.rows.length,opening.length);
    assert.ok(b.totals.settled>0 && b.totals.settled<opening.length);
    assert.equal(a.cut,original.ordinary.cut);
    assert.equal(b.cut,original.withheld.cut);
    const first=a.rows.find(r=>r.id===3).first, trial=b.rows.find(r=>r.id===3);
    assert.equal(first.bites,2);
    assert.equal(first.grains,2);
    assert.equal(first.amount,trial.first.withheld);
    assert.equal(first.reserve,trial.first.reserve);
    assert.equal(first.actual,trial.first.actual);
    assert.ok(Math.abs(first.reward-trial.first.reward-first.amount)<1e-10);
    assert.ok(trial.comparison.paired>0);
    assert.equal(trial.comparison.unmatched,0);
    assert.ok(trial.comparison.first>first.tick);
    assert.ok(Math.abs(trial.loose-trial.first.amount-trial.later)<1e-10);
  }
});

test('unpaid cohorts stay enrolled and cannot pick a later reward outside the window',async t=>{
  const w=await world(t), file=await fixture(t,w);
  const trial=await replayMealCohort({...file,ticks:22,window:1});
  const {ordinary,withheld}=trial.flows.original;
  assert.equal(withheld.end,ordinary.end);
  assert.equal(withheld.totals.firstPaid,0);
  assert.equal(withheld.totals.later,0);
  assert.ok(withheld.totals.post.loose>0);
  assert.ok(withheld.rows.every(r=>!r.first && !r.comparison.changed));
  const b=w.living.get(3);
  b.rewardStrategy=RLRewardStrategy.REPRODUCTION_EVENT;
  assert.ok(!mealRoster(w).some(r=>r.id===3));
  await assert.rejects(replayMealCohort({...file,ticks:2,window:2}),/window/);
  await assert.rejects(replayMealCohort({...file,expectInitial:'wrong'}),/opening digest/);
});

test('a lost controller, reset or remap cannot spend the signal on an unrelated sample',async t=>{
  const w=await world(t), b=w.living.get(3);
  for (const reason of ['replaced','remapped','reset','skipped']) {
    const p=pending(b), meal={amount:3}, previous=p.nd.previousEnergyForReward;
    const release=armSettlement(b,p,meal,true);
    if (reason==='replaced') b.brain=null;
    if (reason==='remapped') p.nd.policyLayout={...p.layout};
    if (reason==='reset') p.nd.pendingState=null;
    release();
    assert.equal(meal.status,reason);
    assert.equal(p.nd.previousEnergyForReward,previous);
    assert.ok(!Object.hasOwn(p.brain,'_updateBrainTrainingBuffer'));
    b.brain=p.brain;
    p.nd.policyLayout=p.layout;
    p.nd.pendingState=p.state;
  }
});
