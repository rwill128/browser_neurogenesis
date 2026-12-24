import { solarPool } from '../full-sim/js/engine/parallelSun.mjs';
import { sightPool } from './parallelSight.mjs';
import { SHARED_SIGHT_RULES } from '../full-sim/js/engine/visionTick.mjs';
import { CURRENT_DRIFT_RULES } from '../full-sim/js/engine/currentAt.mjs';
import { Particle, spoilageScale } from '../full-sim/js/classes/Particle.js';
import { Vec2 } from '../full-sim/js/utils.js';
import { FluidField } from '../full-sim/js/classes/FluidField.js';
import { PARALLEL_WATER_RULES } from '../full-sim/js/classes/waterContact.mjs';
import { cellPool } from './cellSampling.mjs';

const STRIDE = 8;

// Readers share the planes that WebGPU already publishes. The synchronous
// body pass finishes before the solver can publish another snapshot.
function shareCurrent(field) {
  if (field.Vx.buffer instanceof SharedArrayBuffer && field.Vy.buffer instanceof SharedArrayBuffer) return;
  const { planes } = field.solver;
  if (planes?.[0] !== field.Vx || planes[1] !== field.Vy) throw Error('Cannot share this current.');
  const shared = a => {
    const b = new Float32Array(new SharedArrayBuffer(a.byteLength));
    b.set(a);
    return b;
  };
  const x = shared(field.Vx), y = shared(field.Vy);
  field.Vx = planes[0] = x;
  field.Vy = planes[1] = y;
}

// Particles are stationary while bodies take their turns. Bites can change
// size and stock, but radius enters currentAt only at non-periodic walls.
// Reuse its slot for the local spoilage rate. The moving depth plane stays
// on the main thread, and the worker never needs the particle's food state.
// New debris still receives its first step in the ordinary cleanup loop.
export function driftPool(field, workers, minimum) {
  const remaining = new Int32Array(new SharedArrayBuffer(4));
  let launched = 0, closed = false, values;
  const stats = {
    get workers() { return closed ? 0 : workers.length; },
    batches: 0, missed: 0, predicted: 0,
  };
  function close() {
    if (closed) return;
    closed = true;
    for (const worker of workers) worker.terminate();
  }
  function launch(items, dt, config) {
    launched = 0;
    const n = items.length;
    if (closed || !field.solver || !workers.length || !n || n < minimum || Atomics.load(remaining, 0) ||
        !config.IS_WORLD_WRAPPING || config.EVOLUTION_RULES < CURRENT_DRIFT_RULES) return;
    if (!values || values.length < STRIDE * n) {
      const capacity = Math.ceil(n / 2048) * 2048;
      values = new Float64Array(new SharedArrayBuffer(8 * STRIDE * capacity));
    }
    for (let i = 0, j = 0; i < n; i++, j += STRIDE) {
      const p = items[i];
      if (p.update !== Particle.prototype.update || p.walkKey === undefined || p.fluidField !== field) return;
      values[j] = p.pos.x;
      values[j + 1] = p.pos.y;
      values[j + 2] = p.vel.x;
      values[j + 3] = p.vel.y;
      values[j + 4] = p.life;
      values[j + 5] = spoilageScale(p, config.EVOLUTION_RULES);
      values[j + 6] = p.walkKey;
      values[j + 7] = p.walkAge;
    }
    const { EVOLUTION_RULES, IS_WORLD_WRAPPING, WORLD_WIDTH, WORLD_HEIGHT, PARTICLE_FLUID_INFLUENCE,
      PARTICLE_BASE_LIFE_DECAY, PARTICLE_LIFE_DECAY_RANDOM_FACTOR, IS_PARTICLE_LIFE_INFINITE } = config;
    const settings = { EVOLUTION_RULES, IS_WORLD_WRAPPING, WORLD_WIDTH, WORLD_HEIGHT, PARTICLE_FLUID_INFLUENCE,
      PARTICLE_BASE_LIFE_DECAY, PARTICLE_LIFE_DECAY_RANDOM_FACTOR, IS_PARTICLE_LIFE_INFINITE };
    const { Vx, Vy } = field;
    const count = Math.min(workers.length, n);
    Atomics.store(remaining, 0, count);
    try {
      for (let i = 0; i < count; i++) {
        const from = Math.floor(n * i / count) * STRIDE, to = Math.floor(n * (i + 1) / count) * STRIDE;
        workers[i].postMessage({ Vx, Vy, from, to, settings, values, remaining, dt });
      }
    } catch {
      close();
      return;
    }
    launched = n;
    stats.batches++;
  }

  // Never block a tick on a late worker. Its result is discarded, and the
  // scratch buffer cannot be reused until *all* its writers have finished.
  function collect() {
    const count = launched;
    launched = 0;
    if (!count || closed) return;
    if (Atomics.load(remaining, 0)) {
      stats.missed++;
      return;
    }
    stats.predicted += count;
    return { count, commit };
  }
  function commit(i, p) {
    const j = i * STRIDE;
    p.pos = new Vec2(values[j], values[j + 1]);
    p.vel.x = values[j + 2];
    p.vel.y = values[j + 3];
    p.life = values[j + 4];
    p.walkAge = values[j + 7];
  }
  return { launch, collect, stats, close };
}

