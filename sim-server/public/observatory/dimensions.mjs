// Pure geometry shared by the simulation, launchers and offline readers.
export const WIDTH = 600,
  HEIGHT = 440;
// A basin is the unit of distance and density, not a separate simulated tile.
// The small unit stays available to headless regression tests.
// Chrome may cap an isolate's heap near 4 GiB. Large worlds run in
// Node while the same browser viewer receives transferable display data.
export const worldScales = [4, 8, 12, 16];
export const headlessScales = [...worldScales, 24, 32];
export const DEFAULT_SCALE = 8;
export const POPULATION_REFERENCE = 58;
// A rule change can consume different random draws. A world keeps the
// rules it was born with, independently of the checkpoint container format.
export const CURRENT_RULES = 61;

// The number of drifting propagules is separate from active bodies.
export const MOTES_PER_AREA = 576;
const MAX_ARRAY_LENGTH = 0xffff_ffff;
export function dispersalLimit(area, rules) {
  return rules >= 26 ? MAX_ARRAY_LENGTH : MOTES_PER_AREA * area;
}
export function populationLimit(area, rules) {
  // Earlier worlds deferred births at a fixed density. Preserve their
  // exact admission order. New worlds are bounded by the representation
  // (maximum JS array length), with host safeguards between whole ticks.
  if (rules >= 26) return MAX_ARRAY_LENGTH;
  return (rules >= 22 ? 180 : 144) * area;
}
export function validateRules(rules) {
  if (!Number.isSafeInteger(rules) || rules < 1 || rules > CURRENT_RULES)
    throw new Error('Unsupported simulation rules. Open this world in a compatible version.');
}
export function dimensions(scale, rules = CURRENT_RULES) {
  validateRules(rules);
  if (!Number.isSafeInteger(scale) || scale < 1 || scale > headlessScales.at(-1)) throw new RangeError('Invalid world scale');
  const area = scale ** 2;
  return {
    width: WIDTH * scale,
    height: HEIGHT * scale,
    scale,
    area,
    fieldSize: 96 * scale,
    // Starting density only. Resources, reproductive limits and all physical
    // spacing stay unchanged. Prior archives retain their original count.
    founders: (rules >= 6 ? 44 : POPULATION_REFERENCE) * area,
    particles: 465 * area,
  };
}
