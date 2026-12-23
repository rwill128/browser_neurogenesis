import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { crossed } from '../full-sim/js/engine/meshClearance.mjs';
import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { localMesh } from './reefTransfer.mjs';

const eps = 1e-7;
// A successful projection leaves a tiny gap. The same gap must not
// cause a gripper to release a support it is still touching.
const clearance = 1e-5;
function distance(p, a, b) {
  const x = b.x - a.x,
    y = b.y - a.y,
    l = x * x + y * y;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / l)) : 0;
  return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y);
}

function side(p, a, b) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

function triangle(p, a, b, c) {
  const x = side(p, a, b),
    y = side(p, b, c),
    z = side(p, c, a);
  return (x > 0 && y > 0 && z >= 0) || (x < 0 && y < 0 && z <= 0);
}

// Sweep a–b to c–d. Include the open interior of the shared diagonal
// in both triangles so a point there cannot fall through a numerical gap.
export function sweptLinkContains(p, a, b, c, d) {
  return triangle(p, a, b, d) || triangle(p, d, c, a);
}

// Treat a positional correction as a straight sweep to each adjusted
// endpoint. No point may pass through a link or deepen a disk contact.
function clear(body, pose, other) {
  for (const { from: a, to: b, p } of pose.values()) {
    for (const q of other.massPoints) {
      const d = Math.hypot(a.x - q.pos.x, a.y - q.pos.y);
      if (distance(q.pos, a, b) < Math.min(d, p.radius + q.radius) - eps) return false;
    }
    for (const edge of other.springs) {
      const {p1,p2} = edge;
      const u = p1.pos,
        v = p2.pos;
      if (crossed(a.x, a.y, b.x, b.y, u.x, u.y, v.x, v.y)) return false;
      const pad = p.radius + linkRadius(edge);
      if (distance(b, u, v) < Math.min(pad, distance(a, u, v)) - eps) return false;
    }
  }
  for (const edge of body.springs) {
    const {p1,p2} = edge;
    const { from: a, to: c } = pose.get(p1),
      { from: b, to: d } = pose.get(p2);
    for (const { pos: q, radius } of other.massPoints) {
      const pad = radius + linkRadius(edge);
      if (sweptLinkContains(q, a, b, c, d) || distance(q, c, d) < Math.min(pad, distance(q, a, b)) - eps)
        return false;
    }
    for (const link of other.springs) {
      const u = link.p1.pos,
        v = link.p2.pos;
      if (crossed(c.x, c.y, d.x, d.y, u.x, u.y, v.x, v.y)) return false;
    }
  }
  return true;
}

