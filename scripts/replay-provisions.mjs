// Restore the same complete world twice. In the second run one animal
// still allocates food as usual but cannot use its balance at the direct
// birth nutrient check. Alternatively change the inherited packing allele
// once at birth. A third unobserved run verifies the ordinary observations.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { PROVISION_RULES } from '../sim-server/public/full-sim/js/classes/provisions.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

export async function followProvisions(w, { id, ticks, withhold = false, packingDelta }) {
  assert.ok(w.rules >= PROVISION_RULES);
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks));
  const b = w.living.get(id);
  assert.ok(b, 'Select a living parent at the opening tick');
  const original = b.surfaceGenes.packing;
  if (packingDelta !== undefined) {
    assert.ok(!withhold && Number.isFinite(packingDelta) && original + packingDelta >= 0 &&
      original + packingDelta <= 1, 'Choose one intervention and keep the packing allele in [0,1]');
    assert.ok(b.observation.tick === w.tick && !b.provisions.held && !b.provisions.spent,
      'Use a birth save, before the animal has packed food or shed pollen');
    b.surfaceGenes.packing = original + packingDelta;
  }
  const depth = animal => {
    const p = animal.observation.path, f = w.fluid;
    return f.depthField[f.IX(Math.floor(p.x/f.scaleX), Math.floor(p.y/f.scaleY))];
  };
  const start = w.tick, gpu = !!w.fluid.solver;
  const children = [], atRisk = new Map();
  const sample = () => ({ tick: w.tick, energy: b.creatureEnergy, ...b.provisions,
    depth: depth(b), ready: b.canReproduce, threshold: b.reproductionEnergyThreshold,
    food: b.energyGainedFromEating, light: b.energyGainedFromPhotosynthesis,
    transferred: b.energyTransferredToOffspring ?? 0, denied: b.reproductionSuppressedByResources });
  const opening = sample();
  let last = opening, death = null, firstDenial = null, firstReady = null, firstBlocked = null;
  let left = opening.depth < .82 ? start : null;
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
        if (last.depth < .82) left ??= w.tick;
        if (last.ready) firstReady ??= last;
        if (!firstDenial && b.reproductionSuppressedByResources > opening.denied) {
          firstDenial = w.tick;
          firstBlocked = last;
        }
      }
      if (count !== w.births) {
        count = w.births;
        for (const child of w.population) {
          if (child.observation.tick !== w.tick || child.parentBodyId !== id || child.pollenParentId != null) continue;
          const entry = { tick: w.tick, id: child.id, depth: depth(child), packing: child.surfaceGenes.packing,
            receipt: child.provisions.fromParent, death: null };
          children.push(entry);
          atRisk.set(child.id, entry);
        }
      }
      for (const [child, entry] of atRisk) {
        const survivor = w.living.get(child);
        if (survivor) {
          if (depth(survivor) < .82) entry.left ??= w.tick;
        } else {
          entry.death = w.tick;
          atRisk.delete(child);
        }
      }
    }
  } finally { if (withhold) delete b._reproductionResourceScale; }
  return { withhold, original, packing: b.surfaceGenes.packing, firstReady, firstBlocked, left,
    start, end: w.tick, opening, last, firstDenial, death, children, digest: await digest(w) };
}

export async function replayProvisions({ source, id, ticks, packingDelta, gpu = false }) {
  const runs = [];
  let initial, reference;
  for (const mode of ['ordinary', 'reference', packingDelta === undefined ? 'withhold' : 'packing']) {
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
      } else runs.push(await followProvisions(w, { id, ticks, withhold: mode === 'withhold',
        packingDelta: mode === 'packing' ? packingDelta : undefined }));
    } finally { w.dispose(); }
  }
  assert.deepEqual(runs[0].opening, runs[1].opening);
  return { id, initial, reference, runs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, ticks: { type: 'string' },
    'native-gpu': { type: 'boolean' }, 'packing-delta': { type: 'string' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.ticks) {
    console.error('node scripts/replay-provisions.mjs --resume FILE.ngz --id ANIMAL --ticks STEPS [--packing-delta CHANGE_AT_BIRTH] [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else console.log(JSON.stringify(await replayProvisions({ source: v.resume, id: Number(v.id),
    ticks: Number(v.ticks), packingDelta: v['packing-delta'] === undefined ? undefined : Number(v['packing-delta']),
    gpu: v['native-gpu'] ? await nativeFlowProvider() : false }), null, 2));
}
