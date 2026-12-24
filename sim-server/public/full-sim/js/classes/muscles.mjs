import { tactileExcitation } from './jawDrive.mjs';
import { JAW_RULES } from './jawGenes.mjs';
import { localPower } from './tissuePower.mjs';
import config from '../config.js';
import { tissueActivity } from './dyeChemistry.mjs';
import { LOCAL_ENERGY_RULES, availableLocal, creditLocal, spendLocal } from '../engine/localEnergy.mjs';

// Experimental units. The ordinary elastic limit and strain sensor keep the
// unloaded length. Only a soft edge can exert active axial tension.
export const MAX_CONTRACTION = 0.3;
const RISE = 0.045,
  RELEASE = 0.075; // seconds
// The fixed 60 Hz step repeats the same two relaxation factors.
const STEP = 1 / 60;
const STEP_RISE = -Math.expm1(-STEP / RISE), STEP_RELEASE = -Math.expm1(-STEP / RELEASE);
const ACCELERATION_LIMIT = 1200; // world units/s² at the lighter endpoint
const TENSION_RATE = 0.0025; // energy per unit force per second
const WORK_RATE = 0.0007; // energy per unit of positive mechanical work

// Between activation and the final mesh position a shell may also draw on
// either attachment. Reserve enough for shortening to zero, then return
// unused stock to those same cells. The hold is never part of a save.
export const reservedWork = Symbol();
let claim = new Float64Array(32);
let endpoints = new Uint32Array(64);

function fundTension(body, dt) {
  const cells = body.massPoints, edges = body.muscles;
  if (claim.length < cells.length) claim = new Float64Array(2 * cells.length);
  if (endpoints.length < 2 * edges.length) endpoints = new Uint32Array(4 * edges.length);
  claim.fill(0, 0, cells.length);
  let k = 0;
  // Add all claims before spending. Branches on a shared joint get the
  // same funding fraction regardless of the order of springs in the genome.
  for (const s of edges) {
    if (!(s.muscleTension > 0)) continue;
    const { p1, p2 } = s;
    const a = cells.indexOf(p1), b = cells.indexOf(p2);
    if (a < 0 || b < 0 || p1.detached || p2.detached) {
      s.muscleTension = 0;
      continue;
    }
    endpoints[k++] = a;
    endpoints[k++] = b;
    const dx = p1.pos.x - p2.pos.x, dy = p1.pos.y - p2.pos.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    s[reservedWork] = length * s.muscleTension * WORK_RATE;
    const share = .5 * (s[reservedWork] + s.muscleTension * TENSION_RATE * dt);
    claim[a] += share;
    claim[b] += share;
  }
  for (let i = 0; i < cells.length; i++) {
    if (claim[i] > 0) claim[i] = Math.min(1, availableLocal(body, cells[i]) / claim[i]);
  }
  let cost = 0;
  k = 0;
  for (const s of edges) {
    if (!(s.muscleTension > 0)) continue;
    const scale = Math.min(claim[endpoints[k++]], claim[endpoints[k++]]);
    s.muscleTension *= scale;
    s[reservedWork] *= scale;
    const rate = s.muscleTension * TENSION_RATE;
    const share = .5 * (s[reservedWork] + rate * dt);
    spendLocal(body, s.p1, share);
    spendLocal(body, s.p2, share);
    cost += rate;
  }
  return cost;
}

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
  const local = config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES && body.massPoints;
  const rise = dt === STEP ? STEP_RISE : -Math.expm1(-dt / RISE);
  const release = dt === STEP ? STEP_RELEASE : -Math.expm1(-dt / RELEASE);
  const driven = body.motionGene || body.brain?.brainNode;
  let hasTension = false;
  for (const s of body.muscles) {
    const { p1, p2 } = s;
    const command = driven ? s.excitation : 0;
    const target = config.EVOLUTION_RULES >= JAW_RULES ? tactileExcitation(s, command) : command;
    s.activation += (target - s.activation) * (target > s.activation ? rise : release);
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
    if (!local) cost += s.muscleTension * TENSION_RATE;
    else if (s.muscleTension > 0) hasTension = true;
  }
  if (hasTension) cost = fundTension(body, dt);
  body.energyCostFromMuscleTension = (body.energyCostFromMuscleTension || 0) + cost * dt;
  return cost;
}

// Work is paid once at the end of the same integration step. Passive recoil
// and externally stretched muscles return no chemical energy to the animal.
export function debitMuscleWork(body) {
  let work = 0;
  const local = config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES && body.massPoints;
  for (const s of body.muscles) {
    if (!(s.muscleTension > 0)) continue;
    const a = s.p1.pos,
      b = s.p2.pos;
    const dx = a.x - b.x,
      dy = a.y - b.y;
    const shortening = s.lengthAtActivation - Math.sqrt(dx * dx + dy * dy);
    const done = s.muscleTension * Math.max(0, shortening);
    if (local) {
      const budget = s[reservedWork];
      if (!budget) continue;
      const paid = Math.min(budget, done * WORK_RATE);
      const refund = .5 * (budget - paid);
      s[reservedWork] = 0;
      creditLocal(body, s.p1, refund);
      creditLocal(body, s.p2, refund);
      work += paid;
    } else work += done;
  }
  const cost = local ? work : work * WORK_RATE;
  body.energyCostFromMuscleWork = (body.energyCostFromMuscleWork || 0) + cost;
  body.creatureEnergy = Math.max(0, body.creatureEnergy - cost);
  if (body.creatureEnergy === 0) body._markUnstable('energy_depleted');
}
