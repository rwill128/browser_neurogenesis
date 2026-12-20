import { NodeType as N } from './constants.js';

export const UPTAKE_RULES = 116;
export const UPTAKE_SLOT = 15;
export const feeder = type => type === N.EATER || type === N.PREDATOR;

// Combine payments before saturating. A meal can arrive through several
// contacts, and a seed can pay the same cell as another source this tick.
// One energy unit produces half response. Only the quantity enters the
// controller. It gets no nutrient category, object identity or bearing.
export const uptakeSignal = amount => amount / (1 + amount);

// A bud can join the final mesh after the ordinary feeding pass but
// before a seed or foreign fang contact. Start its first receipt then.
export function startLateContact(point, rules) {
  if (rules >= UPTAKE_RULES && point.intakeLastTick === undefined) {
    point.fedLastTick = false;
    point.intakeLastTick = 0;
  }
}

export function receiveMeal(point, amount) {
  point.fedLastTick = true;
  // The contact pass resets only the living feeding organs of new worlds.
  // An older world must never acquire this state in a later feeding pass.
  if (point.intakeLastTick !== undefined) point.intakeLastTick += amount;
}
