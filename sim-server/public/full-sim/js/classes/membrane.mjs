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
export function transport(g, tuned, depth, nutrient) {
  const supply = nutrient + g.affinity * (1.12 * nutrient / (.33 + nutrient) - nutrient);
  return supply * conductance(g, tuned, depth);
}

// Per-cell upkeep relative to base maintenance. Broad, responsive pores
// are costly even when the animal is at its optimum.
export const membraneUpkeep = g => .16 * g.breadth ** 2 + .12 * g.plasticity ** 2;

// The engine already has the reciprocal for the other organ charges.
// Preserve the order of operations in the per-second base charge.
export const basalRate = (baseRate, costMultiplier, poreCost) => baseRate * costMultiplier * (1 + poreCost);

export function basalQuote(g, tuned, z, n, baseRate, poreCost = membraneUpkeep(g)) {
  return basalRate(baseRate, 1 / transport(g, tuned, z, n), poreCost);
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
  const pores = basal && membraneUpkeep(g);
  // At perfect pressure fit conductance is 1. Reuse the N=1 supply
  // with each cell's observed conductance for the reference quote.
  const unitSupply = basal && transport(g, tuned, tuned, 1);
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
    const here = basalQuote(g, tuned, z, nutrient, rate, pores);
    basal.cells.push(here);
    basal.current += here;
    basal.matched += tuned === z ? here : basalQuote(g, z, z, nutrient, rate, pores);
    basal.reference += basalRate(rate, 1 / (unitSupply * c), pores);
  }
  const n = body.massPoints.length;
  if (basal && ![basal.current, basal.matched, basal.reference].every(Number.isFinite)) basal = undefined;
  return { optimum, breadth, plasticity, affinity, tuned, depth: depth / n, conductance: flow / n,
    ...(basal && { basal }) };
}
