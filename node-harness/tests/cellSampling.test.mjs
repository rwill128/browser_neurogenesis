import test from 'node:test';
import assert from 'node:assert/strict';
import { cellPool, sampleCells } from '../../sim-server/public/observatory/cellSampling.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { groundAt } from '../../sim-server/public/full-sim/js/engine/land.mjs';

function fixture() {
  const field = Object.assign(Object.create(FluidField.prototype), {
    solver: {}, periodic: true, size: 2, scaleX: 7, scaleY: 3, land: new Float32Array([1,.45,0,.32]),
  });
  const worker = { postMessage(job) { jobs.push(job); } };
  const jobs = [];
  const pool = cellPool(field, [worker, worker], { stats: { workers: 2 } }, 1);
  const point = (x, y) => ({ pos: { x, y } });
  const a = [point(-3.5,6.999999999),point(7-1e-10,3),point(7,3)];
  const b = [point(14, 6),point(23.345, 1.22)];
  const population = [{ massPoints: a }, { massPoints: b }];
  return { field, jobs, pool, population, a, b };
}

test('parallel terrain preserves both sides of a seam and refuses changed meshes', () => {
  const { field, jobs, pool, population, a, b } = fixture();
  pool.launch(population);
  assert.equal(jobs.length, 2);
  for (const job of jobs.reverse()) sampleCells(field, job);
  const batch = pool.collect();
  for (const [slot, body] of population.entries()) {
    const rows = batch.at(slot, body.massPoints);
    for (const [i, { pos: { x, y } }] of body.massPoints.entries()) {
      const gx = Math.floor(x / field.scaleX), gy = Math.floor(y / field.scaleY);
      assert.equal(rows.gridX(i), gx);
      assert.equal(rows.gridY(i), gy);
      assert.equal(rows.index(i),field.IX(gx, gy));
      assert.equal(rows.ground(i),groundAt(field, x, y));
    }
  }
  assert.equal(batch.at(0, a.slice(1)), undefined);
  assert.equal(batch.at(1, b.toReversed()), undefined);
  a[1].pos.x += 1e-10;
  assert.equal(batch.at(0, a), undefined);
  assert.equal(pool.collect(), undefined);
});

test('a late terrain worker cannot cause a wait or supply the next tick', () => {
  const { field, jobs, pool, population, a } = fixture();
  pool.launch(population);
  sampleCells(field, jobs[0]);
  assert.equal(pool.collect(), undefined);
  a[0].pos.x = 9;
  pool.launch(population);
  assert.equal(jobs.length, 2);
  sampleCells(field, jobs[1]);
  assert.equal(pool.collect(), undefined);
  pool.launch(population);
  assert.equal(jobs[2].values[0], 9);
  sampleCells(field, jobs[2]);
  sampleCells(field, jobs[3]);
  field.land = field.land.slice();
  assert.equal(pool.collect(), undefined);
  assert.deepEqual(pool.stats, { batches: 2, missed: 1, predicted: 0 });
});

test('Tidelands consumes worker terrain and serial water with identical checkpoints', async t => {
  const world = await createBasin({ seed: 1321, scale: 4, habitat: 'tidelands', gpu: false, controller: 'adaptive' });
  t.after(() => world.dispose());
  const copy = await loadFrames(checkpointFrames(world), undefined, { gpu: false });
  t.after(() => copy.dispose());
  // Keep the water solver serial. Exercise the same terrain kernel and
  // message boundary as the browser without depending on GPU hardware.
  const field = Object.assign(Object.create(copy.fluid), { solver: {} });
  const worker = { postMessage(job) { sampleCells(field, job); } };
  const mock = { stats: { workers: 2 }, launch() {}, collect() {}, close() {} };
  mock.cells = cellPool(field, [worker, worker], mock);
  copy.state.drift = mock;
  for (let j = 0; j < 16; j++) {
    world.step();
    copy.step();
  }
  assert.equal(mock.cells.stats.batches, 16);
  assert.ok(mock.cells.stats.predicted > 0);
  const bytes = async w => Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
  assert.ok((await bytes(world)).equals(await bytes(copy)));
});

