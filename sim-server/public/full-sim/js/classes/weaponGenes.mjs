import { fangProjection } from './fangControl.mjs';
import { copyJawGenes } from './jawGenes.mjs';
import { reflected, rowOf } from '../engine/organPattern.mjs';
import { mulberry32 } from '../engine/random.mjs';
import { NodeType } from './constants.js';

export const WEAPON_RULES = 154;
export const SURFACE_THORN_RULES = 202;
export const FANG_UPKEEP_RULES = 203;

// An ordinary tissue can express its latent fixed-point instruction. The
// same heritable resting bias that sets a mobile fang's extension controls
// emergence through this host. This uses no extra founder or birth draws.
export const isSurfaceThorn = (p,rules) => rules >= SURFACE_THORN_RULES &&
  p.thorn === true && p.nodeType !== NodeType.PREDATOR && p.fangBias > .55;

// A dedicated spine has a smaller metabolically active base. Its own
// membrane, tip, venom, cleaning and defense bills still apply. The whole
// cell remains present for circulation, mass, crowding and collisions.
// A feeding socket maintains a small living root plus the deployed shaft.
// Bill the opening pose, before local supply limits this tick's movement.
// Extension, rotation, pressure, resistance and repair still have their
// own bills. An idle, unsupported or depleted tooth still pays for its root.
export function tissueBasalRate(base,p,rules) {
  if (p.nodeType !== NodeType.PREDATOR || !(rules >= SURFACE_THORN_RULES)) return base;
  if (isThorn(p)) return .35 * base;
  if (rules < FANG_UPKEEP_RULES) return base;
  const deployment = (p.fangReach ?? 1) * fangProjection(p);
  return base * (.1 + .1 * deployment);
}

// The host already pays for its living tissue. A dry, shorter projection
// needs material even at the narrowest genetically possible tip.
export const surfaceThornCost = (base,strength) => .05 * (1 + strength) * base;

// Like predatorRadiusGene, these alleles travel with the organ locus even
// when it currently expresses another tissue. No charge or wound is inherited.
export const isThorn = p => p.nodeType === NodeType.PREDATOR && p.thorn === true;
export const validFangBias = value => Number.isFinite(value) && Math.abs(value) <= 1;
export const validWeaponGenes = p => Number.isFinite(p.fangAngle) && Math.abs(p.fangAngle) <= Math.PI &&
  typeof p.thorn === 'boolean' && Number.isFinite(p.venom) && p.venom >= 0 && p.venom <= 1;

export function setWeaponGenes(target, source, mirror = false) {
  const angle = source?.fangAngle;
  target.fangAngle = Number.isFinite(angle) && Math.abs(angle) <= Math.PI
    ? (mirror && angle ? -angle : angle) : 0;
  target.thorn = source?.thorn === true;
  target.venom = Number.isFinite(source?.venom) ? Math.max(0, Math.min(1, source.venom)) : 0;
  // Extension has no handedness. Older shapes have no slot at all.
  if (source?.fangBias !== undefined) target.fangBias = source.fangBias;
  if (source?.fangReach !== undefined) copyJawGenes(target, source, mirror);
  return target;
}

// The same organ instruction sets the resting position on both hands.
// A local exception is a separate position even at the same row address.
export function seedFangBias(body, seed) {
  const draw = mulberry32(seed ^ 0x46424941 ^ Math.imul(body.id, 0x9e3779b1));
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = p.organRepeat && rowOf(p);
    p.fangBias ??= (row ? rows[row] : undefined) ?? (2 * draw() - 1);
    if (row) rows[row] ??= p.fangBias;
  }
}

export function mutateFangBias(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  const rows = [];
  for (const [i,p] of body.blueprintPoints.entries()) {
    const row = p.organRepeat && rowOf(p);
    let value = row ? rows[row] : undefined;
    if (value === undefined) {
      value = p.fangBias ?? 0;
      if (draw() < rate) {
        const delta = (2 * draw() - 1) * (draw() < .1 ? 1 : .24);
        value = Math.max(-1, Math.min(1, value + delta));
      }
      if (row) rows[row] = value;
    }
    p.fangBias = value;
    if (body.massPoints?.[i]) body.massPoints[i].fangBias = value;
  }
}

// Mirrored rows share chirality in their own local frame. A repeated row
// starts with a common allele. Unlinked loci can diverge independently.
export function seedWeapons(body, seed) {
  const draw = mulberry32(seed ^ 0x57454150 ^ Math.imul(body.id, 0x9e3779b1));
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = rowOf(p);
    const prior = row && rows[row];
    if (validWeaponGenes(p)) continue;
    if (prior) {
      setWeaponGenes(p, prior, reflected(p) !== reflected(prior));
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
      setWeaponGenes(p, source, reflected(p) !== reflected(source));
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
