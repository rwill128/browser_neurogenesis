// Re-run three individual decisions from the same unedited 8× world.
// See docs/A-LEARNED-BITE.md for the reference device and interpretation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpointWriter, readWorld } from './run-world.mjs';
import { nativeFlowProvider, openNativeWorld } from './native-flow.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';

const source = process.argv[2];
if (process.argv.length !== 3 || !(source === '--from-seed' || source.endsWith('.ngz'))) {
  throw new Error('Usage: node scripts/replay-learned-bite.mjs --from-seed | TICK-4800.ngz');
}
const id = 22215,
  motor = 'locus/1896/4/0/PREDATOR/0',
  cue = 'organ/locus/1896/3/6/1/Local G';
const endpoint = '99dbc5f84e9c6f9ed754cb185826b0bd665488146cb00048a8884e17c179a227';
const trials = [
  { tick: 5115, prey: 25150, natural: 1.6085845579941918, received: 0 },
  { tick: 5142, prey: 25150, natural: 0, received: 1.83966 },
  { tick: 5400, prey: 25540, natural: 1.78991, received: 0 },
];
async function digest(world) {
  const hash = createHash('sha256');
  for await (const block of checkpointBlocks(world)) hash.update(block);
  return hash.digest('hex');
}
function wiring(nd) {
  const s = nd.temporal,
    row = nd.policyLayout.outputs.indexOf(motor);
  const channels = Array.from(s.slots, (k) => nd.policyLayout.inputs[k]);
  assert.equal(row, 16);
  assert.equal(channels.length, 40);
  assert(!s.products?.length);
  const j = channels.indexOf(cue);
  assert.equal(j, 16);
  const n = channels.length,
    offset = n * (row / 2);
  return { s, row, n, j, offset, channels, weights: s.weights.slice(offset, offset + n) };
}

// A full world is restored for each treatment. No variant contributes
// state to another decision, including the one just 27 ticks later.
async function collect(directory) {
  const seeded = source === '--from-seed';
  const w = seeded
    ? await createBasin({
        rules: 48,
        seed: 7319,
        scale: 8,
        habitat: 'basin',
        gpu: await nativeFlowProvider(),
      })
    : await openNativeWorld({ resume: source }, readWorld);
  try {
    assert.deepEqual(
      [w.rules, w.seed, w.scale, w.habitat, w.tick],
      [48, 7319, 8, 'basin', seeded ? 0 : 4800],
    );
    const save = checkpointWriter(directory, 0, 1);
    async function advance(to) {
      while (w.tick < to) {
        if (seeded) {
          if (!w.fluid.solver) throw w.fluid.failure ?? new Error('Native WebGPU required.');
          w.step();
          await w.fluid.settled();
        } else await w.step();
        if (w.tick % 100 === 0) console.error('Replayed tick', w.tick);
      }
    }
    await advance(4800);
    const body = w.living.get(id);
    assert.equal(body.energyGainedFromPredation, 0);
    const nd = body.brain.brainNode.neuronData;
    assert.equal(nd.temporalUpdates, 51);
    const { channels, weights } = wiring(nd);
    for (const trial of trials) {
      await advance(trial.tick - 1);
      trial.file = (await save(w)).file;
    }
    await advance(5400);
    assert.equal(
      await digest(w),
      endpoint,
      'World differs from the reference replay. Check the GPU and runtime.',
    );
    return { channels, weights };
  } finally {
    w.dispose();
  }
}

