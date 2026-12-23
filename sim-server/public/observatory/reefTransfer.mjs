import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { crossed } from '../full-sim/js/engine/meshClearance.mjs';

// Temporary local geometry for an intact touching mesh on the other
// side of a seam. Never translate the source or detach a single point.
// The contact list and any transferred motion still use the real body.
export function localMesh(other, body, mask) {
  if (!mask.periodic) return other;
  const a = body.massPoints[0]?.pos, b = other.massPoints[0]?.pos;
  if (!a || !b) return other;
  const dx = nearestImage(b.x, a.x, mask.width) - b.x;
  const dy = nearestImage(b.y, a.y, mask.height) - b.y;
  if (!dx && !dy) return other;
  const points = new Map();
  const massPoints = other.massPoints.map(p => {
    const q = { radius: p.radius, pos: { x: p.pos.x + dx, y: p.pos.y + dy } };
    points.set(p, q);
    return q;
  });
  const springs = other.springs.map(({ p1, p2, girth }) => ({ girth, p1: points.get(p1), p2: points.get(p2) }));
  return { massPoints, springs };
}

// CollisionPass records a touching pair just once. Keep only the neighbors
// of previous grips under rules 75. A passive turn in later worlds can
// reach any touching partner. Reuse the lists and drop every strong link
// to a neighbor before the next step.
export function contactLists(rules, freeShift) {
  if (!(rules >= 75)) return;
  const follow = rules >= 76,
    lists = new WeakMap(),
    used = [];
  function add(a, b) {
    if (!follow && !a.reefGrips) return;
    let row = lists.get(a);
    if (!row) {
      row = { others: [], supported: false, shifted: false };
      lists.set(a, row);
    }
    if (!row.others.length) {
      row.supported = !!a.reefContacts;
      row.shifted = false;
      used.push(row);
    }
    row.others.push(b);
  }
  function record(a, b) {
    add(a, b);
    add(b, a);
  }
  function clear() {
    for (const row of used) row.others.length = 0;
    used.length = 0;
  }
  return { follow, lists, record, clear, freeShift };
}

// Restrict the extra work to a new crossing against a single neighbor.
// A pile-up involving several blockers has no unambiguous free receiver.
export function followTurn(body, neighbors, mask, tx, ty, cx, cy, co, si, limit) {
  let blocker;
  for (const { p1, p2 } of body.springs) {
    const a = p1.pos,
      b = p2.pos;
    const ax = a.x + (tx + co * (a.x - cx) - si * (a.y - cy));
    const ay = a.y + (ty + co * (a.y - cy) + si * (a.x - cx));
    const bx = b.x + (tx + co * (b.x - cx) - si * (b.y - cy));
    const by = b.y + (ty + co * (b.y - cy) + si * (b.x - cx));
    for (const other of neighbors) {
      if (other.isUnstable || blocker === other) continue;
      for (const link of localMesh(other, body, mask).springs) {
        const u = link.p1.pos,
          v = link.p2.pos;
        if (crossed(ax, ay, bx, by, u.x, u.y, v.x, v.y) && !crossed(a.x, a.y, b.x, b.y, u.x, u.y, v.x, v.y)) {
          if (blocker) return false;
          blocker = other;
          break;
        }
      }
    }
  }
  if (!blocker) return false;
  return transfer(body, blocker, mask, tx, ty, cx, cy, co, si, limit);
}

// Only a real new crossing enters this path. Evaluate both directions of
// the finite contact. Carry the receiver no farther than the motion that
// closed this gap, allowing at most the strut's own surface as margin.
function separation(tip, edge, pose, sign, limit, result) {
  const {p1:a,p2:b} = edge;
  const p0 = tip.pos,
    u0 = a.pos,
    v0 = b.pos;
  const p = pose.get(tip) ?? p0,
    u = pose.get(a) ?? u0,
    v = pose.get(b) ?? v0;
  const x = v.x - u.x,
    y = v.y - u.y,
    l2 = x * x + y * y;
  const along = x * (p.x - u.x) + y * (p.y - u.y);
  if (!(along > 0 && along < l2)) return;
  const old = (v0.x - u0.x) * (p0.y - u0.y) - (v0.y - u0.y) * (p0.x - u0.x);
  const next = x * (p.y - u.y) - y * (p.x - u.x);
  if (old * next >= 0) return;
  const len = Math.sqrt(l2);
  const width = linkRadius(edge);
  const d = Math.min(limit, Math.abs(next) / len + Math.min(Math.abs(old) / len, width));
  if (d <= result.d) return;
  const k = (sign * Math.sign(old) * d) / len;
  result.d = d;
  result.dx = -y * k;
  result.dy = x * k;
}

