import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { NodeType, EyeTargetType } from '../../js/classes/constants.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';

const food = (x, y) => ({ pos: { x, y }, life: 1 });
function scene(t, x, y, particles, cols = 5) {
  const settings = {
    GRID_CELL_SIZE: 24, GRID_COLS: cols, GRID_ROWS: 5, EYE_DETECTION_RADIUS: 52,
    SENSORY_CONTROL: true, EVOLUTION_RULES: 18, globalLightMultiplier: 1,
  };
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, config[key]]));
  t.after(() => Object.assign(config, previous));
  Object.assign(config, settings);
  const spatialGrid = Array.from({ length: cols * settings.GRID_ROWS }, () => []);
  rebuildSpatialGrid({ spatialGrid, softBodyPopulation: [], particles }, config);
  spatialGrid.stationaryFoodCellSize = settings.GRID_CELL_SIZE;
  const eye = { pos: { x, y }, nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE };
  const observer = { massPoints: [eye], spatialGrid };
  return { eye, scan: (fluid = null) => SoftBody.prototype._updateEyeNodes.call(observer, fluid) };
}

test('an earlier short sighting never hides a farther target, even behind two blockers', (t) => {
  const near = food(56, 60);
  const { eye, scan } = scene(t, 60, 60, [near, food(90, 60), food(60, 102)]);
  scan();
  assert.equal(eye.nearestTargetMagnitude, 4 / 52);
  const obstacles = [{ x: 58, y: 60, radius: 1 }, { x: 82, y: 60, radius: 2 }];
  const boxes = [];
  scan({ reefs: { visible(left, top, right, bottom) {
    boxes.push([left, top, right, bottom]);
    return obstacles.filter((r) => r.x + r.radius >= left && r.x - r.radius <= right);
  } } });
  assert.ok(boxes[0][0] > 8 && boxes[0][2] < 82);
  assert.deepEqual(boxes.at(-1), [8, 8, 112, 112]);
  assert.equal(eye.nearestTargetMagnitude, 42 / 52);
  assert.equal(eye.nearestTargetDirection, Math.PI / 2);
  near.life = 0;
  eye.nearestTargetMagnitude = 0.01;
  scan();
  assert.equal(eye.nearestTargetMagnitude, 30 / 52);
  assert.equal(eye.nearestTargetDirection, 0);
});

test('a food particle in an aliased edge column keeps its original scan priority', (t) => {
  // The left particle is in the last column of the previous row in this
  // very narrow world. It is outside the hinted rectangle, inside the
  // original stencil, and slightly closer than the in-bounds alternative.
  const { eye, scan } = scene(t, 3, 36, [food(7.5, 36), food(-1, 36)], 2);
  eye.nearestTargetMagnitude = 2 / 52;
  scan();
  assert.equal(eye.nearestTargetMagnitude, 4 / 52);
  assert.equal(eye.nearestTargetDirection, Math.PI);
});

test('a prior distance is only a hint, including at exact cutoffs and equal distances', (t) => {
  const { eye, scan } = scene(t, 60, 60, [food(72, 60), food(48, 60)]);
  for (const last of [0, 0.0001, 9 / 52, 10 / 52, 1, Number.NaN]) {
    eye.nearestTargetMagnitude = last;
    scan();
    assert.equal(eye.nearestTargetMagnitude, 12 / 52);
    assert.equal(eye.nearestTargetDirection, Math.PI);
  }
});
