import { WEAPON_RULES, isThorn } from './weaponGenes.mjs';
import { localPower } from './tissuePower.mjs';
import { spendLocal } from '../engine/localEnergy.mjs';

export const VENOM_RULES = WEAPON_RULES;
export const WEAPON_FIELDS = ['fangAngle', 'thorn', 'venom'];
export const sameWeaponGenes = (a, b) => WEAPON_FIELDS.every(key => a[key] === b[key]);
export const VENOM_FIELDS = ['venomStock', 'venomLoad'];
export const venomCapacity = p => isThorn(p) ? p.venom : 0;

export function validVenomPoint(p) {
  if (p.venomLoad !== undefined && !(Number.isFinite(p.venomLoad) &&
      p.venomLoad >= 0 && p.venomLoad <= 1)) return false;
  return p.venomStock === undefined || (Number.isFinite(p.venomStock) &&
    venomCapacity(p) > 0 && p.venomStock >= 0 && p.venomStock <= p.venom);
}

// Concentrations are local. Exposed tissue can accelerate passive clearance
// by paying out of its own reserves. Even a fully inhibited cell recovers.
// The caller charges the returned local payments once to the body ledger.
export function maintainVenom(body, p, dt, remainingEnergy) {
  const capacity = venomCapacity(p);
  if ((!capacity && !(p.venomLoad > 0)) || p.detached || !(dt > 0)) return 0;
  const price = 2 * p.radius * p.radius;
  const power = localPower(p);
  let paid = 0;
  if (p.venomLoad > 0) {
    const load = Math.max(0, p.venomLoad - .2 * dt);
    const detox = Math.min(load, .6 * dt * power * (body.surfaceGenes?.resistance ?? 0));
    paid = spendLocal(body, p, Math.min(detox * price, remainingEnergy));
    p.venomLoad = Math.max(0, load - paid / price);
  }
  if (capacity) {
    const stock = (p.venomStock ?? 0) * Math.max(0, 1 - .025 * dt);
    const refill = Math.min(capacity - stock, .25 * dt * power * capacity);
    const bill = spendLocal(body, p, Math.min(refill * price, remainingEnergy - paid));
    if (bill || p.venomStock !== undefined) p.venomStock = Math.min(capacity, stock + bill / price);
    body.spatialGrid?.weaponAudit?.spend(body,p,'venom',bill);
    paid += bill;
  }
  return paid;
}

// Penetration is work through the protective layer, before any feeding.
// A larger target dilutes the same bolus. An experimental omission blocks
// binding alone, with the thorn losing the same material either way.
export function injectVenom(body, thorn, victim, target, penetration, grid) {
  if (!(penetration > 0 && thorn.venomStock > 0 && venomCapacity(thorn) > 0) ||
      thorn.detached || target.detached) return 0;
  const area = thorn.radius * thorn.radius;
  const released = Math.min(thorn.venomStock * area, penetration * .5);
  thorn.venomStock = Math.max(0, thorn.venomStock - released / area);
  const before = target.venomLoad ?? 0;
  if (!grid?.omitVenom?.(body, victim, thorn, target)) {
    target.venomLoad = Math.min(1, before + released / (target.radius * target.radius));
  }
  const added = (target.venomLoad ?? 0) - before;
  grid?.observeVenom?.(body, victim, thorn, target, released, added);
  if (added>0) grid?.observeSurfacePulse?.(body,thorn,victim,target,added,0,0);
  return added;
}
