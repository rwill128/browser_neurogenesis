import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { pairedTrial, runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function clean(w, b) {
  assert.ok(!(TRIAL in b));
  assert.ok(!('observeFood' in w.state.spatialGrid));
  assert.ok(!('observeRecoil' in w.state.spatialGrid));
}

// The first neuron of this natural direct birth develops at age 582. Keep
// one trajectory through cancellation, a window with no neuron, and onset.
test('parental learning can change the first stroke before either copy trains', async t => {
  const w = await createBasin({ seed: 6113, habitat: 'basin', rules: 146, scale: 1, gpu: false });
  t.after(() => w.dispose());
  while (w.tick < 2664) w.step();
  const id = 137, b = w.living.get(id), saved = b.latePolicy;
  assert.equal(b.policyParentId, 6);
  assert.equal(b.brain.brainNode, null);
  const original = structuredClone(saved);
  assert.notDeepEqual(saved.live, saved.template.innate);

  await assert.rejects(runArm(w, id, 120, 'inheritance', () => {
    assert.notEqual(b.latePolicy, saved);
    assert.equal(b.latePolicy.template, saved.template);
    assert.deepEqual(b.latePolicy.live, saved.template.innate);
    assert.notEqual(b.latePolicy.live.buffer, saved.template.innate.buffer);
    throw new Error('cancelled');
  }), /cancelled/);
  assert.equal(w.tick, 2668);
  assert.equal(b.latePolicy, saved);
  assert.deepEqual(saved, original);
  clean(w, b);

  const waiting = await runArm(w, id, 120, 'inheritance', undefined, false);
  assert.equal(waiting.receipt, undefined);
  assert.deepEqual([waiting.donor, waiting.first, waiting.changed, waiting.death], [6, null, 0, null]);
  assert.ok(waiting.frames.every(f => !f.changed && !f.neural.cell && !f.neural.updates && !f.neural.thrust));
  assert.equal(b.latePolicy, saved);
  assert.deepEqual(saved, original);
  clean(w, b);

  const start = w.tick, before = await digest(w);
  const file = await new Response(saveStream(w)).blob();
  const { arms: [ordinary, baseline] } = await pairedTrial(file, {
    mode: 'inheritance', id, start, ticks: 120,
  }, undefined, false);
  assert.equal(await digest(w), before);
  assert.deepEqual([ordinary.mode, baseline.mode], ['ordinary', 'inheritance']);
  const onset = 2804 - start;
  assert.deepEqual(ordinary.frames.slice(0, onset), baseline.frames.slice(0, onset));
  assert.deepEqual([ordinary.first, ordinary.changed, baseline.first, baseline.changed], [null, 0, 2804, 1]);
  for (const arm of [ordinary, baseline]) {
    assert.equal(arm.donor, 6);
    const { tick, age, count, sameInnate } = arm.receipt;
    assert.deepEqual([tick, age, count, sameInnate], [2804, 582, 1615, true]);
    assert.equal(arm.frames[onset - 1].neural.cell, 0);
    assert.deepEqual(arm.frames[onset].neural, { cell: 9, updates: 0 });
    assert.equal(arm.frames[onset + 1].neural.updates, 0);
    assert.ok(arm.frames.at(-1).neural.updates > 0);
  }
  assert.ok(ordinary.receipt.shift > 0);
  assert.equal(baseline.receipt.shift, 0);
  assert.deepEqual(ordinary.frames[onset].pose, baseline.frames[onset].pose);
  const stroke = arm => arm.frames[onset + 1].neural.thrust[0];
  assert.deepEqual(stroke(ordinary).slice(0, 3), stroke(baseline).slice(0, 3));
  assert.notDeepEqual(stroke(ordinary).slice(3), stroke(baseline).slice(3));

  // The ordinary arm must reproduce the unsaved original exactly at onset.
  while (w.tick < 2804) w.step();
  const nd = b.brain.brainNode.neuronData;
  assert.equal(nd.inheritedLearning, ordinary.receipt.shift);
  assert.equal(b.latePolicy, undefined);
  await assert.rejects(runArm(w, id, 1, 'inheritance'), /waiting/);
  await assert.rejects(runArm(w, id, 1, 'ordinary', undefined, true, { onset: true }), /waiting/);
  assert.equal(w.tick, 2804);
  clean(w, b);
});
