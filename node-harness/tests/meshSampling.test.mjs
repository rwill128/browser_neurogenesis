import assert from 'node:assert/strict';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import config from '../../js/config.js';
import { Vec2 } from '../../sim-server/public/full-sim/js/utils.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { measureSelfMotion } from '../../sim-server/public/full-sim/js/classes/selfMotion.mjs';
import { cellPool, sampleCells } from '../../sim-server/public/observatory/cellSampling.mjs';

const dt = 1/60;
function setup(t) {
  const old = { ...config };
  t.after(() => Object.assign(config, old));
  Object.assign(config, {
    EVOLUTION_RULES: 192, IS_WORLD_WRAPPING: true, FORCE_ALL_SPRINGS_RIGID: false,
    INTRA_BODY_REPULSION_SKIP_CONNECTED: false, INTRA_BODY_REPULSION_STRENGTH: 450,
    INTRA_BODY_REPULSION_RADIUS_FACTOR: .95,
  });
  const wakes = [], jobs = [];
  const field = Object.assign(Object.create(FluidField.prototype), {
    solver: { worker:true }, periodic:true, size:8, scaleX:4, scaleY:3,
    land:new Float32Array(64), Vx:new Float32Array(new SharedArrayBuffer(256)).fill(.4),
    Vy:new Float32Array(new SharedArrayBuffer(256)).fill(-.3),
    addVelocity(x,y,u,v,i) { wakes.push([x,y,u,v,i]); },
  });
  const worker = { postMessage(job) { jobs.push(structuredClone(job)); } };
  const pool = cellPool(field, [worker,worker], { stats:{workers:2} }, 1);
  function predict(bodies, target = pool, step = dt) {
    target.launch(bodies, step, config);
    for (const job of jobs.splice(0).reverse()) sampleCells(field, job);
    return target.collect();
  }
  return { wakes, field, pool, predict, worker };
}

function mesh(x) {
  const points = [[x,2],[x+8,2],[x+4,2.8]].map(([px,py], i) =>
    Object.assign(MassPoint.forRestore(), {
      pos:new Vec2(px,py), prevPos:new Vec2(px-.01*i,py+.12*i), force:new Vec2(),
      movementType:1, isGrabbing:false, mass:1, invMass:1, radius:1,
      linkCount:i === 1 ? 2 : 1, rigidLinkCount:i === 2 ? 0 : 1,
    }));
  const [a,b,c] = points;
  const springs = [a,c].map((p1, i) => Object.assign(Spring.forRestore(), {
    p1,p2:b, isRigid:i === 0, girth:.4, flex:.6, stiffness:160, dampingFactor:4, restLength:i ? 4 : 7,
  }));
  return Object.assign(SoftBody.forRestore(), {
    massPoints:points, springs, bends:[{a,b:c,c:b,cos:.8,sin:.6,k:1,count:1}],
    numJetNodes:0, numEmitterNodes:0, numSwimmerNodes:0,
    fluidEntrainment:.18, fluidCurrentStrength:5.5, waterCoupling:.4,
    _tempVec1:new Vec2(), _tempVec2:new Vec2(), _tempVec3:new Vec2(),
    rigidConstraintProjectionCorrections:2, rigidConstraintProjectionMaxRelativeError:.1,
    motionGuardAccelerationClampEvents:0, motionGuardMaxAccelerationBefore:0,
    motionGuardVelocityClampEvents:0, motionGuardMaxVelocityBefore:0,
  });
}

// Track the original live objects across turns. The serial twins share the
// same water but never pass through the worker, even when their slots move.
function compareTurn(env, pairs, pool = env.pool, afterPrediction) {
  const { field, wakes, predict } = env;
  const before = pool.stats.meshBodies ?? 0;
  const batch = predict(pairs.map(([live]) => live), pool);
  if (afterPrediction) for (const pair of pairs) pair.forEach(afterPrediction);
  for (const [,ref] of pairs) ref._performPhysicalUpdates(dt, field, {}, null);
  const expected = wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v,field.IX(x,y)]);
  for (const [slot,[live,ref]] of pairs.entries()) {
    live._performPhysicalUpdates(dt, field, {}, batch.at(slot, live.massPoints));
    assert.deepEqual(live, ref);
  }
  assert.equal(pool.stats.meshBodies - before, afterPrediction ? 0 : pairs.length);
  assert.deepEqual(wakes.splice(0), expected);
}

