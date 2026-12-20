import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { EyeTargetType, NodeType } from '../../js/classes/constants.js';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { exposeEye, sampleOrganSenses, sightPosition } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { MIN_RESPONSE, adaptPigment, receptorGain, receptorSignal } from '../../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { inspectEyes, scanRays, visionPanel } from '../../sim-server/public/observatory/receptorView.mjs';

const dt = 1/60;
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-10, a + ' vs ' + b);
function setup(t, x = 72) {
  const patch = { EVOLUTION_RULES: 111, GRID_ROWS: 6, GRID_COLS: 6, GRID_CELL_SIZE: 24,
    WORLD_WIDTH: 144, WORLD_HEIGHT: 144, SENSORY_CONTROL: true, EYE_DETECTION_RADIUS: 52, globalLightMultiplier: 1 };
  const prior = Object.fromEntries(Object.keys(patch).map(k => [k, config[k]]));
  t.after(() => Object.assign(config, prior));
  Object.assign(config, patch);
  const fluid = { scaleX: 1, scaleY: 1, IX: (x,y) => (x+144)%144+144*((y+144)%144),
    densityR: [], densityG: [], densityB: [], reefs: { rocks: [] } };
  const light = new Float64Array(144*144).fill(.004);
  const grid = Array.from({ length: 36 }, () => []);
  const eye = { pos: { x, y: 72 }, radius: 2, nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE };
  const body = { id: 17, massPoints: [eye], spatialGrid: grid, surfaceGenes: { sensitivity: 1 } };
  function scan() { SoftBody.prototype._updateEyeNodes.call(body, fluid, light, dt); }
  return { fluid, light, grid, eye, body, scan };
}

test('gain trades sensitivity against bright adaptation and finite dark recovery', () => {
  assert.equal(receptorGain(0), 1);
  assert.equal(receptorGain(1), 128);
  for (const x of [0,.001,.03,.7,1]) {
    assert.equal(adaptPigment(1,x,1,dt),1);
    assert.equal(receptorSignal(x,1,1,1), x);
  }
  let q = 1;
  for (let i=0; i<60; i++) q = adaptPigment(q,1,128,dt);
  close(q, 1/128);
  assert.ok(receptorSignal(1,128,q,1) < MIN_RESPONSE);
  assert.ok(receptorSignal(.004,128,1,1) > MIN_RESPONSE);
  assert.equal(receptorSignal(0,128,1,1), 0);
  for (let i=0; i<120; i++) q = adaptPigment(q,0,128,dt);
  assert.ok(q > .62 && q < .65);
  assert.ok(receptorSignal(.004,128,q,1) >= MIN_RESPONSE);
  close(receptorSignal(.5,128,q,.4), .4*receptorSignal(.5,128,q,1));
});

test('each eye adapts once per step, even without targets or behind a wall, and can recover in darkness', t => {
  const { eye, body, fluid, light, grid, scan } = setup(t);
  const second = { ...eye, pos: { x: 85, y: 72 } };
  body.massPoints.push(second);
  light[fluid.IX(72,72)] = 1;
  scan();
  close(eye.pigmentReady, adaptPigment(1,1,128,dt));
  close(second.pigmentReady, adaptPigment(1,.004,128,dt));
  const particles = Array.from({ length: 50 }, (_,i) => ({ pos: { x: 88+i/4, y: 72 }, life: 1 }));
  rebuildSpatialGrid({ spatialGrid:grid, softBodyPopulation:[], particles },config);
  fluid.reefs.rocks.push({ x:87, y:72, radius:.4 });
  const previous = eye.pigmentReady;
  scan();
  close(eye.pigmentReady, adaptPigment(previous,1,128,dt));
  assert.equal(eye.seesTarget, false);
  assert.equal(second.seesTarget, false);
  fluid.reefs.rocks.length=0;
  for(let i=0;i<12;i++)scan();
  assert.equal(eye.seesTarget, false);
  assert.equal(second.seesTarget, true);
  const old = eye.pigmentReady;
  config.globalLightMultiplier = 0;
  scan();
  assert.ok(eye.pigmentReady > old);
  assert.equal(second.eyeIrradiance,0);
  assert.equal(second.eyeTransmission,0);
  assert.equal(second.seesTarget,false);
});

