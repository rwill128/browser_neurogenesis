import { NodeType } from './constants.js';
import { localPower } from './tissuePower.mjs';
import { spendLocal } from '../engine/localEnergy.mjs';

export const DEFENSE_RULES = 153;
export const TOXIN_ONSET = .4;
export const toxinCapacity = toxin => toxin > TOXIN_ONSET ? (toxin - TOXIN_ONSET)/(1 - TOXIN_ONSET) : 0;
export const FANG_GENES = ['retraction', 'toxin', 'resistance'];
export const FANG_POINT_FIELDS = ['fangExtension', 'edgeWear', 'rootStrain', 'selfWound', 'toxinStock', 'toxinLoad'];

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
export const validFangGenes = genes => FANG_GENES.every(key => fraction(genes[key]));

// A shed growth anchor can retain its last reading until the current
// growth program releases the reference. It cannot rejoin the living mesh.
export function validFangPoint(p, genes, retired = false) {
  if ((p.detached === true) !== retired || genes?.toxin === undefined) return false;
  if (p.selfWound !== undefined && !(Number.isFinite(p.selfWound) && p.selfWound >= 0)) return false;
  if (p.toxinStock !== undefined && !(fraction(p.toxinStock) && genes.toxin > TOXIN_ONSET &&
      p.toxinStock <= toxinCapacity(genes.toxin))) return false;
  for (const key of ['fangExtension', 'edgeWear', 'rootStrain', 'toxinLoad'])
    if (p[key] !== undefined && (p.nodeType !== NodeType.PREDATOR || !fraction(p[key]))) return false;
  return true;
}

// Stock is a concentration. A large patch costs more to fill and can
// release more material. It is never stored as edible or recyclable food.
// The caller subtracts the returned bill from the shared energy total.
export function maintainDefense(body, p, dt, remainingEnergy) {
  const genes = body.surfaceGenes;
  const capacity = toxinCapacity(genes.toxin);
  const fang = p.nodeType === NodeType.PREDATOR;
  if ((!capacity && !fang) || p.detached || !(dt > 0)) return 0;
  const area = p.radius * p.radius;
  const power = localPower(p);
  let paid = 0;
  if (fang) {
    // Unbinding itself is passive. A fully poisoned tooth can recover.
    if (p.toxinLoad > 0) p.toxinLoad = Math.max(0, p.toxinLoad - .2 * dt);
    const cost = .12 * dt * area * power * (genes.resistance ?? 0) ** 2;
    paid = spendLocal(body, p, Math.min(cost, remainingEnergy));
    body.spatialGrid?.weaponAudit?.spend(body,p,'resistance',paid);
  }
  if (capacity) {
    const stock = (p.toxinStock ?? 0) * Math.max(0, 1 - .025 * dt);
    const refill = Math.min(capacity - stock, .3 * dt * power * capacity);
    const price = 1.25 * area;
    const bill = spendLocal(body, p, Math.min(refill * price, remainingEnergy - paid));
    if (bill || p.toxinStock !== undefined) p.toxinStock = Math.min(capacity, stock + bill / price);
    paid += bill;
  }
  return paid;
}

// Only work through an opened coating can leak stock into a tooth. Use
// penetration before the attacker's storage limit, including self-strikes.
// Concentration in the receiving tooth depends on its own cross section.
export function punctureDefense(attacker, fang, victim, target, penetration, grid) {
  if (!(penetration > 0 && target.toxinStock > 0)) return 0;
  const area = target.radius * target.radius;
  const released = Math.min(target.toxinStock * area, penetration * .5);
  target.toxinStock = Math.max(0, target.toxinStock - released / area);
  const before = fang.toxinLoad ?? 0;
  // A matched replay can isolate binding at one contact. Neither tissue
  // gets back the released stock, maintenance charges or mechanical work.
  if (!grid?.omitFangToxin?.(attacker, victim, fang, target)) {
    const neutralized = .8 * (attacker.surfaceGenes?.resistance ?? 0) * localPower(fang);
    fang.toxinLoad = Math.min(1, before + released * (1 - neutralized) / (fang.radius * fang.radius));
  }
  const added = (fang.toxinLoad ?? 0) - before;
  grid?.observeFangToxin?.(attacker, victim, fang, target, released, added);
  return added;
}
