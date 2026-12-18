// Full-world replay for the four-tick-old animal in REPEATED-FRAMES.md.
// The experiment changes one forward pass. It never edits a user's save.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld, checkpointWriter } from './run-world.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';
import { inspectMotion } from '../sim-server/public/observatory/motorView.mjs';
import { motorFlow } from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';

const source = process.argv[2];
if (process.argv.length !== 3 || !(source === '--from-seed' || source.endsWith('.ngz')))
  throw new Error('Usage: node scripts/replay-copied-swimmer.mjs --from-seed | TICK-3301.ngz');
const swimmer = 'locus/1855/8',
  eye = 'organ/locus/2359/10/6/1/Target ';
const reference = '2127523d650bade4c53d1adaa456d30be312fb9952a86b63df561ec7434e2515';

async function advance(w, end) {
  while (w.tick < end) {
    if (!w.fluid.solver) throw w.fluid.failure ?? new Error('Native WebGPU required.');
    w.step();
    await w.fluid.settled();
  }
}

async function collect(directory) {
  const w = await createBasin({
    rules: 88,
    seed: 1321,
    scale: 4,
    habitat: 'basin',
    gpu: await nativeFlowProvider(),
  });
  try {
    await advance(w, 3301);
    return (await checkpointWriter(directory, 0, 1)(w)).file;
  } finally {
    w.dispose();
  }
}

async function replay(path, mode) {
  const w = await readWorld(path, undefined, { gpu: await nativeFlowProvider() });
  try {
    assert.deepEqual([w.rules, w.seed, w.scale, w.habitat, w.tick], [88, 1321, 4, 'basin', 3301]);
    await advance(w, 3305);
    const body = w.living.get(4381);
    assert.equal(body.parentBodyId, 2996);
    assert.equal(body.absoluteAgeTicks, 3);
    const cell = body.massPoints.find((p) => p.policyOrigin === swimmer);
    assert.equal(cell.nodeType, 5);
    const brain = body.brain,
      forward = brain._propagateBrainOutputs;
    let control, noise, at;
    brain._propagateBrainOutputs = function (input) {
      const nd = this.brainNode.neuronData,
        s = nd.temporal,
        layout = nd.policyLayout;
      assert.equal(nd.learningUpdates, 0);
      assert.equal(nd.temporalUpdates, 0);
      assert(!s.products?.length);
      at = layout.outputs.indexOf(swimmer + '/5/SWIMMER/0');
      assert(at >= 0 && at % 2 === 0);
      const signals = Array.from(s.slots, (j) => layout.inputs[j]);
      const slots = ['R', 'G', 'B'].map((c) => signals.indexOf(eye + c));
      assert(slots.every((i) => i >= 0));
      const keys = [at / 2, at / 2 + 1].flatMap((k) => slots.map((i) => signals.length * k + i));
      const original = keys.map((i) => s.weights[i]);
      assert(keys.every((i) => s.received[i] !== 0 && s.weights[i] === s.received[i]));
      function restore() {
        keys.forEach((i, k) => (s.weights[i] = original[k]));
      }
      if (mode !== 'natural') for (const i of keys) s.weights[i] = 0;
      if (mode === 'sham') restore();
      try {
        forward.call(this, input);
      } finally {
        restore();
      }
      const rest = Array.from(nd.rawOutputs);
      rest[at] = rest[at + 2] = 0;
      control = createHash('sha256')
        .update(JSON.stringify([[...input], [...nd.hiddenState], [...s.senses], rest]))
        .digest('hex');
    };
    try {
      await advance(w, 3306);
    } finally {
      delete brain._propagateBrainOutputs;
    }
    assert(control);
    const samples = brain.brainNode.neuronData.currentFrameActionDetails.filter(
      (a) => a.outputIndex === at || a.outputIndex === at + 2,
    );
    assert.equal(samples.length, 2);
    noise = samples.map((a) => (a.sampledAction - a.mean) / a.stdDev);
    const { x, y } = motorFlow(cell),
      { vx, vy } = inspectMotion(body);
    const reading = { mode, effort: cell.currentExertionLevel, water: Math.hypot(x, y), vx, vy };
    await advance(w, 3308);
    if (mode !== 'muted') {
      const hash = createHash('sha256');
      for await (const chunk of checkpointBlocks(w)) hash.update(chunk);
      assert.equal(hash.digest('hex'), reference, 'Reference replay differs. Check the GPU and runtime.');
    }
    return { control, noise, reading };
  } finally {
    w.dispose();
  }
}

const directory = await mkdtemp(join(tmpdir(), 'copied-swimmer-'));
try {
  const path = source === '--from-seed' ? await collect(directory) : source;
  const trials = [];
  for (const mode of ['natural', 'muted', 'sham']) {
    global.gc?.();
    const trial = await replay(path, mode);
    trials.push(trial);
    assert.equal(trial.control, trials[0].control);
    assert(trial.noise.every((z, i) => Math.abs(z - trials[0].noise[i]) < 1e-12));
  }
  assert(Math.abs(trials[1].reading.effort - 0.1810337513414366) < 1e-12);
  console.table(trials.map((t) => t.reading));
} finally {
  await rm(directory, { recursive: true, force: true });
}
