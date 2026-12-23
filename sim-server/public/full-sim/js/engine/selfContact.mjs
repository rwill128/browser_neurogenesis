// Cell against a nonincident rod on its own body. Work in Verlet units
// (velocity times dt), including the free acceleration for this step.
// Current positions are never moved. A fixed support absorbs its reaction.
const mobile = (p) => (p.isFixed ? 0 : p.invMass);

function projected(p, inv, x, y, dt2) {
  return inv > 0
    ? (p.pos.x - p.prevPos.x + p.force.x * inv * dt2) * x +
        (p.pos.y - p.prevPos.y + p.force.y * inv * dt2) * y
    : 0;
}

// Normal impulse at a material point s*a + t*b. By distributing exactly
// -s and -t to the endpoints, linear and angular impulses both sum to zero.
// The two factors of distance below avoid normalizing the direction twice.
function impulse(p, a, b, dt2, reach2, stiffness, fraction, faces) {
  const dx = b.pos.x - a.pos.x,
    dy = b.pos.y - a.pos.y,
    px = p.pos.x - a.pos.x,
    py = p.pos.y - a.pos.y;
  const len2 = dx * dx + dy * dy;
  if (!(len2 > 1e-12)) return 0;
  const t = fraction < 0 ? (px * dx + py * dy) / len2 : fraction,
    s = 1 - t;
  // Outside the segment, ordinary point repulsion covers the end cells.
  if (fraction < 0 && !(t > 0 && t < 1)) return 0;
  const x = px - t * dx,
    y = py - t * dy,
    d2 = x * x + y * y;
  if (!(d2 > 1e-16) || (fraction < 0 && d2 >= reach2)) return 0;
  if (faces && d2 < p.radius * p.radius) {
    faces.push(slot(faces, p), slot(faces, a), slot(faces, b));
  }
  const ip = mobile(p),
    ia = mobile(a),
    ib = mobile(b);
  const inverse = ip + s * s * ia + t * t * ib;
  if (!(inverse > 0)) return 0;
  const inward =
    s * projected(a, ia, x, y, dt2) + t * projected(b, ib, x, y, dt2) - projected(p, ip, x, y, dt2);
  // Spend only the free gap. A compressed contact also stores a bounded
  // spring load to resist slow penetration under a sustained current or
  // the subsequent projection of rigid rods.
  const gap = d2 - p.radius * Math.sqrt(d2);
  const allowed = gap < 0 ? gap * Math.min(0.36, stiffness * dt2 * inverse) : gap;
  if (!(inward > allowed + 1e-12 * d2)) return 0;
  // At high tangential speed the cell can exit past the end before it
  // reaches this face. Do not collide with an infinite extension of the rod.
  if (fraction < 0 && gap > 0) {
    const when = gap / inward;
    const va = projected(a, ia, dx, dy, dt2);
    const along = t * len2 + when * (projected(p, ip, dx, dy, dt2) - va);
    if (along < 0 || along > len2 + when * (projected(b, ib, dx, dy, dt2) - va)) return 0;
  }
  const scale = (inward - allowed) / (d2 * inverse);
  const jx = x * scale,
    jy = y * scale;
  p.prevPos.x -= ip * jx;
  p.prevPos.y -= ip * jy;
  a.prevPos.x += ia * s * jx;
  a.prevPos.y += ia * s * jy;
  b.prevPos.x += ib * t * jx;
  b.prevPos.y += ib * t * jy;
  return 1;
}

function supportAt(time, x, y, dx, dy, u, v, du, dv) {
  if (!(time > 0 && time <= 1)) return -1;
  const h = x + dx * time,
    j = y + dy * time,
    f = (h * (u + du * time) + j * (v + dv * time)) / (h * h + j * j);
  return f >= 0 && f <= 1 ? f : -1;
}

