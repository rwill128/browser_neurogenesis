// Reprice metabolism in one living animal. Do not edit the water, membrane,
// sensory inputs, digestive flux, reproductive gates or anyone else's costs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { MEMBRANE_RULES, maintenancePrice } from '../sim-server/public/full-sim/js/classes/membrane.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';

const modes = ['organic', 'unitN', 'fitted'];
const sum = values => values.reduce((total, x) => total + x, 0);

function counters(b) {
  // Base includes shell deposition. ActuationUpkeep and ActuationEvents
  // subdivide the organ entries, so adding them again would double count.
  const costs = {};
  for (const name of ['Base', 'Neuron', 'Eye', 'Photosynthetic', 'Eater', 'Predator',
    'Swimmer', 'Jet', 'Grabbing', 'Emitter', 'Repulsor', 'Attractor'])
    costs[name] = b['energyCostFrom' + name + 'Nodes'];
  costs.MuscleTension = b.energyCostFromMuscleTension ?? 0;
  costs.MuscleWork = b.energyCostFromMuscleWork ?? 0;
  return {
    costs, light: b.energyGainedFromPhotosynthesis, eating: b.energyGainedFromEating,
    seeds: b.observation.seedIntake ?? 0, prey: b.energyGainedFromPredation,
    investment: b.autonomousInvestment ?? 0, growth: b.totalGrowthEnergySpent ?? 0,
    transferred: b.energyTransferredToOffspring ?? 0, shed: b.energyLostToShedding ?? 0,
  };
}

function decision(b) {
  // Called at the first cellular quote, after the controller was sampled
  // and before any metabolism was charged. Copy out of reusable buffers.
  const nd = b.brain?.brainNode?.neuronData;
  if (!nd?.pendingState) return null;
  const hash = a => createHash('sha256').update(Float64Array.from(a)).digest('hex');
  return {
    inputs: hash(nd.pendingState), outputs: hash(nd.rawOutputs),
    choices: nd.currentFrameActionDetails.map(({ label, sampledAction }) => [label, sampledAction]),
  };
}

function check(w, id, ticks) {
  assert.ok(w.rules >= MEMBRANE_RULES, 'The save predates membrane metabolism');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Use a positive tick count');
  assert.ok(Number.isSafeInteger(id) && id >= 0 && w.living.has(id), 'Select a living animal at the opening tick');
}

