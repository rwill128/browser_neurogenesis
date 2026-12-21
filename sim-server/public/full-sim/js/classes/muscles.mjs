import { localPower } from './tissuePower.mjs';
import config from '../config.js';
import { tissueActivity } from './dyeChemistry.mjs';

// Experimental units. The ordinary elastic limit and strain sensor keep the
// unloaded length. Only a soft edge can exert active axial tension.
export const MAX_CONTRACTION = 0.3;
const RISE = 0.045,
  RELEASE = 0.075; // seconds
const ACCELERATION_LIMIT = 1200; // world units/s² at the lighter endpoint
const TENSION_RATE = 0.0025; // energy per unit force per second
const WORK_RATE = 0.0007; // energy per unit of positive mechanical work

export function capacity(value) {
  return Number.isFinite(value) ? Math.min(MAX_CONTRACTION, Math.max(0, value)) : 0;
}

// A reversible mutation of a private, inherited edge. No organ roles,
// population conditions or preferred movements enter this draw.
export function varyMuscles(edges, cfg, random = Math.random) {
  const chance = cfg.GLOBAL_MUTATION_RATE_MODIFIER * cfg.MUTATION_CHANCE_BOOL;
  if (!(chance > 0) || cfg.FORCE_ALL_SPRINGS_RIGID) return;
  for (const edge of edges) {
    if (edge.isRigid || random() >= chance) continue;
    const before = capacity(edge.contractility);
    const after = capacity(before + (2 * random() - 1) * MAX_CONTRACTION * 0.6);
    if (after !== before) edge.contractility = after;
  }
}

// Refresh on topology changes only. The list refers to real springs and
// survives the identity-preserving specimen codec. A new brain cannot retain
// old motor commands. Tension still relaxes over physical time.
export function bindMuscles(body, reset) {
  const list = [];
  if (!config.FORCE_ALL_SPRINGS_RIGID && config.TRANSMIT_LEARNING && config.RECURRENT_LEARNING)
    for (const edge of body.springs) {
      if (edge.isRigid || !(edge.contractility > 0)) continue;
      edge.contractility = capacity(edge.contractility);
      edge.excitation ??= 0;
      edge.activation ??= 0;
      edge.muscleTension ??= 0;
      edge.actuationCooldownByChannel ??= { edge: 0 };
      if (reset) {
        edge.excitation = 0;
        edge.actuationCooldownByChannel.edge = 0;
      }
      list.push(edge);
    }
  body.muscles = list.length ? list : null;
}

// Pay for tension on every tick, including cooldowns and static holds.
export function activateMuscles(body, dt) {
  let cost = 0;
  for (const s of body.muscles) {
    const { p1, p2 } = s;
    const target = body.motionGene || body.brain?.brainNode ? s.excitation : 0;
    const tau = target > s.activation ? RISE : RELEASE;
    s.activation += (target - s.activation) * -Math.expm1(-dt / tau);
    const stroke = Math.min(
      s.restLength * s.contractility,
      Math.max(0, s.restLength - p1.radius - p2.radius),
    );
    // Dye acts at the midpoint. Both attachment sites must be able to
    // transmit active tension. Passive spring force is independent of supply.
    const tissue = Math.min(p1.senescenceScale, p2.senescenceScale) * tissueActivity(s) *
      Math.min(localPower(p1), localPower(p2));
    const cap = ACCELERATION_LIMIT / Math.max(0.01, p1.invMass, p2.invMass);
    s.muscleTension = s.isRigid ? 0 : Math.min(cap, s.stiffness * stroke) * s.activation * tissue;
    cost += s.muscleTension * TENSION_RATE;
  }
  body.energyCostFromMuscleTension = (body.energyCostFromMuscleTension || 0) + cost * dt;
  return cost;
}

// Work is paid once at the end of the same integration step. Passive recoil
// and externally stretched muscles return no chemical energy to the animal.
export function debitMuscleWork(body) {
  let work = 0;
  for (const s of body.muscles) {
    if (!(s.muscleTension > 0)) continue;
    const a = s.p1.pos,
      b = s.p2.pos;
    const dx = a.x - b.x,
      dy = a.y - b.y;
    const shortening = s.lengthAtActivation - Math.sqrt(dx * dx + dy * dy);
    work += s.muscleTension * Math.max(0, shortening);
  }
  const cost = work * WORK_RATE;
  body.energyCostFromMuscleWork = (body.energyCostFromMuscleWork || 0) + cost;
  body.creatureEnergy = Math.max(0, body.creatureEnergy - cost);
  if (body.creatureEnergy === 0) body._markUnstable('energy_depleted');
}
