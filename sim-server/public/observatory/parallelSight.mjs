import { reserveBins } from '../full-sim/js/engine/residentBins.mjs';
import { visualTick } from '../full-sim/js/engine/visionTick.mjs';
import { EyeTargetType, NodeType } from '../full-sim/js/classes/constants.js';
import { sightCandidate } from '../full-sim/js/classes/organSenses.mjs';
import { SIGHT_COUNT } from '../full-sim/js/engine/sightBatch.mjs';

function shared(Type, n) {
  return new Type(new SharedArrayBuffer(n * Type.BYTES_PER_ELEMENT));
}

// Only used in the common sight phase before any body has moved or eaten.
// The host has already aimed and exposed the eye and handled seam images.
class SightBatch {
  starts = [];

  // The body grid is built concurrently with the optical search. Its
  // food suffix may consume bin numbers as soon as indexing has finished.
  foodCells(size,cols,count) {
    if (this.size !== size || this.cols !== cols || this.count !== count ||
        !Atomics.load(this.indexed,0)) return;
    this.stats.indexedFood += count;
    return this.foodGrid.keys;
  }

  at(slot, points) {
    const start = this.starts[slot];
    if (this.starts[slot + 1] !== start + points.length || this.population[slot].massPoints !== points) return;
    this.start = start;
    return this;
  }

  resolve(body, eye, food, fluid, lightField, gain, observer, i) {
    const id = this.start + i, slot = (SIGHT_COUNT + 1) * id;
    const { results, radius } = this;
    const count = results[slot], { x, y } = eye.pos;
    if (count < 0 || x !== this.xy[2 * id] || y !== this.xy[2 * id + 1]) return false;

    let nearest, best = radius * radius;
    if (count) {
      const rocks = fluid?.reefs?.visible?.(x - radius, y - radius, x + radius, y + radius);
      const end = slot + Math.min(count, SIGHT_COUNT);
      for (let j = slot + 1; j <= end; j++) {
        const target = results[j];
        let candidate;
        if (food) {
          candidate = this.particles[target - this.n];
          if (candidate.life <= 0) continue;
        } else {
          const owner = this.owners[target];
          candidate = this.population[owner].massPoints[target - this.starts[owner]];
          if (candidate.detached || this.population[owner].isUnstable) continue;
        }
        if (!sightCandidate(eye, candidate, fluid, rocks, lightField, gain)) continue;
        nearest = candidate;
        const dx = x - candidate.pos.x, dy = y - candidate.pos.y;
        best = dx * dx + dy * dy;
        break;
      }
      // A blocked shortlist cannot rule out a farther visible object.
      if (!nearest && count > SIGHT_COUNT) {
        this.stats.retries++;
        return false;
      }
    }
    const seed = food && body.spatialGrid.seedSight?.(eye, best, fluid, lightField, gain);
    if (seed) {
      const dx = x - seed.x, dy = y - seed.y;
      best = dx * dx + dy * dy;
      eye.eyeSeedCoat = seed.coat;
    }
    const pos = seed || nearest?.pos;
    if (pos) {
      eye.seesTarget = true;
      eye.nearestTargetMagnitude = Math.sqrt(best) / radius;
      eye.nearestTargetDirection = Math.atan2(pos.y - y, pos.x - x);
      if (food && !seed) observer?.sight(body, eye, nearest);
      if (!food) observer?.tissue?.(body, eye, nearest);
    }
    this.stats.resolved++;
    return true;
  }
}