test('the water pass rejects changed grips, impulses, joint counts and velocity banks', () => {
  const { field, jobs, pool, population, a } = fixture();
  for (const body of population) {
    Object.assign(body, { fluidEntrainment: .2, fluidCurrentStrength: .7, waterCoupling: .3 });
    for (const p of body.massPoints) Object.assign(p, { prevPos: { ...p.pos },
      movementType: 1, mass: 1, invMass: 1, linkCount: 2, rigidLinkCount: 1, isFixed: false });
  }
  field.Vx = new Float32Array(new SharedArrayBuffer(16));
  field.Vy = new Float32Array(new SharedArrayBuffer(16));
  field.solver.worker = true;
  const config = { EVOLUTION_RULES: 180, MAX_SWIMMER_OUTPUT_MAGNITUDE: 2, MAX_JET_OUTPUT_MAGNITUDE: 3 };
  function launch() {
    pool.launch(population, 1/60, config);
    for (const job of jobs.splice(0).reverse()) sampleCells(field, job);
  }
  launch();
  assert.equal(pool.collect().at(0, a).matches(population[0]), undefined);
  config.EVOLUTION_RULES++;
  launch();
  const batch = pool.collect().at(0, a);
  assert.equal(batch.matches(population[0]), batch);
  for (const [object, key, change] of [[a[0], 'isFixed', true], [a[1], 'rigidLinkCount', 0],
    [a[2].prevPos, 'x', 42], [a[2], 'mass', 2], [population[0], 'waterCoupling', .55]]) {
    const old = object[key];
    object[key] = change;
    assert.equal(batch.matches(population[0]), undefined);
    object[key] = old;
  }
  launch();
  field.Vx = new Float32Array(new SharedArrayBuffer(16));
  assert.equal(pool.collect(), undefined);
});

for (const rules of [181, 192]) test(`worker coasting and drag match the serial motor, spring and wake pass at R${rules}`, async t => {
  const world = await createBasin({ seed: 1321, scale: 4, habitat: 'tidelands',
    gpu: false, controller: 'adaptive', rules });
  t.after(() => world.dispose());
  const copy = await loadFrames(checkpointFrames(world), undefined, { gpu: false });
  t.after(() => copy.dispose());
  // Hold a velocity bank read-only during integration, like the GPU solver.
  // Resolve every deposit in order on the real CPU solver after each tick.
  function deferred(w) {
    const f = w.fluid, pending = [];
    const add = f.addVelocity.bind(f), step = f.step.bind(f);
    f.addVelocity = (x, y, vx, vy) => pending.push([x, y, vx, vy]);
    f.step = () => {};
    return tick => {
      w.step();
      for (const args of pending) add(...args);
      pending.length = 0;
      step(tick);
    };
  }
  const serial = deferred(world), parallel = deferred(copy);
  for (const key of ['Vx','Vy']) {
    const old = copy.fluid[key];
    copy.fluid[key] = new Float32Array(new SharedArrayBuffer(old.byteLength));
    copy.fluid[key].set(old);
  }
  const field = Object.assign(Object.create(copy.fluid), { solver: { worker: true } });
  const worker = { postMessage(job) { sampleCells(field, job); } };
  const mock = { stats: { workers: 2 }, launch() {}, collect() {}, close() {} };
  mock.cells = cellPool(field, [worker, worker], mock);
  copy.state.drift = mock;
  // Older founders all carry outlets. Newer founders exercise the
  // motorless shortcut alongside active swimmers, emitters and jets.
  if (rules === 192) assert.ok(copy.population.some(b =>
    !b.numJetNodes && !b.numSwimmerNodes && !b.numEmitterNodes && b.springs.length));
  for (let j = 0; j < 12; j++) {
    serial(j);
    parallel(j);
  }
  assert.ok(mock.cells.stats.coupled > mock.cells.stats.predicted * .80);
  const bytes = async w => Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
  assert.ok((await bytes(world)).equals(await bytes(copy)));
});
