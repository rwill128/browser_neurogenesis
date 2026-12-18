import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import {
  createBasin,
  headlessScales,
  dimensions,
  populationLimit,
  dispersalLimit,
  MOTES_PER_AREA,
} from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

test('new worlds keep every map size and starting density while retiring both area-based limits', () => {
  for (const scale of headlessScales) {
    const { area, founders } = dimensions(scale);
    assert.equal(founders, 44 * area);
    assert.equal(populationLimit(area, 21), 144 * area);
    assert.equal(populationLimit(area, 22), 180 * area);
    assert.equal(dispersalLimit(area, 25), 576 * area);
    assert.equal(populationLimit(area, 26), 2 ** 32 - 1);
    assert.equal(dispersalLimit(area, 26), 2 ** 32 - 1);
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

test('a germination wave crosses the old ceiling without freezing other reproduction clocks', async (t) => {
  const w = await world(t, 26);
  const [parent] = w.population;
  const before = w.population.length;
  const formerLimit = populationLimit(1, 25);
  const size = formerLimit - before + 6;
  // Isolate admission from seed production. This wave is already ready to
  // settle. Actual seedlings enter the ordinary stabilization and ID pass.
  const wave = withRandomSource(mulberry32(177), () =>
    Array.from(
      { length: size },
      (_, i) => new SoftBody(-1, 30 + (i % 14) * 40, 30 + Math.floor(i / 14) * 36, parent, false),
    ),
  );
  for (const child of wave) {
    w.dispersal.inherit(child, parent);
    child.setSpatialGrid(w.state.spatialGrid);
  }
  const lifecycle = w.dispersal.step;
  w.dispersal.step = (_dt, slots) => {
    assert.ok(slots >= size);
    return wave;
  };
  parent.failedReproductionCooldown = 5;
  parent.creatureEnergy = parent.currentMaxEnergy;
  parent.canReproduce = true;
  parent.reproductionEnergyThreshold = 0;
  try {
    w.step();
  } finally {
    w.dispersal.step = lifecycle;
  }
  assert.equal(parent.failedReproductionCooldown, 4);
  assert.ok(w.population.length >= formerLimit + 6);
  assert.equal(w.living.size, w.population.length);
  for (let i = 0; i < size; i++) {
    assert.equal(wave[i].id, before + i);
    assert.equal(w.population[before + i], wave[i]);
  }
  assert.equal(w.admissions, undefined);
  const bytes = await new Response(saveStream(w)).blob();
  const restored = await loadStream(bytes.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.equal(restored.population.length, w.population.length);
  assert.equal(restored.living.get(parent.id).failedReproductionCooldown, 4);
  assert.equal(restored.rules, 26);
  assert.equal(restored.admissions, undefined);
  restored.step();
  assert.equal(restored.living.get(parent.id).failedReproductionCooldown, 3);
});

test('a full legacy pollen queue cannot silence later donors in a new world', async (t) => {
  for (const rules of [25, 26]) {
    const w = await world(t, rules);
    const last = w.population.at(-1);
    for (const b of w.population) {
      b.canReproduce = false;
      b.ticksSinceBirth = 0;
    }
    last.ticksSinceBirth = last.effectiveReproductionCooldown * 0.4;
    last.creatureEnergy = last.currentMaxEnergy;
    last.dispersalGenes.allocation = 1;
    const { motes, step } = w.dispersal;
    // No receptive tissue. Use a real released grain to populate the
    // transport array, leaving all swimmers and emitters where they were.
    for (let i = 0; i < 20 && !motes.length; i++) step(1, 0);
    assert.equal(motes.length, 1);
    while (motes.length < MOTES_PER_AREA) motes.push({ ...motes[0] });
    const energy = last.creatureEnergy;
    for (let i = 0; i < 4 && motes.length === MOTES_PER_AREA; i++) step(1, 0);
    if (rules === 25) {
      assert.equal(motes.length, MOTES_PER_AREA);
      assert.equal(last.creatureEnergy, energy);
      continue;
    }
    assert.equal(motes.length, MOTES_PER_AREA + 1);
    assert.equal(motes.at(-1).donor.record.id, last.id);
    assert.ok(last.creatureEnergy < energy);
    const data = await new Response(saveStream(w)).blob();
    const r = await loadStream(data.stream(), undefined, { gpu: false });
    t.after(() => r.dispose());
    assert.equal(r.dispersal.motes.length, motes.length);
    assert.equal(r.dispersal.motes.at(-1).donor.record.id, last.id);
  }
});
