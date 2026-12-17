import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, EyeTargetType as Eye } from '../../js/classes/constants.js';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const stateOf = p => [p.seesTarget, p.nearestTargetMagnitude, p.nearestTargetDirection,
  p.eyeTransmission, p.eyeDyeIndex];

test('the indexed eye search matches an ordered full scan throughout live motion and feeding', async t => {
  const w = await createBasin({ scale: 1, seed: 1321, gpu: false });
  const scan = SoftBody.prototype._updateEyeNodes;
  t.after(() => { SoftBody.prototype._updateEyeNodes = scan; w.dispose(); });
  let checks = 0;
  SoftBody.prototype._updateEyeNodes = function(fluid) {
    const grid = this.spatialGrid;
    assert.equal(grid.stationaryFoodCellSize, config.GRID_CELL_SIZE);
    scan.call(this, fluid);
    const eyes = this.massPoints.filter(p => p.nodeType === N.EYE);
    const result = eyes.map(stateOf);
    this.spatialGrid = grid.slice(); // Drop all derived metadata, keep identical live references.
    scan.call(this, fluid);
    this.spatialGrid = grid;
    assert.deepEqual(eyes.map(stateOf), result);
    checks += eyes.length;
  };
  for (let i = 0; i < 12; i++) w.step();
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
