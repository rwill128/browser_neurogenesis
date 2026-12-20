// Hold one animal's membrane setting at the opening value. The animal
// still pays for plasticity. All cells still experience the moving bed.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { inspectMembrane, MEMBRANE_RULES } from '../sim-server/public/full-sim/js/classes/membrane.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

export async function followDepth(w, { id, ticks, every, hold = false, capture }) {
  assert.equal(w.rules, MEMBRANE_RULES);
  assert.ok([ticks, every, w.tick + ticks].every(n => Number.isSafeInteger(n) && n > 0));
  const b = w.living.get(id);
  assert.ok(b, 'Select an animal alive at the opening tick');
  const start = w.tick, gpu = !!w.fluid.solver, samples = [];
  const fixed = b.tunedDepth;
  const descriptor = Object.getOwnPropertyDescriptor(b, 'tunedDepth');
  const children = [];
  let death = null, births = w.births;
  function sample() {
    const m = inspectMembrane(b, w.rules, w.fluid, false);
    const pos = b.getAveragePosition();
    samples.push({ tick: w.tick, x: pos.x, y: pos.y, depth: m.depth, tuned: m.tuned, conductance: m.conductance,
      reserve: b.creatureEnergy, base: b.energyCostFromBaseNodes, light: b.energyGainedFromPhotosynthesis,
      food: b.energyGainedFromEating, prey: b.energyGainedFromPredation,
      provision: b.energyTransferredToOffspring ?? 0 });
  }
  sample();
  // Suppress only the write after metabolism, including before a mouth
  // processes loose food later that tick. Never edit germline or offspring.
  if (hold) Object.defineProperty(b, 'tunedDepth', { configurable: true, get: () => fixed, set() {} });
  try {
    if (capture) await capture(w);
    for (let i = 1; i <= ticks; i++) {
      await advance(w, gpu);
      if (!death && !w.living.has(id)) death = { tick: w.tick, reserve: b.creatureEnergy };
      if (births !== w.births) {
        for (const child of w.population) {
          if (child.observation.tick !== w.tick || (child.parentBodyId !== id && child.pollenParentId !== id)) continue;
          children.push({ tick: w.tick, id: child.id, direct: child.pollenParentId == null });
        }
        births = w.births;
      }
      if (i % every === 0 || i === ticks) {
        if (!death) sample();
        if (capture) await capture(w);
      }
    }
  } finally {
    if (hold) Object.defineProperty(b, 'tunedDepth', descriptor);
  }
  for (const child of children) child.aliveAtEnd = w.living.has(child.id);
  return { hold, start, end: w.tick, samples, death, children, digest: await digest(w) };
}

export async function replayPressure({ source, id, ticks, every = 60, gpu = false }) {
  const runs = [];
  let initial, reference;
  for (const mode of ['ordinary', 'reference', 'held']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      const before = await digest(w);
      initial ??= before;
      assert.equal(before, initial);
      if (mode === 'reference') {
        for (let i = 0; i < ticks; i++) await advance(w, gpu);
        reference = await digest(w);
        assert.equal(runs[0].digest, reference, 'Observation changed the replay');
      } else runs.push(await followDepth(w, { id, ticks, every, hold: mode === 'held' }));
    } finally { w.dispose(); }
  }
  assert.deepEqual(runs[0].samples[0], runs[1].samples[0]);
  return { id, initial, reference, runs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'ticks', 'every'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.ticks) {
    console.error('node scripts/replay-pressure.mjs --resume FILE.ngz --id ANIMAL --ticks STEPS [--every 60] [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayPressure({ source: v.resume, id: Number(v.id),
      ticks: Number(v.ticks), every: Number(v.every ?? 60), gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
