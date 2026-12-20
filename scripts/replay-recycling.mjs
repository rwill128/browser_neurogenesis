// Replay a birth save four times. The only intervention is the expression
// of one animal's recycling trait. Its genes and its offspring stay intact.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { collectionRate, machineryCost, reclaimCapacity, RECYCLING_RULES } from '../sim-server/public/full-sim/js/classes/recycling.mjs';
import { RENEWAL_RULES } from '../sim-server/public/full-sim/js/classes/renewal.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { recyclingExposures } from './audit-recycling.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const modes = { organic: undefined, off: 0, full: 1 };
const near = (a, b, message) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)), message);

function subject(w, id, ticks, every) {
  assert.ok(w.rules >= RECYCLING_RULES, 'The save predates cellular recycling');
  assert.ok([ticks, every].every(x => Number.isSafeInteger(x) && x > 0) && Number.isSafeInteger(w.tick + ticks),
    'Use a positive tick count and interval');
  const b = w.living.get(id);
  assert.ok(Number.isSafeInteger(id) && b, 'Select a living animal');
  const gene = b.surfaceGenes?.recycling;
  assert.ok(Number.isFinite(gene) && gene >= 0 && gene <= 1, 'Missing or invalid recycling trait');
  assert.ok(b.observation.tick === w.tick && b.massPoints.every(p => (p.reclaim ?? 0) === 0),
    'Select a birth save before any material collects');
  return b;
}

function decision(b) {
  const nd = b.brain?.brainNode?.neuronData;
  if (!nd?.pendingState) return null;
  const hash = v => createHash('sha256').update(Float64Array.from(v)).digest('hex');
  return { inputs: hash(nd.pendingState), outputs: hash(nd.rawOutputs),
    choices: nd.currentFrameActionDetails.map(({ label, sampledAction }) => [label, sampledAction]) };
}

// A cell that disappears takes its own stock with it. New points must
// start empty even if they occupy an old point's slot in the array.
function ledger(b, trait, renewal) {
  const capacity = reclaimCapacity(trait);
  const stock = new Map(b.massPoints.map(p => [p, 0]));
  const material = { demand: 0, delivered: 0, unmet: 0, captured: 0, reused: 0, overflow: 0, shed: 0, died: 0, held: 0,
    shortageCells: 0, shortageUpdates: 0 };
  const short = new WeakSet();
  const basal = { raw: 0, charged: 0, machinery: 0, recovery: 0, chargedOnShortage: 0 };
  if (renewal) {
    material.renewalMaterial = 0;
    basal.renewalWork = 0;
  }
  const openingWork = b.energyCostFromRenewal ?? 0;
  const tissue = { initial: stock.size, added: 0, shed: 0, died: 0 };
  function track(p) {
    if (!stock.has(p)) {
      stock.set(p, 0);
      tissue.added++;
    }
  }
  function sample(point, before, after, dt, fraction, price, charged, raw, supplied, renewalMaterial, renewalWork) {
    track(point);
    assert.equal(before, stock.get(point), 'Cell stock changed outside metabolism');
    const fresh = dt * (1 - fraction), delivered = fresh * supplied, used = dt * fraction;
    const collected = collectionRate(trait) * (used + delivered);
    // Renewal consumes a measured amount of old stock after basal reuse
    // has been reserved. Its energy rate is already included in charged.
    const available = before - renewalMaterial;
    assert.ok(fraction >= 0 && fraction <= 1 && used <= available + 1e-12 && after >= 0 && after <= capacity &&
      renewalMaterial >= 0 && renewalWork >= 0 && renewalWork <= charged,
      'Invalid cellular material balance');
    const excess = Math.max(0, available - used + collected - capacity);
    near(after, available - used + collected - excess, 'Unexplained stock change');
    if (renewal) {
      material.renewalMaterial += renewalMaterial;
      basal.renewalWork += dt * renewalWork;
    }
    stock.set(point, after);
    material.demand += dt;
    material.delivered += delivered;
    material.unmet += fresh - delivered;
    if (supplied < 1 && fresh > 0) {
      if (!short.has(point)) { short.add(point); material.shortageCells++; }
      material.shortageUpdates++;
      basal.chargedOnShortage += dt * charged;
    }
    material.captured += collected;
    material.reused += used;
    material.overflow += excess;
    // Even an unsuccessful request pays the full energy price. Both
    // rates refer to this cell at this exposure. Comparing raw across
    // arms can include movement, growth, acclimation and unequal lifespans.
    basal.raw += dt * raw;
    basal.charged += dt * charged;
    const reference = dt * raw / price;
    basal.machinery += reference * machineryCost(trait);
    basal.recovery += reference * fraction * (price - 1);
  }
  function settle(alive) {
    material.held = 0;
    for (const p of b.massPoints) {
      track(p);
      assert.equal(stock.get(p), p.reclaim ?? 0, 'Wrong retained material');
    }
    for (const [p, amount] of stock) {
      const removed = !b.massPoints.includes(p);
      if (removed || !alive) {
        const reason = removed ? 'shed' : 'died';
        tissue[reason]++;
        material[reason] += amount;
        stock.delete(p);
      } else material.held += amount;
    }
    near(material.captured, material.held + material.reused + material.overflow + material.shed + material.died +
      (material.renewalMaterial ?? 0),
      'Unreconciled captured material');
    near(material.demand, material.reused + material.delivered + material.unmet, 'Unreconciled demand');
    near(basal.raw + basal.machinery + (basal.renewalWork ?? 0), basal.charged + basal.recovery,
      'Unreconciled basal charges');
    if (renewal) near(basal.renewalWork, (b.energyCostFromRenewal ?? 0) - openingWork, 'Unreconciled renewal work');
  }
  return { tissue, material, basal, sample, settle };
}