test('a resident mesh retains its plan and pose, but resamples water and accepts corrected motion', t => {
  const env = setup(t), pair = [mesh(2),mesh(2)], stats = env.pool.stats;
  compareTurn(env,[pair]);
  env.field.Vx.fill(-.6);
  compareTurn(env,[pair]);
  assert.equal(stats.meshReused,1);
  assert.equal(stats.meshResumed,1);
  for (const b of pair) b.massPoints[1].prevPos.y += .12;
  compareTurn(env,[pair]);
  for (const b of pair) b.massPoints[0].pos.x -= .25;
  compareTurn(env,[pair]);
  compareTurn(env,[pair]);
  assert.equal(stats.meshReused,4);
  assert.equal(stats.meshResumed,2);
});

test('resident links preserve rigid projection and adapt their substeps to dt and topology changes', t => {
  const { field, pool, predict, wakes } = setup(t);
  const live = mesh(2), ref = mesh(2);
  for (const b of [live, ref]) b.springs[1].stiffness = 3200;
  const advance = SoftBody.prototype._advanceMesh, subdivisions = [];
  t.mock.method(SoftBody.prototype, '_advanceMesh', function(h, steps, first, terrain, cells) {
    if (first) subdivisions.push(steps);
    return advance.call(this, h, steps, first, terrain, cells);
  });
  function turn(step, expected) {
    const before = pool.stats.meshBodies ?? 0;
    const batch = predict([live], pool, step);
    ref._performPhysicalUpdates(step, field, {}, null);
    const reference = wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v]);
    live._performPhysicalUpdates(step, field, {}, batch.at(0,live.massPoints));
    assert.equal(pool.stats.meshBodies, before+1);
    assert.deepEqual(subdivisions.splice(0), [expected, expected]);
    assert.deepEqual(wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v]), reference);
    assert.deepEqual(live, ref);
  }
  turn(dt, 1);
  turn(2*dt, 2);
  turn(2*dt, 2);
  turn(dt, 1);
  assert.equal(pool.stats.meshReused, 3);
  // A replacement with the same counts moves the rigid support to the
  // other end of the chain and changes the stiffness limit.
  for (const b of [live, ref]) {
    b.springs = b.springs.slice();
    b.springs[0].isRigid = false;
    b.springs[1].isRigid = true;
    b.springs[1].stiffness = 160;
    b.massPoints[0].rigidLinkCount = 0;
    b.massPoints[2].rigidLinkCount = 1;
  }
  turn(2*dt, 1);
  assert.equal(pool.stats.meshReused, 3);
});

test('rhythms can read worker translation until an impulse, pin or new cell changes the sample', t => {
  const env = setup(t), body = mesh(2), points = body.massPoints;
  points[1].mass = 1.7;
  const cells = env.predict([body]).at(0,points);
  const velocity = [], reference = [];
  measureSelfMotion(body,reference);
  assert.ok(cells.translation(points,velocity));
  assert.deepEqual(velocity,reference.slice(0,2));
  points[1].ageTicks = 0;
  assert.equal(cells.translation(points,velocity),false);
  points[1].ageTicks = 1;
  points[1].isGrabbing = true;
  assert.ok(points[1].isFixed);
  assert.equal(cells.translation(points,velocity),false);
  points[1].isGrabbing = false;
  points[1].prevPos.x += .001;
  assert.equal(cells.translation(points,velocity),false);
});

test('carry changing external forces into resident meshes and reject loads added after dispatch', t => {
  const env = setup(t), pair = [mesh(2),mesh(2)];
  for (const sign of [1,-1,0]) {
    for (const b of pair) {
      b.massPoints[0].force.x = 30 * sign;
      b.massPoints[1].force.y = -12 * sign;
    }
    compareTurn(env,[pair]);
  }
  assert.equal(env.pool.stats.meshResumed,2);
  compareTurn(env,[pair],env.pool,b => { b.massPoints[2].force.y += 40; });
  compareTurn(env,[pair]);
});

