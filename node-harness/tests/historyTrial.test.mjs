import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { projectProducts } from '../../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import { settleTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { pairedTrial, runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const nerve = (w,id) => w.living.get(id).brain.brainNode.neuronData;
const save = w => new Response(saveStream(w)).blob();
async function world(t,seed=7,rules=139) {
  const w=await createBasin({seed,rules,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  while (w.tick<10) w.step();
  return w;
}
async function restore(t,file) {
  const w=await loadStream(file.stream(),undefined,{gpu:false});
  t.after(()=>w.dispose());
  return w;
}
function clean(w,id) {
  assert.ok(!(TRIAL in w.living.get(id)));
  assert.ok(!('observeFood' in w.state.spatialGrid));
  assert.ok(!('observeRecoil' in w.state.spatialGrid));
  assert.ok(!('observeLoad' in w.state.spatialGrid));
}

test('fringe omission preserves the pending batch, raw inputs, other receptors and other brains',async t=>{
  // The first decision after this save also trains on the preceding ten ticks.
  const ref=await world(t), file=await save(ref), muted=await restore(t,file);
  const n=nerve(muted,4), s=n.temporal, m=s.slots.length;
  const oldTrace=s.trace.slice();
  const mouth=muted.living.get(4).massPoints[3];
  const {x,y}=mouth.pos;
  ref.step();
  const ordinary=nerve(ref,4), base=ordinary.temporal;
  const r=await runArm(muted,4,1,'history',undefined,true,{cue:'fringe'});
  assert.deepEqual([r.first,r.changed,r.frames[0].cue],[11,1,null]);
  const expected=base.senses.slice(), withheld=[];
  for (const [j,slot] of base.slots.entries()) {
    if (!ordinary.policyLayout.inputs[slot].endsWith('/Mouth fringe')) continue;
    if (expected[2*m+j]) withheld.push(expected[2*m+j]);
    expected[2*m+j]=0;
  }
  assert.equal(withheld.length,2);
  assert.deepEqual(r.frames[1].cue,{peak:Math.min(...withheld),cell:4,x,y,signal:'Mouth fringe'});
  projectProducts(base.products,expected,m,expected,3*m);
  assert.notDeepEqual(expected.slice(3*m),base.senses.slice(3*m));
  assert.ok(expected.slice(3*m).some(Boolean));
  assert.deepEqual(s.senses,expected); // includes all running means and powers
  assert.deepEqual(n.pendingState,ordinary.pendingState);
  assert.deepEqual(n.hiddenState,ordinary.hiddenState);
  assert.deepEqual(n.expectation,ordinary.expectation);
  assert.deepEqual(s.weights,base.weights);
  assert.notDeepEqual(s.trace,oldTrace);
  assert.deepEqual(s.trace,base.trace);
  assert.notDeepEqual(n.currentFrameActionDetails.map(a=>a.mean),
    ordinary.currentFrameActionDetails.map(a=>a.mean));
  for (const id of [2,8,10]) {
    const peer=nerve(muted,id), other=nerve(ref,id);
    assert.deepEqual(peer.temporal.senses,other.temporal.senses);
    assert.deepEqual(peer.pendingState,other.pendingState);
    assert.deepEqual(peer.currentFrameActionDetails,other.currentFrameActionDetails);
  }
  clean(muted,4);

  // End the intervention. Pending scores must still use the omitted input and
  // recomputed products until the previous action has settled.
  const prior={...s,products:s.products,senses:expected,trace:s.trace.slice(),gradient:s.gradient.slice()};
  muted.step();
  const row=n.experienceBuffer.at(-1);
  settleTemporal(prior,row.actionDetails,row.reward-row.forecast,s.gene.creditDecay,n.policyLayout.outputs,
    row.reward-row.immediateForecast-.5*row.outlookCredit,true);
  assert.deepEqual(s.trace,prior.trace);
  assert.deepEqual(s.gradient,prior.gradient);
  assert.notDeepEqual(s.trace,base.trace);
});

test('all cue choices isolate their named columns in mixed sensory families',async t=>{
  // Seed 7 has a mouth and fang on the same controller. Seed 15 combines
  // chemical and water cues. Offset the past means to exercise quiet columns.
  for (const [seed,id,groups] of [
    [7,2,{fringe:/\/Mouth fringe$/,mouth:/\/1\/Uptake$/,fang:/\/0\/Uptake$/,
      touch:/\/Contact$/,pressure:/\/(Contact pressure|Pressure forward|Pressure lateral)$/}],
    [15,5,{trace:/\/(Food trace|Trace change)$/,exchange:/\/Membrane response$/,flow:/\/(Forward|Lateral) flow$/}],
  ]) {
    const ref=await world(t,seed), base=nerve(ref,id).temporal, m=base.slots.length;
    base.senses.fill(.37,0,m);
    const file=await save(ref);
    ref.step();
    for (const [cue,match] of Object.entries(groups)) {
      const w=await restore(t,file), n=nerve(w,id);
      const r=await runArm(w,id,1,'history',undefined,false,{cue});
      assert.equal(r.changed,1,cue);
      assert.equal(r.frames[1].pose,null);
      for (const [j,slot] of base.slots.entries()) {
        const name=n.policyLayout.inputs[slot], original=base.senses[2*m+j];
        assert.ok(original!==0,name);
        assert.equal(n.temporal.senses[2*m+j],match.test(name)?0:original,cue+' / '+name);
      }
      assert.deepEqual(n.pendingState,nerve(ref,id).pendingState);
    }
  }
});

test('saved history trials reproduce the ordinary run exactly and count nonzero ticks once',async t=>{
  const ref=await world(t), file=await save(ref), normal=await restore(t,file);
  const op={id:4,ticks:120,start:10,mode:'history',cue:'fringe'};
  const before=await digest(ref);
  const result=await pairedTrial(file,op,undefined,false);
  assert.equal(await digest(ref),before);
  const [a,b]=result.arms;
  assert.deepEqual([result.cue,a.cue,b.cue],['fringe','fringe','fringe']);
  assert.deepEqual([a.changed,a.first,b.first],[0,null,11]);
  assert.deepEqual(a.frames[1].cue,b.frames[1].cue);
  assert.ok(b.changed>1);
  assert.equal(b.changed,b.frames.filter(f=>f.cue?.peak).length);
  assert.notEqual(a.frames.at(-1).path,b.frames.at(-1).path);
  const observed=await runArm(normal,4,120,'ordinary',undefined,true,{cue:'fringe'});
  assert.deepEqual(observed,a);
  while (ref.tick<130) ref.step();
  assert.equal(await digest(normal),await digest(ref));
  clean(normal,4);
});

test('quiet older wiring remains eligible, missing and invalid choices leave no hooks',async t=>{
  const w=await world(t,7,137), file=await save(w), ref=await restore(t,file);
  for (const cue of [undefined,'unknown','toString','trace',['mouth']])
    await assert.rejects(runArm(w,2,1,'history',undefined,false,{cue}),/history/);
  await assert.rejects(pairedTrial(file,{id:2,ticks:120,start:10,mode:'history'},undefined,false),/history/);
  assert.equal(w.tick,10);
  clean(w,2);
  const q=await runArm(w,2,4,'history',undefined,false,{cue:'fringe'});
  assert.deepEqual([q.changed,q.first,q.frames[1].cue],[0,null,{peak:0}]);
  while (ref.tick<14) ref.step();
  assert.equal(await digest(w),await digest(ref));
  await assert.rejects(runArm(w,2,4,'history',()=>{throw new Error('cancelled')},true,{cue:'fringe'}),/cancelled/);
  clean(w,2);
});

test('a loose meal names the mouth that fed even when comparing sensory history',async t=>{
  const w=await world(t), b=w.living.get(4), initial=b.massPoints.slice();
  const arm=await runArm(w,4,202,'ordinary',undefined,true,{cue:'mouth'});
  const f=arm.frames.at(-1);
  assert.equal(w.tick,212);
  assert.equal(f.mouths.length,1);
  const [m]=f.mouths;
  assert.equal(m.cell,13);
  assert.equal(m.opening,undefined);
  assert.equal(initial[12],b.massPoints[m.cell-1]);
  assert.equal(f.strike,undefined);
  assert.ok(m.amount>60 && m.amount===f.paid[2]);
  assert.ok(!arm.frames.at(-2).mouths);
  clean(w,4);
});

test('fang replays preserve existing observers and clean up on cancellation',async t=>{
  const w=await world(t), grid=w.state.spatialGrid, observer=()=>{};
  grid.observeLoad=observer;
  await assert.rejects(runArm(w,2,1,'history',undefined,true,{cue:'fang'}),/separate/);
  assert.equal(grid.observeLoad,observer);
  delete grid.observeLoad;
  await assert.rejects(runArm(w,2,4,'history',()=>{
    assert.equal(typeof grid.observeLoad,'function');
    throw new Error('cancelled');
  },true,{cue:'fang'}),/cancelled/);
  clean(w,2);
});
