import { solarPool } from '../full-sim/js/engine/parallelSun.mjs';
import { sightPool } from './parallelSight.mjs';
import { SHARED_SIGHT_RULES } from '../full-sim/js/engine/visionTick.mjs';
import { CURRENT_DRIFT_RULES } from '../full-sim/js/engine/currentAt.mjs';
import { OFFSHORE_RULES } from '../full-sim/js/engine/deepPassage.mjs';
import { MAX_PARTICLE_RADIUS, Particle, spoilageScale } from '../full-sim/js/classes/Particle.js';
import { looseStock } from '../full-sim/js/classes/plankton.mjs';
import { Vec2 } from '../full-sim/js/utils.js';
import { FluidField } from '../full-sim/js/classes/FluidField.js';
import { PARALLEL_WATER_RULES } from '../full-sim/js/classes/waterContact.mjs';
import { cellPool } from './cellSampling.mjs';
import { supportsOwnerRules, supportsWorkerSteering } from './ownerRules.mjs';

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

// The public array closes gaps after every death. Its order still defines
// vision and contacts, while a particle keeps the same row on the workers.
// Most survivors stay in order. Only an insertion, deletion or rearrangement
// needs the lookup table to find the next run of consecutive survivors.
export function driftPool(field, workers, minimum = 1, retainBuffers = false) {
  const bindings = [];
  const remaining = new Int32Array(new SharedArrayBuffer(4));
  const live = new Set(), order = [], free = [], retired = [];
  let next = 0, generation = 0;
  let launched = 0, closed = false, values, rows, reusable = false;
  let stagedSight, stagedItems, stagedDepth, stagedRules, stagedCount = 0;
  let carried = 0;
  const stats = {
    get workers() { return closed ? 0 : workers.length; },
    batches: 0, missed: 0, predicted: 0, sharedPoses: 0, carried: 0, depthSamples: 0, boundJobs: 0,
  };
  function reset() {
    order.length = free.length = retired.length = next = 0;
    live.clear();
    bindings.length = 0;
    generation++;
    reusable = false;
  }
  function close() {
    if (closed) return;
    closed = true;
    reset();
    for (const worker of workers) worker.terminate();
  }
  function ready(n, config) {
    return !closed && field.solver && workers.length && n && n >= minimum && !Atomics.load(remaining, 0) &&
      config.IS_WORLD_WRAPPING && config.EVOLUTION_RULES >= CURRENT_DRIFT_RULES;
  }
  function grow(n) {
    const capacity = Math.ceil(Math.max(n, (rows?.length ?? 0) * 1.5) / 2048) * 2048;
    const slots = new Int32Array(new SharedArrayBuffer(4 * capacity));
    const data = new Float64Array(new SharedArrayBuffer(8 * STRIDE * capacity));
    if (rows) {
      slots.set(rows);
      data.set(values);
    }
    rows = slots;
    values = data;
  }

  // The offshore multiplier depends on depth and dry land at the opening
  // pose. Read only a shared depth snapshot with the ordinary tile indexing.
  // Terrain refresh precedes sight. A late proposal is never accepted.
  function sharedDepth(rules) {
    return rules >= OFFSHORE_RULES && field.IX === FluidField.prototype.IX &&
      field.depthField?.buffer instanceof SharedArrayBuffer ? field.depthField : undefined;
  }

  // Shift only the suffix affected by public-array compaction. The ordinary
  // case is a subsequence (survivors) plus a few new arrivals. Hold skipped
  // slots aside until we know whether a later entry still owns them.
  function remap(items, from) {
    const old = order.length;
    let read = from, skipped;
    for (let i = from; i < items.length; i++) {
      const p = items[i];
      while (read < old && order[read].particleRef !== p) {
        (skipped ??= new Map()).set(order[read].particleRef,order[read]);
        read++;
      }
      let entry;
      if (read < old) entry = order[read++];
      else if (skipped?.has(p)) {
        entry = skipped.get(p);
        skipped.delete(p);
      } else {
        if (live.has(p)) { reset(); return false; } // duplicate identity
        live.add(p);
        const slot = free.length ? free.pop() : next++;
        if (slot >= rows.length) grow(slot + 1);
        entry = { type:'particle', particleRef:p, x:0, y:0, at:slot * STRIDE };
        values[entry.at+7] = NaN; // a new resident always gets a fresh clock
      }
      order[i] = entry;
      rows[i] = entry.at;
    }
    for (; read < old; read++) {
      live.delete(order[read].particleRef);
      retired.push(order[read].at / STRIDE);
    }
    if (skipped) for (const [p,entry] of skipped) {
      live.delete(p);
      retired.push(entry.at / STRIDE);
    }
    order.length = items.length;
    return true;
  }

  function pack(items, rules, first, sight, bed) {
    const n = items.length;
    if (!first) {
      carried = 0;
      generation++;
      // A death must be absent from the spatial index for a full pass
      // before a fresh arrival may occupy its slot, including appends.
      while (retired.length) free.push(retired.pop());
    }
    if (!rows || rows.length < n) grow(n);
    const xy = sight?.xy;
    // Drift overwrites its velocities while a creature is deciding. The
    // sight lease keeps these opening readings immutable through that job.
    let signals;
    if (xy && supportsWorkerSteering(rules)) {
      if (!sight.foodSignals || sight.foodSignals.length < 3*n)
        sight.foodSignals = new Float64Array(new SharedArrayBuffer(24 * rows.length));
      signals = sight.foodSignals;
    } else if (sight) sight.foodSignals = undefined;
    if (xy) sight.oversize = false;
    let pos = xy ? sight.n * 2 : 0;
    for (let i = first; i < n; i++) {
      const p = items[i];
      if (p.update !== Particle.prototype.update || p.walkKey === undefined || p.fluidField !== field) {
        reset();
        return false;
      }
      let entry = order[i];
      if (entry?.particleRef !== p) {
        if (!remap(items,i)) return false;
        entry = order[i];
      }
      const j = entry.at;
      const x = p.pos.x, y = p.pos.y, life = p.life;
      if (xy) {
        if (p.radius > MAX_PARTICLE_RADIUS) sight.oversize = true;
        entry.x = x;
        entry.y = y;
        xy[pos++] = life <= 0 ? NaN : x;
        xy[pos++] = y;
        if (signals) {
          signals[3*i] = p.vel.x;
          signals[3*i+1] = p.vel.y;
          signals[3*i+2] = looseStock(p) ?? 0;
        }
      }
      // When the bed is shared the worker needs only the class of food.
      // Partial bites never change that class. Keep the live serial helper
      // for earlier worlds, private fields and custom coordinate indexing.
      const food = bed ? (p.detritusEnergy === undefined && !p.isEaten ? p.planktonEnergy ?? 0 : 0)
        : spoilageScale(p, rules);
      // Respect edits to any live field, including a reversed signed zero.
      // A completed worker row already holds all seven most recent values.
      if (reusable && Object.is(x,values[j]) && Object.is(y,values[j+1]) &&
          Object.is(p.vel.x,values[j+2]) && Object.is(p.vel.y,values[j+3]) &&
          Object.is(life,values[j+4]) && p.walkKey === values[j+6] && p.walkAge === values[j+7]) {
        if (values[j+5] !== food) values[j+5] = food;
        carried++;
        continue;
      }
      values[j] = x;
      values[j+1] = y;
      values[j+2] = p.vel.x;
      values[j+3] = p.vel.y;
      values[j+4] = life;
      values[j+5] = food;
      values[j+6] = p.walkKey;
      values[j+7] = p.walkAge;
    }
    if (n < order.length) remap(items, n);
    return true;
  }

  // Sight and the contact grid read the same opening poses. Pack the rest
  // of each particle while it is hot, but don't launch against the current
  // until fluid.step. Between those phases the ordinary step only appends
  // new particles. A missing food search or a late drift uses ordinary pack.
  function stageSight(sight, items, config) {
    stagedCount = 0;
    sight.driftRows = sight.driftEntries = undefined;
    sight.driftGeneration = 0;
    sight.driftCapacity = 0;
    if (!ready(items.length, config) || !pack(items, config.EVOLUTION_RULES, 0, sight, sharedDepth(config.EVOLUTION_RULES))) return false;
    // Valid through synchronous sight dispatch. A worker retaining the
    // ordinal mapping across turns needs a private copy of the prefix.
    sight.driftEntries = order;
    sight.driftGeneration = generation;
    sight.driftRows = rows;
    sight.driftCapacity = values.length / STRIDE;
    sight.driftStride = STRIDE;
    stagedSight = sight;
    stagedItems = items;
    stagedDepth = field.depthField;
    stagedRules = config.EVOLUTION_RULES;
    stagedCount = items.length;
    return true;
  }

  function launch(items, dt, config, sight) {
    launched = 0;
    const n = items.length;
    const first = sight && sight === stagedSight && items === stagedItems && n >= stagedCount &&
      stagedDepth === field.depthField && stagedRules === config.EVOLUTION_RULES ? stagedCount : 0;
    stagedCount = 0;
    stagedSight = stagedItems = stagedDepth = undefined;
    if (!ready(n, config)) { reusable = false; return; }
    const bed = sharedDepth(config.EVOLUTION_RULES);
    if (first !== n && !pack(items, config.EVOLUTION_RULES, first, undefined, bed)) return;
    reusable = false;
    const { EVOLUTION_RULES, IS_WORLD_WRAPPING, WORLD_WIDTH, WORLD_HEIGHT, PARTICLE_FLUID_INFLUENCE,
      PARTICLE_BASE_LIFE_DECAY, PARTICLE_LIFE_DECAY_RANDOM_FACTOR, IS_PARTICLE_LIFE_INFINITE } = config;
    const settings = { EVOLUTION_RULES, IS_WORLD_WRAPPING, WORLD_WIDTH, WORLD_HEIGHT, PARTICLE_FLUID_INFLUENCE,
      PARTICLE_BASE_LIFE_DECAY, PARTICLE_LIFE_DECAY_RANDOM_FACTOR, IS_PARTICLE_LIFE_INFINITE };
    const { Vx, Vy } = field;
    // Dedicated lanes keep their views until a plane is replaced or
    // the arena grows. Ordinary ArrayBuffers are clones, never resident.
    const shared = retainBuffers && Vx.buffer instanceof SharedArrayBuffer && Vy.buffer instanceof SharedArrayBuffer;
    // ParallelFlow alternates two current banks on consecutive ticks.
    // Always check the actual view identities, including after a restore.
    const bank = field.solver.front === 1 ? 1 : 0;
    const count = Math.min(workers.length, n);
    Atomics.store(remaining, 0, count);
    try {
      for (let i = 0; i < count; i++) {
        const from = Math.floor(n * i / count) * STRIDE, to = Math.floor(n * (i + 1) / count) * STRIDE;
        const previous = bindings[2 * i + bank];
        if (shared && previous?.values === values && previous.Vx === Vx && previous.Vy === Vy && previous.bed === bed) {
          workers[i].postMessage({ bank, from, to, settings, dt });
          stats.boundJobs++;
        } else {
          workers[i].postMessage({ bank, Vx, Vy, from, to, settings, values, rows, bed, remaining, dt });
          if (retainBuffers) bindings[2 * i + bank] = shared ? { Vx, Vy, values, bed } : undefined;
        }
      }
    } catch {
      close();
      return;
    }
    launched = n;
    stats.sharedPoses += first;
    stats.carried += carried;
    if (bed) stats.depthSamples += n;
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
    reusable = true;
    stats.predicted += count;
    return { count, commit };
  }
  function commit(i, p) {
    const j = rows[i];
    // The opening Vec2 may still be held by an observer.
    p.pos = new Vec2(values[j], values[j + 1]);
    p.vel.x = values[j + 2];
    p.vel.y = values[j + 3];
    p.life = values[j + 4];
    p.walkAge = values[j + 7];
  }
  return { launch, collect, stats, close, stageSight, retainBuffers };
}

