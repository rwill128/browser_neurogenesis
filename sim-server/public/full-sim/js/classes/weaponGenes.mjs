import { rowOf } from '../engine/organPattern.mjs';
import { mulberry32 } from '../engine/random.mjs';
import { NodeType } from './constants.js';

export const WEAPON_RULES = 154;

// Like predatorRadiusGene, these alleles travel with the organ locus even
// when it currently expresses another tissue. No charge or wound is inherited.
export const isThorn = p => p.nodeType === NodeType.PREDATOR && p.thorn === true;
export const validWeaponGenes = p => Number.isFinite(p.fangAngle) && Math.abs(p.fangAngle) <= Math.PI &&
  typeof p.thorn === 'boolean' && Number.isFinite(p.venom) && p.venom >= 0 && p.venom <= 1;

export function setWeaponGenes(target, source, mirror = false) {
  const angle = source?.fangAngle;
  target.fangAngle = Number.isFinite(angle) && Math.abs(angle) <= Math.PI
    ? (mirror && angle ? -angle : angle) : 0;
  target.thorn = source?.thorn === true;
  target.venom = Number.isFinite(source?.venom) ? Math.max(0, Math.min(1, source.venom)) : 0;
  return target;
}

// Mirrored rows share chirality in their own local frame. A repeated row
// starts with a common allele. Unlinked loci can diverge independently.
export function seedWeapons(body, seed) {
  const draw = mulberry32(seed ^ 0x57454150 ^ Math.imul(body.id, 0x9e3779b1));
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = Math.abs(p.frameSite || 0) % 16;
    const prior = row && rows[row];
    if (validWeaponGenes(p)) continue;
    if (prior) {
      setWeaponGenes(p, prior, (p.frameSite < 0) !== (prior.frameSite < 0));
    } else {
      p.fangAngle = (2 * draw() - 1) * (draw() < .54 ? .16 : Math.PI);
      p.thorn = draw() < .27;
      p.venom = draw() < .45 ? draw() : 0;
      if (row) rows[row] = p;
    }
  }
}

// Apply after structural mutation and tract exchange. Consume a private
// channel so a change here cannot shift any unrelated birth decision.
export function mutateWeapons(body, rate, draw) {
  // Some inheritance probes request only the organism-wide traits.
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  const repeated = [];
  for (let i = 0; i < body.blueprintPoints.length; i++) {
    const p = body.blueprintPoints[i];
    const source = p.organRepeat && (repeated[rowOf(p)] ??= p);
    if (source && source !== p) {
      setWeaponGenes(p, source, (p.frameSite < 0) !== (source.frameSite < 0));
      if (body.massPoints?.[i]) setWeaponGenes(body.massPoints[i], p);
      continue;
    }
    if (draw() < rate) {
      const delta = (2 * draw() - 1) * (draw() < .12 ? Math.PI : .4);
      let angle = p.fangAngle + delta;
      if (angle > Math.PI) angle -= 2 * Math.PI;
      if (angle < -Math.PI) angle += 2 * Math.PI;
      p.fangAngle = angle;
    }
    if (draw() < .25 * rate) p.thorn = !p.thorn;
    if (draw() < rate) p.venom = Math.max(0, Math.min(1, p.venom + (2 * draw() - 1) * .28));
    if (body.massPoints?.[i]) setWeaponGenes(body.massPoints[i], p);
  }
}
