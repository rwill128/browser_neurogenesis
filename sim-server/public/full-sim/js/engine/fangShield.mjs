import { crossed, STRUT_RADIUS } from './meshClearance.mjs';

// Squared distance to a finite segment, including its two rounded caps.
function near(x, y, ax, ay, bx, by, rr) {
  const dx = bx - ax, dy = by - ay;
  const t = (x - ax) * dx + (y - ay) * dy;
  if (t <= 0) return (x - ax) ** 2 + (y - ay) ** 2 <= rr;
  const d2 = dx * dx + dy * dy;
  if (t >= d2) return (x - bx) ** 2 + (y - by) ** 2 <= rr;
  return ((x - ax) * dy - (y - ay) * dx) ** 2 <= rr * d2;
}

// first is the travel of the tip's center at first contact, not the
// distance to the prey's center. Translate both ends of each spring by
// the same periodic shift so a straddling arm stays intact.
export function strutShields(tooth, fang, otherBody, sx = 0, sy = 0) {
  const { first, tip, ux, uy } = tooth;
  if (!tooth.item || !(first >= 0) || !Number.isFinite(first)) return false;
  const x = fang.pos.x - sx, y = fang.pos.y - sy;
  const ex = first * ux, ey = first * uy;
  // Include a tangent after subtracting two potentially large coordinates.
  const slack = 8 * Number.EPSILON * Math.max(1, Math.abs(x), Math.abs(y), Math.abs(sx), Math.abs(sy), first);
  for (const s of otherBody.springs) {
    const { p1, p2 } = s;
    if (p1 === fang || p2 === fang || p1.detached || p2.detached || s.detached) continue;
    let ax = p1.pos.x - x, ay = p1.pos.y - y;
    let bx = p2.pos.x - x, by = p2.pos.y - y;
    const r = tip + STRUT_RADIUS * Math.min(p1.radius, p2.radius) + slack;
    if (Math.min(ax, bx) > Math.max(0, ex) + r || Math.max(ax, bx) < Math.min(0, ex) - r ||
        Math.min(ay, by) > Math.max(0, ey) + r || Math.max(ay, by) < Math.min(0, ey) - r) continue;
    if ((bx - ax) ** 2 + (by - ay) ** 2 <= 1e-14) continue; // Same cutoff as the impact solver.
    // Match the tooth's forward-only disk test. A link can run behind
    // the fang while its distant end extends into the forward half-plane.
    const a = ax * ux + ay * uy, b = bx * ux + by * uy;
    if (a <= 0 && b <= 0) continue;
    if (a < 0) {
      const t = a / (a - b);
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
    } else if (b < 0) {
      const t = b / (b - a);
      bx += (ax - bx) * t;
      by += (ay - by) * t;
    }
    // A minimum between finite segments is either an interior crossing
    // or attained at an endpoint. Parallel and collinear spans are included.
    const rr = r * r;
    if (crossed(0, 0, ex, ey, ax, ay, bx, by) ||
        near(0, 0, ax, ay, bx, by, rr) || near(ex, ey, ax, ay, bx, by, rr) ||
        near(ax, ay, 0, 0, ex, ey, rr) || near(bx, by, 0, 0, ex, ey, rr)) return true;
  }
  return false;
}
