import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { sightPosition } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { MIN_RESPONSE, receptorSignal } from '../../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';

function configure(t) {
  const settings = {
    EVOLUTION_RULES: 168, globalLightMultiplier: 1, SENSORY_CONTROL: true,
    WORLD_WIDTH: 240, WORLD_HEIGHT: 240, GRID_COLS: 10, GRID_ROWS: 10,
    GRID_CELL_SIZE: 24, EYE_DETECTION_RADIUS: 52,
  };
  const prior = Object.fromEntries(Object.keys(settings).map(key => [key, config[key]]));
  t.after(() => Object.assign(config, prior));
  Object.assign(config, settings);
}

function watch(t, previous, particles, rocks = []) {
  configure(t);
  const eye = { pos: {x:120, y:120}, nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE,
    nearestTargetMagnitude: previous / 52, pigmentReady: 1 };
  const support = { pos: {x:112, y:120}, nodeType: NodeType.PHOTOSYNTHETIC };
  const spatialGrid = Array.from({length:100}, () => []);
  const body = { massPoints:[eye,support], springs:[{p1:eye,p2:support}], spatialGrid,
    surfaceGenes: {directionality:1, sensitivity:0} };
  rebuildSpatialGrid({spatialGrid, softBodyPopulation:[], particles}, config);
  spatialGrid.stationaryFoodCellSize = 24;
  const boxes = [], seen = [], candidates = [];
  spatialGrid.observeFood = { sight(b,p,item) { seen.push(particles.indexOf(item)); } };
  spatialGrid.seedSight = (p, best) => { candidates.push(best); };
  const water = {reefs:{visible(left, top, right, bottom) {
    boxes.push(right-120);
    return rocks.filter(r => r.x-r.radius<=right && r.x+r.radius>=left &&
      r.y-r.radius<=bottom && r.y+r.radius>=top);
  }}};
  SoftBody.prototype._updateEyeNodes.call(body, water, null, 1/60, true);
  return {eye, seen, candidates, boxes};
}

const food = (dx,dy=0) => ({pos:{x:120+dx,y:120+dy},life:1});

test('a closer target behind the eye does not force a second search for a visible ray inside the hint', t => {
  const {eye,seen,candidates,boxes} = watch(t, 12, [food(-1), food(9), food(6,2), food(6,-2)]);
  // Negative y is in the earlier row, so the tied object there must win.
  assert.deepEqual(boxes, [16]);
  assert.deepEqual(seen, [3]);
  assert.deepEqual(candidates, [40]);
  assert.equal(eye.nearestTargetDirection, Math.atan2(-2,6));
  assert.equal(eye.nearestTargetMagnitude, Math.sqrt(40)/52);
  assert.equal(eye.eyeTransmission, 1);
});

test('a missed hint retries with distant rocks and publishes only the final visible particle', t => {
  const {eye,seen,candidates,boxes} = watch(t, 5, [food(-1), food(30), food(32,12)],
    [{x:144,y:120,radius:2}]);
  assert.deepEqual(boxes, [9,52]);
  assert.deepEqual(seen, [2]);
  assert.deepEqual(candidates, [32*32 + 12*12]);
  assert.equal(eye.nearestTargetDirection, Math.atan2(12,32));
});

test('an eye without a previous sighting performs one full search', t => {
  const {seen,candidates,boxes} = watch(t, 0, [food(-4), food(52)]);
  assert.deepEqual(boxes,[52]);
  assert.deepEqual(seen,[]);
  assert.deepEqual(candidates,[52*52]);
});

test('a clear path below threshold skips shade, equality and potentially visible rays still check it', t => {
  configure(t);
  let queries = 0, transmission = 1;
  const water = {IX:()=>0, scaleX:1, scaleY:1, canopy:{transmission(){queries++;return transmission;}}};
  const eye = {pos:{x:0,y:0}, pigmentReady:1};
  const testRay = (base,gain=1) => sightPosition(eye,{x:1,y:0},water,[],[base],gain);
  assert.equal(testRay(MIN_RESPONSE*(1-Number.EPSILON)),false);
  assert.equal(queries,0);
  assert.equal(testRay(MIN_RESPONSE),true);
  assert.equal(queries,1);
  assert.equal(eye.eyeTransmission,MIN_RESPONSE);
  transmission = .0001;
  assert.equal(testRay(.1,128),false);
  assert.equal(queries,2);
  transmission = .5;
  assert.equal(testRay(.001,128),true);
  assert.equal(eye.eyeTransmission,receptorSignal(.0005,128,1,1));
  assert.equal(queries,3);
});
