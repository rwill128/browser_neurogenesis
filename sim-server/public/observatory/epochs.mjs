import { SOLAR_RULES } from '../full-sim/js/engine/solarBudget.mjs';

export const EPOCH_RULES = SOLAR_RULES;
export const REGIONAL_RULES = 176;
export const EPOCH_LENGTH = 12000;
const DECLINE = 7000;

// A slow fall and a somewhat quicker recovery. Both rates have zero slope
// at each turning point. No weather state or draws from the organism stream.
export function epochAt(seed, tick, origin = 0) {
  const index = Math.floor((tick - origin) / EPOCH_LENGTH);
  const start = origin + index * EPOCH_LENGTH, trough = start + DECLINE, end = start + EPOCH_LENGTH;
  const t = tick <= trough ? (tick - start) / DECLINE : (end - tick) / (EPOCH_LENGTH - DECLINE);
  let h = seed ^ Math.imul(index + 1, 0x9e3779b9) ^ Math.floor(index / 4294967296);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  const weather = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  const sun = index % 2 === 0;
  const low = sun ? .18 + .16 * weather : .08 + .14 * weather;
  const supply = 1 - (1 - low) * t * t * (3 - 2 * t);
  return { light: sun ? supply : 1, food: sun ? 1 : supply, source: sun ? 'light' : 'food', start, trough, end };
}

export function effectiveLight(world) {
  const base = (world.controls?.light ?? 100) / 100;
  // Regional irradiance is sampled at the receiver by incidentLight.
  return world.rules >= EPOCH_RULES && world.rules < REGIONAL_RULES ? base * epochAt(world.seed, world.tick, world.epochOrigin).light : base;
}

// The Ecosystem sparkline spans 1,800 ticks. Keep just the two previous
// complete epochs of headcounts and the current decline independently.
// Each completed recovery is also the starting count for the next source.
export function noteEpoch(world, phase) {
  if (world.tick !== phase.start && world.tick !== phase.trough) return;
  const counts = world.epochCensus;
  if (counts.at(-1)?.[0] === world.tick) return;
  if (counts.length === 6) counts.shift();
  counts.push([world.tick, world.population.length]);
}

export function validEpochCensus(rows, rules, tick, origin = 0) {
  if (rows === undefined) return true;
  if (!(rules >= EPOCH_RULES && Array.isArray(rows) && rows.length <= 6)) return false;
  let prev = -1;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2) return false;
    const [when, living] = row;
    if (!Number.isSafeInteger(when) || when < origin || when > tick || when <= prev ||
        !Number.isSafeInteger(living) || living < 0) return false;
    const offset = (when - origin) % EPOCH_LENGTH;
    if (offset !== 0 && offset !== DECLINE) return false;
    prev = when;
  }
  return true;
}

export function validEpochData({ epochOrigin, epochCensus, rules, tick, regionalStart }) {
  if (rules >= REGIONAL_RULES && (!Number.isSafeInteger(tick) || tick < 0)) return false;
  if (regionalStart !== undefined && (!(rules >= REGIONAL_RULES) || !Number.isSafeInteger(regionalStart) ||
      regionalStart < (epochOrigin ?? 0) || regionalStart > tick + EPOCH_LENGTH ||
      (regionalStart - (epochOrigin ?? 0)) % EPOCH_LENGTH !== 0)) return false;
  if (rules >= REGIONAL_RULES && epochCensus !== undefined) return false;
  return (epochOrigin === undefined ||
    (rules >= EPOCH_RULES && Number.isSafeInteger(epochOrigin) && epochOrigin >= 0 && epochOrigin <= tick)) &&
    validEpochCensus(epochCensus, rules, tick, epochOrigin);
}
