import assert from 'node:assert/strict';
import test from 'node:test';
import { compareCreatures, measureCreatures, observeCreatures } from '../../scripts/bench-creature-workers.mjs';

function fixture() {
  const pos = { x: 3, y: 4 };
  const stats = { workers: 2, predicted: 0, batches: 0, missed: 0 };
  return {
    tick: 0, births: 0, deaths: 0, maxGeneration: 0,
    fluid: { solver: { worker: true }, backend: 'WebGPU', settled: async () => {} },
    state: {
      particles: [{ pos, vel: { ...pos }, life: 1 }],
      drift: { stats, cells: { stats: { predicted: 0 } }, sight: { stats: { batches: 0 } } },
      instabilityTelemetry: { totalPhysicsRemoved: 0, totalUnknownRemoved: 0, removedByReason: {}, removedByPhysicsKind: {} },
      globalEnergyGains: { photosynthesis: 2, eating: 5, predation: 1 },
    },
    dispersal: { motes: [{ ...pos, vx: 0, vy: 0 }] },
    population: [{
      creatureEnergy: 33, energyGainedFromPhotosynthesis: 0, energyGainedFromEating: 4, energyGainedFromPredation: 1,
      massPoints: [{ pos: { ...pos }, prevPos: { ...pos }, localReserve: 31 }, { pos, prevPos: { ...pos } }],
    }],
    step() {
      this.tick++;
      this.state.drift.sight.stats.batches++;
      this.state.drift.cells.stats.predicted += 2;
      this.state.globalEnergyGains.eating += 3;
      this.population[0].energyGainedFromPhotosynthesis++;
      stats.batches++;
    },
  };
}

test('health census checks Verlet, reserves, motes and particles and includes dead bodies in intake', async () => {
  const measure = w => measureCreatures(w, { count: 1 });
  const { census, counters } = await measure(fixture());
  assert.equal(census.uninitialized, 1);
  assert.equal(census.meanCells, 2);
  assert.deepEqual(counters.intake, { photosynthesis: 3, eating: 12, predation: 2 });
  for (const breakWorld of [
    w => w.population[0].massPoints[0].prevPos.x = NaN,
    w => w.population[0].massPoints[0].localReserve = Infinity,
    w => w.population[0].creatureEnergy = NaN,
    w => w.state.particles[0].vel.y = NaN,
    w => w.dispersal.motes[0].vx = Infinity,
    w => w.state.drift.stats.workers = 1,
  ]) {
    const w = fixture();
    breakWorld(w);
    await assert.rejects(measure(w), /Invalid|workers/);
  }
});

test('paired blocks alternate order and exclude warmup even when rules, biology and worker counters diverge', async () => {
  const log = [], closed = [];
  const opts = { base: 'A', candidate: 'B', rules: 181, seed: 0, warmup: 2, ticks: 5, block: 2 };
  function open(root, options) {
    const w = fixture();
    const first = root === 'A';
    if (first) delete w.state.drift.sight;
    w.step = function () {
      this.tick++;
      this.state.drift.stats.batches++;
      this.state.drift.cells.stats.predicted += 2;
      if (!first) this.state.drift.sight.stats.batches++;
      if (!first && this.tick === 4) {
        this.deaths++;
        this.state.instabilityTelemetry.removedByReason.age = 1;
        this.population.pop();
        this.state.globalEnergyGains.eating += 5;
        this.state.globalEnergyGains.predation++;
      }
    };
    return {
      ...options, bodyCount: 1, backend: 'WebGPU', tick: 0,
      async intervene({ count }) {
        log.push(root + count);
        const start = w.tick;
        const result = await measureCreatures(w, { count });
        result.times = result.times.map((_, i) => (start + i + 1) * (first ? 2 : 1));
        return result;
      },
      dispose() { closed.push(root); },
    };
  }
  const { baseline, candidate, speedup } = await compareCreatures(opts, open);
  assert.deepEqual(log, ['A0', 'B0', 'A2', 'B2', 'A2', 'B2', 'B2', 'A2', 'A1', 'B1']);
  assert.deepEqual(closed, ['A', 'B']);
  assert.equal(speedup, 2);
  assert.equal(baseline.estimatedMeanCells, 2);
  assert.equal(candidate.estimatedMeanCells, .4);
  assert.equal(candidate.estimatedMeanPopulation, .2);
  assert.equal(baseline.rules, 180);
  assert.equal(candidate.rules, 181);
  assert.equal(candidate.meanMs, 5);
  assert.equal(candidate.medianMs, 5);
  assert.equal(candidate.p95Ms, 7);
  assert.equal(candidate.tps, 200);
  assert.equal(candidate.delta.sight.batches, 5);
  assert.equal(candidate.delta.cells.predicted, 10);
  assert.equal(candidate.delta.deaths, 1);
  assert.equal(candidate.delta.removedByReason.age, 1);
  assert.equal(candidate.delta.physicsRemovals, 0);
  assert.equal(candidate.delta.intake.eating, 1);
  assert.equal(candidate.after.population, 0);
  assert.equal(baseline.after.population, 1);
  closed.length = 0;
  await assert.rejects(compareCreatures(opts, (root, options) =>
    open(root, { ...options, seed: root === 'A' ? 0 : 1 })), /seed/);
  assert.deepEqual(closed, ['A', 'B']);
  await assert.rejects(compareCreatures({ ...opts, block: 0 }, open), /Usage/);
});

test('single-world census streams tick zero and the last partial block and closes on failure', async () => {
  const ticks = [], jobs = [];
  let disposed = 0;
  function open(root, options) {
    const w = fixture();
    return {
      tick: 0, ...options,
      intervene(job) {
        jobs.push(job);
        return measureCreatures(w, { count: job.count });
      },
      dispose() { disposed++; },
    };
  }
  await observeCreatures({ ticks: 7, block: 3 }, row => ticks.push(row.census.tick), open);
  assert.deepEqual(ticks, [0,3,6,7]);
  assert.deepEqual(jobs.map(job => job.setup), [true,false,false,false]);
  await assert.rejects(observeCreatures({}, () => { throw Error('writer failed'); }, open), /writer failed/);
  assert.equal(disposed, 2);
});
