import { FOOD_YIELD } from './provisions.mjs';

// A grain or seed can pay an earlier mouth before a later animal makes
// its decision. Preserve only disturbed offers, not a copy of the field.
// A grain's walkAge advances once per drift. Seeds use the bin's tick.
const offers = new WeakMap();
export function saveOffer(target, stamp, amount) {
  if (stamp === undefined || offers.get(target)?.stamp === stamp) return;
  offers.set(target, {stamp, amount});
}

export function openingOffer(target, stamp, amount) {
  const saved = offers.get(target);
  return saved && saved.stamp === stamp ? saved.amount : amount;
}

// A coarse, saturating signal at one target. One standard grain gives
// half response. No body total, future meal or penetration result.
export function mealLevel(amount) {
  return amount > 0 ? Math.round(8 * amount / (amount + FOOD_YIELD)) / 8 : 0;
}

// Preserve both signed approach/cross bearings and their combined budget.
// Reweight only when both are present. A zero drive cannot be switched on
// by appetite. Positive shifts raise prey odds, negative shifts lower them.
export function mixMeals(body, g, food, prey, share) {
  const grid = body.spatialGrid;
  const hunger = body.currentMaxEnergy > 0
    ? 1 - Math.max(0, Math.min(1, body.creatureEnergy / body.currentMaxEnergy)) : .5;
  const exposure = 1 - Math.min(1, Math.max(0, prey.shell0));
  const preyValue = mealLevel(prey.reserve0);
  const foodValue = mealLevel(food.offer);
  const shift = g.hungerBias * (2*hunger-1) + g.mealValue * (preyValue-foodValue)
              + g.preyExposure * (2*exposure-1);
  const f = 1-food.keep, p = 1-prey.keep;
  const budget = Math.min(1,f+p);
  const bias = Math.exp(2*g.mealBias);
  const tilt = bias * Math.exp(2*shift);
  const scale = budget / (f + p*tilt);
  if (prey.motorScale !== undefined) prey.motorScale = share * scale * tilt;
  const fx = food.x*scale, fy = food.y*scale;
  const px = prey.x*scale*tilt, py = prey.y*scale*tilt;
  const x = fx+px, y = fy+py;
  // Just as for habitat, use the net signal. An unresolved conflict
  // leaves the ordinary motor rhythm available to break a tie.
  const weight = Math.min(1,Math.sqrt(x*x+y*y));
  grid.watchCourse?.(body,food.mouth,food.target,{x:fx*share,y:fy*share},food.seed);
  grid.watchPrey?.(body,prey.fang,prey.owner,prey.point,
    {x:px*share,y:py*share,dx:prey.dx,dy:prey.dy});
  grid.watchAppetite?.(body,{
    hunger, foodValue, preyValue, exposure, seed:food.seed, preyId:prey.owner.id,
    preyShare:p*tilt/(f+p*tilt), baseline:p*bias/(f+p*bias), weight:weight*share,
  });
  return {x,y,keep:1-weight};
}