test('a swimming gripper can use worker physics in open water and retains the land guard', t => {
  const env = setup(t), pair = [mesh(2),mesh(2)];
  config.DYE_ECOLOGY_ENABLED = false;
  for (const b of pair) {
    b.numSwimmerNodes = 1;
    b.motorImpulseMagnitudeCap = 2;
    Object.assign(b.massPoints[0],{nodeType:N.SWIMMER,canBeGrabber:true,isGrabbing:true,
      reefGripOnly:true,swimmerActuation:{magnitude:.6,angle:-.5},localPower:.7});
  }
  compareTurn(env,[pair]);
  // Aging changes thrust, but the gripping pad still uses full local power.
  for (const b of pair) b.massPoints[0].senescenceScale = .5;
  compareTurn(env,[pair],env.pool,() => {});
  env.field.land = null;
  const open = cellPool(env.field,[env.worker],{stats:{workers:1}},1);
  compareTurn(env,[pair],open);
  compareTurn(env,[pair],open);
  assert.equal(open.stats.meshResumed,1);
});

test('resident motors and muscle follow new commands, clear idle exhaust and reject a late turn', t => {
  const env = setup(t), pair = [mesh(2),mesh(2)], stats = env.pool.stats;
  Object.assign(config,{DYE_ECOLOGY_ENABLED:false, CONTRACTILE_SPRINGS:true});
  const recoil = new Map(pair.map(b=>[b,[]]));
  const grid = {
    observeRecoil(b,p,...values) { recoil.get(b).push([b.massPoints.indexOf(p), ...values]); },
    observeBiteFlow: { recoil(p,x,y) {
      const b = pair.find(b=>b.massPoints.includes(p));
      recoil.get(b).push([x,y]);
    }},
  };
  for (const b of pair) {
    b.spatialGrid = grid;
    const [jet,swimmer] = b.massPoints;
    b.numJetNodes = b.numSwimmerNodes = 1;
    b.motorImpulseMagnitudeCap = 2;
    Object.assign(jet,{nodeType:N.JET, currentExertionLevel:.7, maxEffectiveJetVelocity:1,
      jetData:{currentMagnitude:1.4,currentAngle:.2}, senescenceScale:.8});
    Object.assign(swimmer,{nodeType:N.SWIMMER, swimmerActuation:{magnitude:.6,angle:-.5}, localPower:.7});
    b.muscles = [b.springs[1]];
    b.springs[1].muscleTension = 4;
    b.observation = {firstMeals:{current:0}};
  }
  const [jet,swimmer] = pair[0].massPoints;
  function turn(change) {
    compareTurn(env,[pair],env.pool,change);
    assert.deepEqual(recoil.get(pair[0]),recoil.get(pair[1]));
    assert.deepEqual(pair[0].massPoints.map(motorFlow),pair[1].massPoints.map(motorFlow));
  }
  turn();
  assert.equal(recoil.get(pair[0]).length,4);
  assert.ok(motorFlow(jet).x > 0 && motorFlow(swimmer).x < 0);
  assert.ok(pair[0].springs[1].lengthAtActivation > 0);
  for (const b of pair) {
    b.massPoints[0].jetData.currentAngle = Math.PI;
    b.massPoints[1].swimmerActuation.magnitude = 0;
    b.springs[1].muscleTension = 0;
  }
  turn();
  assert.ok(motorFlow(jet).x < 0);
  assert.deepEqual(motorFlow(swimmer),{x:0,y:0});
  env.field.Vx.fill(1.2);
  turn();
  assert.deepEqual(motorFlow(jet),{x:0,y:0});
  assert.equal(stats.meshResumed,2);
  env.field.Vx.fill(.1);
  turn(b => { b.massPoints[0].jetData.currentAngle = Math.PI/2; });
  assert.ok(motorFlow(jet).y > 0);
  turn();
  assert.equal(stats.meshBodies,4);
});

test('same-sized meshes keep their own material across slot swaps, pool changes and buffer growth', t => {
  const env = setup(t);
  const other = cellPool(env.field,[env.worker],{stats:{workers:1}},1);
  function pair(stiffness) {
    const twins = [mesh(3),mesh(3)];
    for (const b of twins) b.springs[1].stiffness = stiffness;
    return twins;
  }
  const a = pair(120), b = pair(370), c = pair(680);
  compareTurn(env,[a,b]);
  compareTurn(env,[c],other);
  compareTurn(env,[b,a]);
  compareTurn(env,[c],other);
  const many = Array.from({length:320}, (_,i) => pair(160+i));
  compareTurn(env,[a,...many,b]);
  compareTurn(env,[pair(410),b]);
  compareTurn(env,[b,a]);
});