export function sightPool(field, workers, pool, minimum = 512) {
  const remaining = shared(Int32Array, 1);
  const batch = new SightBatch();
  batch.remaining = remaining;
  batch.indexed = shared(Int32Array, 1);
  const stats = batch.stats = {
    indexedFood: 0, linked: 0, relinked: 0, residentFood: 0, boundJobs: 0,
    batches: 0, missed: 0, predicted: 0, resolved: 0, retries: 0,
  };
  const bindings = [];
  function dispatch(worker, job, grid, food, from, to, start, end) {
    // A single lane can run both searches. Keep the two bindings apart.
    const layer = food ? 1 : 0, previous = bindings[layer];
    if (pool.retainBuffers && previous?.grid === grid && previous.xy === batch.xy && previous.owners === batch.owners) {
      worker.postMessage({ ...job, food, from, to, start, end, epoch: grid.epoch, stride: grid.stride });
      stats.boundJobs++;
    } else {
      const { xy, owners, eyes, results, indexed } = batch;
      worker.postMessage({ ...job, food, from, to, start, end, grid, xy, owners, eyes, results, indexed, remaining });
      if (pool.retainBuffers) bindings[layer] = { grid, xy, owners };
    }
  }
  let launched = 0, tissueWork = false, foodWork = false;
  function launch(population, particles, config, tick) {
    launched = 0;
    if (!pool.stats.workers || !field.solver || !field.periodic || Atomics.load(remaining, 0)) return;
    const { GRID_CELL_SIZE: size, GRID_COLS: cols, GRID_ROWS: rows, WORLD_WIDTH: width,
      WORLD_HEIGHT: height, EYE_DETECTION_RADIUS: radius } = config;
    if (!(size > 0 && cols > 0 && rows > 0 && radius > 0 && cols * size >= width && rows * size >= height)) return;
    let n = 0;
    const starts = batch.starts;
    for (let b = 0; b < population.length; b++) {
      starts[b] = n;
      n += population[b].massPoints.length;
    }
    starts[population.length] = n;
    if (n < minimum) return;
    // Feeding workers share the particle index with visual search. An
    // eyeless world can build it with no tissue positions or optical rows.
    const foodOnly = config.SPAWN_EYES === false;
    if (foodOnly) {
      if (!particles.length) return;
      n = 0;
    } else if (!batch.owners || batch.owners.length < n) {
      const capacity = Math.ceil(n / 2048) * 2048;
      batch.owners = shared(Int32Array, capacity);
      batch.eyes = shared(Int32Array, capacity);
      batch.results = shared(Int32Array, capacity * (SIGHT_COUNT + 1));
    }
    const total = n + particles.length;
    if (!batch.xy || batch.xy.length < total * 2) {
      batch.xy = shared(Float64Array, Math.ceil(total / 2048) * 2048 * 2);
    }
    const { xy, owners, eyes } = batch;
    // Eye indices grow in from opposite ends so the two jobs own disjoint
    // output rows and each builds just one grid, regardless of eye count.
    let bodyEnd = 0, foodStart = n;
    for (let b = 0; !foodOnly && b < population.length; b++) {
      const body = population[b], points = body.massPoints;
      const due = visualTick(body, tick);
      let id = starts[b];
      for (let j = 0; j < points.length; j++, id++) {
        const point = points[j];
        xy[2 * id] = point.pos.x;
        xy[2 * id + 1] = point.pos.y;
        owners[id] = body.isUnstable || point.detached ? -1 : b;
        if (!due || point.nodeType !== NodeType.EYE) continue;
        if (point.eyeTargetType === EyeTargetType.PARTICLE) eyes[--foodStart] = id;
        else if (point.eyeTargetType === EyeTargetType.FOREIGN_BODY_POINT) eyes[bodyEnd++] = id;
      }
    }
    const indexFood = foodOnly || foodStart < n;
    if (!bodyEnd && !indexFood) return;
    batch.n = n;
    batch.population = population;
    batch.particles = particles;
    batch.radius = radius;
    batch.driftEntries = undefined;
    if (indexFood && !pool.stageSight?.(batch, particles, config)) {
      for (let j = 0; j < particles.length; j++) {
        const p = particles[j], id = n + j;
        xy[2 * id] = p.life <= 0 ? NaN : p.pos.x;
        xy[2 * id + 1] = p.pos.y;
      }
    }
    if (bodyEnd) {
      batch.bodyGrid = reserveBins(batch.bodyGrid, cols * rows, n, false);
      batch.bodyGrid.epoch++;
    }
    if (indexFood) {
      const capacity = batch.driftEntries ? batch.driftCapacity : particles.length;
      const grid = batch.foodGrid = reserveBins(batch.foodGrid, cols * rows, capacity, true);
      grid.epoch++;
      grid.stride = batch.driftEntries ? batch.driftStride : 0;
      // A late optical job may outlive the next drift launch. Freeze
      // just the ordinal-to-row map, never the particle records.
      if (grid.stride) grid.order.set(batch.driftRows.subarray(0, particles.length));
      batch.size = size;
      batch.cols = cols;
      batch.count = particles.length;
      Atomics.store(batch.indexed,0,0);
    }
    const job = { sight: true, width, height, cols, size, radius };
    Atomics.store(remaining, 0, Number(bodyEnd > 0) + Number(indexFood));
    try {
      if (bodyEnd) dispatch(workers[0], job, batch.bodyGrid, false, 0, bodyEnd, 0, n);
      if (indexFood) dispatch(workers[1] || workers[0], job, batch.foodGrid, true, foodStart, n, n, total);
    } catch {
      pool.close();
      return;
    }
    tissueWork = bodyEnd > 0;
    foodWork = indexFood;
    launched = n - foodStart + bodyEnd;
    stats.batches++;
    // Only this branch filled the particle positions. The spatial
    // grid may read those inputs immediately, even while the workers are
    // preparing the results. A later launch can reuse the buffer.
    if (indexFood) return batch;
  }

  function account({ counts }) {
    stats.linked += counts[1];
    stats.relinked += counts[2];
  }

  // Never block the body pass. A missed batch stays locked until all
  // writers finish and is never consumed in a subsequent tick.
  function collect() {
    const count = launched;
    launched = 0;
    if (!count || !pool.stats.workers) return;
    if (Atomics.load(remaining, 0)) {
      stats.missed++;
      return;
    }
    if (tissueWork) account(batch.bodyGrid);
    if (foodWork) account(batch.foodGrid);
    stats.predicted += count;
    return batch;
  }
  return { launch, collect, stats };
}
