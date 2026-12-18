import { binRuns, nearestImage, PERIODIC_RULES, wrap, wrapDelta } from './topology.mjs';
import { budClear } from './meshClearance.mjs';

// A nonparent's tissue must clear physical repulsion and the same absolute
// surface gap as before. The embryo can be translated without mutating it.
export function disksClear(points, other, dx, dy, spacing, gap, config) {
  const periodic = config?.EVOLUTION_RULES >= PERIODIC_RULES;
  for (let j = 0; j < points.length; ++j) {
    const p = points[j], x = p.pos.x + dx, y = p.pos.y + dy;
    for (let k = 0; k < other.length; ++k) {
      const q = other[k], sum = p.radius + q.radius;
      const distance = Math.max(sum * spacing, sum + gap);
      const u = periodic ? wrapDelta(x - q.pos.x, config.WORLD_WIDTH) : x - q.pos.x;
      const v = periodic ? wrapDelta(y - q.pos.y, config.WORLD_HEIGHT) : y - q.pos.y;
      if (u ** 2 + v ** 2 < distance ** 2) return false;
    }
  }
  return true;
}

/**
 * The collision grid contains individual points at the start of the tick.
 * Reproduction instead compares arithmetic centers at the instant a parent
 * reproduces. One slot per body in execution order lets us refresh that
 * center after integration and growth, without touching the physics grid.
 */
class ReproductionIndex {
  reset(population, order, config) {
    this.periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
    this.config = config;
    this.runs ??= [];
    this.population = population;
    this.order = order;
    this.maxRadius = 0;
    this.spacing = config.EVOLUTION_RULES >= 29 ? Math.max(1, config.BODY_REPULSION_RADIUS_FACTOR || 1) : 0;
    this.maxSpan = 0;
    if (this.spacing && (!this.span || this.span.length < order.length)) {
      this.span = new Float64Array(Math.max(order.length, 2 * (this.span?.length ?? 0)));
    }

    // Bound the number of heads even in extremely large, sparsely seeded worlds.
    const width = Math.max(1, config.WORLD_WIDTH);
    const height = Math.max(1, config.WORLD_HEIGHT);
    this.width = width;
    this.height = height;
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

  // Previous rules clip out-of-world centers into the outermost buckets.
  bucket(value, limit) {
    return Math.min(limit - 1, Math.max(0, Math.floor(value / this.size)));
  }

  // Each physical cell at most once, including when the query spans a
  // whole axis. The final bin in a row can be narrower than this.size.
  ranges(x0, y0, x1, y1) {
    if (this.periodic)
      return binRuns(this.runs, x0, y0, x1, y1, this.width, this.height, this.size);
    const left = this.bucket(x0, this.cols), right = this.bucket(x1, this.cols);
    const top = this.bucket(y0, this.rows), bottom = this.bucket(y1, this.rows);
    let n = 0;
    for (let row = top; row <= bottom; row++) {
      this.runs[n++] = row * this.cols + left;
      this.runs[n++] = row * this.cols + right;
    }
    return n;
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
    // Refresh even within an unchanged bucket. Shedding, bending and
    // maturation all change the body's occupied area. A square centered
    // on the live centroid contains every repulsion-expanded disk.
    if (this.spacing) {
      const points = body.massPoints;
      let span = 0;
      for (let j = 0; j < points.length; ++j) {
        const p = points[j];
        const offset = Math.max(Math.abs(p.pos.x - center.x), Math.abs(p.pos.y - center.y));
        span = Math.max(span, offset + p.radius * this.spacing);
      }
      this.span[i] = span;
      this.maxSpan = Math.max(this.maxSpan, span);
    }
    const x = this.periodic ? wrap(center.x, this.width) : center.x;
    const y = this.periodic ? wrap(center.y, this.height) : center.y;
    const cell = this.bucket(x, this.cols) + this.cols * this.bucket(y, this.rows);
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

  // Only the broad phase uses centers. The index has one slot per living
  // body, refreshed immediately after integration, including new tissue.
  isBodyClear(parent, points, dx, dy, gap, extra = null) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let j = 0; j < points.length; ++j) {
      const p = points[j], x = p.pos.x + dx, y = p.pos.y + dy;
      const r = p.radius * this.spacing + gap;
      x0 = Math.min(x0, x - r);
      x1 = Math.max(x1, x + r);
      y0 = Math.min(y0, y - r);
      y1 = Math.max(y1, y + r);
    }
    return this.isRegionClear(parent, x0, x1, y0, y1, other =>
      disksClear(points, other.massPoints, dx, dy, this.spacing, gap, this.config) && (!extra || extra(other)));
  }

