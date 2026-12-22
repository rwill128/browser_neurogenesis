import { groundAt } from '../full-sim/js/engine/land.mjs';

// A row is x, y, grid X, grid Y, wrapped index, and bilinear land cover.
// Stay in doubles even though the immutable terrain plane is Float32.
const STRIDE = 6;
export function sampleCells(field, { values, from, to, remaining }) {
  for (let j = from; j < to; j += STRIDE) {
    const x = values[j], y = values[j + 1];
    const gx = Math.floor(x / field.scaleX), gy = Math.floor(y / field.scaleY);
    values[j + 2] = gx;
    values[j + 3] = gy;
    values[j + 4] = field.IX(gx, gy);
    values[j + 5] = groundAt(field, x, y);
  }
  Atomics.sub(remaining, 0, 1);
}

// Only one body is integrated at a time. Reuse a cursor rather than
// allocating a view per creature or attaching worker state to its cells.
class CellSamples {
  starts = [];
  values = null;
  at(slot, points) {
    const start = this.starts[slot];
    if (this.starts[slot + 1] !== start + STRIDE * points.length) return;
    // Surgery and earlier contacts can change the mesh before its turn.
    // Any mismatch leaves the entire body on the original sampling path.
    const rows = this.values;
    for (let i = 0, j = start; i < points.length; i++, j += STRIDE) {
      const { x, y } = points[i].pos;
      if (x !== rows[j] || y !== rows[j + 1]) return;
    }
    this.start = start;
    return this;
  }
  gridX(i) { return this.values[this.start + STRIDE * i + 2]; }
  gridY(i) { return this.values[this.start + STRIDE * i + 3]; }
  index(i) { return this.values[this.start + STRIDE * i + 4]; }
  ground(i) { return this.values[this.start + STRIDE * i + 5]; }
}

// Run on the drift workers during the spatial index build. This has a
// separate buffer and completion counter from particle drift. No live
// water, energy, tissue state or random draws are read speculatively.
export function cellPool(field, workers, pool, minimum = 512) {
  const { land, size, scaleX, scaleY, IX } = field;
  const remaining = new Int32Array(new SharedArrayBuffer(4));
  const batch = new CellSamples();
  const stats = { batches: 0, missed: 0, predicted: 0 };
  let launched = 0;
  function compatible() {
    return pool.stats.workers && field.solver && field.periodic && field.land === land &&
      field.size === size && field.scaleX === scaleX && field.scaleY === scaleY && field.IX === IX;
  }

  function launch(population) {
    launched = 0;
    if (!compatible() || Atomics.load(remaining, 0)) return;
    const starts = batch.starts;
    let length = 0;
    for (let i = 0; i < population.length; i++) {
      starts[i] = length;
      length += population[i].massPoints.length * STRIDE;
    }
    starts[population.length] = length;
    const n = length / STRIDE;
    if (n < minimum) return;
    if (!batch.values || batch.values.length < length) {
      const capacity = Math.ceil(n / 2048) * 2048;
      batch.values = new Float64Array(new SharedArrayBuffer(8 * STRIDE * capacity));
    }
    const values = batch.values;
    let j = 0;
    for (const body of population) for (const point of body.massPoints) {
      values[j] = point.pos.x;
      values[j + 1] = point.pos.y;
      j += STRIDE;
    }
    const count = Math.min(workers.length, n);
    Atomics.store(remaining, 0, count);
    try {
      for (let i = 0; i < count; i++) {
        const from = Math.floor(n * i / count) * STRIDE, to = Math.floor(n * (i + 1) / count) * STRIDE;
        workers[i].postMessage({ cells: true, values, from, to, remaining });
      }
    } catch {
      pool.close();
      return;
    }
    launched = n;
    stats.batches++;
  }

  function collect() {
    const count = launched;
    launched = 0;
    if (!count || !compatible()) return;
    if (Atomics.load(remaining, 0)) {
      stats.missed++;
      return;
    }
    stats.predicted += count;
    return batch;
  }
  return { launch, collect, stats };
}
