import { visitSweeps } from './bodyPairs.mjs';
import { resolveImpacts } from './impactResponse.mjs';

// The solid strut is thinner than the cells it connects. The wider fringe
// of a drawn strut and the glow around a cell have no hard surface.
const STRUT_RADIUS = 0.32;
function touch(w, a, b, p, q, r, t, nx, ny, reach, remaining = 0) {
  const h = w.hits++,
    c = (w.contacts[h] ??= { a: {}, b: {} });
  c.a.b = a;
  c.b.b = b;
  c.p = p;
  c.q = q;
  c.r = r;
  c.t = t;
  c.nx = nx;
  c.ny = ny;
  c.reach = reach;
  c.remaining = remaining;
}

// Center at the beginning of the step, before water or a constraint
// edits the implicit velocity. Growth can append a cell during integration.
// The common case still has its original index. A death may have
// shifted every surviving limb. Never give a bud a shed cell's trajectory.
function slot(b, p, i) {
  const grid = b.grid,
    k = b.start + i;
  if (i >= 0 && k < b.end && grid[k].pointRef === p) return grid[k];
  for (let h = b.start; h < b.end; h++) if (grid[h].pointRef === p) return grid[h];
  return null;
}

// Compute the first impact normal before taking the square root of
// distance. A fast disk can end the step entirely beyond its neighbor.
function cells(w, a, b) {
  const A = a.body.massPoints,
    B = b.body.massPoints;
  for (let i = 0; i < A.length; i++) {
    const p = A[i],
      x = p.pos.x,
      y = p.pos.y;
    const k = slot(a, p, i),
      x0 = k ? k.x0 : x,
      y0 = k ? k.y0 : y;
    const pad = p.radius;
    if (
      Math.min(x, x0) - pad > b.right ||
      Math.max(x, x0) + pad < b.left ||
      Math.min(y, y0) - pad > b.bottom ||
      Math.max(y, y0) + pad < b.top
    )
      continue;
    for (let j = 0; j < B.length; j++) {
      const q = B[j],
        reach = p.radius + q.radius;
      const dx = x - q.pos.x,
        dy = y - q.pos.y;
      const h = slot(b, q, j);
      const ox = x0 - (h ? h.x0 : q.pos.x),
        oy = y0 - (h ? h.y0 : q.pos.y);
      if (
        (dx > reach && ox > reach) ||
        (dx < -reach && ox < -reach) ||
        (dy > reach && oy > reach) ||
        (dy < -reach && oy < -reach)
      )
        continue;
      const rr = reach * reach,
        d2 = dx * dx + dy * dy;
      const vx = dx - ox,
        vy = dy - oy;
      const before = ox * ox + oy * oy,
        approach = -(ox * vx + oy * vy);
      let nx = dx,
        ny = dy,
        remaining = 0;
      if (before >= rr) {
        if (approach <= 0) continue;
        const speed = vx * vx + vy * vy;
        const D = approach * approach - speed * (before - rr);
        if (D < 0) continue;
        const time = (before - rr) / (approach + Math.sqrt(D));
        if (time > 1) continue;
        remaining = 1 - time;
        nx = ox + time * vx;
        ny = oy + time * vy;
      } else {
        if (d2 >= rr && dx * ox + dy * oy >= 0) continue;
        if (dx * ox + dy * oy <= 0) {
          nx = ox;
          ny = oy;
        }
      }
      let d = Math.sqrt(nx * nx + ny * ny);
      if (d < 1e-10) {
        nx = q.pos.x - q.prevPos.x - (p.pos.x - p.prevPos.x);
        ny = q.pos.y - q.prevPos.y - (p.pos.y - p.prevPos.y);
        d = Math.sqrt(nx * nx + ny * ny);
        if (d < 1e-10) {
          nx = a.body.id < b.body.id ? 1 : -1;
          ny = 0;
          d = 1;
        }
      }
      touch(w, a, b, p, q, null, 0, nx / d, ny / d, reach, remaining);
    }
  }
}

