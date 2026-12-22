import { ENERGY_TRAIL_RULES, BALANCE_RULES, sampleEnergy, sampleBalance, thinEnergy,
  validEnergy, validBalanceTail } from './energyTrail.mjs';
import { wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';

export const PATH_RULES = 99;
const interval = 12;
const segments = 64;

// Center of the living cells, including changes in that center when tissue
// grows or is lost. The reference diameter stays fixed at admission.
function diameter(points) {
  let span = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    for (let j = 0; j <= i; j++) {
      const b = points[j];
      span = Math.max(span, Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) + a.radius + b.radius);
    }
  }
  return span;
}

export function startPath(body, center, world) {
  const x = wrap(center.x, world.width),
    y = wrap(center.y, world.height);
  const energy = world.rules >= ENERGY_TRAIL_RULES ? [] : null;
  if (energy) sampleEnergy(energy, body, 0);
  return {
    ...(energy && { energy }),
    ...(world.rules >= BALANCE_RULES && { lostLight: 0, balance: [] }),
    size: diameter(body.massPoints),
    x,
    y,
    length: 0,
    far: 0,
    age: 0,
    stride: interval,
    xy: [x, y],
    peak: [0, x, y],
    first: null,
  };
}

function separation(x, y, a, b, world) {
  const dx = wrapDelta(x - a, world.width),
    dy = wrapDelta(y - b, world.height);
  return Math.sqrt(dx * dx + dy * dy);
}

export function extendPath(p, center, age, world, body) {
  if (age <= p.age) return;
  const x = wrap(center.x, world.width),
    y = wrap(center.y, world.height);
  p.length += separation(x, y, p.x, p.y, world);
  p.x = x;
  p.y = y;
  p.age = age;
  const xy = p.xy,
    r = separation(x, y, xy[0], xy[1], world);
  if (r > p.far) {
    p.far = r;
    p.peak[0] = age;
    p.peak[1] = x;
    p.peak[2] = y;
  }
  // Successive decimation retains equally spaced samples from birth.
  // Exact per-tick totals, maximum reach and first child are independent.
  if (age % p.stride) return;
  xy.push(x, y);
  if (p.energy) sampleEnergy(p.energy, body, p.length);
  if (p.balance) sampleBalance(p, body);
  if (xy.length === (segments + 1) * 2) {
    for (let i = 2; i <= segments; i += 2) {
      xy[i] = xy[2 * i];
      xy[i + 1] = xy[2 * i + 1];
    }
    xy.length = segments + 2;
    if (p.energy) thinEnergy(p.energy);
    if (p.balance?.length) thinEnergy(p.balance, 4);
    p.stride *= 2;
  }
}

export function markFirstChild(parent, world) {
  const p = parent.observation.path;
  if (!p || p.first) return;
  const age = parent.observation.experience.first.age;
  // Registration order may put the child before or after its parent's
  // region visit. Take this position at the admission itself.
  const c = parent.getAveragePosition();
  const x = wrap(c.x, world.width),
    y = wrap(c.y, world.height);
  p.first = [age, x, y, Math.max(p.far, separation(x, y, p.xy[0], p.xy[1], world))];
}

export function copyPath(p, body) {
  const copy = { ...p, xy: p.xy.slice(), peak: p.peak.slice(), first: p.first?.slice() ?? null };
  if (p.energy) {
    copy.energy = p.energy.slice();
    if (body && p.age % p.stride) sampleEnergy(copy.energy, body, p.length);
  }
  if (p.balance) {
    copy.balance = p.balance.slice();
    if (body && p.age % p.stride) sampleBalance(copy, body);
  }
  return copy;
}

export function validPath(body, world) {
  const obs = body.observation;
  const age = world.tick - obs.tick;
  if (body.absoluteAgeTicks !== undefined && age !== body.absoluteAgeTicks) return false;
  return validPathData(obs.path, world, age, obs.experience.first, false) &&
    (world.rules < BALANCE_RULES || validBalanceTail(obs.path, body));
}

export function validPathData(p, world, age, first, displayed = true) {
  if (
    !p ||
    !Number.isSafeInteger(age) ||
    age < 0 ||
    p.age !== age ||
    !Number.isFinite(p.size) ||
    p.size <= 0 ||
    !Number.isFinite(p.length) ||
    !Number.isFinite(p.far) ||
    p.far < 0 ||
    p.length + 1e-6 < p.far ||
    p.length > age * Math.hypot(world.width, world.height) ||
    !Array.isArray(p.xy) ||
    !Array.isArray(p.peak) ||
    p.peak.length !== 3
  )
    return false;
  let stride = interval;
  while (age >= segments * stride) stride *= 2;
  if (p.stride !== stride || p.xy.length !== 2 * (1 + Math.floor(age / stride))) return false;
  const xy = (x, y) =>
    Number.isFinite(x) && x >= 0 && x < world.width && Number.isFinite(y) && y >= 0 && y < world.height;
  const from = (x, y) => separation(x, y, p.xy[0], p.xy[1], world);
  if (
    !xy(p.x, p.y) ||
    !Number.isSafeInteger(p.peak[0]) ||
    p.peak[0] < 0 ||
    p.peak[0] > age ||
    !xy(p.peak[1], p.peak[2]) ||
    Math.abs(from(p.peak[1], p.peak[2]) - p.far) > 1e-6 ||
    from(p.x, p.y) > p.far + 1e-6
  )
    return false;
  // A retained marker can also be the last observation, a regular
  // sample or another landmark. Those positions must agree at the seam.
  function agrees([t, x, y]) {
    if (t === age && separation(x, y, p.x, p.y, world) > 1e-6) return false;
    if (t % stride !== 0) return true;
    const i = 2 * (t / stride);
    return separation(x, y, p.xy[i], p.xy[i + 1], world) <= 1e-6;
  }
  if (!agrees(p.peak)) return false;
  let minLength = 0;
  for (let i = 0; i < p.xy.length; i += 2) {
    if (!xy(p.xy[i], p.xy[i + 1]) || from(p.xy[i], p.xy[i + 1]) > p.far + 1e-6) return false;
    if (i) minLength += separation(p.xy[i - 2], p.xy[i - 1], p.xy[i], p.xy[i + 1], world);
    if (first && (i / 2) * stride <= first.age && from(p.xy[i], p.xy[i + 1]) > (p.first?.[3] ?? 0) + 1e-6)
      return false;
  }
  minLength += separation(p.x, p.y, p.xy.at(-2), p.xy.at(-1), world);
  if (minLength > p.length + 1e-6 || (age % stride === 0 && (p.x !== p.xy.at(-2) || p.y !== p.xy.at(-1))))
    return false;
  if (!validEnergy(p, world.rules, displayed)) return false;
  if (!first) return p.first === null;
  const q = p.first;
  return (
    Array.isArray(q) &&
    q.length === 4 &&
    q[0] === first.age &&
    Number.isSafeInteger(q[0]) &&
    q[0] >= 0 &&
    q[0] <= age &&
    xy(q[1], q[2]) &&
    Number.isFinite(q[3]) &&
    q[3] >= 0 &&
    q[3] + 1e-6 >= from(q[1], q[2]) &&
    q[3] <= p.far + 1e-6 &&
    agrees(q) &&
    (p.peak[0] > q[0] || Math.abs(q[3] - p.far) <= 1e-6) &&
    (p.peak[0] !== q[0] || separation(q[1], q[2], p.peak[1], p.peak[2], world) <= 1e-6)
  );
}
