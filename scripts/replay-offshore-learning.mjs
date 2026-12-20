// Start before a newborn's first action. Keep its first training batch in
// both branches. The rest of the ocean always runs with its own motor key.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { motionCharge } from '../sim-server/public/observatory/energyTrail.mjs';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { admission, trainBatch } from './replay-learning.mjs';
import { mealMotorKeys } from './meal-motor-keys.mjs';
import { issued } from './replay-bearing.mjs';

function meter(b) {
  return { eating: b.energyGainedFromEating, seeds: b.observation.seedIntake ?? 0,
    light: b.energyGainedFromPhotosynthesis, prey: b.energyGainedFromPredation,
    motion: motionCharge(b), transfer: b.energyTransferredToOffspring ?? 0,
    path: b.observation.path.length, choices: b.observation.experience.choices, updates: b.observation.experience.updates };
}

async function follow(w, b, until, gpu, key, rollback) {
  const grid = w.state.spatialGrid, prior = meter(b), initial = b.creatureEnergy;
  const keys = mealMotorKeys(w, { id: b.id, from: w.tick + 1, key });
  const train = Brain.prototype._trainRecurrentPolicy;
  const seen = new WeakSet(), frames = [];
  const row = { firstBatch: null, firstChanged: null, batches: 0, laterChanged: 0,
    decisions: 0, draws: 0, pushes: 0, particles: 0, bites: 0, plankton: 0, detritus: 0,
    death: null, children: [] };
  assert.ok(!('observeFood' in grid || 'observeRecoil' in grid));
  let frame;
  grid.observeFood = {
    sight() {},
    bite(body, point, grain, amount) {
      if (body !== b) return;
      row[grain.detritusEnergy === undefined ? 'plankton' : 'detritus'] += amount;
      if (!seen.has(grain)) { seen.add(grain); row.particles++; }
      row.bites++;
    },
    decision(brain) {
      if (brain.softBody !== b) return;
      const seed = keys.before(brain);
      row.decisions++;
      return () => {
        keys.after(brain);
        const { noise } = issued(brain, seed); // asserts every sampled action
        const nd = brain.brainNode.neuronData;
        row.draws += noise.length;
        for (let i = 0; i < noise.length; i++) {
          const a = nd.currentFrameActionDetails[i];
          frame.draws.push(nd.policyLayout.outputs[a.outputIndex], noise[i][1]);
          frame.commands.push(a.sampledAction);
        }
      };
    },
  };
  grid.observeRecoil = (body, point, x, y) => {
    if (body !== b) return;
    frame.push.push(point.policyOrigin, x, y);
    row.pushes++;
  };
  // Scope by body across any later controller replacements. Restore the
  // coefficient rows and update counts before actions and inheritance.
  Brain.prototype._trainRecurrentPolicy = function (nd) {
    if (this.softBody !== b) return train.call(this, nd);
    row.batches++;
    if (row.firstBatch === null) {
      row.firstBatch = w.tick;
      return train.call(this, nd);
    }
    if (trainBatch(nd, () => train.call(this, nd), rollback)) {
      row.firstChanged ??= w.tick;
      row.laterChanged++;
    }
  };
  try {
    while (w.tick < until) {
      const next = w.state.nextSoftBodyId;
      frame = { draws: [], commands: [], push: [] };
      await advance(w, gpu);
      if (row.death === null) {
        if (w.living.get(b.id) !== b) row.death = w.tick;
        const { x, y } = b.observation.path;
        frames.push({ ...frame, position: [x, y], reserve: b.creatureEnergy, loose: row.plankton + row.detritus });
      }
      if (next !== w.state.nextSoftBodyId) for (const child of w.population) if (child.id >= next) {
        const birth = admission(child, b.id, w.tick);
        if (birth) row.children.push(birth);
      }
    }
  } finally {
    keys.clear();
    delete grid.observeFood;
    delete grid.observeRecoil;
    Brain.prototype._trainRecurrentPolicy = train;
  }
  const delta = meter(b);
  for (const k of Object.keys(delta)) delta[k] -= prior[k];
  const loose = row.plankton + row.detritus;
  assert.ok(Math.abs(delta.eating - delta.seeds - loose) < 1e-6, 'Unaccounted loose food');
  return { frames, stats: { ...row, ...delta, loose, initial, reserve: row.death === null ? b.creatureEnergy : null } };
}

