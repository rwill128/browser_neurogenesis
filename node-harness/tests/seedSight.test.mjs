import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { NodeType, EyeTargetType } from '../../js/classes/constants.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import { sampleOrganSenses, ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { seedPigment } from '../../sim-server/public/full-sim/js/classes/seedPigment.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackDisplay, activityBytes } from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { dietPanel } from '../../sim-server/public/observatory/seedDietView.mjs';

const seed = (x, y, coat, landed = false) => ({
  kind: 'seed',
  x,
  y,
  coat,
  landed,
  get embryo() {
    throw Error('an optical sample woke a dormant embryo');
  },
});
const particle = (x, y) => ({ pos: { x, y }, life: 1 });
function scene(t, motes, particles = [], rules = 85) {
  const settings = {
    GRID_CELL_SIZE: 24,
    GRID_COLS: 6,
    GRID_ROWS: 6,
    EYE_DETECTION_RADIUS: 52,
    SENSORY_CONTROL: true,
    EVOLUTION_RULES: rules,
    globalLightMultiplier: 1,
  };
  const previous = Object.fromEntries(Object.keys(settings).map((k) => [k, config[k]]));
  t.after(() => Object.assign(config, previous));
  Object.assign(config, settings);
  const spatialGrid = Array.from({ length: 36 }, () => []);
  rebuildSpatialGrid({ spatialGrid, softBodyPopulation: [], particles }, config);
  spatialGrid.stationaryFoodCellSize = 24;
  const food = seedMeals(motes, {}, config);
  function index() {
    food.reset(1 / 60, motes.length, 10);
    motes.forEach((m, i) => {
      if (m.kind === 'seed') food.index(i, m, m.x, m.y);
    });
    spatialGrid.seedSight = food.sight;
  }
  index();
  const eye = { pos: { x: 60, y: 60 }, nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE };
  const b = { id: 5, massPoints: [eye], spatialGrid, currentMaxEnergy: 12, creatureEnergy: 12 };
  const fluid = {
    IX: (x, y) => x + 12 * y,
    scaleX: 12,
    scaleY: 12,
    densityR: [],
    densityG: [],
    densityB: [],
    reefs: { rocks: [] },
  };
  const light = new Float64Array(144).fill(1);
  function scan() {
    SoftBody.prototype._updateEyeNodes.call(b, fluid, light);
    return sampleOrganSenses(b, eye, fluid, light, [], 0, 0);
  }
  return { eye, b, fluid, light, scan, index };
}

test('the three pigment curves have constant total intensity and no seam', () => {
  assert.deepEqual(seedPigment(0, []), seedPigment(1, []));
  for (let i = 0; i <= 100; i++) {
    const rgb = seedPigment(i / 100, []);
    assert.ok(rgb.every((x) => x >= 0 && x <= 1));
    assert.ok(Math.abs(rgb[0] + rgb[1] + rgb[2] - 1.65) < 1e-12);
  }
  for (const [i, c] of [0, 1 / 3, 2 / 3].entries()) assert.ok(seedPigment(c, [])[i] > 0.999);
});

test('a food eye reports surface color before contact regardless of appetite, ancestry or digestive fit', (t) => {
  const m = seed(84, 60, 0);
  m.leaving = 5;
  const { eye, b, scan } = scene(t, [m], [particle(60, 104)]);
  const initial = scan();
  assert.equal(initial.length, ORGAN_INPUTS);
  assert.deepEqual(initial.slice(3, 6), seedPigment(0, []));
  assert.deepEqual(initial.slice(11), [1, 0, 1, 0, 1 - 24 / 52]);
  assert.equal(initial[6], 0);
  assert.equal(eye.eyeSeedCoat, 0);
  b.massPoints.push({ nodeType: NodeType.EATER });
  b.dispersalGenes = { digestion: 0.5, breadth: 0 };
  assert.deepEqual(scan(), initial);
  b.dispersalGenes.digestion = 0;
  b.creatureEnergy = 1;
  m.landed = true;
  assert.deepEqual(scan(), initial);
  m.coat = 0.5;
  const other = scan();
  assert.deepEqual(other.slice(3, 6), seedPigment(0.5, []));
  assert.deepEqual(other.slice(6), initial.slice(6));
  eye.eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
  assert.deepEqual(scan().slice(3, 6), [0, 0, 0]);
  assert.equal(eye.seesTarget, false);
  assert.equal(eye.eyeSeedCoat, -1);
});

test('opaque and dark candidates cannot erase a farther visible seed or particle, including on a retry', (t) => {
  const far = seed(60, 102, 0.5, true),
    near = seed(72, 60, 0.3);
  const { eye, light, scan, fluid } = scene(t, [far, near], [particle(60, 56), particle(15, 60)]);
  scan();
  assert.equal(eye.nearestTargetMagnitude, 4 / 52);
  fluid.reefs.rocks = [
    { x: 60, y: 58, radius: 1 },
    { x: 66, y: 60, radius: 1 },
  ];
  scan();
  assert.equal(eye.eyeSeedCoat, 0.5);
  assert.equal(eye.nearestTargetDirection, Math.PI / 2);
  assert.equal(eye.nearestTargetMagnitude, 42 / 52);
  light[fluid.IX(5, 8)] = 0.02;
  const rgb = scan().slice(3, 6);
  assert.deepEqual(rgb, [0, 0, 0]);
  assert.equal(eye.eyeSeedCoat, -1);
  assert.equal(eye.nearestTargetDirection, Math.PI);
  assert.equal(eye.eyeDyeIndex, fluid.IX(1, 5));
  assert.equal(eye.eyeTransmission, 1);
});