test('a matching pose cannot transfer a pending spring solve to a new body or point array', t => {
  const { pool, field, predict, wakes } = setup(t);
  for (const replace of [
    b => Object.assign(SoftBody.forRestore(),b),
    b => { b.massPoints = b.massPoints.slice(); return b; },
  ]) {
    const original = mesh(3), ref = mesh(3);
    const batch = predict([original]);
    const live = replace(original);
    live._performPhysicalUpdates(dt,field,{},batch.at(0,live.massPoints));
    const actual = wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v]);
    ref._performPhysicalUpdates(dt,field,{},null);
    assert.deepEqual(live,ref);
    assert.deepEqual(actual,wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v]));
    assert.equal(pool.stats.meshBodies,0);
  }
});

test('worker integrates the same soft and rigid links, bends, supports, footing and ordered wakes', t => {
  const { wakes, field, pool, predict } = setup(t);
  for (const land of [0, .6, 1, 0]) {
    field.land.fill(land);
    const live = [mesh(-2),mesh(11)], control = [mesh(-2),mesh(11)];
    const batch = predict(live);
    assert.deepEqual(live, control);
    const count = pool.stats.meshBodies;
    for (const b of control) b._performPhysicalUpdates(dt, field, {}, null);
    const reference = wakes.splice(0);
    for (const [i,b] of live.entries()) b._performPhysicalUpdates(dt, field, {}, batch.at(i,b.massPoints));
    assert.equal(pool.stats.meshBodies, count + live.length);
    assert.ok(control[0].rigidConstraintProjectionCorrections > 2);
    assert.deepEqual(live, control);
    assert.deepEqual(wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v]), reference.map(([x,y,u,v]) => [x,y,u,v]));
    assert.equal(!!reference.length, land < 1);
  }
});

test('a load, new muscle command, grip, wound or cut invalidates the entire prediction before any wake', t => {
  const { wakes, field, pool, predict } = setup(t);
  for (const change of [
    b => { b.massPoints[1].force.x = 1; },
    b => { b.springs[1].muscleTension = 2; },
    b => { b.massPoints[0].isGrabbing = true; },
    b => { b.massPoints[0].detached = true; },
    b => { b.massPoints[1].rigidLinkCount = 0; },
    b => { b.springs[1].fray = .2; },
    b => { b.springs.pop(); b.bends = null; },
  ]) {
    const live = mesh(5), control = mesh(5);
    const batch = predict([live]);
    change(live);
    change(control);
    control._performPhysicalUpdates(dt, field, {}, null);
    const reference = wakes.splice(0);
    live._performPhysicalUpdates(dt, field, {}, batch.at(0, live.massPoints));
    assert.equal(pool.stats.meshBodies, 0);
    assert.deepEqual(live, control);
    assert.deepEqual(wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v]), reference.map(([x,y,u,v]) => [x,y,u,v]));
  }
});

test('a live worker rebuilds a grown mesh and a replacement brace after a cut', async t => {
  const { field, wakes } = setup(t);
  const entry = new URL('../../sim-server/public/observatory/particleWorker.mjs', import.meta.url);
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(`
    import { parentPort } from 'node:worker_threads';
    globalThis.self = { postMessage: value => parentPort.postMessage(value) };
    await import(${JSON.stringify(entry.href)});
    parentPort.on('message', data => {
      self.onmessage({data});
      if (data.cells) parentPort.postMessage('done');
    });
  `)));
  t.after(() => worker.terminate());
  const { size, scaleX, scaleY, periodic, land } = field;
  land.fill(.25);
  const ready = once(worker, 'message');
  worker.postMessage({ startup:{size,scaleX,scaleY,periodic,land} });
  assert.deepEqual(await ready, ['ready']);
  const pool = cellPool(field, [worker], { stats:{workers:1} }, 1);
  const live = mesh(-1), control = mesh(-1);
  async function step(accepted) {
    const done = once(worker, 'message');
    pool.launch([live], dt, config);
    assert.deepEqual(await done, ['done']);
    const batch = pool.collect(), before = pool.stats.meshBodies;
    control._performPhysicalUpdates(dt, field, {}, null);
    const expected = wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v,field.IX(x,y)]);
    live._performPhysicalUpdates(dt, field, {}, batch.at(0, live.massPoints));
    assert.equal(pool.stats.meshBodies - before, +accepted);
    assert.deepEqual(live, control);
    assert.deepEqual(wakes.splice(0), expected);
  }
  await step(true);
  await step(true);
  assert.equal(pool.stats.meshReused,1);
  assert.equal(pool.stats.meshResumed,1);
  for (const b of [live,control]) {
    const p = mesh(1).massPoints[0];
    p.pos.y = p.prevPos.y = 6;
    b.massPoints.push(p);
    b.springs.push(Object.assign(Spring.forRestore(), b.springs[1], {p1:p}));
    b.maturation = { active:{ point:p, elapsed:.2, seconds:.5 } };
  }
  await step(false);
  for (const b of [live,control]) {
    const p = b.maturation.active.point;
    p.mass = 2;
    p.invMass = .5;
    p.radius = 1.25;
    b.springs[2].restLength = 6;
    b.maturation = null;
  }
  await step(true);
  for (const b of [live,control]) {
    const prior = b.springs[2];
    prior.detached = true;
    b.springs = b.springs.filter(s => !s.detached);
    b.springs.push(Object.assign(Spring.forRestore(), prior, {detached:false, stiffness:380, flex:.3}));
  }
  await step(true);
  await step(true);
  assert.ok(pool.stats.meshResumed >= 2);
});

