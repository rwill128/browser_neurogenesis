/**
 * The collision grid contains individual points at the start of the tick.
 * Reproduction instead compares arithmetic centers at the instant a parent
 * reproduces. One slot per body in execution order lets us refresh that
 * center after integration and growth, without touching the physics grid.
 */
class ReproductionIndex {
  reset(population, order, config) {
    this.population = population;
    this.order = order;
    this.maxRadius = 0;

    // Bound the number of heads even in extremely large, sparsely seeded worlds.
    const width = Math.max(1, config.WORLD_WIDTH);
    const height = Math.max(1, config.WORLD_HEIGHT);
    this.size = Math.max(1, Number(config.GRID_CELL_SIZE) || 1,
      Math.max(width, height) / (2 * Math.sqrt(Math.max(order.length, 1))));
    this.cols = Math.ceil(width / this.size);
    this.rows = Math.ceil(height / this.size);
    const cells = this.cols * this.rows;
    if (!this.head || this.head.length < cells) this.head = new Int32Array(cells);
    this.head.fill(-1, 0, cells);

    if (!this.x || this.x.length < order.length) {
      const capacity = Math.max(order.length, 2 * (this.x?.length ?? 0));
      this.x = new Float64Array(capacity);
      this.y = new Float64Array(capacity);
      this.cell = new Int32Array(capacity);
      this.prev = new Int32Array(capacity);
      this.next = new Int32Array(capacity);
    }
    this.cell.fill(-1, 0, order.length);
  }

  // Clip buckets, never physical coordinates. Even out-of-world placements
  // use straight Euclidean distance, exactly like the reference scan.
  bucket(value, limit) {
    return Math.min(limit - 1, Math.max(0, Math.floor(value / this.size)));
  }

  refresh(i) {
    const body = this.order[i];
    if (!body || body.isUnstable) return; // Queries check live flags as well.
    const center = body.getAveragePosition();
    this.x[i] = center.x;
    this.y[i] = center.y;
    // A non-finite center fails both reference distance predicates. Never
    // insert it at a NaN bucket or damage the links for a later migration.
    if (!Number.isFinite(center.x) || !Number.isFinite(center.y)) return;
    // This bound need only grow within a tick, even if a large body dies.
    this.maxRadius = Math.max(this.maxRadius, Math.abs(body.blueprintRadius) || 0);
    const cell = this.bucket(center.x, this.cols) + this.cols * this.bucket(center.y, this.rows);
    const old = this.cell[i];
    if (cell === old) return;

    // Doubly linked cell contents allow O(1) migration in either execution order.
    if (old >= 0) {
      const before = this.prev[i], after = this.next[i];
      if (before < 0) this.head[old] = after;
      else this.next[before] = after;
      if (after >= 0) this.prev[after] = before;
    }
    this.cell[i] = cell;
    const first = this.head[cell];
    this.next[i] = first;
    this.prev[i] = -1;
    if (first >= 0) this.prev[first] = i;
    this.head[cell] = i;
  }

  countNearby(parent, center, radius) {
    return this.query(parent, center.x, center.y, radius, false, 0);
  }

  isSpotClear(parent, x, y, childRadius, clearance, include = null) {
    return this.query(parent, x, y, childRadius, true, clearance, include) === 0;
  }

  // A count is order independent. Placement can short-circuit on any exact
  // overlap. The guard widens only the broad phase at a rounded cell boundary.
  query(parent, x, y, radius, placement, clearance, include) {
    const reach = placement ? Math.abs(radius) + this.maxRadius + Math.abs(clearance) : radius;
    const bound = reach + 4 * Number.EPSILON * Math.max(1, Math.abs(x), Math.abs(y), reach);
    const left = this.bucket(x - bound, this.cols), right = this.bucket(x + bound, this.cols);
    const bottom = this.bucket(y - bound, this.rows), top = this.bucket(y + bound, this.rows);
    let count = 0;
    for (let row = bottom; row <= top; row++) {
      for (let col = left; col <= right; col++) {
        for (let i = this.head[row * this.cols + col]; i >= 0; i = this.next[i]) {
          const other = this.order[i];
          if (other === parent || other.isUnstable) continue;
          const dx = this.x[i] - x, dy = this.y[i] - y;
          const distanceSq = dx * dx + dy * dy;
          if (placement) {
            const combined = radius + other.blueprintRadius + clearance;
            if (distanceSq < combined * combined &&
                (!include || include(this.x[i], this.y[i], other.blueprintRadius))) return 1;
          } else if (distanceSq <= radius * radius) count++;
        }
      }
    }
    return count;
  }
}

// Scratch survives across ticks but is neither serialized nor shared between
// populations. The grid pass can fill the slots as it visits each body.
// Refresh every live slot before querying the returned empty index.
const scratch = new WeakMap();

export function prepareReproductionIndex(population, order, config) {
  let index = scratch.get(population);
  if (!index) {
    index = new ReproductionIndex();
    scratch.set(population, index);
  }
  index.reset(population, order, config);
  return index;
}

export function buildReproductionIndex(population, order, config) {
  const index = prepareReproductionIndex(population, order, config);
  for (let i = 0; i < order.length; i++) index.refresh(i);
  return index;
}