// Set the pool size once, on opening a world. On machines with room
// for the water solver, coordinator and viewer, give large active meshes
// enough CPU time to finish before the host reaches their turns.
export function bodyWorkerCount(world, cores = globalThis.navigator?.hardwareConcurrency || 4) {
  if (cores >= 10 && world.rules === 204 && (world.controller === 'adaptive' || world.controller === 'genetic')) {
    let cells = 0;
    for (const b of world.population) {
      cells += b.massPoints.length;
      if (cells >= 2048) return 4;
    }
  }
  return Math.max(1, Math.min(2, cores - 2));
}

export async function enableParallelDrift(world, count, minimum = 1) {
  const { fluid, state } = world;
  if (!Number.isInteger(count) || count < 1 || count > 16 || !globalThis.crossOriginIsolated ||
      typeof Worker !== 'function' || typeof SharedArrayBuffer !== 'function' || !fluid.solver ||
      !fluid.periodic || world.rules < CURRENT_DRIFT_RULES || state.drift) return false;
  const { size, scaleX, scaleY, referenceSize, periodic, useWrapping } = fluid;
  const workers = [];
  const pool = driftPool(fluid, workers, minimum);
  let timer;
  try {
    // Share one immutable shoreline across all drift workers. Never send
    // this plane per tick or transfer the world's live copy.
    const land = fluid.land && new Float32Array(new SharedArrayBuffer(fluid.land.byteLength));
    if (land) land.set(fluid.land);
    const fields = fluid.depthField?.buffer instanceof SharedArrayBuffer &&
      state.nutrientField?.buffer instanceof SharedArrayBuffer
      ? { depthField:fluid.depthField, nutrientField:state.nutrientField, land } : undefined;
    // Only lane zero handles solar claims. Reconstruct its clock once,
    // including the delayed start of a world upgraded from older rules.
    const sky = fluid.climate && {
      rules:world.rules, seed:world.seed, width:world.width, height:world.height,
      fieldSize:size, epochOrigin:world.epochOrigin, regionalStart:world.regionalStart,
      tick:fluid.climate.tick,
    };
    const ready = [];
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('./particleWorker.mjs', import.meta.url),
        { type: 'module', name: 'Neurogenesis drift ' + (i + 1) });
      workers.push(worker);
      ready.push(new Promise((resolve, reject) => {
        worker.onmessage = event => event.data === 'ready' ? resolve() : reject();
        worker.onmessageerror = () => { pool.close(); reject(); };
        worker.onerror = e => { e.preventDefault(); pool.close(); reject(); };
        worker.postMessage({ startup: { size, scaleX, scaleY, referenceSize, periodic, useWrapping, land, ...fields },
          sky:i === 0 ? sky : undefined });
      }));
    }
    await Promise.race([Promise.all(ready), new Promise((_, reject) => { timer = setTimeout(reject, 10000); })]);
    shareCurrent(fluid);
    // Bodies in open water need the same coupling and spring solve.
    // A terrain-only job is useful only when a land plane exists.
    const water = world.rules >= PARALLEL_WATER_RULES && fluid.solver.worker;
    if ((land || water) && fluid.IX === FluidField.prototype.IX && scaleX >= 1e-6 && scaleY >= 1e-6)
      pool.cells = cellPool(fluid, workers, pool, 512, fields);
    if (world.rules >= SHARED_SIGHT_RULES) pool.sight = sightPool(fluid, workers, pool);
    pool.sun = solarPool(workers, pool, 512, fluid.climate);
    state.drift = pool;
    return true;
  } catch {
    pool.close();
    return false;
  } finally {
    clearTimeout(timer);
  }
}