export async function followRecycling(w, { id, ticks, every = 60, mode = 'organic' }) {
  assert.ok(Object.hasOwn(modes, mode), 'Unknown expression control');
  const b = subject(w, id, ticks, every), grid = w.state.spatialGrid, start = w.tick;
  const gene = b.surfaceGenes.recycling, trait = modes[mode] ?? gene;
  const renewal = w.rules >= RENEWAL_RULES;
  const { material, tissue, basal, sample, settle } = ledger(b, trait, renewal);
  const bands = recyclingExposures(w);
  const first = { tick: start + 1, decision: null, cells: [] };
  const children = [], series = [];
  let depthSum = 0, supplySum = 0, pricingSum = 0, priceSum = 0, quotes = 0, samples = 0;
  function exposures() {
    const mean = v => samples ? v / samples : null;
    return { samples, meanDepth: mean(depthSum), meanNutrient: mean(supplySum),
      meanPricingNutrient: mean(pricingSum), meanPrice: mean(priceSum) };
  }
  let death = null, births = w.births;
  const receipts = () => ({
    loose: b.energyGainedFromEating - (b.observation.seedIntake ?? 0),
    seeds: b.observation.seedIntake ?? 0, prey: b.energyGainedFromPredation, light: b.energyGainedFromPhotosynthesis,
    growth: b.totalGrowthEnergySpent ?? 0, transferred: b.energyTransferredToOffspring ?? 0,
    baseIncludingShell: b.energyCostFromBaseNodes,
  });
  const opening = receipts();
  function totals() {
    const t = receipts();
    for (const k of Object.keys(t)) t[k] -= opening[k];
    return t;
  }
  const listeners = {
    expressRecycling(body, g) {
      if (body !== b) return;
      assert.equal(g, gene, 'Inherited trait changed');
      return modes[mode];
    },
    quoteMaintenance(body, p, depth, pricingNutrient, price) {
      if (body !== b) return;
      // The price input includes a multiplier and floor. Read the actual
      // concentration at this pose before movement and later settlement.
      const f = w.fluid;
      const tile = f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
      const nutrient = body.nutrientField[tile];
      if (w.tick === first.tick) {
        if (!quotes) first.decision = decision(b);
        first.cells.push({ x: p.pos.x, y: p.pos.y, radius: p.radius, type: p.nodeType, depth, nutrient, pricingNutrient, price });
      }
      depthSum += depth;
      supplySum += nutrient;
      pricingSum += pricingNutrient;
      priceSum += price;
      quotes++;
    },
    observeRecycling(body, point, expressed, before, after, dt, reused, price, charged, raw, supplied = 1, tile,
      renewalMaterial = 0, renewalWork = 0) {
      if (body !== b) return;
      assert.equal(expressed, trait, 'Wrong expressed recycling trait');
      bands.observe(point, trait, before, after, dt, reused, charged, raw, supplied, tile, renewalMaterial, renewalWork);
      sample(point, before, after, dt, reused, price, charged, raw, supplied, renewalMaterial, renewalWork);
      samples++;
    },
  };
  const keys = Object.keys(listeners);
  assert.ok(keys.every(k => !(k in grid)), 'Use a dedicated world without other pricing observers');
  for (const key of keys) Object.defineProperty(grid, key, { configurable: true, value: listeners[key] });
  try {
    while (w.tick < start + ticks) {
      await advance(w, !!w.fluid.solver);
      if (death === null) {
        if (!w.living.has(id)) death = w.tick;
        settle(death === null);
        assert.equal(quotes, samples, 'Missing recycling observations');
        assert.equal(b.surfaceGenes.recycling, gene);
      }
      if (births !== w.births) {
        births = w.births;
        // Both parents can still have a seed germinate after they die.
        for (const c of w.population)
          if (c.observation.tick === w.tick && (c.parentBodyId === id || c.pollenParentId === id))
            children.push({ tick: w.tick, id: c.id, mother: c.parentBodyId, donor: c.pollenParentId ?? null,
              gene: c.surfaceGenes.recycling });
      }
      const age = w.tick - start;
      if (age === 1 || age === ticks || death === w.tick || (death === null && age % every === 0))
        series.push({ tick: w.tick, reserve: death === null ? b.creatureEnergy : null, cells: death === null ? b.massPoints.length : 0,
          ...totals(), admissions: children.length, held: material.held, reused: material.reused,
          delivered: material.delivered, unmet: material.unmet, shortageUpdates: material.shortageUpdates,
          ...(renewal && { renewalMaterial: material.renewalMaterial }),
          ...exposures(), ...basal });
    }
  } finally {
    for (const key of keys) delete grid[key];
  }
  assert.ok(samples || death === first.tick, 'No cells observed');
  material.uncollected = material.reused + material.delivered - material.captured;
  material.externalDemand = material.demand - material.reused;
  near(material.delivered, material.uncollected + material.overflow + material.held + material.shed + material.died +
    (material.renewalMaterial ?? 0),
    'Unreconciled lifetime delivery');
  basal.saved = basal.raw - basal.charged;
  for (const c of children) c.aliveAtEnd = w.living.has(c.id);
  return { trait, first, ...exposures(), exposures: bands.exposures,
    material, tissue, basal, ...totals(), series, children, death, cause: death === null ? null : b.unstableReason ?? null,
    observedAge: (death ?? w.tick) - start, finalReserve: death === null ? b.creatureEnergy : null, end: await digest(w) };
}