test('late mesh work cannot commit a stale pose or borrow a new buffer', t => {
  const { field } = setup(t), pending = [];
  const pool = cellPool(field,[{postMessage:job=>pending.push(job)}],{stats:{workers:1}},1);
  const live = mesh(2), control = mesh(2);
  function completeTurn() {
    pool.launch([live], dt, config);
    sampleCells(field, pending.shift());
    const batch = pool.collect();
    live._performPhysicalUpdates(dt, field, {}, batch.at(0,live.massPoints));
    control._performPhysicalUpdates(dt, field, {}, null);
    assert.deepEqual(live, control);
  }
  completeTurn();
  pool.launch([live], dt, config);
  assert.equal(pool.collect(), undefined);
  live.massPoints[0].prevPos.x = control.massPoints[0].prevPos.x = 1.7;
  pool.launch([live], dt, config);
  assert.equal(pending.length, 1);
  sampleCells(field, pending.shift());
  assert.equal(pool.collect(), undefined);
  completeTurn();
  completeTurn();
  assert.equal(pool.stats.meshBodies, 3);
  assert.equal(pool.stats.meshResumed, 1);
});

test('an acceleration clamp is resolved on the live body with intact guard counters', t => {
  const { field, pool, predict } = setup(t);
  config.PHYSICS_MOTION_GUARD_ENABLED = true;
  config.PHYSICS_MAX_ACCELERATION_MAGNITUDE = .001;
  const live = mesh(4), control = mesh(4);
  const batch = predict([live]);
  live._performPhysicalUpdates(dt, field, {}, batch.at(0, live.massPoints));
  control._performPhysicalUpdates(dt, field, {}, null);
  assert.equal(pool.stats.meshCandidates, 1);
  assert.equal(pool.stats.meshBodies, 0);
  assert.ok(live.motionGuardAccelerationClampEvents > 0);
  assert.deepEqual(live, control);
});

test('a staged hinge pays the pivot, shell and dye once even if the motion signal arrives late', t => {
  const { field,wakes } = setup(t);
  config.DYE_ECOLOGY_ENABLED = false;
  const pending = [], dye = [];
  const pool = cellPool(field,[{postMessage:job=>pending.push(structuredClone(job))}],{stats:{workers:1}},1);
  field.addDensity = (...args)=>dye.push(args);
  field.land.fill(.15);
  const live = mesh(2), control = mesh(2), noop = ()=>{};
  function prepare() {
    this.commands++;
    this.creatureEnergy -= .01;
    this.bends[0].flexor.effort = this.commands === 2 ? -.8 : .8;
    return {};
  }
  for (const body of [live,control]) {
    Object.assign(body,{ motionGene:{}, commands:0, creatureEnergy:60, energyCostFromBaseNodes:0,
      surfaceGenes:{hardness:.4,toxin:0}, numEmitterNodes:1, emitterStrength:.9,
      _prepareMotion:prepare, _finalizeUpdateAndCheckStability:noop, _attemptGrowthStep:noop });
    for (const p of body.massPoints) Object.assign(p,{coatTarget:.6,localReserve:20});
    Object.assign(body.massPoints[0],{canBeGrabber:true, reefGripOnly:true, isGrabbing:true, localPower:.6});
    Object.assign(body.massPoints[1],{nodeType:N.EMITTER, dyeColor:[.1,.9,.2], currentExertionLevel:.3});
    body.bends[0].flexor = {sign:1,effort:0};
  }
  for (let tick=1; tick<=4; tick++) {
    const late = tick === 2;
    pool.launch([live],dt,config,true);
    sampleCells(field,pending.shift());
    const batch = pool.collect();
    const [plan] = batch.prepareMotion([live],field,dt,{update:()=>Math.random},tick);
    assert.ok(plan.flexors);
    const signal = pending.shift();
    assert.equal(signal.motion,true);
    assert.equal(signal.mesh,undefined);
    if (!late) sampleCells(field,signal);
    control.updateSelf(dt,field,null,null,true);
    const expected = wakes.splice(0).map(([x,y,u,v]) => [x,y,u,v,field.IX(x,y)]);
    const discharge = dye.splice(0);
    live._finishMotion(dt,field,null,batch.at(0,live.massPoints),plan.dye,!!plan.flexors);
    if (late) sampleCells(field,signal);
    assert.deepEqual(live,control);
    assert.deepEqual(wakes.splice(0),expected);
    assert.equal(discharge.length,1);
    assert.deepEqual(dye.splice(0),discharge);
    assert.equal(live.commands,tick);
  }
  assert.equal(pool.stats.meshFlexed,3);
  assert.equal(pool.stats.meshLate,1);
  assert.ok(live.energyCostFromMuscleWork > 0);
  assert.ok(live.massPoints[1].dyeStock > 0);
  assert.ok(live.massPoints[0].shell > 0);
});

