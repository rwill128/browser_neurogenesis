import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import {
  createBasin,
  headlessScales,
  dimensions,
  populationLimit,
  MOTES_PER_AREA,
} from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

test('starting abundance, pollen budget and emergency capacity are independent at every playable scale', () => {
  for (const scale of headlessScales) {
    const { area, founders } = dimensions(scale);
    assert.equal(founders, 44 * area);
    assert.equal(populationLimit(area, 21), 144 * area);
    assert.equal(populationLimit(area, 22), 180 * area);
    assert.equal(MOTES_PER_AREA, 576);
  }
});

async function world(t, rules) {
  const w = await createBasin({ gpu: false, seed: 1321, scale: 1, rules });
  t.after(() => w.dispose());
  return w;
}

test('the same fertility roll ignores distant bodies but responds to local neighbors and nutrients', async (t) => {
  for (const rules of [22, 21, 22]) {
    const w = await world(t, rules);
    const b = w.population[0];
    const original = w.population.slice();
    // Hold the parent and its habitat fixed. Probe the real fertility draw
    // with zero requested siblings so no child or local debit is created.
    const pass = (population, neighbors, nutrient = 1) => {
      w.population.length = 0;
      w.population.push(...original);
      while (w.population.length < population) w.population.push(original[1]);
      b._countNearbyCreatures = () => neighbors;
      b._sampleReproductionResourcesAt = () => ({ nutrient, light: 1 });
      b._resolveDyeEffectScale = () => 1;
      b.canReproduce = true;
      b.creatureEnergy = b.currentMaxEnergy;
      b.failedReproductionCooldown = 0;
      const before = b.reproductionSuppressedByFertilityRoll + b.reproductionSuppressedByResources;
      withRandomSource(
        () => 0.6,
        () => b.reproduce({ maxOffspring: 0 }),
      );
      return before === b.reproductionSuppressedByFertilityRoll + b.reproductionSuppressedByResources;
    };
    assert.equal(pass(44, 1), true);
    assert.equal(pass(140, 1), rules === 22);
    assert.equal(pass(44, 7), false);
    assert.equal(pass(44, 1, 0.1), false);
    assert.equal(config.CREATURE_POPULATION_CEILING, populationLimit(1, rules));
  }
});

test('a single delayed tick can include several parents and seeds, and persists across a save and a view', async (t) => {
  const w = await world(t, 22);
  const max = config.CREATURE_POPULATION_CEILING;
  const [a, b, dry] = w.population;
  const original = w.dispersal.step;
  // Make the limit bind on this tick and isolate the readiness gates.
  for (const body of w.population) {
    body.updateSelf = () => {};
    body.canReproduce = body === a || body === b || body === dry;
    body.creatureEnergy = body.currentMaxEnergy;
    body.reproductionEnergyThreshold = body.currentMaxEnergy / 2;
  }
  w.state.nutrientField.fill(1);
  dry._sampleReproductionResourcesAt = () => ({ nutrient: 0, light: 1 });
  config.CREATURE_POPULATION_CEILING = w.population.length;
  w.dispersal.step = (_dt, slots, _centers, counters) => {
    assert.equal(slots, 0);
    counters.seedTicks += 3;
    return [];
  };
  try {
    w.step();
  } finally {
    config.CREATURE_POPULATION_CEILING = max;
    w.dispersal.step = original;
    delete dry._sampleReproductionResourcesAt;
    for (const body of w.population) delete body.updateSelf;
  }
  const expected = { limit: max, delayedTicks: 1, parentTicks: 2, seedTicks: 3 };
  assert.deepEqual(w.admissions, expected);
  const view = unpackView(packView(w).packet);
  assert.deepEqual(view.admissions, expected);
  assert.notEqual(view.admissions, w.admissions);
  const snapshot = await new Response(saveStream(w)).blob();
  const copy = await loadStream(snapshot.stream(), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.deepEqual(copy.admissions, expected);
  copy.step();
  assert.deepEqual(copy.admissions, expected);
});
