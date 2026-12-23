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
  function predict(bodies) {
    pool.launch(bodies, dt, config);
    for (const job of jobs.splice(0).reverse()) sampleCells(field, job);
    return pool.collect();
  }
  return { wakes, field, pool, predict };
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
});

test('late mesh work cannot commit a stale pose or borrow a new buffer', t => {
  const { field } = setup(t), pending = [];
  const pool = cellPool(field,[{postMessage:job=>pending.push(job)}],{stats:{workers:1}},1);
  const live = mesh(2), control = mesh(2);
  pool.launch([live], dt, config);
  assert.equal(pool.collect(), undefined);
  live.massPoints[0].prevPos.x = control.massPoints[0].prevPos.x = 1.7;
  pool.launch([live], dt, config);
  assert.equal(pending.length, 1);
  sampleCells(field, pending.shift());
  assert.equal(pool.collect(), undefined);
  pool.launch([live], dt, config);
  sampleCells(field, pending.shift());
  const batch = pool.collect();
  live._performPhysicalUpdates(dt, field, {}, batch.at(0,live.massPoints));
  control._performPhysicalUpdates(dt, field, {}, null);
  assert.deepEqual(live, control);
  assert.equal(pool.stats.meshBodies, 1);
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
