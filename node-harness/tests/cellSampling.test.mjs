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
