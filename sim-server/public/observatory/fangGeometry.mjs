import config from '../full-sim/js/config.js';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { inspectPower } from '../full-sim/js/classes/tissuePower.mjs';
import { DYE_CHEMISTRY_RULES, dyeActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { toothAxis } from '../full-sim/js/classes/livingSurface.mjs';
import { LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { FILTER_RULES } from '../full-sim/js/classes/filterGenes.mjs';
import { applyExtension, fangEfficiency, FANG_MECHANICS_RULES, socketAngle } from '../full-sim/js/engine/fangMechanics.mjs';
import { WEAPON_RULES, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';

// Rules 61–152 had no fang exertion command. The first scalar
// remains the feeding observation. A negative second scalar distinguishes
// a measured width from legacy exertion. Travel is in the sparse fang row.
const INHIBITED = -2;

function liveStrength(body, p, rules, power = inspectPower(body, rules)?.[body.massPoints.indexOf(p)]) {
  if (power === 0 || (rules >= DYE_CHEMISTRY_RULES && !dyeActivity(p)) ||
      (rules >= FILTER_RULES && p.fouling >= 1) ||
      (rules >= FANG_MECHANICS_RULES && !fangEfficiency(p)) ||
      (rules >= WEAPON_RULES && p.venomLoad >= 1)) return 0;
  return body._sanitizePredatorRadiusGene(p.predatorRadiusGene) / config.PREDATOR_RADIUS_GENE_MAX;
}

export function packFang(body, p, rules, power) {
  if (!(rules >= LOAD_RULES) || body.isUnstable || p.detached || !body._sanitizePredatorRadiusGene)
    return p.currentExertionLevel ?? 0;
  const strength = liveStrength(body, p, rules, power);
  return strength === 0 ? INHIBITED : -strength;
}

export function validFangScalar(value, rules) {
  if (value >= 0 && value <= 1) return true;
  return (rules >= LOAD_RULES && value >= -1 && value < 0) ||
    (rules >= DYE_CHEMISTRY_RULES && value === INHIBITED);
}

export function readFangStrength(value) {
  if (value === INHIBITED) return 0;
  if (value >= -1 && value < 0) return -value;
}

// Only expand teeth on visible bodies. In recordings, shape is the
// borrowed set of points and springs. Do not cache it across bodies.
// This is reach in the current pose, before a rock or tissue stops it.
export function fangPose(shape, p, rules, power) {
  if (!(rules >= LOAD_RULES) || power === 0 || (p.nodeType !== NodeType.PREDATOR && !isSurfaceThorn(p,rules)) ||
      shape.isUnstable || p.detached || !(p.radius > 0)) return;
  const strength = shape._sanitizePredatorRadiusGene ? liveStrength(shape, p, rules, power) : p.fangStrength;
  if (!(strength > 0 && strength <= 1)) return;
  const tooth = toothAxis(shape, p, strength, true, rules);
  if (!tooth.tip && rules >= FANG_MECHANICS_RULES) return tooth;
  if (tooth.tip > 0) return rules >= FANG_MECHANICS_RULES
    ? applyExtension(tooth,p,socketAngle(p,rules)) ?? undefined : tooth;
}

export function visibleFang(shape,p,rules,power) {
  const pose = fangPose(shape,p,rules,power);
  if (pose?.tip) return pose;
}
