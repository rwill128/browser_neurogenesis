import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { seamSight } from '../../sim-server/public/full-sim/js/classes/periodicSenses.mjs';
import { wrap } from '../../sim-server/public/full-sim/js/engine/topology.mjs';

const width = 157, height = 143, side = 24;
const cols = Math.ceil(width / side), rows = Math.ceil(height / side);
const world = { WORLD_WIDTH: width, WORLD_HEIGHT: height, GRID_CELL_SIZE: side, EYE_DETECTION_RADIUS: 52 };

// Keep original membership and expand the bounds through the endpoint
// position observed by this eye. Mixed images can share the same bucket.
function fixture(points, particles = []) {
  const grid = Array.from({length: cols * rows}, () => []);
  const bounds = grid.contactBounds = new Float64Array(grid.length * 5);
  const split = grid.pointCounts = new Uint32Array(grid.length);
  const subject = {spatialGrid: grid};
  const cell = (x, y) => Math.floor(wrap(x, width) / side) + cols * Math.floor(wrap(y, height) / side);
  for (const p of points) {
    const {x, y} = p.pos, {x: x0, y: y0} = p.start ?? p.pos;
    const i = cell(x0,y0), k = i * 5;
    if (!split[i]++) {
      bounds[k] = bounds[k+1] = x0;
      bounds[k+2] = bounds[k+3] = y0;
    }
    bounds[k] = Math.min(bounds[k], x0, x);
    bounds[k+1] = Math.max(bounds[k+1], x0, x);
    bounds[k+2] = Math.min(bounds[k+2], y0, y);
    bounds[k+3] = Math.max(bounds[k+3], y0, y);
    grid[i].push({x,y,pointRef:p,bodyRef:p.self ? subject : {isUnstable:p.lost}});
  }
  for (const p of particles) {
    const {x, y} = p.pos;
    grid[cell(x,y)].push({x,y,particleRef:p});
  }
  return (pos, food=false) => {
    function look(boxes) {
      const log = [], eye = {pos, pigmentReady:1};
      const fluid = {
        IX: () => 0, scaleX:8, scaleY:8,
        canopy: { transmission(x,y,p) { log.push([x,y,p.id]); return p.dark ? 0 : 1; } }
      };
      grid.contactBounds = boxes;
      grid.seedSight = (_, d) => { log.push(['seed', d]); };
      const particle = seamSight(subject, eye, food, world, fluid, [1], 1);
      return {eye,particle,log};
    }
    const full = look(null), bounded = look(bounds);
    assert.deepEqual(bounded,full);
    assert.equal(bounded.particle,full.particle);
    return bounded;
  };
}

const point = (id,x,y,extra) => ({id,pos:{x,y},...extra});
test('a mixed seam bucket keeps crossing endpoints and the exact winning ray order', t => {
  const {EVOLUTION_RULES,globalLightMultiplier} = config;
  t.after(() => Object.assign(config,{EVOLUTION_RULES,globalLightMultiplier}));
  Object.assign(config,{EVOLUTION_RULES:164,globalLightMultiplier:1});
  const look = fixture([
    point(1,142,139), point(2,150,140), point(3,-4,141,{dark:true}),
    point(4,156,0,{start:{x:114,y:40}}), point(5,2,0),
    point(6,0,0,{self:true}), point(7,0,0,{lost:true}), point(8,0,0,{detached:true}),
  ]);
  const {eye,log} = look({x:0,y:0});
  assert.equal(eye.nearestTargetMagnitude, 1/52);
  assert.equal(eye.nearestTargetDirection, Math.PI);
  assert.deepEqual(log.map(r=>r[2]),[1,2,3,5,4]);
  for (const x of [0,-2,24,width,3*width,-width,40,width/2])
    for (const y of [0,-1,height,height/2,3*height]) look({x,y});
});

test('seam food uses live particle state, original ties and the same cutoff for seeds', t => {
  const {EVOLUTION_RULES,globalLightMultiplier} = config;
  t.after(() => Object.assign(config,{EVOLUTION_RULES,globalLightMultiplier}));
  Object.assign(config,{EVOLUTION_RULES:164,globalLightMultiplier:1});
  const first = point(1,width-2,0,{life:1}), second = point(2,2,0,{life:1});
  const look = fixture([point(3,0,0)],[first,second]);
  const before = look({x:0,y:0},true);
  assert.equal(before.particle,first);
  assert.deepEqual(before.log,[[-2,0,1],['seed',4]]);
  first.life = 0;
  const after = look({x:0,y:0},true);
  assert.equal(after.particle,second);
  assert.deepEqual(after.log,[[2,0,2],['seed',4]]);
});