test('wounds and changes of topology before commands leave the living body untouched for its turn', t => {
  const { field } = setup(t), messages = [];
  const pool = cellPool(field,[{postMessage:job=>messages.push(structuredClone(job))}],{stats:{workers:1}},1);
  for (const edit of [
    b => { b.springs[0].fray = .05; },
    b => { b.springs[0].armor = .5; b.springs[0].coat = .1; },
    b => { b.springs.push(b.springs[1]); },
    b => { b.bends = []; },
    b => { b.massPoints = b.massPoints.slice(); },
  ]) {
    const live = mesh(3);
    live.motionGene = {};
    live.muscles = [live.springs[1]];
    live._prepareMotion = () => assert.fail('prepared a changed body');
    pool.launch([live],dt,config,true);
    sampleCells(field,messages.shift());
    const batch = pool.collect();
    edit(live);
    const [plan] = batch.prepareMotion([live],field,dt,{update:()=>Math.random},1);
    assert.equal(plan,null);
    assert.equal(messages.length,0);
  }
});

test('a speculative neural stroke cannot delay water and is discarded when the live brain turns', t => {
  config.DYE_ECOLOGY_ENABLED = false;
  const { field,wakes } = setup(t), pending = [];
  const pool = cellPool(field,[{postMessage:job=>pending.push(structuredClone(job))}],{stats:{workers:1}},1);
  const live = mesh(2), control = mesh(2);
  for (const b of [live,control]) {
    b.numSwimmerNodes = 1;
    Object.assign(b.massPoints[1],{nodeType:N.SWIMMER,swimmerActuation:{magnitude:.5,angle:.3}});
  }
  for (let tick=1; tick<=2; tick++) {
    pool.launch([live],dt,config,true);
    sampleCells(field,pending.shift());
    const batch = pool.collect();
    assert.ok(batch.at(0,live.massPoints));
    const prepared = batch.prepareMotion([live],field,dt,{update:()=>assert.fail('neural decision moved')},tick);
    assert.equal(prepared[0],null);
    const signal = pending.shift();
    assert.equal(signal.motion,true);
    sampleCells(field,signal);
    if (tick===2) for (const b of [live,control]) b.massPoints[1].swimmerActuation.angle = -2;
    control._performPhysicalUpdates(dt,field,{},null);
    const expected = wakes.splice(0).map(([x,y,u,v])=>[x,y,u,v,field.IX(x,y)]);
    live._performPhysicalUpdates(dt,field,{},batch.at(0,live.massPoints));
    assert.deepEqual(wakes.splice(0),expected);
    assert.deepEqual(live,control);
    assert.equal(pool.stats.meshBodies,1);
  }
});

