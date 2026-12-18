import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { wrap, wrapBody, wrapDelta, binRuns } from '../../sim-server/public/full-sim/js/engine/topology.mjs';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const settings = {
  EVOLUTION_RULES: 86,
  IS_WORLD_WRAPPING: true,
  GRID_CELL_SIZE: 24,
  GRID_COLS: 25,
  GRID_ROWS: 19,
  WORLD_WIDTH: 600,
  WORLD_HEIGHT: 440,
  ENERGY_PER_PARTICLE: 20,
  BODY_REPULSION_RADIUS_FACTOR: 1.65,
  SENSORY_CONTROL: true,
  EYE_DETECTION_RADIUS: 52,
  globalLightMultiplier: 1,
  canCreaturesReproduceGlobally: false,
};
function carrier(x, y) {
  return {
    kind: 'seed',
    age: 0,
    landed: false,
    x,
    y,
    vx: 6,
    vy: 4.4,
    life: null,
    response: 0.5,
    coat: 0.22,
    readyAt: 10,
    settleAt: 60,
    embryo: { creatureEnergy: 75 },
  };
}
function point(x, y, role) {
  return { nodeType: role, pos: { x, y }, prevPos: { x: x - 3, y: y + 1 }, radius: 1 };
}

test('local bin runs include a partial last row exactly once, even for corners and wide searches', () => {
  const runs = [];
  for (const [x, y, r] of [
    [0, 0, 48],
    [600, 440, 2],
    [-3, -7, 12],
    [3, 431, 13],
    [420, 220, 820],
    [1212, -451, 15],
  ]) {
    const n = binRuns(runs, x - r, y - r, x + r, y + r, 600, 440, 24);
    const visible = new Set();
    for (let i = 0; i < n; i += 2)
      for (let j = runs[i]; j <= runs[i + 1]; j++) {
        assert.ok(!visible.has(j));
        visible.add(j);
      }
    const expected = new Set();
    for (let u = x - r; u <= x + r; u++)
      for (let v = y - r; v <= y + r; v++)
        expected.add(Math.floor(wrap(u, 600) / 24) + 25 * Math.floor(wrap(v, 440) / 24));
    assert.deepEqual(visible, expected);
  }
  assert.equal(wrap(-1e-15, 440), 0);
  assert.equal(wrapDelta(599, 600), -1);
  assert.equal(wrapDelta(-439, 440), 1);
});

test('a seed orbits diagonally for ten full laps without corner drag, a wall bounce or a reserve cost', () => {
  const flow = {
    size: 96,
    scaleX: 600 / 96,
    scaleY: 440 / 96,
    referenceSize: 96,
    periodic: true,
    IX: (x, y) => wrap(x, 96) + 96 * wrap(y, 96),
    Vx: new Float32Array(9216).fill(1),
    Vy: new Float32Array(9216).fill(1),
  };
  const state = { fluidField: flow, simulationStep: 0, softBodyPopulation: [] };
  const d = createDispersal({ state, config: settings, rng: () => 0.5 });
  const m = carrier(599, 439);
  d.motes.push(m);
  for (let i = 1; i <= 600; i++) {
    state.simulationStep = i;
    d.step(1 / 60, 1);
    assert.ok(Math.abs(m.x - wrap(599 + i * 10, 600)) < 1e-8);
    assert.ok(Math.abs(m.y - wrap(439 + (i * 440) / 60, 440)) < 1e-8);
    assert.equal(m.vx, 6);
    assert.equal(m.vy, 4.4);
  }
  assert.equal(m.embryo.creatureEnergy, 75);
  assert.equal(m.landed, false);
  m.settleAt = 10;
  d.step(1 / 60, 1);
  const pos = [m.x, m.y];
  d.step(1 / 60, 1);
  assert.equal(m.landed, true);
  assert.deepEqual([m.x, m.y], pos);
});

test('a moving mouth hits a crossing seed once and cannot sweep the middle of the ocean', () => {
  const m = carrier(4, 3),
    stats = {},
    meals = seedMeals([m], stats, settings);
  const body = {
    id: 12,
    currentMaxEnergy: 200,
    creatureEnergy: 20,
    energyGainedFromEating: 0,
    dispersalGenes: { digestion: 0.22, breadth: 0 },
    _resolveDyeEffectScale: () => 1,
    _getDyeEcologyStateAtBodyCenter() {},
  };
  meals.reset(1 / 60, 1, 6);
  meals.index(0, m, 596, 437);
  meals.touch(body, point(300, 220), 300, 220);
  assert.equal(stats.seedContacts, 0);
  meals.touch(body, point(599, 439), 601, 441);
  assert.equal(stats.seedContacts, 1);
  assert.equal(m.embryo.creatureEnergy, 55);
  const far = carrier(599, 439);
  far.landed = true;
  const resting = seedMeals([far], {}, settings);
  resting.reset(1 / 60, 1, 10);
  resting.index(0, far, 599, 439);
  resting.touch(body, point(1, 1), 1, 1);
  assert.equal(far.embryo.creatureEnergy, 55);
});