// Contact uses positions frozen in the grid. The prey may have moved
// already, so its rendered position is unsuitable for this measurement.
function closest(grid, prey, origin) {
  let best = Infinity;
  for (let i = 0; i < grid.length; i++)
    for (let j = 0; j < grid.pointCounts[i]; j++) {
      const item = grid[i][j];
      if (item.bodyRef !== prey || item.pointRef.detached || item.pointRef.isFixed) continue;
      const q = grid.contactBounds ? item : item.pointRef.pos;
      best = Math.min(best, Math.hypot(origin.x - q.x, origin.y - q.y));
    }
  assert(Number.isFinite(best));
  return best;
}
async function fork(trial, mode, early) {
  const w = await openNativeWorld({ resume: trial.file }, readWorld);
  try {
    const body = w.living.get(id),
      prey = w.living.get(trial.prey),
      brain = body.brain;
    const out = { tick: trial.tick, prey: prey.id, mode, start: body.creatureEnergy };
    const forward = brain._propagateBrainOutputs,
      finish = body._finalizeUpdateAndCheckStability;
    brain._propagateBrainOutputs = function (input) {
      assert.equal(out.mean, undefined);
      const nd = this.brainNode.neuronData;
      const { s, row, n, j, offset, channels, weights } = wiring(nd);
      assert.deepEqual(channels, early.channels);
      assert(s.received.slice(offset, offset + n).every((x) => x === 0));
      if (mode === 'early') s.weights.set(early.weights, offset);
      if (mode === 'received' || mode === 'sham')
        s.weights.set(s.received.subarray(offset, offset + n), offset);
      if (mode === 'sham') s.weights.set(weights, offset);
      if (mode === 'single') s.weights[offset + j] = s.received[offset + j];
      // Alter only this forward pass. Restore the trained weights even
      // before motor application, contact, and the next learning update.
      try {
        forward.call(this, input);
      } finally {
        s.weights.set(weights, offset);
      }
      out.mean = nd.rawOutputs[row];
      out.shift = weights[j] * s.senses[2 * n + j];
      out.noise = motorNoise(w.seed, id, body.absoluteAgeTicks, motorKeys(nd.policyLayout.outputs)[row / 2]);
      const rest = Array.from(nd.rawOutputs);
      rest.splice(row, 1);
      out.control = createHash('sha256')
        .update(JSON.stringify([Array.from(input), Array.from(nd.hiddenState), Array.from(s.senses), rest]))
        .digest('hex');
    };
    body._finalizeUpdateAndCheckStability = function (...args) {
      const nd = brain.brainNode.neuronData;
      const action = nd.currentFrameActionDetails.find(
        (a) => a.outputIndex === nd.policyLayout.outputs.indexOf(motor),
      );
      assert.equal(action.mean, out.mean);
      assert.equal(action.sampledAction, action.mean + out.noise * action.stdDev);
      const p = this.massPoints[4];
      out.distance = closest(this.spatialGrid, prey, p.pos);
      out.reach = this._computePredatorRadius(p);
      const prior = prey.creatureEnergy,
        gross = this.energyGainedFromPredation;
      const result = finish.apply(this, args);
      out.gain = this.energyGainedFromPredation - gross;
      assert(Math.abs(out.gain - (prior - prey.creatureEnergy)) < 1e-9);
      assert.deepEqual([...this.preyPredatedThisTick], out.gain > 0 ? ['4:' + prey.id] : []);
      assert.equal(out.gain > 0, out.reach > out.distance);
      return result;
    };
    try {
      await w.step();
    } finally {
      delete brain._propagateBrainOutputs;
      delete body._finalizeUpdateAndCheckStability;
    }
    assert.equal(w.tick, trial.tick);
    assert(Number.isFinite(out.gain));
    out.net = body.creatureEnergy - out.start;
    if (trial.tick === 5400 && (mode === 'natural' || mode === 'sham'))
      assert.equal(await digest(w), endpoint);
    return out;
  } finally {
    w.dispose();
  }
}

const directory = await mkdtemp(join(tmpdir(), 'learned-bite-'));
try {
  const early = await collect(directory);
  global.gc?.();
  for (const trial of trials) {
    const modes = ['natural', 'received', 'early'];
    if (trial.tick === 5400) modes.push('single', 'sham');
    let reference;
    for (const mode of modes) {
      const out = await fork(trial, mode, early);
      reference ??= out;
      for (const field of ['start', 'distance', 'control', 'noise', 'shift'])
        assert.equal(out[field], reference[field]);
      if (mode === 'single') assert(Math.abs(reference.mean - out.mean - out.shift) < 1e-12);
      const expected = mode === 'natural' || mode === 'sham' ? trial.natural : trial.received;
      assert.equal(out.gain > 0, expected > 0);
      if (mode !== 'early') assert(Math.abs(out.gain - expected) < 0.00001);
      console.log(JSON.stringify(out));
      global.gc?.();
    }
  }
  console.error('Verified natural replay, 11 forks and final sham control.', endpoint);
} finally {
  await rm(directory, { recursive: true, force: true });
}
