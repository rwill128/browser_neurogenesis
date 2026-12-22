import { submerged } from '../engine/footing.mjs';
import { TRIAL } from './trialControl.mjs';
import { NodeType } from './constants.js';
import { tissueActivity } from './dyeChemistry.mjs';

// A lower coupling reduces both passive pickup and drag. The range is
// logarithmic so an equal-sized mutation means the same fractional change
// at either end. Keep one coefficient in the germline and the live body.
export const MIN_COUPLING = 0.025;
export function strokeShare(cap) {
  const k = Math.max(0, Math.min(5, cap ?? 1));
  return k / (1 + k);
}
export const validCoupling = (v) => Number.isFinite(v) && v >= MIN_COUPLING && v <= 1;
export function seedCoupling(population, random) {
  for (const b of population) b.waterCoupling = MIN_COUPLING ** random();
}
export function varyCoupling(value, rate, random = Math.random) {
  if (!validCoupling(value)) return 1;
  if (!(rate > 0)) return value;
  return Math.max(MIN_COUPLING, Math.min(1, value * Math.exp((2 * random() - 1) * rate)));
}
export function crossCoupling(a, b, weight) {
  if (a === b) return a;
  return Math.max(MIN_COUPLING, Math.min(1, Math.exp((1 - weight) * Math.log(a) + weight * Math.log(b))));
}

export const STROKE_GATE_RULES = 100;
export const JET_MIN_EFFORT = 0.01;
export const SWIMMER_MIN_STRENGTH = 0.0001;
// A command can span many ticks. Recompute the fraction the tissue can
// deliver for the current tick without weakening the stored command.
export const motorCapacity = (body, point) =>
  body._getNodeSenescenceScale(point) * tissueActivity(point);
export const swimStrength = (point, capacity, dye) =>
  Math.max(0, (Number(point.swimmerActuation?.magnitude) || 0) * capacity * dye);

// The surviving mesh is connected. Split the stroke into rigid translation,
// rotation and a residual deformation. Keep both components of momentum.
// Accumulate the rigid share of every motor before visiting the cells once.
export class Propulsion {
  constructor(body, sx, sy, swimmerFeedback, config, swimmerDye = 1, minImpulse = 0, terrain = null, cells) {
    this.body = body;
    this.points = body.massPoints;
    let mass = 0,
      x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    for (const p of this.points)
      if (!p.isFixed && p.invMass > 0) {
        mass += p.mass;
        x += p.mass * p.pos.x;
        y += p.mass * p.pos.y;
        tx += p.mass * (p.pos.x - (p.prevPos?.x ?? p.pos.x));
        ty += p.mass * (p.pos.y - (p.prevPos?.y ?? p.pos.y));
      }
    this.cx = x / (mass || 1);
    this.cy = y / (mass || 1);
    this.inverseMass = mass > 0 ? 1 / mass : 0;
    this.dx = tx * this.inverseMass;
    this.dy = ty * this.inverseMass;
    const gated = config.EVOLUTION_RULES >= STROKE_GATE_RULES;
    this.share = strokeShare(body.motorImpulseMagnitudeCap);
    const local = (1 - this.share) ** 2;
    this.swimmerWater = Math.sqrt(sx * sy) * swimmerFeedback;
    let inertia = 0,
      motors = 0,
      levers = 0,
      turn = 0;
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      if (!p.isFixed && p.invMass > 0) {
        const dx = p.pos.x - this.cx,
          dy = p.pos.y - this.cy;
        inertia += p.mass * (dx * dx + dy * dy);
        if (p.prevPos)
          turn += p.mass * (dx * (p.pos.y - p.prevPos.y - this.dy) - dy * (p.pos.x - p.prevPos.x - this.dx));
        let angle;
        if (p.nodeType === NodeType.SWIMMER && p.swimmerActuation?.magnitude > 0)
          angle = Number(p.swimmerActuation.angle) || 0;
        else if (p.nodeType === NodeType.JET && p.jetData?.currentMagnitude > 0)
          angle = Number(p.jetData.currentAngle) || 0;
        else continue;
        const sin = Math.sin(angle),
          cos = Math.cos(angle);
        // A silent organ still contributes mass and inertia, but should not
        // reduce the gain of another motor. Flow can change during the pass,
        // so never reject a jet here using the starting water velocity.
        if (gated) {
          // A dry outlet still contributes mass and inertia but cannot
          // dilute the stroke of another outlet in the water.
          const wet = terrain ? submerged(terrain, p, cells?.index(i), cells?.ground(i)) : 1;
          if (!wet) continue;
          const capacity = motorCapacity(body, p);
          if (p.nodeType === NodeType.JET) {
            if (!((p.currentExertionLevel || 0) * capacity > JET_MIN_EFFORT) || !p.maxEffectiveJetVelocity)
              continue;
          } else {
            const strength = swimStrength(p, capacity, swimmerDye) * wet;
            if (!(strength > SWIMMER_MIN_STRENGTH)) continue;
            // The eventual cost is at least local. Even at maximum possible
            // gain this stroke must reach the water's component-sum cutoff.
            const water = this.swimmerWater;
            const maxWake = strength * Math.sqrt((p.invMass + water) / (local * p.invMass + water)) * water;
            if (Math.abs((maxWake * cos) / sx) + Math.abs((maxWake * sin) / sy) < minImpulse) continue;
          }
        }
        const arm = dx * sin - dy * cos;
        motors += p.mass;
        levers += p.mass * arm * arm;
      }
    }
    this.inverseInertia = inertia > 1e-12 ? 1 / inertia : 0;
    this.turn = turn * this.inverseInertia;
    // The largest eigenvalue of a restricted orthogonal projection is
    // bounded by both 1 and its trace. This is exact for one motor and
    // keeps simultaneous aligned strokes within their summed kick budgets.
    const bound = Math.min(1, motors * this.inverseMass + levers * this.inverseInertia);
    this.cost = local + (1 - local) * bound;

