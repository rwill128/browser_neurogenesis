// Restore the same complete world twice. In the second run one animal
// still allocates food as usual but cannot use its balance at the direct
// birth nutrient check. A third unobserved run verifies the observation.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { PROVISION_RULES } from '../sim-server/public/full-sim/js/classes/provisions.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

export async function followProvisions(w, { id, ticks, withhold = false }) {
  assert.equal(w.rules, PROVISION_RULES);
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks));
  const b = w.living.get(id);
  assert.ok(b, 'Select a living parent at the opening tick');
  const start = w.tick, gpu = !!w.fluid.solver;
  const children = [], atRisk = new Map();
  const sample = () => ({ tick: w.tick, energy: b.creatureEnergy, ...b.provisions,
    transferred: b.energyTransferredToOffspring ?? 0, denied: b.reproductionSuppressedByResources });
  const opening = sample();
  let last = opening, death = null, firstDenial = null;
  const gate = b._reproductionResourceScale;
  assert.ok(!Object.hasOwn(b, '_reproductionResourceScale'));
  if (withhold) Object.defineProperty(b, '_reproductionResourceScale', {
    configurable: true,
    value(center, supply) {
      const store = this.provisions, held = store.held;
      store.held = 0;
      try { return gate.call(this, center, supply); }
      finally { store.held = held; }
    },
  });
  try {
    let count = w.births;
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      if (!death) {
        if (!w.living.has(id)) death = w.tick;
        else last = sample();
        if (!firstDenial && b.reproductionSuppressedByResources > opening.denied) firstDenial = w.tick;
      }
      if (count !== w.births) {
        count = w.births;
        for (const child of w.population) {
          if (child.observation.tick !== w.tick || child.parentBodyId !== id || child.pollenParentId != null) continue;
          const entry = { tick: w.tick, id: child.id, receipt: child.provisions.fromParent, death: null };
          children.push(entry);
          atRisk.set(child.id, entry);
        }
      }
      for (const [child, entry] of atRisk) if (!w.living.has(child)) {
        entry.death = w.tick;
        atRisk.delete(child);
      }
    }
  } finally { if (withhold) delete b._reproductionResourceScale; }
  return { withhold, start, end: w.tick, opening, last, firstDenial, death, children, digest: await digest(w) };
}

export async function replayProvisions({ source, id, ticks, gpu = false }) {
  const runs = [];
  let initial, reference;
  for (const mode of ['ordinary', 'reference', 'withhold']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      const before = await digest(w);
      initial ??= before;
      assert.equal(initial, before);
      if (mode === 'reference') {
        for (let i = 0; i < ticks; i++) await advance(w, !!gpu);
        reference = await digest(w);
        assert.equal(runs[0].digest, reference, 'Observation changed the replay');
      } else runs.push(await followProvisions(w, { id, ticks, withhold: mode === 'withhold' }));
    } finally { w.dispose(); }
  }
  assert.deepEqual(runs[0].opening, runs[1].opening);
  return { id, initial, reference, runs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, ticks: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.ticks) {
    console.error('node scripts/replay-provisions.mjs --resume FILE.ngz --id ANIMAL --ticks STEPS [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else console.log(JSON.stringify(await replayProvisions({ source: v.resume, id: Number(v.id),
    ticks: Number(v.ticks), gpu: v['native-gpu'] ? await nativeFlowProvider() : false }), null, 2));
}