// Reject a swept strut crossing in either direction or a deeper crush
// below half the combined tissue thickness at a third-party contact.
function spans(a, b, dx, dy) {
  for (const p of a.massPoints) {
    const x = p.pos.x + dx,
      y = p.pos.y + dy;
    for (const edge of b.springs) {
      const {p1,p2} = edge;
      const u = p1.pos,
        v = p2.pos;
      if (crossed(p.pos.x, p.pos.y, x, y, u.x, u.y, v.x, v.y)) return false;
      const ex = v.x - u.x,
        ey = v.y - u.y,
        l2 = ex * ex + ey * ey;
      const along = ex * (x - u.x) + ey * (y - u.y);
      if (!(along > 0 && along < l2)) continue;
      const after = ex * (y - u.y) - ey * (x - u.x);
      const reach = p.radius + linkRadius(edge);
      if (
        4 * after * after < reach * reach * l2 &&
        Math.abs(after) < Math.abs(ex * (p.pos.y - u.y) - ey * (p.pos.x - u.x))
      )
        return false;
    }
  }
  return true;
}

function transfer(body, other, mask, tx, ty, cx, cy, co, si, limit) {
  // Both prior and current support must be clear regardless of population
  // order. The terrain sweep below also vetoes a future rock contact.
  const row = mask.contacts.lists.get(other);
  if (!row || row.supported || row.shifted || other.reefContacts) return false;
  const near = row.others;
  const receiver = localMesh(other, body, mask);
  for (const p of other.massPoints) if (p.isFixed || p.reefContact) return false;
  const pose = new Map();
  for (const p of body.massPoints) {
    const x = p.pos.x - cx,
      y = p.pos.y - cy;
    pose.set(p, { x: p.pos.x + (tx + co * x - si * y), y: p.pos.y + (ty + co * y + si * x) });
  }
  const offset = { d: 0 };
  for (const s of body.springs)
    for (const t of receiver.springs) {
      const a = pose.get(s.p1),
        b = pose.get(s.p2),
        u = t.p1.pos,
        v = t.p2.pos;
      if (!crossed(a.x, a.y, b.x, b.y, u.x, u.y, v.x, v.y)) continue;
      separation(s.p1, t, pose, -1, limit, offset);
      separation(s.p2, t, pose, -1, limit, offset);
      separation(t.p1, s, pose, 1, limit, offset);
      separation(t.p2, s, pose, 1, limit, offset);
    }
  const { dx, dy } = offset;
  if (!offset.d || !mask.contacts.freeShift(other, mask, dx, dy)) return false;
  for (const neighbor of near) {
    if (neighbor.isUnstable) continue;
    const q = neighbor === body ? body : localMesh(neighbor, receiver, mask);
    for (const p of receiver.massPoints)
      for (const v of q.massPoints) {
        const a = pose.get(v) ?? v.pos;
        const x = p.pos.x - a.x,
          y = p.pos.y - a.y;
        const d2 = (x + dx) ** 2 + (y + dy) ** 2;
        if (d2 < Math.max(p.radius, v.radius) ** 2 && d2 < x * x + y * y) return false;
      }
    for (const t of receiver.springs)
      for (const s of q.springs) {
        const a = pose.get(s.p1) ?? s.p1.pos,
          b = pose.get(s.p2) ?? s.p2.pos;
        const u = t.p1.pos,
          v = t.p2.pos;
        if (crossed(a.x, a.y, b.x, b.y, u.x + dx, u.y + dy, v.x + dx, v.y + dy)) return false;
      }
    if (q !== body && (!spans(receiver, q, dx, dy) || !spans(q, receiver, -dx, -dy))) return false;
  }
  for (const p of other.massPoints) {
    p.pos.x += dx;
    p.pos.y += dy;
    p.prevPos.x += dx;
    p.prevPos.y += dy;
  }
  row.shifted = true;
  return true;
}