for (const x of [72, 141]) test('competing particle and seed use one exposure at x=' + x, t => {
  const { fluid,light,grid,eye,body,scan } = setup(t,x);
  const seed = { kind:'seed', x:(x+8)%144, y:72, coat:.28, get embryo() { throw Error('woke seed'); } };
  const food = { pos:{ x:(x+20)%144,y:72 }, life:1 };
  rebuildSpatialGrid({ spatialGrid:grid, softBodyPopulation:[], particles:[food] },config);
  const meals = seedMeals([seed],{},config);
  meals.reset(dt,1,1);
  meals.index(0,seed,seed.x,seed.y);
  grid.seedSight = meals.sight;
  light[fluid.IX(seed.x,seed.y)] = .00001;
  scan();
  assert.equal(eye.eyeSeedCoat,-1);
  close(eye.nearestTargetMagnitude,20/52);
  close(eye.eyeIrradiance,.004);
  light[fluid.IX(seed.x,seed.y)] = .003;
  scan();
  assert.equal(eye.eyeSeedCoat,.28);
  close(eye.nearestTargetMagnitude,8/52);
  close(eye.eyeIrradiance,.003);
  const signal = receptorSignal(.003,128,eye.pigmentReady,1);
  close(eye.eyeTransmission,signal);
  const readings = sampleOrganSenses(body,eye,fluid,light,[],0,0);
  close(readings[11],signal);
  close(readings[13],signal);
  close(readings[10],.004);
  assert.ok(readings[3]+readings[4]+readings[5] > 0);
});

test('a rock or rejected ray cannot overwrite an accepted measurement, and dye precedes saturation', t => {
  const { fluid, light, eye } = setup(t);
  const target = { x:80, y:72 };
  config.globalLightMultiplier = 1.5;
  light[fluid.IX(80,72)] = 1;
  for (let x=72; x<80; x++) fluid.densityR[fluid.IX(x,72)] = 255;
  exposeEye(eye,fluid,light,16,dt);
  assert.ok(sightPosition(eye,target,fluid,[],light,16));
  const raw = 1.5*Math.exp(-.135*8);
  close(eye.eyeIrradiance,raw);
  close(eye.eyeTransmission,receptorSignal(raw,16,eye.pigmentReady,1));
  const before = { ...eye };
  assert.equal(sightPosition(eye,target,fluid,[{x:75,y:72,radius:1}],light,16),false);
  assert.deepEqual(eye,before);
});

test('body eye and sight marks use pre-motion coordinates and the shortest periodic image', t => {
  const { body,eye,grid,scan }=setup(t,141);
  eye.eyeTargetType=EyeTargetType.FOREIGN_BODY_POINT;
  grid[18].push({type:'softbody_point',bodyRef:{id:23},pointRef:{pos:{x:5,y:72}}});
  scan();
  assert.ok(eye.seesTarget);
  eye.pos.x = 118;
  const world = {rules:111, living:new Map([[17,body]]), width:144,height:144};
  const view = {w:500,h:300,x:0,y:72,z:2};
  const [ray] = scanRays(world,view,body);
  close(ray.x,244);
  close(ray.y,150);
  close(ray.x+ray.length,260);
  assert.ok(ray.dim);
  const data = inspectEyes(body,111);
  assert.match(visionPanel(body,data,()=>'',111),/Other animal at/);
  eye.eyeTransmission = 0;
  assert.ok(data.eyes[0].signal > MIN_RESPONSE);
  Object.assign(world,{ buffers:[], selectedId:17, development:{ vision:data } });
  assert.deepEqual(scanRays(world,view,body),[ray]);
  world.selectedId=18;
  assert.deepEqual(scanRays(world,view,body),[]);
  assert.equal(visionPanel(body,data,()=>'',110),'');
  data.eyes[0].light=.029999;
  assert.match(visionPanel(body,data,()=>'',111),/&lt;3\.00%/);
  data.eyes[0].light='<script>';
  assert.equal(visionPanel(body,data,()=>'',111),'');
});
