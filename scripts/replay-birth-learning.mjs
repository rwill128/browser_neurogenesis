// Replay one motor decision in the unmodified 4× Tidal Basin. There is
// no need to own or alter a save. The counterfactual lasts one evaluation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { nativeFlowProvider } from './native-flow.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';
import { inspectMotion } from '../sim-server/public/observatory/motorView.mjs';
import { motorFlow } from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';

async function trial(mode, old) {
  const rules = mode === 'legacy' ? 90 : 91;
  const w = await createBasin({
    seed: 1321,
    scale: 4,
    rules,
    habitat: 'basin',
    gpu: await nativeFlowProvider(),
  });
  try {
    async function until(tick) {
      while (w.tick < tick) {
        if (!w.fluid.solver) throw w.fluid.failure ?? new Error('Native WebGPU required.');
        w.step();
        await w.fluid.settled();
      }
    }
    await until(103);
    const body = w.living.get(770);
    assert.equal(body?.parentBodyId, 32);
    assert.equal(body.absoluteAgeTicks, 0);
    const jet = body.massPoints.find((p) => p.policyOrigin === 'locus/32/1');
    assert.ok(jet.jetData);
    const brain = body.brain;
    const nd = brain.brainNode.neuronData;
    const s = nd.temporal;
    const start = s.slots.length * (nd.outputVectorSize / 2);
    const birth = [...s.weights];
    const mixed = birth.slice(start).filter(Boolean).length;
    assert.equal(mixed, old ? 77 : 44);
    const missing = [];
    if (old) {
      assert.deepEqual(nd.policyLayout, old.layout);
      for (let i = 0; i < birth.length; i++)
        if (birth[i] !== old.birth[i]) {
          assert.ok(i >= start && old.birth[i] === 0 && birth[i] === s.received[i]);
          missing.push(i);
        }
      assert.equal(missing.length, 33);
    }
    await until(105);
    const forward = brain._propagateBrainOutputs;
    let control;
    brain._propagateBrainOutputs = function (input) {
      assert.equal(nd.learningUpdates, 0);
      assert.equal(nd.temporalUpdates, 0);
      assert.deepEqual([...s.weights], birth);
      const restore = () => {
        for (const i of missing) s.weights[i] = birth[i];
      };
      if (mode === 'muted' || mode === 'sham') for (const i of missing) s.weights[i] = 0;
      if (mode === 'sham') restore();
      try {
        forward.call(this, input);
      } finally {
        restore();
      }
      control = createHash('sha256')
        .update(JSON.stringify([[...input], [...nd.hiddenState], [...s.senses]]))
        .digest('hex');
    };
    try {
      await until(106);
    } finally {
      delete brain._propagateBrainOutputs;
    }
    assert.ok(control);
    const noise = nd.currentFrameActionDetails.map((r) => (r.sampledAction - r.mean) / r.stdDev);
    assert.ok(noise.length);
    const { x, y } = motorFlow(jet);
    const { vx, vy } = inspectMotion(body);
    const result = { mode, mixed, effort: jet.currentExertionLevel, impulse: Math.hypot(x, y), vx, vy };
    const hash = createHash('sha256');
    if (mode === 'natural' || mode === 'sham')
      for await (const chunk of checkpointBlocks(w)) hash.update(chunk);
    return { result, control, birth, noise, layout: nd.policyLayout, hash: hash.digest('hex') };
  } finally {
    w.dispose();
  }
}

const runs = [];
for (const mode of ['legacy', 'natural', 'muted', 'sham']) {
  global.gc?.();
  const r = await trial(mode, runs[0]);
  runs.push(r);
  assert.equal(r.control, runs[0].control);
  assert.equal(r.noise.length, runs[0].noise.length);
  assert.ok(r.noise.every((x, j) => Math.abs(x - runs[0].noise[j]) < 1e-12));
}
const [legacy, natural, muted, sham] = runs;
assert.equal(natural.hash, sham.hash);
for (const k of ['effort', 'impulse', 'vx', 'vy']) {
  assert.equal(muted.result[k], legacy.result[k]);
  assert.notEqual(natural.result[k], legacy.result[k]);
}
console.table(runs.map((r) => r.result));
