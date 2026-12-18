import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { initializeEnvironmentMaps } from '../../sim-server/public/full-sim/js/engine/initWorld.mjs';
import { createPerlinNoise } from '../../sim-server/public/full-sim/js/engine/environmentFields.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { wrap, wrapDelta } from '../../sim-server/public/full-sim/js/engine/topology.mjs';
import { createShelves, planktonSource } from '../../sim-server/public/observatory/archipelago.mjs';
import { createRegions, regionIndex } from '../../sim-server/public/observatory/regions.mjs';
import { referenceBanks } from '../../sim-server/public/observatory/referenceBanks.mjs';
import { drawNutrients, nutrientFootprint } from '../../sim-server/public/observatory/nutrients.mjs';
import { passageSurvey } from '../../sim-server/public/observatory/passages.mjs';

const water = (size = 384) => ({
  size, scaleX: 600 / 96, scaleY: 440 / 96, periodic: true,
  IX(x, y) { return wrap(y, size) * size + wrap(x, size); },
});

test('each octave joins with matching values and slopes, even when the period is fractional', () => {
  const rng = mulberry32(712);
  const noise = createPerlinNoise(rng);
  const before = rng.getState();
  for (const [w, h, f] of [[2400, 1760, 1 / 640], [384, 384, 0.05], [1536, 1536, 0.24]]) {
    const sample = noise.periodic(w, h, f, 1.56, 34.81);
    const e = 0.0001;
    for (const [axis, extent] of [[(d) => sample(d, 120), w], [(d) => sample(-7, d), h]]) {
      for (const q of [0, -87.25, 193.6])
        assert.ok(Math.abs(axis(q) - axis(q + extent)) < 1e-10);
      const slope = (d) => (axis(d + e) - axis(d - e)) / (2 * e);
      assert.ok(Math.abs(slope(0) - slope(extent)) < 1e-7);
    }
  }
  assert.equal(rng.getState(), before, 'geography must not spend any extra population draws');
});

test('candidate pruning keeps the nearest two sites and every contributor across any seam', () => {
  const torus = { width: 7200, height: 5280 }, rng = mulberry32(325);
  const sites = Array.from({ length: 96 }, () => ({ x: rng() * torus.width, y: rng() * torus.height }));
  const limit = (1.26 * 815) ** 2;
  const nearby = regionIndex(sites, limit, torus);
  for (let i = 0; i < 160; i++) {
    const x = (i % 2 ? torus.width : 0) + (rng() - 0.5) * 512;
    const y = (i % 4 < 2 ? torus.height : 0) + (rng() - 0.5) * 512;
    const distance = (s) => wrapDelta(x - s.x, torus.width) ** 2 + wrapDelta(y - s.y, torus.height) ** 2;
    const second = sites.map(distance).sort((a, b) => a - b)[1];
    const needed = (s) => distance(s) <= Math.max(second, limit);
    const candidates = nearby(x, y);
    assert.deepEqual(candidates.filter(needed), sites.filter(needed));
    assert.ok(candidates.length < sites.length);
  }
});

test('a corner ridge uses the short segment and a single geological clock', () => {
  const sites = [[300, 300], [1500, 900]].map(([x, y], id) => ({ x, y, id, vx: 1, vy: 0, depth: 0 }));
  const motions = [], shared = {};
  const geology = {
    ridge() { motions.push(shared); return shared; },
    record(_, depth, bank, scale, offset, parts) {
      if (parts) assert.deepEqual(parts, [[shared, 1]]);
    },
  };
  const shelves = createShelves(sites, () => () => 0, () => 0.6, true, geology, { width: 1800, height: 1200 });
  assert.equal(motions.length, 1);
  const sample = (wx, wy) => shelves({ wx, wy, nutrients: 1 }).depth;
  const z = sample(0, 0);
  assert.ok(z < 0.65);
  assert.equal(sample(1800, 0), z);
  assert.equal(sample(0, -1200), z);
  assert.equal(sample(1800, 1200), z);
  assert.equal(sample(900, 600), 1, 'no spurious channel through the middle of the map');
});