function compare(active, frozen, born) {
  for (const k of ['firstBatch', 'firstChanged']) assert.equal(active.stats[k], frozen.stats[k]);
  if (frozen.stats.firstChanged === null) assert.equal(active.stats.digest, frozen.stats.digest);
  const first = {};
  for (const k of ['draws', 'commands', 'push', 'position', 'reserve', 'loose']) {
    const n = Math.min(active.frames.length, frozen.frames.length);
    first[k] = null;
    for (let i = 0; i < n; i++) {
      if (JSON.stringify(active.frames[i][k]) === JSON.stringify(frozen.frames[i][k])) continue;
      const tick = born + i + 1;
      assert.ok(active.stats.firstChanged !== null && tick >= active.stats.firstChanged, 'Divergence before rollback');
      first[k] = tick;
      break;
    }
  }
  return first;
}

export async function replayOffshoreLearning({ source, id, ticks = 600, gpu = false, expect,
  keys = [0, 1, 2, 3, 4], progress = () => {} }) {
  assert.ok(Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(ticks) && ticks > 0, 'Invalid ID or ticks');
  assert.ok(keys.every(k => Number.isInteger(k) && k >= 0 && k <= 0xffffffff) &&
    new Set(keys).size === keys.length, 'Use distinct uint32 motor keys');
  const result = { id, ticks, pairs: [] };
  async function run(mode, key) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.ok(w.rules >= 130 && !!w.fluid.solver === !!gpu, 'Check rules and solver');
      const b = w.living.get(id), nd = b?.brain?.brainNode?.neuronData;
      assert.ok(b && b.observation.tick === w.tick && b.absoluteAgeTicks === 0 && !b.observation.experience.choices &&
        nd?.weightsHH && nd.outputVectorSize && !nd.learningUpdates, 'Expected a recurrent animal at birth');
      const initial = await digest(w), end = w.tick + ticks;
      assert.ok(Number.isSafeInteger(end));
      if (!result.initial) Object.assign(result, { seed: w.seed, rules: w.rules, born: w.tick, initial });
      else assert.equal(initial, result.initial, 'Different opening worlds');
      key ??= w.seed >>> 0;
      const arm = mode === 'reference' ? { stats: {} } : await follow(w, b, end, gpu, key, mode === 'frozen');
      while (w.tick < end) await advance(w, gpu);
      arm.stats.digest = await digest(w);
      progress(key, mode, arm.stats);
      return arm;
    } finally { w.dispose(); }
  }
  result.reference = expect ?? (await run('reference')).stats.digest;
  for (const key of [undefined, ...keys]) {
    if (key === (result.seed >>> 0)) continue;
    const active = await run('active', key);
    if (key === undefined) assert.equal(active.stats.digest, result.reference, 'Observed run diverged from reference');
    const frozen = await run('frozen', key);
    result.pairs.push({ key: key ?? (result.seed >>> 0), first: compare(active, frozen, result.born),
      active: active.stats, frozen: frozen.stats });
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: { resume: { type: 'string' }, id: { type: 'string' },
    ticks: { type: 'string' }, expect: { type: 'string' }, 'motor-key': { type: 'string', multiple: true },
    'native-gpu': { type: 'boolean' } } });
  if (!v.resume || !v.id) throw new Error('Use --resume BIRTH.ngz --id ID [--ticks 600] [--expect HASH] [--motor-key N ...] [--native-gpu]');
  console.log(JSON.stringify(await replayOffshoreLearning({
    source: v.resume, id: Number(v.id), ticks: Number(v.ticks ?? 600), expect: v.expect,
    gpu: v['native-gpu'] ? await nativeFlowProvider() : false, keys: v['motor-key']?.map(Number),
    progress: (key, mode, s) => console.error(v.id, key, mode, s.digest, s.particles, s.loose, s.reserve, s.death),
  }), null, 2));
}
