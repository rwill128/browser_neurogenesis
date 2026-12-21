import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, EyeTargetType } from '../../js/classes/constants.js';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { watchMembranes, lastMembraneSample } from '../../sim-server/public/observatory/membraneHistory.mjs';
import { membraneSignals } from '../../sim-server/public/observatory/membraneSampleView.mjs';
import { validSites, validChanges } from '../../sim-server/public/observatory/traceSiteView.mjs';
import { prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { seedChemistry, sampleChemistry } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { combineEyes, neuralSight } from '../../sim-server/public/full-sim/js/classes/eyeMotion.mjs';
import { ORGAN_INPUTS, sampleOrganSenses, sampleBodySenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { strongestFringe } from '../../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { validEyeState } from '../../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { changeSignal } from '../../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';

const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-12, a+' vs '+b);
const dt = 1/60;
function setup(t, x=72) {
  const patch = { EVOLUTION_RULES:150, GRID_ROWS:6, GRID_COLS:6, GRID_CELL_SIZE:24,
    WORLD_WIDTH:144, WORLD_HEIGHT:144, SENSORY_CONTROL:true, EYE_DETECTION_RADIUS:52, globalLightMultiplier:1 };
  const old = Object.fromEntries(Object.keys(patch).map(k => [k,config[k]]));
  t.after(() => Object.assign(config,old));
  Object.assign(config,patch);
  const field = () => new Float64Array(144*144);
  const f = { scaleX:1, scaleY:1, size:144, IX:(x,y) => (x+144)%144+144*((y+144)%144),
    densityR:field(), densityG:field(), densityB:field(), reefs:{rocks:[]} };
  const light = field().fill(.24);
  const grid = Array.from({length:36}, () => []);
  const eye = { pos:{x,y:72}, radius:2, nodeType:N.EYE, eyeTargetType:EyeTargetType.PARTICLE,
    policyOrigin:'locus/0', localReserve:10 };
  const twin = { ...eye, policyOrigin:'locus/1' };
  const b = { id:17, currentMaxEnergy:20, massPoints:[eye,twin], springs:[], spatialGrid:grid,
    surfaceGenes:{ sensitivity:0, directionality:0 } };
  return { eye, twin, b, f, grid, field, light };
}

for (const x of [72,141]) test('drained eye loses dim seed, then bright particle, and recovers at x='+x, t => {
  const { eye,twin,b,f,grid,light } = setup(t,x);
  const seed = { kind:'seed', x:(x+8)%144, y:72, coat:.28 };
  const food = { pos:{x:(x+20)%144,y:72}, life:1 };
  rebuildSpatialGrid({ spatialGrid:grid, softBodyPopulation:[], particles:[food] },config);
  const meals = seedMeals([seed],{},config);
  meals.reset(dt,1,1);
  meals.index(0,seed,seed.x,seed.y);
  grid.seedSight = meals.sight;
  light[f.IX(seed.x,seed.y)] = .04;
  const hits = [];
  grid.observeFood = { sight:(body,p) => hits.push(p) };
  function scan(reserve) {
    eye.localReserve = reserve;
    prepareTissuePower(b);
    SoftBody.prototype._updateEyeNodes.call(b,f,light,dt,true);
    assert.ok(validEyeState(eye,true,0));
    assert.equal(twin.eyeSeedCoat,.28);
    close(twin.eyeTransmission,.04);
    return sampleOrganSenses(b,eye,f,light,[],0,0);
  }
  const full = scan(10);
  assert.equal(eye.eyeSeedCoat,.28);
  assert.ok(full[3]+full[4]+full[5] > 0);
  const weak = scan(4.5);
  assert.equal(eye.eyeSeedCoat,-1);
  close(eye.nearestTargetMagnitude,20/52);
  close(eye.eyeIrradiance,.24);
  for (const i of [10,11,13]) close(weak[i],.12);
  close(weak[15],.12*(1-20/52));
  const empty = scan(0);
  assert.equal(eye.seesTarget,false);
  assert.equal(eye.eyeDyeIndex,-1);
  for (const i of [3,4,5,10,11,12,13,15]) close(empty[i],0);
  assert.deepEqual(scan(10),full);
  assert.deepEqual(hits,[eye]);
});

test('dye concentration, bearing and reflex fade together and recover in unchanged water', t => {
  const { eye,b,f } = setup(t);
  b.chemistry = seedChemistry(() => 0);
  b.dyeReceptors = [{ enabled:true, policyOrigin:eye.policyOrigin, target:eye.eyeTargetType,
    hue:1/3, drive:1, steer:1, inputs:[1,0,0], inherited:[1,0,0,0,1,0] }];
  f.densityG[f.IX(72,72)] = 24;
  f.densityG[f.IX(73,72)] = 64;
  function sense(reserve) {
    eye.localReserve = reserve;
    prepareTissuePower(b);
    sampleChemistry(b,f,dt);
    return combineEyes(b);
  }
  const full = sense(10);
  assert.ok(full.x > 0);
  close(full.drive,.75);
  const weak = sense(4.5);
  close(weak.drive,full.drive/2);
  close(weak.x,full.x/2);
  const learned = neuralSight(b,weak,1,0,0);
  close(learned.drive,weak.drive);
  close(learned.turn,weak.x/Math.PI);
  close(learned.hidden[0],weak.drive);
  assert.equal(sense(0),undefined);
  assert.deepEqual([eye.dyeSignal,eye.dyeX,eye.dyeY],[0,0,0]);
  assert.deepEqual(neuralSight(b,weak,1,0,0),{drive:0,turn:0,hidden:[0,0,0,0]});
  assert.deepEqual(sense(10),full);
});

test('a particle just outside a drained mouth gives no fringe feedback until supply returns', t => {
  const { b,f,grid,light } = setup(t);
  const mouth = { nodeType:N.EATER, pos:{x:72,y:72}, radius:2 };
  b.massPoints[0] = mouth;
  b.surfaceGenes.fringe = 1;
  const food = { pos:{x:76,y:72}, radius:1, life:1 };
  rebuildSpatialGrid({spatialGrid:grid, softBodyPopulation:[], particles:[food]},config);
  for (const [reserve,expected] of [[10,.5],[4.5,.25],[0,0],[10,.5]]) {
    mouth.localReserve = reserve;
    prepareTissuePower(b);
    const row = [];
    sampleBodySenses(b,f,light,row,0,0);
    close(strongestFringe(b.massPoints,row,ORGAN_INPUTS),expected);
  }
});

test('food trace adapts to water, without mistaking a power loss or restart for a food gradient', t => {
  const { b,f,light,field,grid } = setup(t);
  const p = { nodeType:N.SWIMMER, pos:{x:72,y:72}, radius:1, shell:.1, reefContact:{pressure:.6} };
  b.massPoints[0] = p;
  b.surfaceGenes = { chemoreception:.5, tracePolarity:.5, traceMemory:.5, breadth:.5, affinity:.5 };
  b.nutrientField = field().fill(.4);
  b.tunedDepth = .3;
  f.depthField = field().fill(.3);
  f.foodTrace = field().fill(.02);
  f.densityG.fill(24);
  const world = { rules:150, state:{simulationStep:1, spatialGrid:grid}, fluid:f, tick:1 };
  const watch = watchMembranes(world);
  const brain = { softBody:b, brainNode:{neuronData:{policyLayout:{}}} };
  function sense(reserve,observe = true) {
    p.localReserve = reserve;
    prepareTissuePower(b);
    const row = [];
    sampleBodySenses(b,f,light,row,0,0,null,observe);
    if (observe) watch(brain,row);
    return row;
  }
  const full = sense(10), weak = sense(4.5);
  for (const i of [1,3,4,10]) {
    assert.ok(full[i] > 0);
    close(weak[i],full[i]/2);
  }
  close(weak[5],0);
  f.foodTrace.fill(.34);
  const moved = sense(4.5);
  assert.ok(moved[5] > 0);
  close(moved[5],.5*changeSignal(moved[4]*2,full[4]));
  const prior = p.traceBaseline;
  sense(0,false);
  assert.equal(p.traceBaseline,prior);
  const sample = lastMembraneSample(world,b), { trace } = sample;
  assert.deepEqual(trace.power,[.5,1]);
  assert.ok(validSites(trace,150) && validChanges(trace,150));
  assert.ok(!validSites(trace,149) && !validSites({...trace,power:[1,1]},150));
  assert.match(membraneSignals(sample,150,1,b.id).html,/Power at sample <b>50%/);
  const empty = sense(0);
  for (const i of [1,3,4,5,10]) close(empty[i],0);
  close(empty[6],1);
  close(empty[9],.6);
  assert.equal(p.traceBaseline,undefined);
  const paused = lastMembraneSample(world,b).trace;
  assert.ok(validSites(paused,150) && validChanges(paused,150));
  f.foodTrace.fill(.6);
  const recovered = sense(10);
  assert.ok(recovered[4] > 0);
  close(recovered[5],0);
  assert.equal(lastMembraneSample(world,b).trace.power,undefined);
});
