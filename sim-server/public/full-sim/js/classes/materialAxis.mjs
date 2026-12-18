import { measureSelfMotion } from './selfMotion.mjs';

export const MATERIAL_AXIS_RULES = 92;

const wrap = (angle) =>
  angle > Math.PI ? angle - 2 * Math.PI : angle < -Math.PI ? angle + 2 * Math.PI : angle;

// Static on the entire birth plan. The early exit belongs here, never on
// the moving organism whose first cell may drift through its own centroid.
export function restHeading(plan) {
  if (!plan?.length) return 0;
  let x = 0,
    y = 0;
  for (const q of plan) {
    x += q.relX;
    y += q.relY;
  }
  x /= plan.length;
  y /= plan.length;
  for (const q of plan) {
    const dx = q.relX - x,
      dy = q.relY - y;
    if (dx * dx + dy * dy > Math.max(1e-8, (q.radius || 0) ** 2 * 0.25)) return Math.atan2(dy, dx);
  }
  return 0;
}

// The immutable blueprint is final once the body begins sensing. No
// live cell references are kept. Only reordered or shed frames need a map.
const indices = new WeakMap();
function index(plan) {
  let byOrigin = indices.get(plan);
  if (byOrigin) return byOrigin;
  byOrigin = new Map();
  for (const q of plan) if (q.policyLocus) byOrigin.set(q.policyLocus, q);
  indices.set(plan, byOrigin);
  return byOrigin;
}

// Signed angle of the least-squares rigid rotation. Subtract an origin to
// keep centers accurate in large worlds. Center both point sets on matches
// only, so removal of a site in a rigid body never changes its orientation.
function rotation(plan, points, atBirth, secondary = false) {
  let n = 0,
    lookup;
  let ux = 0,
    uy = 0,
    vx = 0,
    vy = 0,
    u2 = 0,
    v2 = 0;
  let dot = 0,
    cross = 0,
    ox = 0,
    oy = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const key = atBirth ? p.policyLocus : p.policyOrigin;
    if (!key || (!atBirth && p.detached)) continue;
    const q =
      plan[i]?.policyLocus === key
        ? plan[i]
        : secondary || key.startsWith('locus/')
          ? (lookup ??= index(plan)).get(key)
          : undefined;
    if (!q) continue;
    const x = atBirth ? p.relX : p.pos.x,
      y = atBirth ? p.relY : p.pos.y;
    if (n === 0) {
      ox = x;
      oy = y;
    }
    const a = q.relX,
      b = q.relY,
      c = x - ox,
      d = y - oy;
    ux += a;
    uy += b;
    vx += c;
    vy += d;
    u2 += a * a + b * b;
    v2 += c * c + d * d;
    dot += a * c + b * d;
    cross += a * d - b * c;
    n++;
  }
  if (n < 2) return;
  const inv = 1 / n;
  dot -= (ux * vx + uy * vy) * inv;
  cross -= (ux * vy - uy * vx) * inv;
  const spread = (u2 - (ux * ux + uy * uy) * inv) * (v2 - (vx * vx + vy * vy) * inv);
  if (!(spread > 0 && dot * dot + cross * cross > 1e-12 * spread)) return;
  return Math.atan2(cross, dot);
}

// Call once after final mutation, including recentering. Take this scalar
// from the donor of the inherited frame, without copying a parent's pose.
// Provisional organs need not yet have final names.
export function inheritedHeading(source, childPlan) {
  if (source?.blueprintPoints?.length) {
    const angle = rotation(source.blueprintPoints, childPlan, true);
    if (angle !== undefined)
      return wrap(
        (validAngle(source.restAxis) ? source.restAxis : restHeading(source.blueprintPoints)) + angle,
      );
  }
  return restHeading(childPlan);
}

// Recalibrate only after actual tissue loss. Nothing about an inherited
// direction, a held motor command or a previous observation changes here.
// A single surviving site keeps the incoming angle until there is a pair.
export function anchorSurvivors(body, axis) {
  if (!body.brain || !body.massPoints.length) return;
  const points = [];
  const origin = body.massPoints[0].pos;
  for (const p of body.massPoints) {
    if (!p.detached && p.policyOrigin)
      points.push({ policyLocus: p.policyOrigin, relX: p.pos.x - origin.x, relY: p.pos.y - origin.y });
  }
  if (points.length) body.brain.replacementAxis = { axis, points };
}

const motion = new Float64Array(3);
function validAngle(x) {
  return Number.isFinite(x) && Math.abs(x) <= Math.PI;
}

export function materialHeading(body, observe = false) {
  const brain = body.brain;
  const ref = brain?.replacementAxis;
  const base = ref?.axis ?? body.restAxis;
  const angle = rotation(ref?.points ?? body.blueprintPoints, body.massPoints, false, !!ref);
  if (angle !== undefined) return wrap(base + angle);
  if (ref?.points.length === 1) {
    if (observe && body.massPoints.length > 1) anchorSurvivors(body, base);
    return base;
  }
  // A collapsed polygon has no unique rotation. Bridge from the last
  // observation once, using only the motion available to the animal.
  let axis = base;
  if (validAngle(brain?.heading)) {
    measureSelfMotion(body, motion);
    axis = wrap(brain.heading + motion[2]);
  }
  if (observe && body.massPoints.length > 1) anchorSurvivors(body, axis);
  return axis;
}

export function validRestAxis(angle, rules) {
  if (angle === undefined) return !(rules >= MATERIAL_AXIS_RULES);
  return (rules === undefined || rules >= MATERIAL_AXIS_RULES) && validAngle(angle);
}

export function validAxis(body, rules) {
  if (!validRestAxis(body.restAxis, rules)) return false;
  const ref = body.brain.replacementAxis;
  if (body.restAxis === undefined) return ref === undefined;
  if (ref === undefined) return true;
  if (body.id < 0 || !ref || !validAngle(ref.axis) || !Array.isArray(ref.points) || ref.points.length < 1) return false;
  const seen = new Set();
  for (const p of ref.points) {
    if (
      !p ||
      !Number.isFinite(p.relX) ||
      !Number.isFinite(p.relY) ||
      typeof p.policyLocus !== 'string' ||
      !p.policyLocus ||
      seen.has(p.policyLocus)
    )
      return false;
    seen.add(p.policyLocus);
  }
  return true;
}
