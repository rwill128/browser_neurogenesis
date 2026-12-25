// Pure geometry shared by the simulation, launchers and offline readers.
export { bodyCellLimit, LARGE_BODY_RULES, MAX_BODY_CELLS } from '../full-sim/js/engine/bodyCapacity.mjs';
export const EYE_REACH = 52;
export const WIDTH = 600,
  HEIGHT = 440;
// A basin is the unit of distance and density, not a separate simulated tile.
// The small unit stays available to headless regression tests.
// Chrome may cap an isolate's heap near 4 GiB. Large worlds run in
// Node while the same browser viewer receives transferable display data.
export const worldScales = [4, 8, 12, 16];
// A WebGPU deposit records its linear cell index as an exact Float32 integer.
// At 40× the largest index is 14,745,599. A 43× grid would alias distant cells.
export const MAX_HEADLESS_SCALE = 40;
export const headlessScales = [...worldScales, 24, 32, MAX_HEADLESS_SCALE];
// At 32× the shelf habitats start with as many organisms as an ordinary
// 16× world, spread across four times its area. Later population growth is uncapped.
const sparseScales = [...worldScales, 24, 32];
export const hasShelves = habitat => habitat === 'archipelago' || habitat === 'tidelands';
export const browserScales = (habitat) => hasShelves(habitat) ? sparseScales : worldScales;
export const maxBrowserScale = (habitat) => browserScales(habitat).at(-1);
export const DEFAULT_SCALE = 8;
export const POPULATION_REFERENCE = 58;
// Shared by the world profile and the inspector, including offline playback.
export const OFFSPRING_SHARE = 0.39;
// A rule change can consume different random draws. A world keeps the
// rules it was born with, independently of the checkpoint container format.
export const BODY_SIZE_RULES = 209;
export const EYE_SPAWN_RULES = 220;
export const GENETIC_TISSUE_RULES = 221;
import { FIELD_ORGAN_RULES } from '../full-sim/js/engine/fieldRules.mjs';
export const CURRENT_RULES = FIELD_ORGAN_RULES;
export const DEFAULT_CONTROLLER = 'genetic';
export const allowsNeurons = (rules, controller) => controller !== 'genetic' || rules < GENETIC_TISSUE_RULES;
// Earlier saves and recordings did not store a choice. Their tissue pool
// always included eyes. New data must state the choice in both directions.
export function validEyeSetting(value, rules) {
  return rules >= EYE_SPAWN_RULES ? typeof value === 'boolean' : value === undefined;
}
export function validBodyScale(value, rules) {
  return value === 1 || (value === .5 && rules >= BODY_SIZE_RULES);
}
export const DEFAULT_HABITAT = 'tidelands';

// Recordings and benchmarks can request a historical launch by rule number.
export function defaultHabitatForRules(rules = CURRENT_RULES) {
  if (rules < 77) return 'basin';
  return rules < 180 ? 'archipelago' : DEFAULT_HABITAT;
}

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
export function dimensions(scale, rules = CURRENT_RULES, habitat = 'basin') {
  if (habitat === 'tidelands' && rules < 177) throw new RangeError('Tidelands requires rules 177 or later');
  if (habitat === 'archipelago' && rules < 77) throw new RangeError('Archipelago requires rules 77 or later');
  validateRules(rules);
  // Preserve the historical programmatic range, including small test worlds.
  if (!Number.isSafeInteger(scale) || scale < 1 || (scale > 32 && !headlessScales.includes(scale)))
    throw new RangeError('Invalid world scale');
  const area = scale ** 2;
  return {
    width: WIDTH * scale,
    height: HEIGHT * scale,
    scale,
    area,
    fieldSize: 96 * scale,
    // Starting density only. Resources, reproductive limits and all physical
    // spacing stay unchanged. Prior archives retain their original count.
    founders: (hasShelves(habitat) ? 11 : rules >= 6 ? 44 : POPULATION_REFERENCE) * area,
    // Baseline ambient proposal count. R103 shelves make two independent
    // attempts per unit of this budget, each filtered by local supply.
    particles: 465 * area,
  };
}