export async function replayRecycling({ source, id, ticks, every = 60, gpu = false, expect }) {
  const result = { id, ticks, every, arms: {} };
  for (const mode of ['reference', ...Object.keys(modes)]) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      const b = subject(w, id, ticks, every);
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      const initial = await digest(w);
      if (mode === 'reference') {
        Object.assign(result, { initial, start: w.tick, until: w.tick + ticks, seed: w.seed, scale: w.scale, rules: w.rules,
          gene: b.surfaceGenes.recycling, initialReserve: b.creatureEnergy });
        while (w.tick < result.until) await advance(w, gpu);
        result.reference = await digest(w);
        if (expect) assert.equal(result.reference, expect, 'Unexpected reference digest');
        continue;
      }
      assert.equal(initial, result.initial, 'Different starting checkpoint');
      const arm = result.arms[mode] = await followRecycling(w, { id, ticks, every, mode });
      if (arm.trait === result.gene) assert.equal(arm.end, result.reference, 'Unaltered continuation diverged');
      assert.deepEqual(arm.first, result.arms.organic.first, 'Different opening pose, decision or exposure');
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'ticks', 'every', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.ticks) {
    console.error('node scripts/replay-recycling.mjs --resume BIRTH.ngz --id ANIMAL --ticks STEPS [--every 60] [--native-gpu] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayRecycling({ source: v.resume, id: Number(v.id), ticks: Number(v.ticks),
      every: v.every === undefined ? undefined : Number(v.every), expect: v.expect,
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
