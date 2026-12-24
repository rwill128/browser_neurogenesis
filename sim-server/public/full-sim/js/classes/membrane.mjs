import { tissueBasalRate } from './weaponGenes.mjs';
import { exposedRate } from '../engine/footing.mjs';
import { DEEP_PASSAGE_RULES, OFFSHORE_RULES, passageShare } from '../engine/deepPassage.mjs';
import { traceUpkeep } from './foodScent.mjs';
import { RECYCLING_RULES, machineryCost, materialPrice, reclaimCapacity, reuseFraction } from './recycling.mjs';

// The animal follows the bed. The pressure proxy is the SAME continuous
// depth plane that moves under dormant seeds. No depth bands enter physics.
export const MEMBRANE_RULES = 106;
const loci = ['optimum', 'breadth', 'plasticity', 'affinity'];
const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
const accommodation = .65;

export function seedMembrane(body, draw) {
  const g = body.surfaceGenes;
  // Independent of birthplace, body plan and feeding organs.
  g.optimum = draw() ** 2;
  g.breadth = draw();
  g.plasticity = draw();
  g.affinity = draw() ** 2;
  body.tunedDepth = g.optimum;
}

export function inheritMembrane(child, a, b, rate, draw) {
  const g = child.surfaceGenes;
  for (const key of loci) {
    const value = (a !== b && draw() < .5 ? b : a)[key];
    g[key] = rate ? Math.max(0, Math.min(1, value + .09 * rate * (draw() - draw()))) : value;
  }
  child.tunedDepth = g.optimum;
}

export function sameMembrane(a, b) {
  return loci.every(key => a[key] === b[key]);
}

// Cold frames have no rule header. They still need a complete recipe.
// Gametes carry the recipe alone. A dormant embryo has had no exposure.
export function validMembrane(body, rules, gamete = false) {
  const g = body.surfaceGenes;
  const present = loci.some(key => g?.[key] !== undefined);
  if (!present) return !(rules >= MEMBRANE_RULES) && body.tunedDepth === undefined;
  if (rules < MEMBRANE_RULES || !loci.every(key => fraction(g[key]))) return false;
  const t = body.tunedDepth;
  if (gamete) return t === undefined;
  if (body.id < 0) return t === g.optimum;
  const move = accommodation * g.plasticity;
  return fraction(t) && t >= g.optimum * (1 - move) - 1e-12 &&
    t <= g.optimum + (1 - g.optimum) * move + 1e-12;
}

// Finite response to the mean exposure of living tissue. Use the previous
// setting for every cell in a pass. About 6 simulated seconds per e-fold.
export function acclimate(g, tuned, mean, dt) {
  const target = g.optimum + (mean - g.optimum) * (accommodation * g.plasticity);
  return tuned + (target - tuned) * (dt / (6 + dt));
}

export function conductance(g, tuned, depth) {
  const offset = (depth - tuned) / (.32 + .75 * g.breadth * g.breadth);
  return .35 + .65 / (1 + offset * offset);
}

// Allocate between linear exchange and saturating carriers. At the
// crossover (N=.79) they deliver equal flux. Even a perfect fit supplies
// no material at zero concentration. Callers retain the world's N floor.
function supplyRate(g, nutrient) {
  return nutrient + g.affinity * (1.12 * nutrient / (.33 + nutrient) - nutrient);
}

export function transport(g, tuned, depth, nutrient) {
  return supplyRate(g, nutrient) * conductance(g, tuned, depth);
}

// Only living tissue receives this price. Bites, sensory flux and embryos
// keep their actual material transport. The old reciprocal can make even
// a short passage across a depleted slope cost more than the whole basin.
// Blend rates, not prices, so a very small supply cannot dominate the
// transition. Preserve competition on dry ground and the inner shelf.
const innerShelf = .15;
const outerShelf = .60;
function passagePrice(depth, supply, fit) {
  // Outside the shallows, scarce dissolved material and pressure mismatch
  // add separate costs. A low concentration no longer magnifies every
  // pressure penalty. Rich water still reduces the bill.
  const rich = Math.max(1, supply);
  const load = 1 + .25 * Math.max(0, 1 - supply) + .75 * (1 - fit);
  if (depth >= outerShelf) return load / rich;
  const x = (depth - innerShelf) / (outerShelf - innerShelf);
  const share = x * x * (3 - 2 * x);
  return 1 / ((1 - share) * supply * fit + share * rich / load);
}

export function maintenancePrice(g, tuned, depth, nutrient, rules) {
  const supply = supplyRate(g, nutrient);
  const fit = conductance(g, tuned, depth);
  if (rules >= OFFSHORE_RULES && depth > innerShelf) return passagePrice(depth, supply, fit);
  const share = rules >= DEEP_PASSAGE_RULES && supply < 1 ? passageShare(depth) : 0;
  if (!share) return 1 / (supply * fit);
  const deep = 1 + .5 * (1 - supply);
  return (share === 1 ? deep : (1 - share) / supply + share * deep) / fit;
}

