import { PERIODIC_RULES } from './topology.mjs';

// Physical half-width relative to the smaller cell at the two ends.
// Placement and moving contact must agree about what occupies space.
import { linkRadius, STRUT_RADIUS } from './linkTissue.mjs';
export { STRUT_RADIUS };

function inside(ax, ay, bx, by, x, y, radius) {
  const dx = bx - ax,
    dy = by - ay;
  const size = dx * dx + dy * dy;
  const along = size ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / size)) : 0;
  return (ax + along * dx - x) ** 2 + (ay + along * dy - y) ** 2 < radius * radius;
}

export function crossed(ax, ay, bx, by, cx, cy, dx, dy) {
  const u = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const v = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if (u * v >= 0) return false;
  const s = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const t = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return s * t < 0;
}

// A cell covers the cap of each of its own links. For nonintersecting
// segments the shortest distance involves an endpoint, so the two
// disk-against-span checks also cover parallel and collinear links.
function spansClear(a, b, dx, dy, checkCrossings, sx = 0, sy = 0) {
  for (const edge of a.springs ?? []) {
    const { p1, p2 } = edge;
    const ax = p1.pos.x + dx,
      ay = p1.pos.y + dy;
    const bx = p2.pos.x + dx,
      by = p2.pos.y + dy;
    const pad = linkRadius(edge);
    for (const q of b.massPoints) {
      if (inside(ax, ay, bx, by, q.pos.x + sx, q.pos.y + sy, pad + q.radius)) return false;
    }
    if (checkCrossings)
      for (const s of b.springs ?? []) {
        if (crossed(ax, ay, bx, by, s.p1.pos.x + sx, s.p1.pos.y + sy, s.p2.pos.x + sx, s.p2.pos.y + sy)) return false;
      }
  }
  return true;
}

// Treat an entire mesh as one image, including its struts. The nearest
// centroid alone is not sufficient for unusually long, bent arms. Endpoint
// disks contain the swept width of every intervening link.
function bounds(points, spacing, dx, dy, left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity) {
  for (const p of points) {
    const x = p.pos.x + dx, y = p.pos.y + dy, r = p.radius * spacing;
    left = Math.min(left, x - r);
    top = Math.min(top, y - r);
    right = Math.max(right, x + r);
    bottom = Math.max(bottom, y + r);
  }
  return { left, top, right, bottom };
}

function imagesClear(area, other, spacing, config, clear) {
  if (!other.massPoints.length) return true;
  const { WORLD_WIDTH: w, WORLD_HEIGHT: h } = config;
  const b = bounds(other.massPoints, spacing, 0, 0);
  // Widen the candidate range only. A tangent disk still passes.
  const e = 16 * Number.EPSILON * Math.max(w, h);
  const firstX = Math.ceil((area.left - b.right - e) / w);
  const lastX = Math.floor((area.right - b.left + e) / w);
  const firstY = Math.ceil((area.top - b.bottom - e) / h);
  const lastY = Math.floor((area.bottom - b.top + e) / h);
  // Corrupted, non-finite bounds must never turn ++ into a no-op.
  if (!Number.isSafeInteger(firstX) || !Number.isSafeInteger(lastX) ||
      !Number.isSafeInteger(firstY) || !Number.isSafeInteger(lastY)) return false;
  for (let j = firstY; j <= lastY; j++)
    for (let i = firstX; i <= lastX; i++)
      if (!clear(i * w, j * h)) return false;
  return true;
}

// The caller checks disk spacing separately. Move only the proposed
// geometry in the comparison, never a dormant embryo or its history.
export function meshClear(a, b, dx = 0, dy = 0, config) {
  if (config?.EVOLUTION_RULES >= PERIODIC_RULES)
    return imagesClear(bounds(a.massPoints, 1, dx, dy), b, 1, config,
      (sx, sy) => spansClear(a, b, dx, dy, true, sx, sy) && spansClear(b, a, sx, sy, false, dx, dy));
  return spansClear(a, b, dx, dy, true) && spansClear(b, a, -dx, -dy, false);
}

// Test only the proposed tissue. An existing contact elsewhere on a parent
// must not prevent it from growing a free limb on the other side.
export function budClear(foreign, anchors, x, y, radius, spacing = 1, config) {
  if (config?.EVOLUTION_RULES >= PERIODIC_RULES) {
    const r = radius * spacing;
    const area = bounds(anchors, 1, 0, 0, x - r, y - r, x + r, y + r);
    return imagesClear(area, foreign, spacing, config,
      (sx, sy) => budImageClear(foreign, anchors, x, y, radius, spacing, sx, sy));
  }
  return budImageClear(foreign, anchors, x, y, radius, spacing, 0, 0);
}

function budImageClear(foreign, anchors, x, y, radius, spacing, sx, sy) {
  for (const p of foreign.massPoints) {
    const px = p.pos.x + sx, py = p.pos.y + sy;
    if ((x - px) ** 2 + (y - py) ** 2 < ((p.radius + radius) * spacing) ** 2) return false;
    for (const a of anchors) {
      const pad = STRUT_RADIUS * Math.min(a.radius, radius);
      if (inside(a.pos.x, a.pos.y, x, y, px, py, pad + p.radius)) return false;
    }
  }
  for (const edge of foreign.springs ?? []) {
    const { p1, p2 } = edge;
    const cx = p1.pos.x + sx, cy = p1.pos.y + sy;
    const dx = p2.pos.x + sx, dy = p2.pos.y + sy;
    const pad = linkRadius(edge);
    if (inside(cx, cy, dx, dy, x, y, radius + pad)) return false;
    for (const a of anchors) {
      if (crossed(a.pos.x, a.pos.y, x, y, cx, cy, dx, dy)) return false;
      if (inside(cx, cy, dx, dy, a.pos.x, a.pos.y, pad + STRUT_RADIUS * Math.min(a.radius, radius)))
        return false;
    }
  }
  return true;
}

// Translation of a finite segment sweeps a parallelogram. A new
// intersection can appear when either endpoint crosses the other link,
// even if the moving segment finishes entirely on the far side. Test in
// both rest frames. A pair already intersecting is free to disentangle.
export function crossesDuringShift(body, other, dx, dy) {
  if (!dx && !dy) return false;
  for (const { p1, p2 } of body.springs) {
    const a = p1.pos, b = p2.pos;
    const ax = a.x + dx, ay = a.y + dy, bx = b.x + dx, by = b.y + dy;
    for (const link of other.springs) {
      const u = link.p1.pos, v = link.p2.pos;
      if (crossed(a.x, a.y, b.x, b.y, u.x, u.y, v.x, v.y)) continue;
      if (
        crossed(ax, ay, bx, by, u.x, u.y, v.x, v.y) ||
        crossed(a.x, a.y, ax, ay, u.x, u.y, v.x, v.y) ||
        crossed(b.x, b.y, bx, by, u.x, u.y, v.x, v.y) ||
        crossed(u.x, u.y, u.x - dx, u.y - dy, a.x, a.y, b.x, b.y) ||
        crossed(v.x, v.y, v.x - dx, v.y - dy, a.x, a.y, b.x, b.y)
      ) return true;
    }
  }
  return false;
}