test('a fixed bank can cross both seams while the survey still tracks real departures', () => {
  const fluid = { size: 9, scaleX: 100, scaleY: 100, periodic: true };
  const l = new Float32Array(81), n = new Float32Array(81).fill(1);
  for (const i of [0, 8, 72, 80, 30, 31, 39, 40]) l[i] = 1;
  const { count, bankAt } = referenceBanks(fluid, l, n);
  assert.equal(count, 2);
  assert.equal(referenceBanks({ ...fluid, periodic: false }, l, n).count, 1);
  assert.equal(bankAt(-20, -20), 1);
  assert.equal(bankAt(900, 900), 1);
  assert.equal(bankAt(1350, 450), 2);
  const w = { fluid, checkpoint: { baseLight: l, baseNutrients: n }, tick: 0,
    regions: { regionAt: (x, y) => ({ id: bankAt(x, y) - 1 }) } };
  const survey = passageSurvey(w);
  const journey = [1, 850, 850, 2, 30, 30, 30, 30, 4, 350, 350, 1, 5, 350, 350];
  survey.pollination(journey);
  survey.landing(journey);
  survey.birth({ id: 4, parentBodyId: 1, pollenParentId: 2, observation: { journey } });
  const b = survey.report.bank;
  assert.deepEqual([b.pollenKnown, b.pollenCross, b.flightCross, b.sproutCross], [1, 0, 1, 1]);
});

test('food production and nutrient uptake span both edges without truncation or double debit', () => {
  const fluid = water(96);
  const kernel = nutrientFootprint(fluid, 86);
  function uptake(x, y) {
    const field = new Float32Array(96 ** 2).fill(1);
    drawNutrients(field, fluid, kernel, { x, y }, 10);
    return field;
  }
  const edge = uptake(1, 1);
  assert.deepEqual(edge, uptake(-599, 441));
  assert.equal(edge.filter((q) => q < 1).length, kernel.offsets.length);
  assert.ok(edge.at(-1) < 1);
  assert.equal(edge.reduce((a, b) => a + b), uptake(301, 221).reduce((a, b) => a + b));
  const food = new Float32Array(edge.length);
  food[0] = 1.5;
  const accept = planktonSource(fluid, edge, food);
  assert.equal(accept(-599, 441, () => 0.8), true);
  assert.equal(accept(-1, -1, () => 0.8), false);
});

test('real relief advances across the seam and reload recreates both slopes without disturbing residents', () => {
  const rng = mulberry32(1321), fluid = water();
  const settings = { ...config, WORLD_WIDTH: 2400, WORLD_HEIGHT: 1760,
    FLUID_GRID_SIZE_CONTROL: 384, EVOLUTION_RULES: 86 };
  const state = { fluidField: fluid };
  initializeEnvironmentMaps(state, { config: settings, rng });
  const opts = { state, config: settings, archipelago: true };
  const regions = createRegions({ ...opts, rng });
  const body = { massPoints: [{}], observation: {}, getAveragePosition: () => ({ x: 8, y: 450 }) };
  regions.register(body);
  const start = regions.regionAt(8, 450);
  body.getAveragePosition = () => ({ x: -2392, y: 2210 });
  regions.track(body);
  assert.equal(regions.regionAt(2408, -1310), start);
  assert.equal(start.arrivals.bodies + start.departures.bodies, 0);
  const base = state.depthField.slice(), light = state.lightField.slice(), nutrients = state.nutrientField.slice();
  const attach = (r) => r.seabed.attach(light, nutrients, settings.MIN_NUTRIENT_VALUE, settings.MAX_NUTRIENT_VALUE);
  const terrain = attach(regions), world = { tick: 60000, rules: 86, habitat: 'archipelago' };
  terrain.refresh(world);
  const moved = state.depthField.slice();
  let changing = 0;
  const n = fluid.size;
  for (let j = 0; j < n; j++) for (const [a, b] of [[j * n, j * n + n - 1], [j, j + n * (n - 1)]]) {
    const da = moved[a] - base[a], db = moved[b] - base[b];
    if (Math.abs(da) > 1e-5 && Math.abs(db) > 1e-5 && da * db > 0) changing++;
  }
  assert.ok(changing > 0);
  state.lightField[3] = 0;
  const restored = createRegions({ ...opts, snapshot: regions.snapshot() });
  const replay = attach(restored);
  replay.refresh(world, true);
  assert.deepEqual(restored.labels, regions.labels);
  assert.deepEqual(restored.currents, regions.currents);
  assert.deepEqual(restored.areas, regions.areas);
  assert.deepEqual(state.depthField, moved);
  assert.deepEqual(replay.light, terrain.light);
  assert.deepEqual(replay.nutrients, terrain.nutrients);
  assert.equal(state.lightField[3], 0);
});