// Per-cell upkeep relative to base maintenance. Broad, responsive pores
// are costly even when the animal is at its optimum.
export const membraneUpkeep = g => .16 * g.breadth ** 2 + .12 * g.plasticity ** 2 +
  (g.chemoreception === undefined ? 0 : traceUpkeep(g.chemoreception));

// The engine already has the reciprocal for the other organ charges.
// Preserve the order of operations in the per-second base charge.
export const basalRate = (baseRate, costMultiplier, poreCost) => baseRate * costMultiplier * (1 + poreCost);

export function basalQuote(g, tuned, z, n, baseRate, poreCost = membraneUpkeep(g), rules) {
  return basalRate(baseRate, maintenancePrice(g, tuned, z, n, rules), poreCost);
}

export function inspectMembrane(body, rules, fluid, includeBasal = true) {
  const plane = fluid?.depthField;
  if (!(rules >= MEMBRANE_RULES && plane && body.massPoints.length && body.surfaceGenes)) return;
  const g = body.surfaceGenes;
  const { optimum, breadth, plasticity, affinity } = g;
  const tuned = body.tunedDepth;
  // Quote this pose in its own basin, even if another world is active.
  // Older inspections may lack water fields. Never fill gaps with N=1.
  const { BASE_NODE_EXISTENCE_COST: rate, MIN_NUTRIENT_VALUE: floor, globalNutrientMultiplier: multiplier } = fluid.config ?? {};
  let basal;
  if (includeBasal && body.nutrientField && [rate, floor, multiplier].every(Number.isFinite) &&
      rate >= 0 && floor > 0 && multiplier >= 0 && fraction(tuned) && loci.every(k => fraction(g[k])))
    basal = { current: 0, matched: 0, reference: 0, cells: [] };
  if (rules >= RECYCLING_RULES && !fraction(g.recycling)) basal = undefined;
  const pores = basal && membraneUpkeep(g);
  const recycle = basal && rules >= RECYCLING_RULES;
  const capacity = recycle && reclaimCapacity(g.recycling);
  const overhead = recycle && machineryCost(g.recycling);
  if (recycle) basal.recycling = { trait: g.recycling, capacity: capacity * body.massPoints.length,
    stock: 0, reused: 0, fresh: 0, without: 0 };
  let depth = 0, flow = 0;
  for (const p of body.massPoints) {
    const i = fluid.IX(Math.floor(p.pos.x / fluid.scaleX), Math.floor(p.pos.y / fluid.scaleY));
    const z = plane[i], c = conductance(g, tuned, z);
    depth += z;
    flow += c;
    if (!basal) continue;
    const water = body.nutrientField[i];
    if (!fraction(z) || !Number.isFinite(water) || water < 0) {
      basal = undefined;
      continue;
    }
    const nutrient = Math.max(floor, water * multiplier);
    const price = maintenancePrice(g, tuned, z, nutrient, rules);
    const base = tissueBasalRate(exposedRate(rate, fluid, p), p, rules);
    const raw = basalRate(base, price, pores);
    let here = raw, matched = tuned === z ? price : maintenancePrice(g, z, z, nutrient, rules);
    let reference = maintenancePrice(g, tuned, z, 1, rules);
    if (recycle) {
      // All quotes begin with this living cell's stock. Even the alternate
      // exposures must recompute competition with fresh supply.
      const stock = p.reclaim ?? 0, dt = 1 / 60;
      if (!Number.isFinite(stock) || stock < 0 || stock > capacity) { basal = undefined; continue; }
      const reused = reuseFraction(stock, price, dt);
      here = basalRate(base, materialPrice(price, reused, overhead), pores);
      matched = materialPrice(matched, reuseFraction(stock, matched, dt), overhead);
      reference = materialPrice(reference, reuseFraction(stock, reference, dt), overhead);
      const r = basal.recycling;
      r.stock += stock;
      r.reused += reused;
      r.fresh += 1 - reused;
      r.without += raw;
    }
    basal.cells.push(here);
    basal.current += here;
    basal.matched += basalRate(base, matched, pores);
    basal.reference += basalRate(base, reference, pores);
  }
  const n = body.massPoints.length;
  if (basal && ![basal.current, basal.matched, basal.reference].every(Number.isFinite)) basal = undefined;
  return { optimum, breadth, plasticity, affinity, tuned, depth: depth / n, conductance: flow / n,
    ...(g.chemoreception !== undefined && { chemoreception: g.chemoreception }), ...(basal && { basal }) };
}