test('water arriving during sensing still feeds motion once, but a missed final deadline expires', t => {
  const { field } = setup(t), pending = [];
  const pool = cellPool(field,[{postMessage:job=>pending.push(job)}],{stats:{workers:1}},1);
  const body = mesh(2);
  pool.launch([body],dt,config);
  assert.equal(pool.collect(true),undefined);
  sampleCells(field,pending.shift());
  const batch = pool.collect();
  body._performPhysicalUpdates(dt,field,{},batch.at(0,body.massPoints));
  assert.equal(pool.stats.meshBodies,1);
  assert.equal(pool.stats.missed,0);
  assert.equal(pool.collect(),undefined);
  pool.launch([body],dt,config);
  assert.equal(pool.collect(true),undefined);
  assert.equal(pool.collect(),undefined);
  sampleCells(field,pending.shift());
  assert.equal(pool.collect(),undefined);
  assert.equal(pool.stats.missed,1);
  assert.equal(pool.stats.predicted,3);
});

test('resident feet respond to each paid stroke, idle, lose ground and reject stale commands without wakes', t => {
  const env = setup(t), pair = [mesh(2),mesh(2)];
  config.EVOLUTION_RULES = 198;
  env.field.land.fill(1);
  for (const b of pair) {
    b.numFootNodes=1;
    Object.assign(b.massPoints[0], {nodeType:N.FOOT, movementType:2, footActuation:{magnitude:.5,angle:0}});
  }
  compareTurn(env,[pair]);
  for(const b of pair)b.massPoints[0].footActuation.angle = -Math.PI/2;
  compareTurn(env,[pair]);
  assert.equal(env.pool.stats.meshResumed,1);
  for(const b of pair)b.massPoints[0].footActuation.magnitude = 0;
  compareTurn(env,[pair]);
  env.field.land.fill(0);
  compareTurn(env,[pair]);
  env.field.land.fill(1);
  compareTurn(env,[pair],env.pool,b=>b.massPoints[0].footActuation.magnitude=.75);
  compareTurn(env,[pair],env.pool,b=>b.massPoints[0].footActuation.angle=1);
});

// Keep independent decoder caches per lane. The serial twin always reads
// the live maps and tissue directly, including edits made after dispatch.
function metabolism(t, land = true) {
  const {field} = setup(t);
  Object.assign(config, { EVOLUTION_RULES:204, DYE_ECOLOGY_ENABLED:false, RED_DYE_POISON_STRENGTH:0,
    BASE_NODE_EXISTENCE_COST:1.2, globalNutrientMultiplier:1.1, PHOTOSYNTHETIC_NODE_ENERGY_COST:.13 });
  field.depthField = new Float32Array(new SharedArrayBuffer(256)).fill(.4);
  field.nutrientField = new Float32Array(new SharedArrayBuffer(256)).fill(.75);
  if (land) field.land.fill(.6);
  else delete field.land;
  const workers = [0,1].map(() => {
    const lane = Object.create(field);
    return { postMessage(job) { sampleCells(lane,structuredClone(job)); } };
  });
  const pool = cellPool(field, workers, {stats:{workers:2}}, 1, field);
  function pair(x) {
    return [mesh(x),mesh(x)].map(body => {
      Object.assign(body, {
        creatureEnergy:50, currentMaxEnergy:100, nutrientField:field.nutrientField, tunedDepth:.3,
        chemistry:{Amber:.3, Cyan:.6, Red:.4, Violet:.1},
        surfaceGenes:{optimum:.3, breadth:.5, plasticity:.4, affinity:.2, recycling:.5},
        energyCostFromBaseNodes:0, energyCostFromPhotosyntheticNodes:0, energyCostFromPredatorNodes:0,
        energyCostFromActuationEvents:0, energyGainedFromPhotosynthesis:0,
      });
      for (const edge of body.springs) Object.assign(edge, {conductivity:.2, armor:0, photo:0, barb:0});
      body.massPoints.forEach((p,i) => Object.assign(p, {
        nodeType:[N.PHOTOSYNTHETIC,N.EATER,N.PREDATOR][i], shell:.1*i, reclaim:.04+i*.08,
        fangExtension:.8, currentExertionLevel:0, dyeAffinity:i*15,
      }));
      return body;
    });
  }
  function turn(pairs, edit) {
    pool.launch(pairs.map(([live]) => live),dt,config,true);
    const batch = pool.collect();
    for (const [slot,[live,ref]] of pairs.entries()) {
      const cells = batch.at(slot, live.massPoints);
      if (edit) edit([live,ref],cells);
      ref._updateEnergyBudget(dt,field,ref.nutrientField);
      live._updateEnergyBudget(dt,field,live.nutrientField,null,cells);
      assert.ok(live.creatureEnergy > 0 && live.creatureEnergy < 50);
      assert.ok(live.massPoints.every(p => p.localReserve > 0 && p.reclaim > 0));
      assert.deepEqual(live,ref);
    }
  }
  return {field,pair,turn,stats:pool.stats};
}