    // Equal nominal kinetic work per unit of chemical effort at rest.
    // Each water parcel has a speed in world units, even on a rectangular
    // grid. The fluid solver subsequently clips, projects and mixes it.
    const ratio = config.JET_NODE_ENERGY_COST / config.SWIMMER_NODE_ENERGY_COST;
    this.jetScale =
      (config.MAX_SWIMMER_OUTPUT_MAGNITUDE / config.MAX_JET_OUTPUT_MAGNITUDE) *
      (ratio > 0 && Number.isFinite(ratio) ? Math.sqrt(ratio) : 1);
    this.jetWater = Math.sqrt(sx * sy) / this.jetScale;
    this.sx = sx;
    this.sy = sy;
    this.px = this.py = this.angular = 0;
  }

  // Keep the old damping on relative cell motion (flex and vibration).
  // Only mass-weighted translation and spin coast. The residual has zero
  // linear and angular momentum, including for unequal point masses.
  coast(p, displacement, retained) {
    displacement.x += retained * (this.dx - this.turn * (p.pos.y - this.cy));
    displacement.y += retained * (this.dy + this.turn * (p.pos.x - this.cx));
  }

  // Jet angles name the exhaust. Swimmer angles name the thrust.
  prepare(p, amount, angle, jet) {
    const water = (this.water = jet ? this.jetWater : this.swimmerWater);
    const gain = Math.sqrt((p.invMass + this.swimmerWater) / (this.cost * p.invMass + water));
    const wake = (jet ? amount * this.jetScale : -amount) * gain * water;
    this.wx = (wake * Math.cos(angle)) / this.sx;
    this.wy = (wake * Math.sin(angle)) / this.sy;
    // A temporary comparison can close this animal's motor outlets after
    // it has paid for the command, before either the water or body moves.
    const trial = this.body[TRIAL];
    if (trial?.block && (!trial.blockPoints || trial.blockPoints.has(p))) {
      trial.block(this.wx, this.wy);
      this.wx = this.wy = 0;
    }
  }

  // Use the request that passed the existing component and vector guards.
  recoil(p, out, dt) {
    if (p.isFixed || !(p.invMass > 0)) return;
    const x = (-out.x * this.sx) / this.water,
      y = (-out.y * this.sy) / this.water,
      angular = (p.pos.x - this.cx) * y - (p.pos.y - this.cy) * x;
    p.force.x += ((1 - this.share) * x) / dt;
    p.force.y += ((1 - this.share) * y) / dt;
    this.px += x;
    this.py += y;
    this.angular += angular;
    // Total local + shared impulse before integration (mass × world units/s).
    // Angular impulse is about the mobile mass center, clockwise on screen.
    this.body.spatialGrid?.observeRecoil?.(this.body, p, x, y, angular, this.cx, this.cy,
      this.inverseMass, this.inverseInertia);
    this.body.spatialGrid?.observeBiteFlow?.recoil?.(p, x, y);
  }

  apply(dt) {
    if (!this.px && !this.py && !this.angular) return;
    const scale = this.share / dt;
    const ax = this.px * this.inverseMass * scale,
      ay = this.py * this.inverseMass * scale;
    const spin = this.angular * this.inverseInertia * scale;
    for (const p of this.points)
      if (!p.isFixed && p.invMass > 0) {
        p.force.x += p.mass * (ax - spin * (p.pos.y - this.cy));
        p.force.y += p.mass * (ay + spin * (p.pos.x - this.cx));
      }
  }
}