test('submerged pigment is filtered by shade, senescence, local dye and intervening water', (t) => {
  const { eye, fluid, scan } = scene(t, [seed(106, 60, 0)]);
  fluid.reefs.light = { transmission: () => 0.4 };
  eye.senescenceScale = 0.5;
  const plain = scan();
  assert.equal(plain[13], 0.2);
  assert.deepEqual(
    plain.slice(3, 6),
    seedPigment(0, []).map((x) => x * 0.2),
  );
  fluid.densityB[fluid.IX(8, 5)] = 255;
  const blue = scan();
  assert.ok(blue[13] > 0 && blue[13] < plain[13]);
  assert.equal(blue[5], blue[13]);
  assert.ok(blue[4] < plain[4]);
  fluid.densityR = new Float64Array(144).fill(255);
  assert.equal(scan()[13], 0);
  assert.equal(eye.seesTarget, false);
  fluid.densityR.fill(0);
  assert.ok(scan()[13] > 0);
  config.globalLightMultiplier = 0;
  assert.deepEqual(scan().slice(3, 6), [0, 0, 0]);
  assert.equal(eye.eyeSeedCoat, -1);
});

test('the shared index tracks drifting, resting, spent and departed seeds and preserves strict particle ties', (t) => {
  const m = seed(112, 60, 0.34),
    stock = [m, { kind: 'pollen', x: 61, y: 60 }];
  const food = particle(60, 100);
  const { eye, index, scan } = scene(t, stock, [food]);
  scan();
  assert.equal(eye.eyeSeedCoat, -1);
  food.life = 0;
  scan();
  assert.equal(eye.seesTarget, false);
  food.life = 1;
  m.x = 100;
  index();
  scan();
  assert.equal(eye.eyeSeedCoat, -1);
  m.x = 69;
  index();
  scan();
  assert.equal(eye.eyeSeedCoat, 0.34);
  m.consumed = true;
  scan();
  assert.equal(eye.eyeSeedCoat, -1);
  assert.equal(eye.nearestTargetMagnitude, 40 / 52);
  stock.splice(0, 1, seed(71, 60, 0.77, true));
  index();
  scan();
  assert.equal(eye.eyeSeedCoat, 0.77);
  stock.length = 0;
  index();
  scan();
  assert.equal(eye.eyeSeedCoat, -1);
});

test('old rules keep the original particle target and point fields', (t) => {
  const { eye, scan } = scene(t, [seed(61, 60, 0.23)], [particle(60, 106)], 84);
  scan();
  assert.equal(eye.nearestTargetMagnitude, 46 / 52);
  assert.equal(Object.hasOwn(eye, 'eyeSeedCoat'), false);
});

test('a sighting stays with its observer in the live filter and save, then clears on buffer reuse', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 85, gpu: false });
  t.after(() => w.dispose());
  w.step();
  const b = w.population.find((b) => b.massPoints.some((p) => p.nodeType === 6 && p.eyeTargetType === 0));
  const eye = b.massPoints.find((p) => p.nodeType === 6 && p.eyeTargetType === 0);
  Object.assign(eye, {
    eyeSeedCoat: 0,
    seesTarget: true,
    eyeTransmission: 0.4,
    nearestTargetMagnitude: 0.33,
  });
  const packet = (prev) => {
    const { packet, transfer } = packView(w, b.id, prev?.buffers);
    return unpackDisplay(structuredClone(packet, { transfer }), prev);
  };
  const view = packet();
  assert.equal(view.hasSeedSight, true);
  const n = w.population.length;
  assert.equal(activityBytes(n, 85) - activityBytes(n, 84), Math.ceil(n / 8));
  for (const world of [view, w]) {
    const result = observeLife(world, 'seedSight');
    assert.equal(result.count, 1);
    assert.equal(result.body.id, b.id);
  }
  const diet = view.development.diet;
  assert.equal(diet.sight.coat, 0);
  assert.match(dietPanel(diet), /Coat in sight/);
  assert.match(dietPanel(diet), /40%/);
  assert.doesNotMatch(dietPanel({ ...diet, sight: { ...diet.sight, coat: '<bad>' } }), /Coat in sight|<bad>/);
  const bytes = async (world) => Buffer.from(await new Response(checkpointFrames(world)).arrayBuffer());
  const saved = await bytes(w);
  const r = await loadFrames(new Response(saved).body, undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.deepEqual(await bytes(r), saved);
  w.step();
  r.step();
  assert.deepEqual(await bytes(r), await bytes(w));
  const cleared = packet(view);
  assert.equal(observeLife(cleared, 'seedSight').count, 0);
  assert.match(dietPanel(cleared.development.diet), /No seed in sight/);
  eye.eyeSeedCoat = 2;
  await assert.rejects(loadFrames(checkpointFrames(w), undefined, { gpu: false }));
});