// A fast glancing strike can miss the closest point entirely. During
// the free step, a moving rod and cell are collinear at the real roots of
// cross((b-a) + time*(vb-va), (p-a) + time*(vp-va)). Only a root on the
// moving segment identifies a material point actually in the path.
function crossing(p, a, b, dt2) {
  const ax = projected(a, mobile(a), 1, 0, dt2),
    ay = projected(a, mobile(a), 0, 1, dt2);
  const x = b.pos.x - a.pos.x,
    y = b.pos.y - a.pos.y,
    dx = projected(b, mobile(b), 1, 0, dt2) - ax,
    dy = projected(b, mobile(b), 0, 1, dt2) - ay;
  const u = p.pos.x - a.pos.x,
    v = p.pos.y - a.pos.y,
    du = projected(p, mobile(p), 1, 0, dt2) - ax,
    dv = projected(p, mobile(p), 0, 1, dt2) - ay;
  const A = dx * dv - dy * du,
    B = x * dv - y * du + dx * v - dy * u,
    C = x * v - y * u,
    D = B * B - 4 * A * C;
  if (D < 0) return -1;
  if (Math.abs(A) < 1e-12) return supportAt(-C / B, x, y, dx, dy, u, v, du, dv);
  const root = Math.sqrt(D);
  const q = -0.5 * (B + (B >= 0 ? root : -root));
  if (q === 0) return -1;
  const first = Math.min(q / A, C / q),
    second = Math.max(q / A, C / q);
  const t = supportAt(first, x, y, dx, dy, u, v, du, dv);
  return t >= 0 ? t : supportAt(second, x, y, dx, dy, u, v, du, dv);
}

function exchange(p, a, b, dt2, reach2, stiffness, travel2, faces) {
  let hits = impulse(p, a, b, dt2, reach2, stiffness, -1, faces);
  // Recheck the changed trajectory once if the first strike rotates the rod.
  if (hits || travel2 > p.radius * p.radius) {
    for (let pass = 0; pass < 2; pass++) {
      const t = crossing(p, a, b, dt2);
      if (t < 0) break;
      hits += impulse(p, a, b, dt2, reach2, stiffness, t);
    }
  }
  return hits;
}

// Two reusable 16-bin prefix masks. A pair of XORs and an intersection
// find candidate cells for a rod's swept box, in the original cell order.
// No references, caches or scratch fields travel with an organism.
const cols = new Int32Array(16),
  rows = new Int32Array(16);
function scan(body, dt, stiffness, faces) {
  const points = body.massPoints,
    edges = body.springs,
    n = points.length;
  if (n < 3 || !edges.length || !(stiffness > 0)) return 0;
  const direct = n < 8;
  let maxStep2 = 0,
    radius = 0,
    hits = 0;
  let left = Infinity,
    bottom = Infinity,
    right = -Infinity,
    top = -Infinity;
  const dt2 = dt * dt;
  for (let i = 0; i < n; i++) {
    const p = points[i],
      w = mobile(p);
    if (w > 0) {
      const dx = p.pos.x - p.prevPos.x + p.force.x * w * dt2,
        dy = p.pos.y - p.prevPos.y + p.force.y * w * dt2;
      maxStep2 = Math.max(maxStep2, dx * dx + dy * dy);
    }
    if (!direct) {
      left = Math.min(left, p.pos.x);
      right = Math.max(right, p.pos.x);
      bottom = Math.min(bottom, p.pos.y);
      top = Math.max(top, p.pos.y);
    }
    radius = Math.max(radius, p.radius);
  }
  const travel2 = 4 * maxStep2,
    reach = radius + Math.sqrt(travel2),
    reach2 = reach * reach;
  if (!(reach > 0 && Number.isFinite(reach2))) return 0;
  // For a short mesh it is cheaper to test the swept box directly than to
  // build both prefix tables. Preserve the same edge, then cell, order.
  if (direct) {
    for (let i = 0; i < edges.length; i++) {
      const { p1: a, p2: b } = edges[i];
      const x0 = Math.min(a.pos.x, b.pos.x) - reach,
        x1 = Math.max(a.pos.x, b.pos.x) + reach;
      const y0 = Math.min(a.pos.y, b.pos.y) - reach,
        y1 = Math.max(a.pos.y, b.pos.y) + reach;
      for (let j = 0; j < n; j++) {
        const p = points[j];
        if (p !== a && p !== b && p.pos.y >= y0 && p.pos.y <= y1 && p.pos.x >= x0 && p.pos.x <= x1)
          hits += exchange(p, a, b, dt2, reach2, stiffness, travel2, faces);
      }
    }
    return hits;
  }
  const sx = 15 / Math.max(reach, right - left),
    sy = 15 / Math.max(reach, top - bottom);
  for (let page = 0; page < n; page += 32) {
    cols.fill(0);
    rows.fill(0);
    for (let i = page; i < Math.min(page + 32, n); i++) {
      const q = points[i].pos;
      const bit = 1 << (i - page);
      cols[((q.x - left) * sx) | 0] |= bit;
      rows[((q.y - bottom) * sy) | 0] |= bit;
    }
    for (let i = 1; i < 16; i++) {
      cols[i] |= cols[i - 1];
      rows[i] |= rows[i - 1];
    }
    for (let i = 0; i < edges.length; i++) {
      const { p1: a, p2: b } = edges[i];
      const x0 = Math.min(a.pos.x, b.pos.x) - reach,
        x1 = Math.max(a.pos.x, b.pos.x) + reach;
      const y0 = Math.min(a.pos.y, b.pos.y) - reach,
        y1 = Math.max(a.pos.y, b.pos.y) + reach;
      const lo = Math.max(0, ((x0 - left) * sx) | 0),
        hi = Math.min(15, ((x1 - left) * sx) | 0);
      const low = Math.max(0, ((y0 - bottom) * sy) | 0),
        high = Math.min(15, ((y1 - bottom) * sy) | 0);
      let bits = (cols[hi] ^ (lo ? cols[lo - 1] : 0)) & (rows[high] ^ (low ? rows[low - 1] : 0));
      while (bits) {
        const p = points[page + 31 - Math.clz32(bits & -bits)];
        bits &= bits - 1;
        if (p !== a && p !== b && p.pos.y >= y0 && p.pos.y <= y1 && p.pos.x >= x0 && p.pos.x <= x1)
          hits += exchange(p, a, b, dt2, reach2, stiffness, travel2, faces);
      }
    }
  }
  return hits;
}

