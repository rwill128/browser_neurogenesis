import { PERIODIC_RULES } from './topology.mjs';
import { visitSweeps } from './bodyPairs.mjs';
import { resolveImpacts } from './impactResponse.mjs';
import { linkRadius, LINK_RULES, MOUTH_LINK_RULES } from './linkTissue.mjs';
import { slot } from './sweepOrigins.mjs';

// The solid strut is thinner than the cells it connects. The wider fringe
// of a drawn strut and the glow around a cell have no hard surface.
function touch(w, a, b, p, q, r, t, nx, ny, reach, shiftX, shiftY, remaining = 0, edge = null) {
  const h = w.hits++,
    c = (w.contacts[h] ??= { a: {}, b: {} });
  c.a.b = a;
  c.b.b = b;
  c.p = p;
  c.q = q;
  c.r = r;
  c.t = t;
  c.edge = edge;
  c.nx = nx;
  c.ny = ny;
  c.reach = reach;
  c.remaining = remaining;
  c.shiftX = shiftX;
  c.shiftY = shiftY;
}

// Keep the original order and the exact swept extents for this pair.
// A strut stays inside the box of its endpoints because it is thinner
// than either cell. Both directions still need a separate strut test.
// Tiny outward rounding only admits extra candidates to the original
// narrow tests, including when ox + (x - ox) rounds just beyond x.
function shortlist(a, b, out, shiftX, shiftY) {
  const points = a.body.massPoints;
  const slack =
    8 *
    Number.EPSILON *
    Math.max(1, Math.abs(b.left), Math.abs(b.right), Math.abs(b.top), Math.abs(b.bottom));
  let count = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], offset = a.start + i;
    // expandContactBounds stored the integrated geometry alongside each
    // starting center. Reuse it only if the same cell still has this slot.
    // Growth can add a bud or shed a cell during this very update.
    // Each short list is expressed in the opposite strut's frame.
    let x, y, x0, y0, radius;
    if (a.refreshed && offset < a.end && a.grid[offset].pointRef === p) {
      const k = a.grid[offset];
      x = k.x - shiftX;
      y = k.y - shiftY;
      x0 = k.x0 - shiftX;
      y0 = k.y0 - shiftY;
      radius = k.radius;
    } else {
      const k = slot(a, p, i);
      x = p.pos.x - shiftX;
      y = p.pos.y - shiftY;
      x0 = k ? k.x0 - shiftX : x;
      y0 = k ? k.y0 - shiftY : y;
      radius = p.radius;
    }
    const left = Math.min(x, x0) - radius,
      right = Math.max(x, x0) + radius;
    const top = Math.min(y, y0) - radius,
      bottom = Math.max(y, y0) + radius;
    if (left > b.right + slack || right < b.left - slack || top > b.bottom + slack || bottom < b.top - slack)
      continue;
    const row = (out[count++] ??= {});
    row.radius = radius;
    row.i = i;
    row.x = x;
    row.y = y;
    row.x0 = x0;
    row.y0 = y0;
    row.left = left;
    row.right = right;
    row.top = top;
    row.bottom = bottom;
  }
  return count;
}

// Compute the first impact normal before taking the square root of
// distance. A fast disk can end the step entirely beyond its neighbor.
function cells(w, a, b, na, nb, shiftX, shiftY) {
  const A = a.body.massPoints,
    B = b.body.massPoints;
  for (let i = 0; i < na; i++) {
    const first = w.first[i];
    if (first.left > b.right || first.right < b.left || first.top > b.bottom || first.bottom < b.top)
      continue;
    for (let j = 0; j < nb; j++) {
      const second = w.second[j],
        reach = first.radius + second.radius;
      const dx = first.x - second.x + shiftX,
        dy = first.y - second.y + shiftY;
      const ox = first.x0 - second.x0 + shiftX,
        oy = first.y0 - second.y0 + shiftY;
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
      const p = A[first.i], q = B[second.i];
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
      touch(w, a, b, p, q, null, 0, nx / d, ny / d, reach, shiftX, shiftY, remaining);
    }
  }
}

