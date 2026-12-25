import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, EyeTargetType as Eye } from '../../js/classes/constants.js';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const stateOf = p => [p.seesTarget, p.nearestTargetMagnitude, p.nearestTargetDirection,
  p.eyeTransmission, p.eyeDyeIndex, p.eyeSeedCoat, p.eyeIrradiance, p.pigmentReady];

test('repeated grid refills discard departed points and keep live food after the point prefix', () => {
  const point = x => ({ pos: { x, y: 5 } });
  const a = point(1), b = point(2), food = { ...point(3), life: 1 }, other = { ...point(4), life: 1 };
  const body = { massPoints: [a, b] };
  const grid = [[], [], []];
  const refill = (contents, counts) => {
    rebuildSpatialGrid({ spatialGrid: grid, softBodyPopulation: [body], particles: [food, other] },
      { GRID_CELL_SIZE: 10, GRID_COLS: 3 });
    assert.deepEqual(Array.from(grid.pointCounts), counts);
    for (let i = 0; i < grid.length; i++) {
      assert.equal(grid[i].length, contents[i].length);
      for (let j = 0; j < grid[i].length; j++) {
        const entry = grid[i][j];
        assert.equal(j < counts[i] ? entry.pointRef : entry.particleRef, contents[i][j]);
      }
    }
  };
  refill([[a, b, food, other], [], []], [2, 0, 0]);
  a.pos.x = 18;
  other.pos.x = 28;
  refill([[b, food], [a], [other]], [1, 1, 0]);
  body.isUnstable = true;
  food.life = 0;
  refill([[], [], [other]], [0, 0, 0]);
  other.life = 0;
  refill([[], [], []], [0, 0, 0]);
  body.isUnstable = false;
  b.pos.x = 17;
  food.life = 1;
  food.pos.x = 12;
  refill([[], [a, b, food], []], [0, 2, 0]);
});

test('the indexed eye search matches an ordered full scan throughout live motion and feeding', async t => {
  const w = await createBasin({ scale: 1, seed: 1321, gpu: false, spawnEyes: true });
  const scan = SoftBody.prototype._updateEyeNodes;
  t.after(() => { SoftBody.prototype._updateEyeNodes = scan; w.dispose(); });
  let checks = 0;
  SoftBody.prototype._updateEyeNodes = function(fluid) {
    const grid = this.spatialGrid;
    assert.equal(grid.stationaryFoodCellSize, config.GRID_CELL_SIZE);
    const eyes = this.massPoints.filter(p => p.nodeType === N.EYE);
    const prior = eyes.map(({ pigmentReady, nearestTargetMagnitude }) => ({ pigmentReady, nearestTargetMagnitude }));
    scan.call(this, fluid);
    const result = eyes.map(stateOf);
    this.spatialGrid = grid.slice(); // Drop all derived metadata, keep identical live references.
    try {
      // Compare a single exposure at the same instant, even in bright light.
      eyes.forEach((eye, i) => Object.assign(eye, prior[i]));
      scan.call(this, fluid);
    } finally {
      this.spatialGrid = grid;
    }
    assert.deepEqual(eyes.map(stateOf), result);
    checks += eyes.length;
  };
  // Repeated organ plans can have no eyes at all. Exercise the same
  // minimum number of comparisons even when fewer eyes were seeded.
  for (let i = 0; i < 48 && (i < 12 || checks <= 500); i++) w.step();
  assert.ok(checks > 500);
  assert.equal(w.state.spatialGrid.stationaryFoodCellSize, 0);
});

test('eyes keep exact ties, see beyond a blocked local target and track already moved body points', async t => {
  const w = await createBasin({ scale: 1, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const [body, other] = w.population;
  const eye = { pos: { x: 60, y: 60 }, nodeType: N.EYE, eyeTargetType: Eye.PARTICLE };
  const moving = { pos: { x: 104, y: 60 } };
  body.massPoints = [eye];
  other.massPoints = [moving, { pos: { x: 55, y: 60 } }];
  const food = (x, y) => ({ pos: { x, y }, life: 1 });
  const particles = [food(78, 60), food(42, 60), food(60, 110)];
  const spatialGrid = body.spatialGrid;
  rebuildSpatialGrid({ spatialGrid, softBodyPopulation: [body, other], particles }, config);
  spatialGrid.stationaryFoodCellSize = config.GRID_CELL_SIZE;
  body._updateEyeNodes(null);
  assert.equal(eye.nearestTargetDirection, Math.PI); // Earlier cell wins even when inserted later.
  particles[1].life = 0;
  body._updateEyeNodes({ reefs: { visible: () => [{ x: 70, y: 60, radius: 3 }] } });
  assert.equal(eye.nearestTargetDirection, Math.PI / 2);
  assert.equal(eye.nearestTargetMagnitude, 50 / config.EYE_DETECTION_RADIUS);
  eye.eyeTargetType = Eye.FOREIGN_BODY_POINT;
  moving.pos.x = 61; // The bucket stays at the tick-start position.
  body._updateEyeNodes(null);
  assert.equal(eye.nearestTargetMagnitude, 1 / config.EYE_DETECTION_RADIUS);
  assert.equal(eye.nearestTargetDirection, 0);
});