export async function followUpkeep(w, { id, ticks, mode = 'organic' }) {
  check(w, id, ticks);
  assert.ok(modes.includes(mode) || (mode === 'bed' && w.targetNutrients), 'Unknown upkeep control or missing terrain target');
  const b = w.living.get(id), start = w.tick, grid = w.state.spatialGrid;
  const opening = counters(b), born = b.observation.tick;
  const first = { tick: start + 1, decision: null, cells: [], prices: [] };
  const quotes = { samples: 0, changed: 0 };
  const children = [];
  let plankton = 0, detritus = 0, bites = 0, lostToBites = 0, death = null, births = w.births;

  function quote(body, point, depth, nutrient, organic) {
    if (body !== b) return;
    // The fitted comparison sets the pressure offset to zero at this
    // cell alone. Actual exposure still drives acclimation after the pass.
    // Hold the terrain's nutrient target at this cell's actual pose.
    // The charge alone ignores both transport and local depletion.
    let bed;
    if (mode === 'bed') {
      const f = w.fluid, i = f.IX(Math.floor(point.pos.x / f.scaleX), Math.floor(point.pos.y / f.scaleY));
      bed = Math.max(f.config.MIN_NUTRIENT_VALUE, w.targetNutrients[i] * f.config.globalNutrientMultiplier);
    }
    const price = mode === 'bed' ? maintenancePrice(b.surfaceGenes, b.tunedDepth, depth, bed, w.rules)
      : mode === 'unitN' ? maintenancePrice(b.surfaceGenes, b.tunedDepth, depth, 1, w.rules)
      : mode === 'fitted' ? maintenancePrice(b.surfaceGenes, depth, depth, nutrient, w.rules) : organic;
    if (w.tick === first.tick) {
      if (!first.cells.length) first.decision = decision(b);
      first.cells.push({ cell: b.massPoints.indexOf(point) + 1, type: point.nodeType, depth, nutrient, organic });
      first.prices.push(price);
    }
    quotes.samples++;
    if (price !== organic) quotes.changed++;
    if (mode !== 'organic') return price;
  }

  function summary() {
    const now = counters(b), costs = now.costs;
    for (const k of Object.keys(costs)) costs[k] -= opening.costs[k];
    const seeds = now.seeds - opening.seeds, eating = now.eating - opening.eating;
    assert.ok(Math.abs(eating - seeds - plankton - detritus) <= 1e-8 * Math.max(1, eating),
      'Unreconciled loose food or seed receipts');
    const growth = now.growth - opening.growth;
    return {
      gross: { plankton, detritus, seeds, prey: now.prey - opening.prey, light: now.light - opening.light },
      bites, costs, upkeep: sum(Object.values(costs)),
      // Other investment includes packing, pollen and reproductive overhead.
      // These are measured counters, not a full balance of injury, dye,
      // capacity clipping or the unpaid part of a terminal metabolic bill.
      growth, otherInvestment: now.investment - opening.investment - growth,
      transferred: now.transferred - opening.transferred, shed: now.shed - opening.shed,
      lostToBites, tunedDepth: b.tunedDepth, finalReserve: death === null ? b.creatureEnergy : null,
    };
  }

  // The body-local listener also works before the R111 visual observer.
  assert.ok(!('quoteMaintenance' in grid || 'observeExchange' in grid || 'onParticleBite' in b),
    'Use a dedicated replay world without other observers');
  Object.defineProperties(grid, {
    quoteMaintenance: { configurable: true, value: quote },
    observeExchange: { configurable: true, value(_attacker, prey, paid) { if (prey === b) lostToBites += paid; } },
  });
  try {
    Object.defineProperty(b, 'onParticleBite', { configurable: true, value(_mouth, p, amount) {
      if (p.detritusEnergy === undefined) plankton += amount;
      else detritus += amount;
      bites++;
    } });
    while (w.tick < start + ticks) {
      await advance(w, !!w.fluid.solver);
      if (death === null && !w.living.has(id)) death = w.tick;
      if (w.tick === first.tick) Object.assign(first, summary());
      if (births === w.births) continue;
      births = w.births;
      // Include both parents of admitted seedlings, even after death.
      for (const child of w.population) {
        if (child.observation.tick !== w.tick || (child.parentBodyId !== id && child.pollenParentId !== id)) continue;
        children.push({ id: child.id, tick: w.tick, mother: child.parentBodyId, donor: child.pollenParentId ?? null });
      }
    }
  } finally {
    delete b.onParticleBite;
    delete grid.quoteMaintenance;
    delete grid.observeExchange;
  }
  for (const child of children) child.aliveAtEnd = w.living.has(child.id);
  assert.ok(quotes.samples || death === first.tick, 'No cellular metabolism observed');
  return { first, quotes, ...summary(), death, cause: death === null ? null : b.unstableReason ?? null,
    observedAge: (death ?? w.tick) - born, children, end: await digest(w) };
}

export async function replayUpkeep({ source, id, ticks, gpu = false, expect, bed = false }) {
  const result = { id, ticks, arms: {} };
  for (const mode of bed ? ['reference', 'organic', 'bed'] : ['reference', ...modes]) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      check(w, id, ticks);
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      const initial = await digest(w);
      if (mode === 'reference') {
        const b = w.living.get(id);
        Object.assign(result, { initial, seed: w.seed, scale: w.scale, rules: w.rules,
          start: w.tick, until: w.tick + ticks, born: b.observation.tick,
          initialReserve: b.creatureEnergy, tunedDepth: b.tunedDepth });
        while (w.tick < result.until) await advance(w, gpu);
        result.reference = await digest(w);
        if (expect) assert.equal(result.reference, expect, 'Unexpected reference digest');
        continue;
      }
      assert.equal(initial, result.initial, 'Different starting checkpoint');
      const arm = result.arms[mode] = await followUpkeep(w, { id, ticks, mode });
      if (!arm.quotes.changed) assert.equal(arm.end, result.reference, 'Unaltered continuation diverged');
      const control = result.arms.organic.first;
      assert.deepEqual(arm.first.decision, control.decision, 'Different opening decisions');
      assert.deepEqual(arm.first.cells, control.cells, 'Different opening exposures');
      assert.equal(arm.first.tunedDepth, control.tunedDepth, 'Opening acclimation changed');
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, ticks: { type: 'string' }, expect: { type: 'string' },
    'native-gpu': { type: 'boolean' }, bed: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.ticks) {
    console.error('node scripts/replay-upkeep.mjs --resume FILE.ngz --id ANIMAL --ticks STEPS [--native-gpu] [--bed] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayUpkeep({ source: v.resume, id: Number(v.id), ticks: Number(v.ticks),
      expect: v.expect, bed:v.bed, gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
