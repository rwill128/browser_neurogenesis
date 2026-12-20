import { FOOD_YIELD } from './provisions.mjs';

export const PLANKTON_RULES = 117;

// The existing inflow is an external source. Only material accepted at
// this location enters the water. Sample the live (possibly depleted)
// field once. Keep whole-grain supply separate from the shrinking share.
export function loadPlankton(p, state) {
  const f = state.fluidField;
  const i = f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
  p.planktonEnergy = FOOD_YIELD * Math.max(.1, Math.min(2, state.nutrientField[i]));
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