test('one rigid translation keeps the mesh, its Verlet velocities and pending growth in the same image', () => {
  const a = point(599, 438),
    b = point(605, 446),
    bud = point(612, 445);
  const body = {
    massPoints: [a, b],
    maturation: { pending: [{ point: bud }] },
    getAveragePosition: () => ({ x: 602, y: 442 }),
  };
  wrapBody(body, 600, 440);
  assert.deepEqual(a.pos, { x: -1, y: -2 });
  assert.deepEqual(b.pos, { x: 5, y: 6 });
  assert.deepEqual(bud.pos, { x: 12, y: 5 });
  for (const p of [a, b, bud]) assert.deepEqual([p.pos.x - p.prevPos.x, p.pos.y - p.prevPos.y], [3, -1]);
});

test('both kinds of eye pick the local image, including a hidden seed, dye and a limb beyond the join', (t) => {
  const old = Object.fromEntries(Object.keys(settings).map((k) => [k, config[k]]));
  t.after(() => Object.assign(config, old));
  Object.assign(config, settings);
  const eye = point(4, 3, NodeType.EYE);
  const spatialGrid = Array.from({ length: 25 * 19 }, () => []);
  const target = point(598, 441, NodeType.EATER);
  const observer = { massPoints: [eye], spatialGrid };
  const food = { pos: { x: 4, y: 431 }, life: 1 };
  rebuildSpatialGrid(
    { spatialGrid, softBodyPopulation: [observer, { massPoints: [target] }], particles: [food] },
    config,
  );
  const m = carrier(598, 435);
  const meals = seedMeals([m], {}, settings);
  meals.reset(1 / 60, 1, 1);
  meals.index(0, m, m.x, m.y);
  spatialGrid.seedSight = meals.sight;
  const fluid = {
    IX: (x, y) => wrap(x, 600) + 600 * wrap(y, 440),
    scaleX: 1,
    scaleY: 1,
    reefs: { rocks: [] },
    densityR: [],
    densityG: [],
    densityB: [],
  };
  const light = new Float32Array(600 * 440).fill(1);
  const scan = () => SoftBody.prototype._updateEyeNodes.call(observer, fluid, light);
  eye.eyeTargetType = EyeTargetType.PARTICLE;
  scan();
  assert.equal(eye.eyeSeedCoat, m.coat);
  assert.equal(eye.nearestTargetMagnitude, 10 / 52);
  assert.equal(eye.eyeDyeIndex, 598 + 435 * 600);
  assert.equal(eye.nearestTargetDirection, Math.atan2(-8, -6));
  fluid.reefs.rocks.push({ x: 1, y: -1, radius: 1 });
  scan();
  assert.equal(eye.eyeSeedCoat, -1);
  assert.equal(eye.nearestTargetMagnitude, 12 / 52);
  fluid.reefs.rocks.length = 0;
  fluid.densityR[599 + 437 * 600] = 255;
  scan();
  assert.ok(eye.eyeTransmission < 1);
  eye.eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
  scan();
  assert.equal(eye.nearestTargetDirection, Math.atan2(-2, -6));
  assert.equal(eye.nearestTargetMagnitude, Math.sqrt(40) / 52);
});

test('ordinary brush, living organisms and detritus survive a corner crossing and exact replay', async (t) => {
  const w = await createBasin({ scale: 1, habitat: 'basin', seed: 1321, rules: 86, gpu: false });
  t.after(() => w.dispose());
  const n = w.fluid.size;
  w.state.lightField.fill(1);
  w.brush('shade', 0, 0);
  assert.ok(w.state.lightField[n * n - 1] < 0.1);
  w.brush('feed', 0, 0);
  assert.ok(w.state.particles.slice(-15).some((p) => p.pos.x > 580 || p.pos.y > 420));
  for (let i = 0; i < 90; i++) w.step();
  assert.ok(
    w.population.some((b) =>
      b.massPoints.some((p) => p.pos.x < 0 || p.pos.y < 0 || p.pos.x >= 600 || p.pos.y >= 440),
    ),
  );
  const digest = async (world) => {
    const hash = createHash('sha256');
    for await (const chunk of checkpointFrames(world)) hash.update(chunk);
    return hash.digest('hex');
  };
  const before = await digest(w);
  const stream = await new Response(checkpointFrames(w)).blob();
  for (let i = 0; i < 20; i++) w.step();
  const after = await digest(w);
  const r = await loadFrames(stream.stream(), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.equal(await digest(r), before);
  for (let i = 0; i < 20; i++) r.step();
  assert.equal(await digest(r), after);
});
