import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { historyGroups, receiptCorrection } from '../../sim-server/public/observatory/historyCues.mjs';
import { pairedTrial, runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function start(t,tick=12) {
  const w=await createBasin({seed:7,scale:1,rules:139,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  while (w.tick<tick) w.step();
  return w;
}
const nerve=w=>w.living.get(4).brain.brainNode.neuronData;
const signal={cue:'fringe',asReceived:true};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' differs from '+b);
const save=w=>new Response(saveStream(w)).blob();

test('original response changes only completed means, preserves readings and mixed credit, and matches the single draw',async t=>{
  const w=await start(t), b=await start(t), plain=await start(t);
  const referenceArm=await runArm(w,4,1,'ordinary',undefined,true,signal);
  const alt=await runArm(b,4,1,'receipt',undefined,true,{...signal,referenceArm});
  plain.step();
  assert.equal(await digest(w),await digest(plain));
  const current=nerve(w), original=nerve(b), s=current.temporal;
  assert.ok(s.products?.length>0 && s.received===null);
  const correction=receiptCorrection(s,historyGroups(current).get('fringe'));
  assert.ok(correction.some(Boolean));
  assert.deepEqual(alt.frames[1].cue,referenceArm.frames[1].cue);
  assert.deepEqual([alt.first,alt.changed],[13,1]);
  assert.deepEqual(original.pendingState,current.pendingState);
  assert.deepEqual(original.hiddenState,current.hiddenState);
  assert.deepEqual(original.temporal,current.temporal);
  for (const [j,mean] of current.rawOutputs.entries())
    assert.equal(original.rawOutputs[j],j%2 ? mean : mean+correction[j/2]);
  const a=referenceArm.frames[1].stroke, other=alt.frames[1].stroke;
  assert.equal(a.key,other.key);
  near(a.initial,other.effort);
  near(a.angle-a.turn,other.angle);
  near(a.initial,a.muted);
  near(a.turn,a.mutedTurn);
  assert.ok(!Object.hasOwn(b.living.get(4),TRIAL));
});

test('nonzero received links make original, current and muted distinct on the same draw',async t=>{
  const w=await start(t), other=await start(t);
  for (const world of [w,other]) {
    const s=nerve(world).temporal;
    s.received=s.weights.map(x=>.5*x);
  }
  const referenceArm=await runArm(w,4,1,'ordinary',undefined,true,signal);
  const alt=await runArm(other,4,1,'receipt',undefined,true,{...signal,referenceArm});
  const a=referenceArm.frames[1].stroke, paired=alt.frames[1].stroke;
  assert.notEqual(a.initial,a.effort);
  assert.notEqual(a.initial,a.muted);
  near(a.initial,paired.effort);
  near(a.angle-a.turn,paired.angle);
  near(a.mutedTurn,2*a.turn);
});

test('original response keeps the first pending learning pass and later settlement book intact',async t=>{
  const w=await start(t,10), other=await start(t,10);
  const before=nerve(w).temporal.weights.slice();
  w.step();
  const reference=nerve(w);
  await runArm(other,4,1,'receipt',undefined,false,signal);
  const n=nerve(other);
  assert.notDeepEqual(reference.temporal.weights,before);
  assert.deepEqual(n.temporal,reference.temporal);
  const trace=n.temporal.trace.slice();
  other.step();
  assert.notDeepEqual(n.temporal.trace,trace);
  assert.ok(n.temporal.trace.every(Number.isFinite));
  assert.ok(!Object.hasOwn(other.living.get(4),TRIAL));
});

test('a complete paired experiment keeps the original world and follows only the opening disk',async t=>{
  const w=await start(t), before=await digest(w);
  const r=await pairedTrial(await save(w),{mode:'receipt',id:4,cue:'fringe',ticks:120,start:12},undefined,false);
  assert.equal(await digest(w),before);
  assert.equal(r.mode,'receipt');
  assert.equal(r.cue,'fringe');
  const [a,b]=r.arms;
  assert.deepEqual(a.pursuit?.target,b.pursuit?.target);
  assert.ok(b.changed>0 && a.frames.length===121);
  assert.equal(a.frames.at(-1).changed,0);
  assert.notEqual(a.frames.at(-1).path,b.frames.at(-1).path);
  for (const arm of r.arms) {
    assert.equal(arm.pursuit?.sight??null,null);
    const amount=arm.frames.flatMap(f=>f.mouths??[]).reduce((sum,m)=>m.tracked ? sum+m.amount : sum,0);
    assert.equal(amount,arm.pursuit?.amount??0);
  }
});

test('unknown original weights, conflicting modes and cancellation leave no hooks',async t=>{
  const w=await start(t), b=w.living.get(4), n=nerve(w);
  await assert.rejects(runArm(w,4,1,'history',undefined,true,signal),/history/);
  await assert.rejects(runArm(w,4,4,'receipt',()=>{throw new Error('cancelled');},true,signal),/cancelled/);
  delete n.temporal.received;
  await assert.rejects(runArm(w,4,1,'receipt',undefined,true,signal),/original/);
  assert.equal(w.tick,16);
  assert.ok(!Object.hasOwn(b,TRIAL));
  for (const key of ['observeFood','observeRecoil','observeLoad']) assert.ok(!(key in w.state.spatialGrid));
});