// The original impulse exchanges have already taken place. Revisit only
// translations that leave a cell center in a rock or push an embedded
// center behind the previously contacted face of its support. A single
// residual projection is limited to that cell's radius and cannot resolve
// this jam. Never override a previous turn or a transferred correction.
export function relieve(body, mask, mass, previous, dx, dy, budget, actual) {
  const points = body.massPoints;
  let jam = false;
  for (const p of points) {
    if (p.isFixed) return;
    const x = p.pos.x - dx,
      y = p.pos.y - dy;
    if (!jam)
      for (const r of mask.query(x, y, p.pos.x, p.pos.y, p.radius)) {
        const u = p.pos.x - r.x,
          v = p.pos.y - r.y,
          prior = previous.get(p);
        // A successful translation can clear a deep initial contact.
        // Leave it alone unless it escaped on the wrong side.
        if (
          u * u + v * v < r.radius ** 2 ||
          (prior?.id === r.id &&
            u * prior.nx + v * prior.ny < 0 &&
            (x - r.x) ** 2 + (y - r.y) ** 2 < r.radius ** 2)
        ) {
          jam = true;
          break;
        }
      }
  }
  if (!jam) return;
  let cx = 0,
    cy = 0,
    vx = 0,
    vy = 0,
    inertia = 0,
    span = 0;
  const pose = new Map(),
    constraints = [];
  for (const p of points) {
    cx += p.mass * (p.pos.x - dx);
    cy += p.mass * (p.pos.y - dy);
    vx += p.mass * (p.pos.x - p.prevPos.x);
    vy += p.mass * (p.pos.y - p.prevPos.y);
  }
  cx /= mass;
  cy /= mass;
  vx /= mass;
  vy /= mass;
  for (const p of points) {
    const from = { x: p.pos.x - dx, y: p.pos.y - dy };
    const x = from.x - cx,
      y = from.y - cy;
    const q = { p, from, x, y, to: {} };
    pose.set(p, q);
    inertia += p.mass * (x * x + y * y);
    span = Math.max(span, Math.hypot(x, y) + p.radius);
  }
  inertia /= mass;
  if (!(inertia > eps && span + budget < Math.min(mask.width, mask.height) / 2)) return;
  const rocks = mask.query(cx, cy, cx, cy, span + budget);
  for (const { p, from, x, y, to } of pose.values()) {
    const prior = previous.get(p);
    for (const r of rocks) {
      const u = from.x - r.x,
        v = from.y - r.y,
        d = Math.hypot(u, v),
        reach = p.radius + r.radius;
      if (d > reach + budget + eps) continue;
      const support = d < reach && prior?.id === r.id;
      const nx = support ? prior.nx : u / d,
        ny = support ? prior.ny : v / d;
      if (!(Math.abs(nx * nx + ny * ny - 1) < eps)) return;
      constraints.push({ x, y, from, to, r, reach, nx, ny, embedded: d < reach, load: 0 });
    }
  }

  // Translation and angle in a single inverse-inertia projection. Reuse a
  // past contact normal only when the candidate has crossed behind that
  // support. In a deep pinch, the current radial direction can be reversed.
  let tx = 0,
    ty = 0,
    angle = 0,
    c = 1,
    s = 0;
  for (let pass = 0; ; pass++) {
    if (pass === 6) return;
    for (const k of constraints) {
      const x = c * k.x - s * k.y,
        y = s * k.x + c * k.y,
        u = cx + tx + x - k.r.x,
        v = cy + ty + y - k.r.y;
      let nx = k.nx,
        ny = k.ny;
      if (u * nx + v * ny > 0) {
        const d = Math.hypot(u, v);
        nx = u / d;
        ny = v / d;
      }
      const arm = x * ny - y * nx;
      const delta = Math.max(-k.load, (k.reach - u * nx - v * ny + clearance) / (1 + (arm * arm) / inertia));
      k.load += delta;
      tx += delta * nx;
      ty += delta * ny;
      angle += (delta * arm) / inertia;
      c = Math.cos(angle);
      s = Math.sin(angle);
    }
    if (!(Math.abs(angle) <= 0.5)) return;
    for (const { x, y, to } of pose.values()) {
      to.x = cx + tx + c * x - s * y;
      to.y = cy + ty + s * x + c * y;
    }
    if (constraints.every(({ r, to, reach }) => Math.hypot(to.x - r.x, to.y - r.y) >= reach - eps)) break;
  }
  let maxMove = 0;
  for (const { from, to } of pose.values())
    maxMove = Math.max(maxMove, Math.hypot(to.x - from.x, to.y - from.y));
  if (!(maxMove <= budget + eps)) return;
  for (const { r, from, to, nx, ny, reach, embedded } of constraints) {
    if (embedded ? (to.x - r.x) * nx + (to.y - r.y) * ny < 0 : distance(r, from, to) < reach - eps) return;
  }
  for (const { p } of pose.values()) {
    if (p.reefContact?.gripped && !rocks.some((r) => r.id === p.reefContact.id)) return;
  }
  for (const edge of body.springs)
    for (const r of rocks) {
      const {p1,p2} = edge;
      const { from: a, to: u } = pose.get(p1),
        { from: b, to: v } = pose.get(p2);
      // Never drag an intact link across a rock center. If the rock is
      // already threaded, only the original face witnessed by both of last
      // step's support normals can justify undoing that intrusion.
      if (sweptLinkContains(r, a, b, u, v)) {
        const m = previous.get(p1),
          n = previous.get(p2);
        if (m?.id !== r.id || n?.id !== r.id || !((m.nx * n.ny - m.ny * n.nx) * side(r, u, v) > 0)) return;
      }
      if (distance(r, u, v) < r.radius + linkRadius(edge) - eps) return;
    }
  // The end of a long limb can reach someone who was not touching the
  // incoming mesh. Test every nearby live body, including periodic images.
  const image = { massPoints: [{ pos: { x: cx, y: cy } }] };
  for (const other of mask.population) {
    if (other === body || other.isUnstable || !other.massPoints.length) continue;
    let l = Infinity,
      t = Infinity,
      b = -Infinity,
      h = -Infinity;
    for (const { pos, radius } of other.massPoints) {
      l = Math.min(l, pos.x - radius);
      h = Math.max(h, pos.x + radius);
      t = Math.min(t, pos.y - radius);
      b = Math.max(b, pos.y + radius);
    }
    const pad = span + maxMove;
    // First reject distant boxes by their nearest periodic midpoint.
    // A distant elongated mesh should never veto a local correction.
    const x = nearestImage((l + h) / 2, cx, mask.width),
      y = nearestImage((t + b) / 2, cy, mask.height);
    if (Math.abs(x - cx) > pad + (h - l) / 2 || Math.abs(y - cy) > pad + (b - t) / 2) continue;
    // If a nearby body is so large that the image is ambiguous,
    // leave the existing collision response alone.
    if (h - l + pad >= mask.width / 2 || b - t + pad >= mask.height / 2) return;
    if (!clear(body, pose, localMesh(other, image, mask))) return;
  }

  // Retain linear momentum and rotate only relative velocity. This keeps
  // kinetic energy, internal spin and all spring lengths and length rates.
  for (const { p, to } of pose.values()) {
    const u = p.pos.x - p.prevPos.x - vx,
      v = p.pos.y - p.prevPos.y - vy;
    p.pos.x = to.x;
    p.pos.y = to.y;
    p.prevPos.x = to.x - (vx + c * u - s * v);
    p.prevPos.y = to.y - (vy + s * u + c * v);
    const hit = p.reefContact;
    if (!hit?.gripped) continue;
    const r = rocks.find((q) => q.id === hit.id);
    const d = Math.hypot(to.x - r.x, to.y - r.y);
    if (d > p.radius + r.radius + 2 * clearance + eps) {
      hit.gripped = false;
      body.reefGrips--;
      actual(r).grips--;
    } else {
      hit.nx = (to.x - r.x) / d;
      hit.ny = (to.y - r.y) / d;
    }
  }
}
