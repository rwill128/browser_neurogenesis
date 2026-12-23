import { WEAPON_RULES } from './weaponGenes.mjs';
import { LOCAL_ENERGY_RULES } from '../engine/localEnergy.mjs';

// The liquid stock already circulates over the live springs. A bite
// withdraws from the struck cell. Freeze its consequence at the next
// tick boundary so even reciprocal strikes get the same opening pose.
export const POWER_RULES = 150;
export const localPower = p => p.localPower ?? 1;
export function setLocalPower(p, power) {
  if (p.localPower !== undefined) p.localPower = power;
  else if (power < 1) Object.defineProperty(p, 'localPower', {
    value: power, writable: true, configurable: true,
  });
}

function reference(body, local) {
  if (local) return body.currentMaxEnergy / body.massPoints.length;
  let peak = 0;
  for (const p of body.massPoints) {
    if (p.localReserve > peak && !p.detached) peak = p.localReserve;
  }
  // Hunger reduces all reserves together. It must not cause a delayed
  // shutdown throughout an otherwise equilibrated mesh. Only a one-cell
  // animal lacks a neighbor to compare with. Use the same capacity-based
  // reference for that animal before and after the first withdrawal.
  return body.massPoints.length === 1 ? .1 * (body.currentMaxEnergy || 0) : peak;
}

export function powerFraction(reserve, ref, local = false) {
  // Bodies with no withdrawals have no local deficit. A newly attached
  // point joins the circulation calculation at the next contact pass.
  if (reserve === undefined) return 1;
  // A meal can fill a mouth in one step. Once income is local, using
  // the richest cell as the reference can disable a distant motor
  // without draining it. Use a fixed fraction of its own capacity.
  if (local) {
    if (reserve >= .30*ref && reserve > 0) return 1;
    if (reserve <= .02*ref) return 0;
    const t = (reserve/ref - .02) / .28;
    return t*t*(3 - 2*t);
  }
  if (reserve <= .2*ref) return 0;
  if (reserve >= .7*ref) return 1;
  const t = (reserve / ref - .2) * 2;
  return t*t*(3 - 2*t);
}

function available(body, p) {
  return p.localReserve ?? (body.massPoints.length === 1 ? body.creatureEnergy : undefined);
}

function suppliedPower(body, p, rules, local, ref) {
  let power = powerFraction(available(body,p), ref,local);
  if (rules >= WEAPON_RULES && p.venomLoad > 0) power *= Math.max(0, 1 - p.venomLoad);
  return power;
}

// Water starts before motor preparation. Use the same opening reserves,
// without reading a previous tick's transient or changing a latch.
export function openingPower(body, p, rules) {
  const local = rules >= LOCAL_ENERGY_RULES && body.massPoints.length > 1;
  return suppliedPower(body,p,rules,local,reference(body,local));
}

export function prepareTissuePower(body, rules = POWER_RULES) {
  const local = rules >= LOCAL_ENERGY_RULES && body.massPoints.length > 1;
  const ref = reference(body,local);
  for (const p of body.massPoints) {
    // Apply venom once across all consumers of local power, including the
    // eyes and motors. Further rationing acts on that reduced power.
    const power = suppliedPower(body,p,rules,local,ref);
    // The passive latch costs nothing to maintain. Complete local failure
    // releases it, including during a long controller cooldown. A fresh
    // close command is needed once supply returns.
    if (!power && p.canBeGrabber && p.isGrabbing) p.isGrabbing = false;
    // A transient derived from saved reserves, never a second energy
    // store. Keep it out of archives, blueprints and inherited traits.
    setLocalPower(p,power);
  }
}

// The display reports reserve depletion separately from venom exposure.
// Include damage sustained after the last motor evaluation.
export function inspectPower(body, rules) {
  if (!(rules >= POWER_RULES)) return;
  const local = rules >= LOCAL_ENERGY_RULES && body.massPoints.length > 1;
  const ref = reference(body,local);
  const cells = body.massPoints;
  let levels;
  for (let i=0; i<cells.length; i++) {
    const power = powerFraction(available(body,cells[i]), ref,local);
    if (power < 1) (levels ??= Array(cells.length).fill(1))[i] = power;
  }
  return levels;
}
