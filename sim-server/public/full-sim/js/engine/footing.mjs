import { localPower } from '../classes/tissuePower.mjs';
import { groundAt, plantedFoot } from './land.mjs';

// An exposed cell pays for water loss in proportion to the unsealed
// fraction of its surface. Leave actuator, nutrient and recycling rates
// alone. The current-pose inspector uses the same basal rate as the bill.
export function exposedRate(rate, fluid, p, ground) {
  if (!fluid?.land) return rate;
  const land = ground ?? groundAt(fluid, p.pos.x, p.pos.y);
  return rate * (1 + .5 * land * (1 - (p.shell ?? 0)));
}

// Wake, drag and flow receptors all use the fluid cell under the
// outlet. A completely dry cell rejects velocity deposits even when a
// neighbor contributes a little water to the bilinear ground sample.
export function submerged(fluid, p, index, ground) {
  if (!fluid?.land) return 1;
  const { x, y } = p.pos;
  const i = index ?? fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
  return fluid.land[i] === 1 ? 0 : 1 - (ground ?? groundAt(fluid, x, y));
}

const SLIDING_DRAG = 6; // per second, on exposed ground
const HOLD_ACCELERATION = 540; // world units/s² at full power

// Resolve the ground reaction on each free Verlet displacement after
// spring forces and before face contacts. A grip can cancel a limited
// impulse per second. A stronger load slides it, and a grip held on a
// rock is occupied. The foot supplies a force at its own contact point.
// Each mechanical substep has its own contact, even on a changing shore.
export function footing(points, fluid, dt, cells) {
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.isFixed || !(p.invMass > 0)) continue;
    const x = p.pos.x, y = p.pos.y;
    const land = cells ? cells.ground(i) : groundAt(fluid, x, y);
    if (!(land > 0)) continue;
    const dx = x - p.prevPos.x, dy = y - p.prevPos.y;
    if (p.footActuation?.magnitude > 0) {
      const {angle, magnitude} = p.footActuation;
      const push = magnitude * PUSH_ACCELERATION * p.mass;
      p.force.x += Math.cos(angle) * push;
      p.force.y += Math.sin(angle) * push;
    }
    let fraction = 1 / (1 + land * SLIDING_DRAG * dt);
    if (plantedFoot(fluid, p)) {
      const accel = p.invMass * dt * dt;
      const travel = Math.hypot(dx + p.force.x * accel, dy + p.force.y * accel);
      const grip = HOLD_ACCELERATION * land * localPower(p) * dt * dt;
      fraction = travel <= grip ? 0 : fraction * (1 - grip / travel);
    }
    p.prevPos.x = x - dx * fraction;
    p.prevPos.y = y - dy * fraction;
    p.force.x *= fraction;
    p.force.y *= fraction;
  }
}

// A pad pushes back against the surface at its own location. At full
// purchase its unloaded stroke can keep up with 60 world units/second.
// A fast-moving pad has less stroke left to deliver a forward impulse.
// Carry the paid magnitude to the solver, including on resident workers.
const STROKE_SPEED = 60;
const PUSH_ACCELERATION = 1320;
const POWER_RATE = 4;

export function footStroke(p, fluid, ground, capacity, dt, budget, costScale) {
  const foot = p.footActuation;
  foot.magnitude = 0;
  if (!(p.currentExertionLevel > 0 && capacity > 0 && dt > 0 && budget > 0) ||
      !fluid?.land || p.detached || p.isFixed || !(p.invMass > 0) ||
      (p.canBeGrabber && p.isGrabbing)) return 0;
  const contact = ground ?? groundAt(fluid, p.pos.x, p.pos.y);
  if (!(contact > 0)) return 0;
  const vx = p.pos.x - p.prevPos.x, vy = p.pos.y - p.prevPos.y;
  const advance = vx * Math.cos(foot.angle) + vy * Math.sin(foot.angle);
  const purchase = contact * Math.min(1, Math.max(0, 1 - advance / (dt * STROKE_SPEED)));
  const effort = Math.min(1, p.currentExertionLevel * capacity);
  // A held decision still does work. Limit the stroke with the pad's
  // available reserves, never increasing the command when it runs short.
  const requested = POWER_RATE * costScale * purchase * effort * effort;
  if (!(requested > 0)) return 0;
  const paid = Math.min(requested, budget / dt);
  foot.magnitude = purchase * effort * Math.sqrt(paid / requested);
  return paid;
}
