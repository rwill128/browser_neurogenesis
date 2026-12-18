import { PERIODIC_RULES } from './topology.mjs';
// A squeezed fork cannot clear both of its sides by moving as a unit.
// Follow a terminal rod back to the nearest hub. Every link in this
// chain can rotate together about the hub without stretching a spring.
function chain(body, tip, next) {
  const branch = [];
  let previous = tip;
  for (;;) {
    branch.push(previous);
    let onward;
    for (const { p1, p2 } of body.springs) {
      const p = p1 === next ? p2 : p2 === next ? p1 : null;
      if (!p || p === previous) continue;
      if (onward) return { branch, pivot: next };
      onward = p;
    }
    if (!onward) return null;
    // A linear body has no hub. Use at most the nearer half of it.
    if (branch.length >= Math.floor(body.massPoints.length / 2)) return { branch, pivot: next };
    previous = next;
    next = onward;
  }
}

// Only a bend at the pivot with one moving spoke can change energy.
// U = k (1 - cos(error)). Check each change directly, including joints
// with reduced stiffness during growth. A free pivot stores no energy.
function resists(body, pivot, branch, cos, sin) {
  for (const joint of body.bends ?? []) {
    if (joint.c !== pivot) continue;
    const sign = Number(branch.includes(joint.b)) - Number(branch.includes(joint.a));
    if (!sign) continue;
    const x = joint.a.pos.x - pivot.pos.x,
      y = joint.a.pos.y - pivot.pos.y;
    const u = joint.b.pos.x - pivot.pos.x,
      v = joint.b.pos.y - pivot.pos.y;
    const dot = x * u + y * v,
      cross = x * v - y * u;
    // Both terms have the same positive denominator.
    const before = dot * joint.cos + cross * joint.sin;
    const slope = cross * joint.cos - dot * joint.sin;
    if (before * (1 - cos) + sign * slope * sin > 0) return true;
  }
  return false;
}

// Evaluate the deepest eligible contact per body. The incoming sweep
// supplies the side even when the center has already passed the rod.
export function considerBend({ a, b, p, q, r, t, nx, ny, reach, shiftX = 0, shiftY = 0 }) {
  const host = b.b,
    body = host.body;
  if (host.fixed || a.b.fixed || body.massPoints.length < 3) return;
  const x = q.pos.x + t * (r.pos.x - q.pos.x);
  const y = q.pos.y + t * (r.pos.y - q.pos.y);
  const distance = (p.pos.x - x - shiftX) * nx + (p.pos.y - y - shiftY) * ny;
  if (distance >= p.radius || distance >= reach * host.bestGap) return;
  let left = 0,
    right = 0;
  for (const { p1, p2 } of body.springs) {
    if (p1 === q || p2 === q) left++;
    if (p1 === r || p2 === r) right++;
  }
  const limb = right === 1 ? chain(body, r, q) : left === 1 ? chain(body, q, r) : null;
  if (!limb) return;
  // Relative mobility assumes two free bodies. The terrain solver
  // owns a supported pose, including a contact carried through a save.
  for (const cell of body.massPoints) if (cell.reefContact) return;
  for (const cell of a.b.body.massPoints) if (cell.reefContact) return;
  const { branch, pivot } = limb;
  let mx = 0,
    my = 0,
    inertia = 0,
    far = 0;
  for (const h of branch) {
    const u = h.pos.x - pivot.pos.x,
      v = h.pos.y - pivot.pos.y;
    const d = u * u + v * v;
    far = Math.max(far, d);
    inertia += h.mass * d;
    mx += h.mass * u;
    my += h.mass * v;
  }
  // Remove translation and spin from the angular tangent before adding
  // its mobility to the rigid response. Count each degree of freedom once.
  const moment = inertia + (pivot.pos.x - host.cx) * mx + (pivot.pos.y - host.cy) * my;
  const spin = moment * host.ii;
  const effective = inertia - (mx * mx + my * my) * host.im - moment * spin;
  if (!(effective > 1e-10 && far > 0)) return;
  const arm = (x - pivot.pos.x) * ny - (y - pivot.pos.y) * nx;
  const lever = arm - (mx * ny - my * nx) * host.im - spin * b.arm;
  if (arm * lever <= 0) return;
  const step =
    ((reach - distance) * Math.abs(lever)) / (effective * (a.mobility + b.mobility) + lever * lever);
  // A crowded tip can yield over successive ticks. No single projection
  // sweeps the end of the chain farther than a fraction of a cell radius.
  const theta =
    -Math.sign(lever) * Math.min(step, (0.4 * Math.min(q.radius, r.radius)) / Math.sqrt(far), 0.1);
  const cos = Math.cos(theta),
    sin = Math.sin(theta);
  if (resists(body, pivot, branch, cos, sin)) return;
  // Remove the best fitting rigid rotation of this finite displacement.
  // A hub offset from the line through both mass centers contributes
  // to the dot and cross sums even though its linearized moment is zero.
  const skew = (pivot.pos.x - host.cx) * my - (pivot.pos.y - host.cy) * mx;
  const turn = -Math.atan2(moment * sin + skew * (cos - 1), 1 / host.ii + moment * (cos - 1) - skew * sin);
  host.bestGap = distance / reach;
  host.bend = { branch, pivot, sin, co: cos - 1, mx, my, turn };
}

// Apply the finite rotation, recenter and remove its rigid rotation.
// Preserve each incoming velocity plus the single impulse already paid
// at the original moment arm. No second bounce or sensory event.
export function releaseBend(b, config) {
  const { branch, pivot, sin, co, mx, my, turn } = b.bend;
  b.bend = null;
  const tx = (co * mx - sin * my) * b.im,
    ty = (sin * mx + co * my) * b.im;
  const dx = pivot.pos.x,
    dy = pivot.pos.y;
  const u = Math.cos(turn) - 1,
    v = Math.sin(turn);
  const points = b.body.massPoints;
  let inertia = 0;
  const shifts = new Float64Array(2 * points.length);
  for (let i = 0; i < points.length; i++) {
    const h = points[i],
      { x, y } = h.pos;
    let sx = -tx,
      sy = -ty;
    if (branch.includes(h)) {
      sx += co * (x - dx) - sin * (y - dy);
      sy += sin * (x - dx) + co * (y - dy);
    }
    const rx = x + sx - b.cx,
      ry = y + sy - b.cy;
    sx += u * rx - v * ry;
    sy += v * rx + u * ry;
    if (!(config.EVOLUTION_RULES >= PERIODIC_RULES) && (
      x + sx < h.radius ||
      y + sy < h.radius ||
      x + sx > config.WORLD_WIDTH - h.radius ||
      y + sy > config.WORLD_HEIGHT - h.radius
    ))
      return;
    shifts[2 * i] = sx;
    shifts[2 * i + 1] = sy;
    inertia += h.mass * (rx * rx + ry * ry);
  }
  for (let i = 0; i < points.length; i++) {
    const h = points[i],
      sx = shifts[2 * i],
      sy = shifts[2 * i + 1];
    h.prevPos.x += sx - (b.x - b.angle * (h.pos.y - b.cy));
    h.prevPos.y += sy - (b.y + b.angle * (h.pos.x - b.cx));
    h.pos.x += sx;
    h.pos.y += sy;
  }
  b.ii = inertia > 1e-12 ? 1 / inertia : 0;
  b.angle = b.x = b.y = 0;
  b.bent = true;
}
