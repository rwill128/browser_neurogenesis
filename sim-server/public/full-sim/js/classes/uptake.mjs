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

// A cell may take several kinds of food between two displayed frames.
// Keep its last paid tick by object identity, outside the genome, save and
// neural inputs. A new or restored point has no observation until it eats.
const meals = new WeakMap();
export function lastCellMeal(point) {
  const row = meals.get(point);
  return row && { ...row };
}

export function receiveMeal(point, amount, tick, source) {
  point.fedLastTick = true;
  // The contact pass resets only the living feeding organs of new worlds.
  // An older world must never acquire this state in a later feeding pass.
  if (point.intakeLastTick === undefined) return;
  point.intakeLastTick += amount;
  if (!(amount > 0) || !Number.isSafeInteger(tick) || !source) return;
  let meal = meals.get(point);
  if (!meal) {
    meal = { tick, plankton: 0, remains: 0, prey: 0, seeds: 0 };
    meals.set(point, meal);
  } else if (meal.tick !== tick) {
    meal.tick = tick;
    meal.plankton = meal.remains = meal.prey = meal.seeds = 0;
    if (meal.nectar) delete meal.nectar;
  }
  meal[source] = (meal[source] ?? 0) + amount;
}
