// Missing settings mean the original, unrestricted simulation. This applies
// to old worlds, recorded frames and explicit low-level replay fixtures.
import { FEATURE_RULES, PLAN_KINDS, defaultPlanKinds, validPlanKinds } from './planFloor.mjs';
import { CURRENT_RULES } from './dimensions.mjs';
import { FIELD_ORGAN_RULES } from '../full-sim/js/engine/fieldRules.mjs';
export { FIELD_ORGAN_RULES };

export function validFeatures(meta) {
  if (meta.fieldOrgans !== undefined &&
      (!(meta.rules >= FIELD_ORGAN_RULES) || typeof meta.fieldOrgans !== 'boolean')) return false;
  if (meta.dyes === undefined && meta.planKinds === undefined) return true;
  return meta.rules >= FEATURE_RULES &&
    (meta.dyes === undefined || typeof meta.dyes === 'boolean') &&
    (meta.planKinds === undefined || validPlanKinds(meta.planKinds));
}

export function featureRecord(world) {
  const { dyes, planKinds } = world;
  const flags = world.fieldOrgans === false ? { fieldOrgans:false } : {};
  if (dyes !== false && (!planKinds || planKinds.length === PLAN_KINDS.length)) return flags;
  return { ...flags, dyes: dyes !== false, planKinds: [...(planKinds ?? PLAN_KINDS)] };
}

export function sameFeatures(world, other) {
  return validFeatures(other) && (world.fieldOrgans ?? true) === (other.fieldOrgans ?? true) &&
    (world.dyes ?? true) === (other.dyes ?? true) &&
    (world.planKinds ?? PLAN_KINDS).join(',') === (other.planKinds ?? PLAN_KINDS).join(',');
}

// Parse an explicit comma-separated mix once and put it in anatomy order.
// The engine never interprets an empty list as permission to seed anything.
export function launchFeatures(dyes, plans, rules = CURRENT_RULES, fieldOrgans) {
  if (fieldOrgans !== undefined && (rules < FIELD_ORGAN_RULES || typeof fieldOrgans !== 'boolean'))
    throw new Error('Choose attractors and repulsors when starting a current world.');
  if (rules < FEATURE_RULES && plans === undefined && dyes === undefined) return {};
  const requested = plans === undefined ? defaultPlanKinds(rules) : plans.split(',');
  const planKinds = PLAN_KINDS.filter(k => requested.includes(k));
  if (!validPlanKinds(planKinds) || requested.length !== planKinds.length || rules < FEATURE_RULES)
    throw new Error('Choose one or more plans from segmented, radial, bilateral and free on a current world.');
  return { dyes: dyes === true, planKinds, ...(rules >= FIELD_ORGAN_RULES && {fieldOrgans:fieldOrgans === true}) };
}