// The common case exits in one pass. A strike can redirect a fast branch
// into another face, especially in a tight corner. Re-evaluate the new
// velocities there, with a finite budget even for an infeasible squeeze.
export function selfContact(body, dt, stiffness, faces) {
  let total = 0;
  for (let pass = 0; pass < 12; pass++) {
    const hits = scan(body, dt, stiffness, pass ? null : faces);
    if (!hits) break;
    total += hits;
  }
  return total;
}

// Collected only on the first scan, before integrating. Faces sharing a cell
// also share one proposed displacement for that cell in the rigid solve.
function slot(faces, point) {
  for (const s of faces) if (s.point === point) return s;
  return { point, x: 0, y: 0 };
}

function add(s, x, y, w) {
  s.x += w * x;
  s.y += w * y;
}

// Project the *proposed* rigid correction onto each loaded support. Resist
// only further compression. On the normal, retain a fraction 1 - load² of
// the closing motion. Each projection is nonexpansive in the mass metric.
// No change to the free-step velocity, including at multi-face contacts.
export function supportLoad(faces, u, v, nx, ny, mu, mv) {
  for (let i = 0; i < faces.length; i += 3) {
    const P = faces[i], A = faces[i + 1], B = faces[i + 2];
    const p = P.point, a = A.point, b = B.point;
    const dx = b.pos.x - a.pos.x,
      dy = b.pos.y - a.pos.y,
      px = p.pos.x - a.pos.x,
      py = p.pos.y - a.pos.y;
    const t = (dx * px + dy * py) / (dx * dx + dy * dy);
    if (!(t > 0 && t < 1)) continue;
    const s = 1 - t,
      x = px - t * dx,
      y = py - t * dy,
      d2 = x * x + y * y;
    const r2 = p.radius * p.radius;
    if (!(d2 > 1e-16 && d2 < r2)) continue;
    const c = u === p ? 1 : u === a ? -s : u === b ? -t : 0;
    const d = v === p ? 1 : v === a ? -s : v === b ? -t : 0;
    const closing =
      (mu * c - mv * d) * (nx * x + ny * y) +
      (s * A.x + t * B.x - P.x) * x +
      (s * A.y + t * B.y - P.y) * y;
    if (!(closing > 0)) continue;
    const ip = mobile(p), ia = mobile(a), ib = mobile(b);
    const inverse = ip + s * s * ia + t * t * ib;
    if (!(inverse > 0)) continue;
    const load = 1 - d2 / r2;
    const j = closing * load * load / (d2 * inverse);
    add(P, x * j, y * j, ip);
    add(A, x * j, y * j, -s * ia);
    add(B, x * j, y * j, -t * ib);
  }
  // A shared point can occur in several faces. Consume its offset once.
  for (const q of faces) {
    if (q.x === 0 && q.y === 0) continue;
    q.point.pos.x += q.x;
    q.point.pos.y += q.y;
    q.point.prevPos.x += q.x;
    q.point.prevPos.y += q.y;
    q.x = q.y = 0;
  }
}
