import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createRegions } from '../../sim-server/public/observatory/regions.mjs';

function fixture(seed = 1321) {
  // A uniform fine field makes it possible to isolate the broad geography.
  const size = 192, width = 4800, height = 3520;
  const settings = { ...config, WORLD_WIDTH: width, WORLD_HEIGHT: height };
  const state = {
    fluidField: { size, scaleX: width / size, scaleY: height / size },
    lightField: new Float32Array(size ** 2).fill(0.5),
    nutrientField: new Float32Array(size ** 2).fill(1.05),
    viscosityField: new Float32Array(size ** 2).fill(5),
  };
  const regions = createRegions({ state, config: settings, rng: mulberry32(seed) });
  return { regions, state, settings };
}

function occupant(area, root, cellMix, energy, parentBodyId = null) {
  return {
    x: area.x, y: area.y, massPoints: [{}], lineageRootId: root, creatureEnergy: energy,
    parentBodyId, observation: { cellMix },
    getAveragePosition() { return { x: this.x, y: this.y }; },
  };
}

test('seeded geography has persistent gradients, shelter and permeable nutrient-poor stretches', () => {
  const { state, regions } = fixture();
  const copy = fixture(), other = fixture(77);
  assert.deepEqual(state.depthField, copy.state.depthField);
  assert.deepEqual(regions.currents, copy.regions.currents);
  assert.notDeepEqual(state.depthField, other.state.depthField);
  assert.notDeepEqual(regions.currents, other.regions.currents);
  assert.equal(regions.areas.reduce((count, a) => count + a.sites, 0), state.lightField.length);
  assert.equal(regions.currents.length, 384);
  assert.ok(regions.currents.every(c => c.gx >= 1 && c.gx < 191 && c.gy >= 1 && c.gy < 191 &&
    Number.isFinite(c.phase + c.strength + c.rate) && c.strength > 0));
  assert.ok(regions.currents.some(c => c.strength < 0.7));
  assert.ok(regions.currents.some(c => c.strength > 1.45));
  assert.ok(regions.areas.every(a => regions.regionAt(a.x, a.y) === a && a.sites > 0));
  const spread = key => Math.max(...regions.areas.map(a => a[key])) - Math.min(...regions.areas.map(a => a[key]));
  assert.ok(spread('light') > 0.25 && spread('nutrients') > 0.2 && spread('viscosity') > 1);
  const difficult = state.nutrientField.filter(v => v < 0.58).length;
  assert.ok(difficult > 0 && difficult < state.nutrientField.length / 3);
  assert.ok(state.lightField.every(v => v > 0 && v <= 1));
  assert.ok(state.nutrientField.every(v => v >= config.MIN_NUTRIENT_VALUE && v <= config.MAX_NUTRIENT_VALUE));
});

test('regional census counts admissions once, actual movement, ending energy and inherited diversity', () => {
  const { regions: r } = fixture();
  const [a, b] = r.areas;
  const founder = occupant(a, 0, 'mouth', 30);
  const direct = occupant(a, 0, 'mouth', 20, 0);
  const seedling = occupant(a, 2, 'leaf', 10, 1);
  seedling.pollenParentId = 0;
  const population = [founder, direct, seedling];
  population.forEach(r.register);
  population.forEach(r.register);
  r.sample(population);
  assert.equal(a.births, 2);
  assert.equal(a.seedBirths, 1);
  assert.equal(a.energy, 60);
  assert.equal(a.roots, 2);
  assert.equal(a.effectiveRoots, 9 / 5);
  assert.equal(a.mixes, 2);
  assert.equal(a.arrivals.bodies, 0);
  direct.x = b.x;
  direct.y = b.y;
  r.track(direct);
  r.track(direct);
  assert.equal(a.departures.bodies, 1);
  assert.equal(b.arrivals.bodies, 1);
  assert.equal(a.population, 2);
  assert.equal(b.population, 1);
  assert.equal(b.births, 0);
  direct.massPoints.length = 0;
  direct.observation.lastPosition = { x: b.x, y: b.y };
  r.remove(direct);
  r.sample([founder, seedling]);
  assert.equal(b.deaths, 1);
  assert.equal(b.population, 0);
  assert.equal(b.energy, 0);
  assert.equal(b.effectiveRoots, 0);
  assert.equal(a.energy, 40);
});

test('restore preserves moving membership and counts without retuning a depleted habitat', () => {
  const { regions: r, state, settings } = fixture();
  const [a, b] = r.areas;
  const m = [{ kind: 'seed', x: a.x, y: a.y }, { kind: 'pollen', x: a.x, y: a.y }];
  const body = occupant(a, 0, 'mixed', 24);
  r.register(body);
  r.trackMotes(m);
  for (const p of m) { p.x = b.x; p.y = b.y; }
  r.trackMotes(m);
  assert.deepEqual(a.departures, { bodies: 0, pollen: 1, seeds: 1 });
  assert.deepEqual(b.arrivals, a.departures);
  const snapshot = JSON.parse(JSON.stringify(r.snapshot()));
  const moved = structuredClone(m);
  state.nutrientField[17] = 0.275;
  state.lightField[19] = 0.005;
  const expected = structuredClone(state);
  const restored = createRegions({ state, config: settings, snapshot });
  assert.deepEqual(state, expected);
  assert.deepEqual(restored.currents, r.currents);
  assert.deepEqual(restored.areas, r.areas);
  restored.register(body);
  restored.trackMotes(moved);
  assert.deepEqual(restored.areas, r.areas, 'no false crossings on first restored sample');
  moved[1].x = a.x; moved[1].y = a.y;
  restored.trackMotes(moved);
  assert.equal(restored.areas[b.id].departures.pollen, 1);
  assert.equal(restored.areas[a.id].arrivals.pollen, 1);
  assert.equal(snapshot.areas[b.id].departures.pollen, 0);
});

test('historical geography keeps its outer cells and both sides of regional boundaries', () => {
  // Archive replay recreates these maps from geography seed and dimensions.
  // Freeze fine cells of the original 192 × 192 uniform-field fixture.
  const { state, regions } = fixture(1321);
  const samples = [0, 2255, 26359, 36863].map(i => [
    regions.labels[i], state.depthField[i], state.lightField[i], state.nutrientField[i], state.viscosityField[i],
  ]);
  assert.deepEqual(samples, [
    [10, 0.6184066534042358, 0.42343398928642273, 1.149634599685669, 5.5757737159729],
    [8, 0.5204503536224365, 0.5115946531295776, 0.4427516460418701, 1.8294880390167236],
    [6, 0.9075238704681396, 0.16322852671146393, 0.48172813653945923, 1.6547222137451172],
    [1, 0.8007901906967163, 0.25928884744644165, 1.0958040952682495, 8.186671257019043],
  ]);
});
