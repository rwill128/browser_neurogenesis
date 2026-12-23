import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { Particle, takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { driftPool, enableParallelDrift } from '../../sim-server/public/observatory/parallelDrift.mjs';

const settings = { EVOLUTION_RULES: 147, IS_WORLD_WRAPPING: true };
function fixture() {
  const field = { solver: {} }, jobs = [];
  const p = Object.assign(Particle.forRestore(), {
    fluidField: field, walkKey: 19, walkAge: 42, life: 0.8,
    pos: { x: -0, y: 1 }, vel: { x: 1, y: 2 }, radius: 1, size: 1,
  });
  const worker = { postMessage(job) { jobs.push(job); }, terminate() {} };
  return { p, jobs, pool: driftPool(field, [worker], 1) };
}

test('a late drift cannot overwrite a step or supply results to the next tick', () => {
  const { p, jobs, pool } = fixture();
  pool.launch([p], 1 / 60, settings);
  assert.equal(jobs.length, 1);
  assert.equal(pool.collect(), undefined);
  assert.equal(pool.stats.missed, 1);
  p.pos.x = 200;
  pool.launch([p], 1 / 60, settings);
  assert.equal(jobs.length, 1);
  jobs[0].values[0] = -5;
  Atomics.sub(jobs[0].remaining, 0, 1);
  assert.equal(pool.collect(), undefined);
  assert.equal(p.pos.x, 200);
  pool.launch([p], 1 / 60, settings);
  assert.equal(jobs[1].values[0], 200);
  pool.close();
  assert.equal(pool.collect(), undefined);
});

test('applying drift preserves the eaten fraction, radius, energy and original position reference', () => {
  const { p, jobs, pool } = fixture();
  const old = p.pos;
  p.detritusEnergy = 16;
  pool.launch([p], 1 / 60, settings);
  assert.equal(takeFood(p, 16, 12, 16), 4);
  const [{ values, remaining }] = jobs;
  values[0] = 7;
  values[7]++;
  Atomics.sub(remaining, 0, 1);
  const ready = pool.collect();
  assert.equal(ready.count, 1);
  ready.commit(0, p);
  assert.equal(p.pos.x, 7);
  assert.equal(old.x, -0);
  assert.equal(p.walkAge, 43);
  assert.equal(p.foodFraction, .75);
  assert.equal(p.detritusEnergy, 12);
  assert.equal(p.radius, Math.sqrt(.75));
  assert.equal(pool.collect(), undefined);
  pool.close();
});

test('unsupported clocks, custom particles and nonisolated hosts keep the original path', async () => {
  const { p, jobs, pool } = fixture();
  pool.launch([p], 1/60, { ...settings, IS_WORLD_WRAPPING: false });
  pool.launch([p], 1/60, { ...settings, EVOLUTION_RULES: 107 });
  p.update = () => {};
  pool.launch([p], 1/60, settings);
  delete p.update;
  delete p.walkKey;
  pool.launch([p], 1/60, settings);
  assert.equal(jobs.length, 0);
  assert.equal(await enableParallelDrift({ fluid: p.fluidField, state: {} }, 1), false);
  pool.close();
});

// Run the live integrator a second time at the point where a worker result
// would replace it. The reference copy also checks all neural and body state.
async function verify(world) {
  const { checkpointFrames, loadStream, saveStream } = await import('./observatory/checkpoints.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { DT } = await import('./observatory/world.mjs');
  const copy = await loadStream(saveStream(world));
  const checkpoint = async w => new Uint8Array(await new Response(checkpointFrames(w)).arrayBuffer());
  let comparisons = 0;
  try {
    if (!await enableParallelFlow(copy) || !await enableParallelDrift(copy, 2))
      throw Error('Both helper paths must be active.');
    const pool = copy.state.drift, collect = pool.collect;
    pool.collect = () => {
      const prediction = collect();
      if (!prediction) return;
      return { count: prediction.count, commit(i, particle) {
        const exact = Object.assign({}, particle, { vel: { ...particle.vel } });
        particle.update.call(exact, DT);
        prediction.commit(i, particle);
        if (!Object.is(exact.pos.x, particle.pos.x) || !Object.is(exact.pos.y, particle.pos.y) ||
            !Object.is(exact.vel.x, particle.vel.x) || !Object.is(exact.vel.y, particle.vel.y) ||
            !Object.is(exact.walkAge, particle.walkAge) || !Object.is(exact.life, particle.life))
          throw Error('Drift changed at ' + copy.tick + ' for particle ' + i);
        comparisons++;
      } };
    };
    for (let i = 0; i < 25; i++) {
      for (const w of [world,copy]) {
        if (i === 2) w.brush('stir', 130, 80, 1, -2);
        if (i === 7) w.brush('feed', 130, 80, 1, -2);
        w.step();
        await w.fluid.settled();
      }
      if (i === 0 || i === 11 || i === 24) {
        const a = await checkpoint(world), b = await checkpoint(copy);
        if (a.length !== b.length || !a.every((v,j) => v === b[j])) throw Error('Archive mismatch at ' + world.tick);
      }
    }
    return { comparisons, workers: pool.stats.workers, cells:pool.cells?.stats };
  } finally {
    copy.dispose();
  }
}

test('Chrome runs both helpers with identical particle motion and intermediate saves', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const world = await startChrome({ seed: 1321, habitat: 'basin', scale: 1 }, { intervene: verify });
  t.after(() => world.dispose());
  const result = await world.intervene();
  assert.ok(result.comparisons > 0);
  assert.equal(result.workers, 2);
});

test('Archipelago uses the same worker physics without a land plane', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const world = await startChrome({ seed:1321, habitat:'archipelago', scale:4, rules:192 }, { intervene:verify });
  t.after(() => world.dispose());
  const { cells } = await world.intervene();
  assert.ok(cells.coupled > 0);
  assert.ok(cells.meshPoints > 0);
});