  // An opposing strut can cross the proposed branch even if neither
  // endpoint is near the bud. Query the entire branch against live spans.
  isBudClear(parent, anchors, x, y, r) {
    const reach = r * this.spacing;
    let x0 = x - reach, x1 = x + reach, y0 = y - reach, y1 = y + reach;
    for (const a of anchors) {
      x0 = Math.min(x0, a.pos.x - r);
      x1 = Math.max(x1, a.pos.x + r);
      y0 = Math.min(y0, a.pos.y - r);
      y1 = Math.max(y1, a.pos.y + r);
    }
    return this.isRegionClear(parent, x0, x1, y0, y1, other =>
      budClear(other, anchors, x, y, r, this.spacing, this.config));
  }

  isRegionClear(parent, x0, x1, y0, y1, fits) {
    // Widen coarse tests only. Pair distances retain the exact threshold.
    const eps = 16 * Number.EPSILON * Math.max(1, Math.abs(x0), Math.abs(x1), Math.abs(y0),
      Math.abs(y1), this.maxSpan, this.periodic ? Math.max(this.width, this.height) : 0);
    x0 -= eps; y0 -= eps; x1 += eps; y1 += eps;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const pad = this.maxSpan;
    const n = this.ranges(x0 - pad, y0 - pad, x1 + pad, y1 + pad);
    for (let j = 0; j < n; j += 2) {
      for (let cell = this.runs[j]; cell <= this.runs[j + 1]; cell++) {
        for (let i = this.head[cell]; i >= 0; i = this.next[i]) {
          const r = this.span[i];
          const x = this.periodic ? nearestImage(this.x[i], cx, this.width) : this.x[i];
          const y = this.periodic ? nearestImage(this.y[i], cy, this.height) : this.y[i];
          if (x < x0 - r || x > x1 + r || y < y0 - r || y > y1 + r) continue;
          const other = this.order[i];
          if (other !== parent && !other.isUnstable && !fits(other)) return false;
        }
      }
    }
    return true;
  }

  // A count is order independent. Placement can short-circuit on any exact
  // overlap. The guard widens only the broad phase at a rounded cell boundary.
  query(parent, x, y, radius, placement, clearance, include) {
    const reach = placement ? Math.abs(radius) + this.maxRadius + Math.abs(clearance) : radius;
    const bound = reach + 4 * Number.EPSILON * Math.max(1, Math.abs(x), Math.abs(y), reach,
      this.periodic ? Math.max(this.width, this.height) : 0);
    const n = this.ranges(x - bound, y - bound, x + bound, y + bound);
    let count = 0;
    for (let j = 0; j < n; j += 2) {
      for (let cell = this.runs[j]; cell <= this.runs[j + 1]; cell++) {
        for (let i = this.head[cell]; i >= 0; i = this.next[i]) {
          const other = this.order[i];
          if (other === parent || other.isUnstable) continue;
          const dx = this.periodic ? wrapDelta(this.x[i] - x, this.width) : this.x[i] - x;
          const dy = this.periodic ? wrapDelta(this.y[i] - y, this.height) : this.y[i] - y;
          const distanceSq = dx * dx + dy * dy;
          if (placement) {
            const combined = radius + other.blueprintRadius + clearance;
            if (distanceSq < combined * combined &&
                (!include || include(this.periodic ? x + dx : this.x[i], this.periodic ? y + dy : this.y[i], other.blueprintRadius))) return 1;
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