// The moving segment becomes collinear with the cell center when their
// oriented area vanishes. A change of side is only a crossing if that
// root lies on the finite support, including near a moving endpoint.
function edges(w, a, b, points, count, shiftX, shiftY) {
  const A = a.body.massPoints,
    springs = b.body.springs;
  // These are only hints. slot checks identity against this turn's grid
  // and scans on a miss after growth, loss, an edit, or reordering.
  let hints = w.hints.get(b.body);
  if (!hints || hints.length < 2 * springs.length) {
    hints = new Uint32Array(2 * springs.length);
    w.hints.set(b.body, hints);
  }
  for (let h = 0; h < springs.length; h++) {
    const edge = springs[h];
    const q = edge.p1,
      r = edge.p2;
    const j = slot(b, q, hints[2 * h]),
      l = slot(b, r, hints[2 * h + 1]);
    // Both endpoints need an identity-checked measurement. If either
    // is new, read both current positions and radii directly.
    let u, v, endX, endY, width;
    if (b.refreshed && j && l) {
      u = j.x;
      v = j.y;
      endX = l.x;
      endY = l.y;
      width = linkRadius(edge, j.radius, l.radius);
    } else {
      u = q.pos.x;
      v = q.pos.y;
      endX = r.pos.x;
      endY = r.pos.y;
      width = linkRadius(edge);
    }
    const dx = endX - u, dy = endY - v;
    const len2 = dx * dx + dy * dy;
    if (!(len2 > 1e-14)) continue;
    if (j) hints[2 * h] = j.originalIndex;
    if (l) hints[2 * h + 1] = l.originalIndex;
    const ox = j ? j.x0 : u,
      oy = j ? j.y0 : v;
    const hx = (l ? l.x0 : endX) - ox,
      hy = (l ? l.y0 : endY) - oy;
    const left = Math.min(u, endX, ox, ox + hx) - width,
      right = Math.max(u, endX, ox, ox + hx) + width;
    const top = Math.min(v, endY, oy, oy + hy) - width,
      bottom = Math.max(v, endY, oy, oy + hy) + width;
    if (left + shiftX > a.right || right + shiftX < a.left ||
        top + shiftY > a.bottom || bottom + shiftY < a.top) continue;
    for (let i = 0; i < count; i++) {
      const row = points[i];
      if (row.left > right || row.right < left || row.top > bottom || row.bottom < top) continue;
      const reach = row.radius + width,
        rx = row.x - u,
        ry = row.y - v,
        px = row.x0 - ox,
        py = row.y0 - oy;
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
      touch(w, a, b, A[row.i], q, r, t, -dy * inv * sign, dx * inv * sign, reach, shiftX, shiftY, 0, edge);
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
    this.hints = new WeakMap();
    this.barbs = [];
    this.first = [];
    this.second = [];
  }
  begin(population, scratch, refreshed = false) {
    this.refreshed = refreshed;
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
    b.refreshed = this.refreshed;
    b.left = this.boxes[4 * i];
    b.right = this.boxes[4 * i + 1];
    b.top = this.boxes[4 * i + 2];
    b.bottom = this.boxes[4 * i + 3];
    this.used.push(b);
    return b;
  }
  // Detection is read-only on both bodies. Workers can use the same
  // swept disk and moving strut tests before any impulses are applied.
  detect(a, b, sx, sy) {
    const na = shortlist(a, b, this.first, sx, sy);
    const nb = shortlist(b, a, this.second, -sx, -sy);
    if (na && nb) cells(this, a, b, na, nb, sx, sy);
    if (na) edges(this, a, b, this.first, na, sx, sy);
    if (nb) edges(this, b, a, this.second, nb, -sx, -sy);
  }
  restore(a, b, sx, sy, rows, h) {
    // A negative first index reverses the pair. A negative second
    // index selects a struck spring, otherwise it selects a cell.
    const end = rows[h+1];
    for (h += 2; h < end; h += 7) {
      const reverse = rows[h] < 0;
      const first = reverse ? b : a, second = reverse ? a : b;
      const p = first.body.massPoints[reverse ? ~rows[h] : rows[h]];
      const other = rows[h+1];
      const edge = other < 0 ? second.body.springs[~other] : null;
      const q = edge ? edge.p1 : second.body.massPoints[other];
      touch(this, first, second, p, q, edge ? edge.p2 : null, rows[h+2], rows[h+3],
        rows[h+4], rows[h+5], reverse ? -sx : sx, reverse ? -sy : sy, rows[h+6], edge);
    }
  }
  finish(population, config, recordPair, clasps, packet) {
    this.hits = this.barbs.length = 0;
    visitSweeps(
      this.boxes,
      population.length,
      config.WORLD_WIDTH,
      config.WORLD_HEIGHT,
      this.work,
      (i, j, sx = 0, sy = 0) => {
        if (population[i].isUnstable || population[j].isUnstable) return;
        const a = this.item(i, population),
          b = this.item(j, population);

        const prior = this.hits;
        const row = packet ? packet.find(i,j,a,b) : -1;
        if (row >= 0) this.restore(a,b,sx,sy,packet.rows,row);
        else this.detect(a,b,sx,sy);
        if (this.hits > prior) recordPair?.(a.body, b.body);
      },
      config.GRID_CELL_SIZE,
      config.EVOLUTION_RULES >= PERIODIC_RULES,
    );
    resolveImpacts(this.contacts, this.hits, this.used, config);
    // Reuse numerical storage without keeping any retired tissue alive.
    for (let i = 0; i < this.hits; i++) {
      const c = this.contacts[i];
      if (clasps && !c.r) clasps.consider(c.a.b.body, c.p, c.b.b.body, c.q);
      // Only the few impacts with exposed serrations need a record. Armor
      // is still in its pre-movement frame here. Resolve the wound after
      // every struck cell has rotated its coat to the final orientation.
      if (c.edge?.barb > 0 && config.EVOLUTION_RULES >= LINK_RULES &&
          (c.dissipated > 0 || config.EVOLUTION_RULES >= MOUTH_LINK_RULES)) {
        this.barbs.push({ body: c.b.b.body, edge: c.edge, victim: c.a.b.body, target: c.p,
          t: c.t, nx: c.nx, ny: c.ny, work: c.dissipated });
      }
      c.edge = c.p = c.q = c.r = c.a.p = c.a.q = c.b.p = c.b.q = c.a.b = c.b.b = null;
    }
    for (const a of this.used) {
      a.body = a.grid = null;
    }
    this.used.length = 0;
  }
}
