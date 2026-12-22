import { palette } from './pigment.mjs';

export const REMNANT_RULES = 170;
// This only governs the color of the scrap. Its stock and remaining
// lifetime continue to belong to the original food particle.
export const BLEACHED = Math.fround(.6);
const STRIDE = 16;

export function validRemnantIndex(value) {
  return Number.isInteger(value) && value >= 0 && value < palette.length;
}

// One integer per fresh fragment. Position, radius, decay and whether it
// is detritus are already in the frame. Never index by a previous frame.
export function packRemnant(rows, slot, p) {
  if (Math.fround(p.life) > BLEACHED && p.detritusEnergy > 0 && validRemnantIndex(p.remnant))
    (rows ??= []).push(slot * STRIDE + p.remnant);
  return rows;
}

export function readRemnants(rows, rules, particles, foodMotion) {
  if (rows === undefined) return;
  if (!(rules >= REMNANT_RULES && Array.isArray(rows) && rows.length &&
        rows.length <= particles.length / 4 && foodMotion?.length === particles.length / 2))
    throw Error('Invalid tissue fragments.');
  const remnants = new Map();
  let last = -1;
  for (const code of rows) {
    const slot = Math.floor(code / STRIDE), pigment = code % STRIDE;
    if (!Number.isSafeInteger(code) || slot <= last || !validRemnantIndex(pigment) ||
        !(foodMotion[slot * 2 + 1] & 128) || !(particles[slot * 4 + 3] > BLEACHED &&
        particles[slot * 4 + 3] <= 1 && particles[slot * 4 + 2] > 0 && particles[slot * 4 + 2] <= 2))
      throw Error('Invalid tissue fragment.');
    remnants.set(slot, pigment);
    last = slot;
  }
  return remnants;
}

// The renderer borrows one proxy for the entire visible cloud. A reused
// particle must lose a previous pigment even if its new slot is plankton.
export function readRemnant(p, remnants, slot) {
  if (remnants && p.remains || p.remnant !== undefined)
    p.remnant = p.remains ? remnants?.get(slot) : undefined;
}