// The moving segment becomes collinear with the cell center when their
// oriented area vanishes. A change of side is only a crossing if that
// root lies on the finite support, including near a moving endpoint.
function edges(w, a, b) {
  const A = a.body.massPoints;
  for (const edge of b.body.springs) {
    const q = edge.p1,
      r = edge.p2;
    const u = q.pos.x,
      v = q.pos.y,
      dx = r.pos.x - u,
      dy = r.pos.y - v;
    const len2 = dx * dx + dy * dy;
    if (!(len2 > 1e-14)) continue;
    const width = STRUT_RADIUS * Math.min(q.radius, r.radius);
    const j = slot(b, q, -1),
      l = slot(b, r, -1);
    const ox = j ? j.x0 : u,
      oy = j ? j.y0 : v;
    const hx = (l ? l.x0 : r.pos.x) - ox,
      hy = (l ? l.y0 : r.pos.y) - oy;
    const left = Math.min(u, r.pos.x, ox, ox + hx) - width,
      right = Math.max(u, r.pos.x, ox, ox + hx) + width;
    const top = Math.min(v, r.pos.y, oy, oy + hy) - width,
      bottom = Math.max(v, r.pos.y, oy, oy + hy) + width;
    if (left > a.right || right < a.left || top > a.bottom || bottom < a.top) continue;
    for (let i = 0; i < A.length; i++) {
      const p = A[i],
        x = p.pos.x,
        y = p.pos.y;
      const k = slot(a, p, i),
        x0 = k ? k.x0 : x,
        y0 = k ? k.y0 : y;
      const pad = p.radius;
      if (
        Math.min(x, x0) - pad > right ||
        Math.max(x, x0) + pad < left ||
        Math.min(y, y0) - pad > bottom ||
        Math.max(y, y0) + pad < top
      )
        continue;
      const reach = pad + width,
        rx = x - u,
        ry = y - v,
        px = x0 - ox,
        py = y0 - oy;
      const area = dx * ry - dy * rx,
        prior = hx * py - hy * px;
      const inv = 1 / Math.sqrt(len2);
      let t = (dx * rx + dy * ry) / len2,
        sign = area < 0 ? -1 : 1;
      if (area * prior <= 0 && prior !== 0) {
        const du = dx - hx,
          dv = dy - hy,
          sx = rx - px,
          sy = ry - py;
        const c2 = du * sy - dv * sx,
          c1 = hx * sy - hy * sx + du * py - dv * px;
        const root = Math.sqrt(Math.max(0, c1 * c1 - 4 * c2 * prior));
        const numerator = -0.5 * (c1 + (c1 < 0 ? -root : root));
        let f = prior / numerator;
        if (!(f >= 0 && f <= 1)) f = numerator / c2;
        const ax = hx + f * du,
          ay = hy + f * dv;
        const fraction = (ax * (px + sx * f) + ay * (py + sy * f)) / (ax * ax + ay * ay);
        if (fraction > 0 && fraction < 1) {
          t = fraction;
          sign = prior > 0 ? 1 : -1;
        } else if (area * area > reach * reach * len2) continue;
      } else if (area * area > reach * reach * len2) continue;
      if (!(t > 0 && t < 1)) continue;
      touch(w, a, b, p, q, r, t, -dy * inv * sign, dx * inv * sign, reach);
    }
  }
}

// One scratch arena per spatial grid. Candidates come from the immutable
// swept boxes, so resolving one pair cannot change the search for another.
export class CollisionPass {
  constructor() {
    this.items = [];
    this.contacts = [];
    this.work = {};
    this.used = [];
  }
  begin(population, scratch) {
    this.grid = scratch.points;
    this.starts = scratch.starts;
    if (!this.boxes || this.boxes.length < 4 * population.length)
      this.boxes = new Float64Array(5 * population.length);
  }
  item(i, population) {
    const b = (this.items[i] ??= { body: null });
    if (b.body) return b;
    b.body = population[i];
    b.active = false;
    b.start = this.starts[i];
    b.end = this.starts[i + 1];
    b.grid = this.grid;
    b.left = this.boxes[4 * i];
    b.right = this.boxes[4 * i + 1];
    b.top = this.boxes[4 * i + 2];
    b.bottom = this.boxes[4 * i + 3];
    this.used.push(b);
    return b;
  }
  finish(population, config) {
    this.hits = 0;
    visitSweeps(
      this.boxes,
      population.length,
      config.WORLD_WIDTH,
      config.WORLD_HEIGHT,
      this.work,
      (i, j) => {
        if (population[i].isUnstable || population[j].isUnstable) return;
        const a = this.item(i, population),
          b = this.item(j, population);

        cells(this, a, b);
        edges(this, a, b);
        edges(this, b, a);
      },
      config.GRID_CELL_SIZE,
    );
    resolveImpacts(this.contacts, this.hits, this.used, config);
    // Reuse numerical storage without keeping any retired tissue alive.
    for (let i = 0; i < this.hits; i++) {
      const c = this.contacts[i];
      c.p = c.q = c.r = c.a.p = c.b.p = c.b.q = c.a.b = c.b.b = null;
    }
    for (const a of this.used) {
      a.body = a.grid = null;
    }
    this.used.length = 0;
  }
}
