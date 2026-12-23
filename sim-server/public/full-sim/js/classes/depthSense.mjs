// Depth is sampled only where the animal has tissue. No rays, world
// directions or habitat labels enter either response.
export function motorDepth(fluid, point, index) {
  if (!fluid?.depthField) return 0;
  const tile = index ?? fluid.IX(Math.floor(point.pos.x / fluid.scaleX), Math.floor(point.pos.y / fluid.scaleY));
  return fluid.depthField[tile] ?? 0;
}

export const memoryTicks = fraction => Math.round(4 * 16 ** fraction);
const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;
const trendSignal = d => d / Math.sqrt(.08 ** 2 + d * d);

export function validDepthSense(s, age = Number.MAX_SAFE_INTEGER) {
  return !!s && Object.keys(s).length === 6 && Number.isSafeInteger(s.age) && s.age >= 0 && s.age <= age &&
    unit(s.mean) && unit(s.baseline) && (s.age > 0 || s.mean === s.baseline) && Number.isFinite(s.trend) &&
    Math.abs(s.trend - trendSignal(s.mean - s.baseline)) < 1e-10 &&
    Number.isFinite(s.x) && Number.isFinite(s.y) && s.x*s.x + s.y*s.y <= 1 + 1e-12;
}

// Sample once per active tick, even when several actuators or a second
// stage of the body update need the same reading. No sensory state is
// carried in the genome. A first reading has no temporal contrast.
export function senseDepth(body, fluid, cells, memory) {
  const age = body.absoluteAgeTicks, prev = body.depthSense;
  if (prev?.age === age) return prev;
  if (!fluid?.depthField) return;
  const points = body.massPoints;
  let n = 0, ox, oy, oz, x = 0, y = 0, z = 0, xz = 0, yz = 0, rr = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.detached) continue;
    const depth = motorDepth(fluid, p, cells?.index(i));
    n++;
    if (n === 1) {
      ox = p.pos.x;
      oy = p.pos.y;
      oz = depth;
      continue;
    }
    // Nearby origins keep a translated body and a flat seabed accurate.
    const dx = p.pos.x - ox, dy = p.pos.y - oy, dz = depth - oz;
    x += dx;
    y += dy;
    z += dz;
    xz += dx * dz;
    yz += dy * dz;
    rr += dx * dx + dy * dy;
  }
  if (!n) return;
  // First spatial moment of depth contrast. Scale by RMS radius, then
  // soften weak differences. A one-cell body has no spatial signal.
  const gx = xz - x*z/n, gy = yz - y*z/n;
  const spread = Math.max(0, rr*n - x*x - y*y);
  const length = Math.sqrt(gx*gx + gy*gy + .05 ** 2 * spread);
  const mean = Math.max(0, Math.min(1, oz + z/n));
  // The previous measurement is held while the motor cools. The decay
  // clock is physical ticks, independent of command frequency.
  const baseline = prev ? prev.mean + (prev.baseline - prev.mean) *
    Math.exp(-(age - prev.age) / memory) : mean;
  const s = prev ?? (body.depthSense = {});
  s.age = age;
  s.baseline = baseline;
  s.mean = mean;
  s.trend = trendSignal(mean - baseline);
  s.x = length ? gx / length : 0;
  s.y = length ? gy / length : 0;
  return s;
}

// Signed contrast on this particular side of the animal. A central
// actuator can still respond to the temporal signal.
export function sideDepth(s, center, x, y) {
  const dx = x - center.x, dy = y - center.y;
  const projection = (s.x * dx + s.y * dy) / Math.sqrt(1 + dx*dx + dy*dy);
  return Math.max(-1, Math.min(1, projection));
}
