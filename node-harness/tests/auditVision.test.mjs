import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { auditVision, compareEye } from '../../scripts/audit-vision.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function scene(t) {
  const patch = { EVOLUTION_RULES: 111, SENSORY_CONTROL: true, EYE_DETECTION_RADIUS: 52,
    GRID_CELL_SIZE: 24, GRID_COLS: 6, GRID_ROWS: 6, WORLD_WIDTH: 144, WORLD_HEIGHT: 144, globalLightMultiplier: 1 };
  const prior = Object.fromEntries(Object.keys(patch).map(k => [k, config[k]]));
  t.after(() => Object.assign(config, prior));
  Object.assign(config, patch);
  const fluid = { scaleX: 1, scaleY: 1, IX: x => (x + 144) % 144 };
  const light = new Float64Array(144).fill(.004);
  const eye = { nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE, pos: { x: 141, y: 72 } };
  const grid = Array.from({ length: 36 }, () => []);
  grid.pointCounts = new Uint32Array(grid.length);
  const body = { massPoints: [eye], spatialGrid: grid, surfaceGenes: { sensitivity: 1 } };
  function scan() {
    SoftBody.prototype._updateEyeNodes.call(body, fluid, light);
    const before = structuredClone(eye);
    const pair = compareEye(body, eye, fluid, light);
    assert.deepEqual(eye, before);
    return pair;
  }
  return { scan, eye, light, grid, body, fluid };
}

test('a dim seed across the seam can replace a farther legacy winner without creating a new detection', t => {
  const { scan, grid, light } = scene(t);
  const seed = { kind: 'seed', x: 5, y: 72, coat: .25 };
  const meals = seedMeals([seed], {}, config);
  meals.reset(1 / 60, 1, 1);
  meals.index(0, seed, seed.x, seed.y);
  grid.seedSight = meals.sight;
  const particleRef = { life: 1, pos: { x: 20, y: 72 } };
  grid[18].push({ particleRef });
  light[20] = .5;
  assert.deepEqual(scan(), { from: 'loose', to: 'seed', available: true, depleted: false, farther: false, replaced: true });
  particleRef.life = 0;
  assert.deepEqual(scan(), { from: 'blank', to: 'seed', available: false, depleted: false, farther: false, replaced: false });
});

test('the full pigment control distinguishes depletion from an opaque ray or missing body', t => {
  const { scan, grid, light, fluid, eye, body } = scene(t);
  eye.eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
  eye.pigmentReady = 1 / 128;
  light.fill(1);
  grid[18].push({ bodyRef: body, pointRef: { pos: { x: 1, y: 72 } } });
  const other = { pos: { x: 12, y: 72 } };
  grid[18].push({ bodyRef: {}, pointRef: other });
  grid.pointCounts[18] = 2;
  assert.deepEqual(scan(), { from: 'cell', to: 'blank', available: true, depleted: true, farther: false, replaced: false });
  fluid.reefs = { visible: () => [{ x: 146, y: 72, radius: 2 }] };
  assert.deepEqual(scan(), { from: 'blank', to: 'blank', available: true, depleted: false, farther: false, replaced: false });
  other.detached = true;
  assert.equal(scan().available, false);
});

for (const rules of [110, 111, 112]) test('R' + rules + ' preserves CPU checkpoint bytes and partitions the same inputs', async () => {
  const options = { seed: 7319, scale: 1, rules, gpu: false, habitat: 'archipelago' };
  const plain = await createBasin(options);
  let expected;
  try {
    for (let i = 0; i < 30; i++) plain.step();
    expected = await digest(plain);
  } finally { plain.dispose(); }
  const w = await createBasin(options);
  try {
    const { rows, periods, digest: hash } = await auditVision(w, 30, 12);
    assert.equal(hash, expected);
    assert.equal(await digest(w), expected);
    assert.ok(w.population.every(b => !Object.hasOwn(b, '_processBrain')));
    let inputs = 0, changed = 0;
    for (const [band, group] of Object.entries(rows)) for (const [type, r] of Object.entries(group)) {
      assert.equal(r.inputs, periods.early[band][type].inputs + periods.late[band][type].inputs);
      assert.equal(r.inputs, Object.values(r.transitions).reduce((n, x) => n + x, 0));
      assert.equal(r.detected, r.legacy + r.gained - r.lost);
      assert.ok(r.depletedBlanks >= r.lost && r.available >= r.detected - r.seeds);
      inputs += r.inputs;
      changed += r.gained + r.lost + r.replaced;
    }
    assert.ok(inputs > 0);
    assert.equal(changed > 0, rules >= 111);
  } finally { w.dispose(); }
});

test('observer attachment failure preserves existing hooks and cleans up partial enrollment', async () => {
  const other = () => {};
  const w = { rules: 111, tick: 0, fluid: {}, population: [{}, { _processBrain: other }] };
  await assert.rejects(auditVision(w, 1), /dedicated world/);
  assert.ok(!Object.hasOwn(w.population[0], '_processBrain'));
  assert.equal(w.population[1]._processBrain, other);
});
