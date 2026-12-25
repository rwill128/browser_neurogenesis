import { SEGMENT_RULES } from '../full-sim/js/engine/segmentPlan.mjs';
import { PLAN_KINDS } from '../full-sim/js/engine/planKind.mjs';
import { planClass } from './planClass.mjs';

export const FEATURE_RULES = 221;
export const FLOOR_INTERVAL = 12;
export const DEFAULT_MINIMUM = 10;
export { PLAN_KINDS };

export function defaultPlanKinds(rules) {
  return rules >= FEATURE_RULES ? PLAN_KINDS.filter(k=>k!=='free') : [...PLAN_KINDS];
}

// One canonical order keeps the same seed reproducible regardless of
// the order in which the user clicked the options.
export function validPlanKinds(value) {
  if (!Array.isArray(value) || !value.length || value.length > PLAN_KINDS.length) return false;
  let previous = -1;
  for (const kind of value) {
    const index = PLAN_KINDS.indexOf(kind);
    if (index <= previous) return false;
    previous = index;
  }
  return true;
}

export function validFloorSettings(value) {
  return typeof value?.enabled === 'boolean' && Number.isInteger(value.minimum) &&
    value.minimum >= 1 && value.minimum <= 50;
}

// Shared by full checkpoints, streaming analyses and recorded frames.
export function validFloorRecord(floor, rules, tick) {
  return floor === undefined || (rules >= SEGMENT_RULES && validFloorSettings(floor) &&
    Number.isSafeInteger(floor.introduced) && floor.introduced >= 0 &&
    floor.introduced <= PLAN_KINDS.length * Math.ceil(tick / FLOOR_INTERVAL));
}

export function initialPlanFloor(rules, enabled) {
  return {enabled:rules >= SEGMENT_RULES && enabled === true, minimum:DEFAULT_MINIMUM, introduced:0};
}

export function setPlanFloor(world, enabled, minimum) {
  if (!(world.rules >= SEGMENT_RULES) || !validFloorSettings({enabled,minimum}))
    throw new RangeError('Choose a body plan minimum from 1 to 50 in a world with segmented bodies.');
  const floor = world.planFloor;
  if (floor.enabled === enabled && floor.minimum === minimum) return;
  floor.enabled = enabled;
  floor.minimum = minimum;
  // Like a brush stroke, a change while paused invalidates a cached save.
  world.paintVersion++;
}

export function planCounts(population) {
  const counts = {segmented:0, radial:0, bilateral:0, free:0};
  for (const b of population) counts[planClass(b)]++;
  return counts;
}

export function planFloorView(world) {
  if (!(world.rules >= SEGMENT_RULES) || !world.population || !world.planFloor) return;
  return {...world.planFloor, counts:planCounts(world.population)};
}