test('worker metabolism follows the same tissue through map changes, altered resistance and lane migration', t => {
  const {field,pair,turn,stats} = metabolism(t,false);
  const a = pair(2), b = pair(14);
  // A swimmer needs its prices while the motion command is still pending.
  for (const body of b) {
    body.chemistry.Red = .8;
    body.numSwimmerNodes = 1;
    body.energyCostFromSwimmerNodes = body.energyCostFromActuationUpkeep = 0;
    body.massPoints[1].nodeType = N.SWIMMER;
  }
  turn([a,b]);
  assert.equal(stats.priced,6);
  assert.equal(stats.carriedStock,0);
  field.depthField.fill(.75);
  field.nutrientField.fill(.12);
  turn([a,b]);
  assert.equal(stats.cachedResistance,6);
  assert.equal(stats.carriedStock,6);
  for (const body of a) body.chemistry.Cyan = .9;
  for (const body of b) {
    body.massPoints[0].dyeAffinity = 2 ** 40 * 90;
    Object.assign(body.surfaceGenes, {chemoreception:.4, recycling:.62, plasticity:.75});
  }
  turn([a,b]);
  // Both recipes changed, so both bodies must pay from their live
  // state for this turn before workers can reuse the new genes.
  assert.equal(stats.priced,12);
  turn([b,a]);
  assert.equal(stats.priced,17);
  assert.equal(stats.repriced,1);
  for (const body of a) body.massPoints[0].dyeAffinity = 88;
  turn([b,a]);
  turn([a,b]);
  // Two individual band edits cost one local price each. Neither
  // invalidates the other cells in its body or survives the next turn.
  assert.equal(stats.priced,28);
  // The revised collection rate changed the forecast for all three
  // cells on b. The chemistry change on a left its stock intact.
  assert.equal(stats.carriedStock,21);
  assert.equal(stats.repriced,2);
});

test('worker metabolism reprices only the cells affected by a late debit, depth shift or tissue edit', t => {
  const {field,pair,turn,stats} = metabolism(t);
  const a = pair(2);
  turn([a], (_,cells) => { field.nutrientField[cells.index(1)] = .15; });
  turn([a], (_,cells) => { field.depthField[cells.index(2)] = .05; });
  turn([a], bodies => { for (const b of bodies) b.massPoints[1].reclaim = .6; });
  turn([a], bodies => { for (const b of bodies) b.massPoints[0].shell = .9; });
  turn([a], bodies => { for (const b of bodies) b.massPoints[2].fangExtension = .05; });
  turn([a], bodies => { for (const b of bodies) b.massPoints[1].dyeAffinity = 90; });
  turn([a], bodies => { for (const b of bodies) b.massPoints[2].detached = true; });
  for (const b of a) b.massPoints[2].detached = false;
  turn([a], bodies => { for (const b of bodies) b.massPoints[0].nodeType = N.EATER; });
  assert.equal(stats.priced,16);
  assert.equal(stats.repriced,8);
});

test('worker metabolism leaves altered genes, replay overrides and older rules to the serial bill', t => {
  const {pair,turn,stats} = metabolism(t);
  const a = pair(2);
  turn([a]);
  turn([a], bodies => { for (const b of bodies) b.surfaceGenes.affinity = .9; });
  turn([a], bodies => { for (const b of bodies) b.chemistry.Amber = .95; });
  turn([a], () => { config.globalNutrientMultiplier = .8; });
  const quoteMaintenance = () => 3;
  for (const b of a) b.spatialGrid = {quoteMaintenance};
  turn([a]);
  for (const b of a) b.spatialGrid = null;
  config.EVOLUTION_RULES = 183;
  turn([a]);
  assert.equal(stats.priced,3);
});

test('a changed reserve corrects only that cell and the next opening reads the new balance', t => {
  const {pair,turn,stats} = metabolism(t);
  const a = pair(2);
  turn([a]);
  for (const b of a) b.massPoints[0].reclaim = .02;
  turn([a]);
  assert.equal(stats.carriedStock,2);
  turn([a]);
  assert.equal(stats.carriedStock,5);
  assert.equal(stats.priced,9);
});
