import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { cellPool, sampleCells } from '../../sim-server/public/observatory/cellSampling.mjs';
import { bodyWorkerCount } from '../../sim-server/public/observatory/parallelDrift.mjs';
import { MeshBatch } from '../../sim-server/public/observatory/meshSampling.mjs';
import { sampleSun, solarPool } from '../../sim-server/public/full-sim/js/engine/parallelSun.mjs';
import { climateFor } from '../../sim-server/public/observatory/regionalClimate.mjs';

// Both worlds see the same current throughout a tick, as in the browser.
// Apply the actual wakes in order and advance the CPU solver afterwards.
function deferredWater(world) {
  const { fluid } = world;
  const wakes = [], add = fluid.addVelocity.bind(fluid), step = fluid.step.bind(fluid);
  fluid.addVelocity = (...args) => wakes.push(args);
  fluid.step = () => {};
  return () => {
    world.step();
    for (const args of wakes) add(...args);
    wakes.length = 0;
    step(world.tick - 1);
  };
}

function share(plane) {
  const copy = new Float32Array(new SharedArrayBuffer(plane.byteLength));
  copy.set(plane);
  return copy;
}

function installWorkers(world, count) {
  const { state, fluid } = world;
  fluid.Vx = share(fluid.Vx);
  fluid.Vy = share(fluid.Vy);
  state.lightField = fluid.lightField = share(state.lightField);
  for (const body of world.population) body.lightField = state.lightField;
  const field = Object.assign(Object.create(fluid), {
    solver: { worker:true }, nutrientField:state.nutrientField,
  });
  const clock = climateFor(world), pending = [];
  let installations = 0;
  // Each worker has its own mesh cache. Clone every message so only
  // explicitly shared buffers can publish a result to the coordinator.
  const workers = Array.from({length:count}, () => {
    const lane = Object.create(field);
    let opening;
    return { postMessage(message) {
      const job = structuredClone(message);
      if (job.sun) return sampleSun(job, clock);
      installations += job.owners?.seeds?.length ?? 0;
      if (job.mesh) opening = job;
      if (job.motion && world.tick === 3) {
        // Lane zero has already read its assignment. It will compute
        // private results after the host falls back. The other lanes
        // still see cancellation and can skip their queued work.
        if (job.lane === 0) opening.mesh.status = opening.mesh.status.slice();
        pending.push(() => sampleCells(lane, job));
      } else sampleCells(lane, job);
    } };
  });
  const drift = state.drift = {
    stats:{workers:workers.length}, launch() {}, collect() {}, close() { this.stats.workers = 0; },
  };
  drift.sun = solarPool(workers, drift, 1, fluid.climate);
  drift.cells = cellPool(field, workers, drift, 1, field);
  return {
    flush() { for (const finish of pending.splice(0)) finish(); },
    stats() { return { ...drift.cells.stats, installations }; },
  };
}

function balances(body) {
  return {
    id:body.id, energy:body.creatureEnergy, depth:body.tunedDepth, receipt:body.lastExchange,
    maintenance:body.energyCostFromBaseNodes, light:body.energyGainedFromPhotosynthesis,
    tension:body.energyCostFromMuscleTension, work:body.energyCostFromMuscleWork,
    cells:body.massPoints.map(p => [p.localReserve, p.reclaim, p.nectar, p.pos.x, p.pos.y,
      p.prevPos.x, p.prevPos.y]),
  };
}

for (const [habitat, lanes] of [['archipelago', 2], ['tidelands', 4]])
test(`resident motion and metabolism pay once across late jobs and reordered ${habitat} bodies`, async t => {
  const options = { seed:1467904446, scale:4, habitat, controller:'adaptive', rules:204, gpu:false };
  const serial = await createBasin(options);
  t.after(() => serial.dispose());
  const world = await createBasin(options);
  t.after(() => world.dispose());
  const reference = deferredWater(serial), advance = deferredWater(world);
  const workers = installWorkers(world, lanes);
  const history = [];
  for (let tick = 1; tick <= 5; tick++) {
    if (tick === 5) {
      serial.population.reverse();
      world.population.reverse();
    }
    reference();
    advance();
    // The entire third turn settles locally. A late proposal cannot
    // spend twice, and the same worker must be usable on the next turn.
    workers.flush();
    history.push(workers.stats());
    assert.ok(world.state.nutrientField.every((v,i) => v === serial.state.nutrientField[i]));
    assert.equal(world.population.length, serial.population.length);
    for (const [i, body] of world.population.entries())
      assert.deepEqual(balances(body), balances(serial.population[i]), `tick ${tick}, body ${body.id}`);
  }
  const [, normal, late, recovered, end] = history;
  assert.ok(normal.ownerBills > 0 && normal.ownerSolved > 0 && normal.ownerMotors > 0);
  assert.ok(late.ownerLate > normal.ownerLate);
  assert.equal(late.ownerBills, normal.ownerBills);
  assert.equal(late.ownerSolved, normal.ownerSolved);
  assert.ok(recovered.ownerSolved > late.ownerSolved);
  assert.ok(end.installations > 0 && end.ownerBills > end.installations);
  assert.ok(end.meshResumed > recovered.meshResumed);
  assert.equal(recovered.ownerCarried, late.ownerCarried);
  assert.ok(end.ownerCarried > recovered.ownerCarried);
  assert.equal(end.installations, recovered.installations);
  assert.equal(end.installations, end.ownerSeeds);
});

test('turning body ownership back on reallocates plans built without a budget', () => {
  const plans = new MeshBatch();
  plans.begin([], {}, true, false);
  const previous = plans.generation;
  plans.begin([], {}, true, true);
  assert.notEqual(previous, plans.generation);
  const current = plans.generation;
  plans.begin([], {}, true, true);
  assert.equal(current, plans.generation);
});

test('reserve four body workers for large rhythm worlds with spare cores', () => {
  const world = { controller:'adaptive', rules:204, population:[{massPoints:{length:2618}}] };
  assert.equal(bodyWorkerCount(world, 18), 4);
  assert.equal(bodyWorkerCount(world, 6), 2);
  assert.equal(bodyWorkerCount(world, 2), 1);
  assert.equal(bodyWorkerCount({...world, controller:undefined}, 18), 2);
  assert.equal(bodyWorkerCount({...world, rules:203}, 18), 2);
  assert.equal(bodyWorkerCount({...world, population:[]}, 18), 2);
});
