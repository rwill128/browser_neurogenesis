import { inDeepWater } from '../engine/deepPassage.mjs';
import { invest } from './investment.mjs';

export const PROVISION_RULES = 107;
export const SITE_PAYMENT_RULES = 129;
// One full direct-birth nutrient debit, valued at the reference yield of
// loose food. These are simulation units, not measured mineral quantities.
export const BIRTH_DEBIT = .28;
export const FOOD_YIELD = 62;
export const CAPACITY = BIRTH_DEBIT * FOOD_YIELD;
const share = g => .25 * g.packing;

export function emptyProvisions(fromParent = 0) {
  return { held: 0, particles: 0, seeds: 0, prey: 0, spent: 0, births: 0, fromParent };
}

export function seedProvisions(body, draw) {
  body.surfaceGenes.packing = draw() ** 2;
  body.provisions = emptyProvisions();
}

export function inheritProvisions(child, a, b, rate, draw) {
  const value = (a !== b && draw() < .5 ? b : a).packing;
  child.surfaceGenes.packing = rate ? Math.max(0, Math.min(1, value + (draw() - draw()) * .09 * rate)) : value;
  // A placed child has a receipt for material used on its behalf. The
  // receipt itself has no spending power. A gamete has neither balance.
  child.provisions ??= emptyProvisions();
}

// Only an actual transfer funds storage, after the source and available
// headroom have limited it. The gross meal remains in the intake ledger.
export function packMeal(body, source, amount) {
  const s = body.provisions;
  if (!s || !(s.held < CAPACITY && amount > 0)) return;
  const held = Math.min(CAPACITY, s.held + amount * share(body.surfaceGenes));
  const saved = held - s.held;
  if (!(saved > 0 && body.creatureEnergy - saved < body.creatureEnergy)) return;
  body.creatureEnergy -= saved;
  s.held = held;
  s[source] += saved;
  // Automatic allocation, like tissue growth, is charged to the animal.
  // The last motor decision still gets credit for securing the whole meal.
  invest(body, saved);
}

// A concentration at half the ordinary threshold calls for half the
// nutrient debit in stored form. This never pays for light, space, elapsed
// development, or the separate liquid energy transfer to the newborn.
export function needed(nutrient, minimum) {
  if (!(minimum > 0 && Number.isFinite(nutrient) && nutrient < minimum)) return 0;
  return CAPACITY * (1 - Math.max(0, nutrient) / minimum);
}

// The parent's once-per-brood quote is a floor per sibling. That payment
// already reduces the child's water bill, so only cover any remaining gap.
// A null quote rejects this site before spending or reserving anything.
export function sitePayment(minimum, available, held) {
  if (!(held >= minimum && minimum >= 0 && available >= 0 && Number.isFinite(available))) return null;
  if (BIRTH_DEBIT - minimum / FOOD_YIELD <= available) return minimum;
  let cost = (BIRTH_DEBIT - available) * FOOD_YIELD;
  // On nearly dry tiles a round trip through energy can leave the computed
  // debit one rounding step above the stock. Round toward full coverage.
  if (BIRTH_DEBIT - cost / FOOD_YIELD > available)
    cost = Math.min(CAPACITY, cost + cost * Number.EPSILON);
  return held >= cost ? cost : null;
}

export function spendProvisions(body, child, cost) {
  const s = body.provisions;
  if (!(cost > 0 && s.held >= cost)) throw new Error('Insufficient birth provisions.');
  s.held -= cost;
  s.spent += cost;
  s.births++;
  child.provisions = emptyProvisions(cost);
}

export function inspectProvisions(body, rules, fluid) {
  if (!(rules >= PROVISION_RULES && body.provisions && fluid?.config)) return;
  // The reproduction sampler runs inside an active step. A paused basin
  // can be inspected while a different grid is bound to the engine.
  const p = body.getAveragePosition();
  const i = fluid.IX(Math.floor(p.x / fluid.scaleX), Math.floor(p.y / fluid.scaleY));
  const nutrient = body.nutrientField?.[i] * fluid.config.globalNutrientMultiplier;
  if (!Number.isFinite(nutrient)) return;
  // Use the same unrounded tile as reproduction. A long body can span two depths.
  const offshore = inDeepWater(rules, fluid.depthField?.[i]);
  return { ...body.provisions, ...(offshore && { offshore }), fraction: share(body.surfaceGenes), capacity: CAPACITY,
    needed: needed(nutrient, fluid.config.REPRO_RESOURCE_MIN_NUTRIENT) };
}

const finite = x => Number.isFinite(x) && x >= 0;
const within = (amount, ceiling) => amount <= ceiling + 1e-9 * Math.max(1, ceiling);

export function validProvisions(body, rules, gamete = false) {
  const g = body.surfaceGenes, s = body.provisions;
  if (g?.packing === undefined) return !(rules >= PROVISION_RULES) && s === undefined;
  if (rules < PROVISION_RULES || !finite(g.packing) || g.packing > 1) return false;
  if (gamete) return s === undefined;
  if (!s || ![s.held, s.particles, s.seeds, s.prey, s.spent, s.fromParent].every(finite) ||
      s.held > CAPACITY || s.fromParent > CAPACITY || !Number.isSafeInteger(s.births) || s.births < 0 ||
      (s.spent === 0) !== (s.births === 0) || !within(s.spent, s.births * CAPACITY)) return false;
  if (s.fromParent && (body.parentBodyId == null || body.pollenParentId != null)) return false;
  if (body.id < 0) return s.held + s.spent + s.particles + s.seeds + s.prey + s.fromParent === 0;
  const total = s.particles + s.seeds + s.prey;
  const seeds = body.observation?.seedIntake ?? 0, rate = share(g);
  return Number.isFinite(total) && Math.abs(s.held + s.spent - total) <= 1e-9 * Math.max(1, total) &&
    within(total, body.autonomousInvestment ?? 0) &&
    within(s.particles, rate * (body.energyGainedFromEating - seeds)) &&
    within(s.seeds, rate * seeds) && within(s.prey, rate * body.energyGainedFromPredation);
}
