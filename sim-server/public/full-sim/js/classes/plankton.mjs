import { FOOD_YIELD } from './provisions.mjs';

export const PLANKTON_RULES = 117;
export const TIDAL_FOOD_RULES = 205;

// In Tidelands a fresh dot is a clump of several grains at the same
// nutrient concentration. The setting belongs to the source habitat,
// never the consumer's current position or its energy deficit.
export function grainMass(rules, tidal) {
  if (!tidal || !(rules >= TIDAL_FOOD_RULES)) return 1;
  return rules >= 208 ? 3 : 4;
}

export function freshStock(rules, tidal, nutrients) {
  return grainMass(rules, tidal) * FOOD_YIELD * Math.max(.1, Math.min(2, nutrients));
}

// The existing inflow is an external source. Only material accepted at
// this location enters the world. Sample the live (possibly depleted)
// field once. Keep whole-grain supply separate from the shrinking share.
export function loadPlankton(p, state, rules) {
  const f = state.fluidField;
  const i = f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
  p.planktonEnergy = freshStock(rules, f.land, state.nutrientField[i]);
  return p;
}

// A scrap already stores its remaining energy. Pre-117 plankton have no
// recorded stock. Expiration and complete consumption remove the object.
export function looseStock(p) {
  if (p.isEaten || !(p.life > 0)) return 0;
  if (p.detritusEnergy !== undefined) return p.detritusEnergy;
  if (p.planktonEnergy !== undefined) return p.planktonEnergy * (p.foodFraction ?? 1);
}

// Carrier kinetics act on the material entering a mouth. Partial bites
// reduce area and energy together, preserving concentration. Body upkeep
// still depends on dissolved nutrients at each living cell.
export function foodConcentration(p) {
  const whole = p.planktonEnergy ?? p.detritusEnergy / (p.foodFraction ?? 1);
  return whole / FOOD_YIELD;
}
