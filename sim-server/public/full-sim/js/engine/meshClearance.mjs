// Physical half-width relative to the smaller cell at the two ends.
// Placement and moving contact must agree about what occupies space.
export const STRUT_RADIUS = 0.32;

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

function width(a, b) {
  return STRUT_RADIUS * Math.min(a.radius, b.radius);
}

// A cell covers the cap of each of its own links. For nonintersecting
// segments the shortest distance involves an endpoint, so the two
// disk-against-span checks also cover parallel and collinear links.
function spansClear(a, b, dx, dy, checkCrossings) {
  for (const { p1, p2 } of a.springs ?? []) {
    const ax = p1.pos.x + dx,
      ay = p1.pos.y + dy;
    const bx = p2.pos.x + dx,
      by = p2.pos.y + dy;
    const pad = width(p1, p2);
    for (const q of b.massPoints) {
      if (inside(ax, ay, bx, by, q.pos.x, q.pos.y, pad + q.radius)) return false;
    }
    if (checkCrossings)
      for (const s of b.springs ?? []) {
        if (crossed(ax, ay, bx, by, s.p1.pos.x, s.p1.pos.y, s.p2.pos.x, s.p2.pos.y)) return false;
      }
  }
  return true;
}

// The caller checks disk spacing separately. Move only the proposed
// geometry in the comparison, never a dormant embryo or its history.
export function meshClear(a, b, dx = 0, dy = 0) {
  return spansClear(a, b, dx, dy, true) && spansClear(b, a, -dx, -dy, false);
}

// Test only the proposed tissue. An existing contact elsewhere on a parent
// must not prevent it from growing a free limb on the other side.
export function budClear(foreign, anchors, x, y, radius, spacing = 1) {
  for (const p of foreign.massPoints) {
    if ((x - p.pos.x) ** 2 + (y - p.pos.y) ** 2 < ((p.radius + radius) * spacing) ** 2) return false;
    for (const a of anchors) {
      const pad = STRUT_RADIUS * Math.min(a.radius, radius);
      if (inside(a.pos.x, a.pos.y, x, y, p.pos.x, p.pos.y, pad + p.radius)) return false;
    }
  }
  for (const { p1, p2 } of foreign.springs ?? []) {
    const c = p1.pos,
      d = p2.pos;
    const pad = width(p1, p2);
    if (inside(c.x, c.y, d.x, d.y, x, y, radius + pad)) return false;
    for (const a of anchors) {
      if (crossed(a.pos.x, a.pos.y, x, y, c.x, c.y, d.x, d.y)) return false;
      if (inside(c.x, c.y, d.x, d.y, a.pos.x, a.pos.y, pad + STRUT_RADIUS * Math.min(a.radius, radius)))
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