// Set the pool size once, on opening a world. On machines with room
// for the water solver, coordinator and viewer, give large active meshes
// enough CPU time to finish before the host reaches their turns.
export function bodyWorkerCount(world, cores = globalThis.navigator?.hardwareConcurrency || 4) {
  if (cores >= 10 && supportsOwnerRules(world.rules) && (world.controller === 'adaptive' || world.controller === 'genetic')) {
    let cells = 0;
    for (const b of world.population) {
      cells += b.massPoints.length;
      // In the default controller these lanes own sensing through
      // integration. Leave room for the viewer and the water solver.
      if (cells >= 2048) return cores >= 16 && supportsWorkerSteering(world.rules) &&
        world.controller === 'genetic' && world.spawnEyes === false ? 6 : 4;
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
  const pool = driftPool(fluid, workers, minimum, true);
  let timer;
  try {
    // Share one immutable shoreline across all drift workers. Never send
    // this plane per tick or transfer the world's live copy.
    const land = fluid.land && new Float32Array(new SharedArrayBuffer(fluid.land.byteLength));
    if (land) land.set(fluid.land);
    const fields = fluid.depthField?.buffer instanceof SharedArrayBuffer &&
      state.nutrientField?.buffer instanceof SharedArrayBuffer
      ? { depthField:fluid.depthField, nutrientField:state.nutrientField, land } : undefined;
    // Lane zero prices solar claims. Every owner can also sample the
    // moving climate front for a motor decision, including a delayed start.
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
          sky });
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
