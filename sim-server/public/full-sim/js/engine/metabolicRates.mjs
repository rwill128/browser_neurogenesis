// The ordinary cell job owns these rows through the end of the turn.
// The inputs stay in the same shared arena as the resident springs.
// Workers can read the live depth and nutrient maps but never write them.
import { basalRate, maintenancePrice, membraneUpkeep } from '../classes/membrane.mjs';
import { collectionRate, machineryCost, materialPrice, reclaimCapacity, retained, reuseFraction } from '../classes/recycling.mjs';
import { AFFINITY_RULES, affinityUpkeep } from '../classes/dyeAffinity.mjs';
import { chemicalUnits } from '../classes/dyeChemistry.mjs';
import { tissueBasalRate } from '../classes/weaponGenes.mjs';
import { exposedRate } from './footing.mjs';
import { NodeType as N } from '../classes/constants.js';

// Header: tuned depth, breadth, affinity, plasticity, recycling,
// nutrient floor, nutrient scale, base rate, rules, chemical defences,
// chemoreception and cache hits.
// Cell: depth, nutrient, recycled stock, shell, fang multiplier, dye genes,
// then price, fraction reused, charge, resistance, role and the next stock.
export const CACHED_RESISTANCE = 14;
export const RATE_HEADER = 15;
export const RATE_STRIDE = 12;
export const PRICE = 6, REUSED = 7, UPKEEP = 8, RESISTANCE = 9, ROLE = 10, NEXT_STOCK = 11;

export function openRates(data, plan, body, field, config) {
  const at = plan.rates;
  const g = body.surfaceGenes;
  if (!field?.depthField || !body.nutrientField || body.nutrientField !== field.nutrientField ||
      !g || !body.chemistry || !(config.EVOLUTION_RULES >= AFFINITY_RULES) ||
      body.spatialGrid?.quoteMaintenance || body.spatialGrid?.expressRecycling ||
      body.spatialGrid?.fullFangBillAt === body) {
    plan.refreshRates = true;
    data[at] = NaN;
    return false;
  }
  // Acclimation changes continuously. The rest of the recipe lives in
  // the plan until a change is detected at the point of use.
  data[at] = body.tunedDepth;
  if (!plan.refreshRates) return true;
  plan.refreshRates = false;
  data[at+1] = g.breadth;
  data[at+2] = g.affinity;
  data[at+3] = g.plasticity;
  data[at+4] = g.recycling;
  data[at+5] = config.MIN_NUTRIENT_VALUE;
  data[at+6] = config.globalNutrientMultiplier;
  data[at+7] = config.BASE_NODE_EXISTENCE_COST;
  data[at+8] = config.EVOLUTION_RULES;
  const c = body.chemistry;
  data[at+9] = c.Cyan;
  data[at+10] = c.Amber;
  data[at+11] = c.Violet;
  data[at+12] = c.Red;
  data[at+13] = g.chemoreception ?? 0;
  return true;
}

export function initializeRate(d, j, p) {
  d[j+ROLE] = p.nodeType ?? -1;
  d[j+4] = 1;
  d[j+5] = p.dyeAffinity ?? 0;
  d[j+NEXT_STOCK] = NaN;
}

function tissueFactor(p, rules) {
  return p.nodeType === N.PREDATOR ? tissueBasalRate(1, p, rules) : 1;
}

// A resident pose can stay still while all of its prices change. Sample
// the occupied locations only, even for a very large, nearly empty sea.
export function packRate(d, j, p, land, rules) {
  // Full delivery is common. Only repair the worker's carried balance
  // after a shortfall, tissue renewal or an edit to this particular cell.
  const stock = p.reclaim ?? 0;
  const carried = d[j+NEXT_STOCK] === stock;
  if (!carried) d[j+NEXT_STOCK] = stock;
  if (land) d[j+3] = p.shell ?? 0;
  if (p.nodeType === N.PREDATOR) d[j+4] = tissueFactor(p, rules);
  return carried;
}

// The same worker plan survives for the life of its mesh. Refresh the
// derived resistance only when the particular cell's band code changes.
// A mesh migrating to another lane can initialize from the shared inputs.
export function sampleRates(state, d, at, n, field, rows, first, stride, dt, dyes = true) {
  const tuned = d[at];
  if (!Number.isFinite(tuned)) return;
  const g = state.membrane ??= {};
  if (g.breadth !== d[at+1] || g.plasticity !== d[at+3] || g.chemoreception !== d[at+13]) {
    g.breadth = d[at+1];
    g.plasticity = d[at+3];
    g.chemoreception = d[at+13];
    g.pores = membraneUpkeep(g);
  }
  if (g.recycling !== d[at+4]) {
    g.recycling = d[at+4];
    g.overhead = machineryCost(g.recycling);
    g.capacity = reclaimCapacity(g.recycling);
    g.collection = collectionRate(g.recycling);
  }
  g.affinity = d[at+2];
  const floor = d[at+5], scale = d[at+6];
  const base = d[at+7], rules = d[at+8];
  const chemistry = dyes && (state.chemistry ??= {});
  const changed = dyes && (chemistry.Cyan !== d[at+9] || chemistry.Amber !== d[at+10] ||
    chemistry.Violet !== d[at+11] || chemistry.Red !== d[at+12]);
  if (changed) {
    chemistry.Cyan = d[at+9];
    chemistry.Amber = d[at+10];
    chemistry.Violet = d[at+11];
    chemistry.Red = d[at+12];
  }
  const bands = dyes && (state.bands ??= new Float64Array(n).fill(-1));
  const costs = dyes && (state.costs ??= new Float64Array(n));
  let hits = 0;
  for (let i=0, j=at+RATE_HEADER, k=first; i<n; i++, j+=RATE_STRIDE, k+=stride) {
    // Read each shared value once. A concurrent nutrient debit is safe
    // because the host compares the very values used to quote the price.
    const index = rows[k+4];
    d[j] = field.depthField[index];
    d[j+1] = field.nutrientField[index];
    const nutrient = Math.max(floor, d[j+1] * scale);
    const price = maintenancePrice(g, tuned, d[j], nutrient, rules);
    const stock = d[j+2] = d[j+NEXT_STOCK];
    const reused = reuseFraction(stock, price, dt);
    d[j+NEXT_STOCK] = retained(stock, reused, dt, g.collection, g.capacity);
    g.shell = d[j+3];
    const rate = exposedRate(base, field, g, rows[k+5]) * d[j+4];
    d[j+PRICE] = price;
    d[j+REUSED] = reused;
    d[j+UPKEEP] = basalRate(rate, materialPrice(price, reused, g.overhead), g.pores);
    if (!dyes) {
      d[j+RESISTANCE] = 0;
      continue;
    }
    if (changed || bands[i] !== d[j+5]) {
      bands[i] = d[j+5];
      costs[i] = affinityUpkeep(bands[i]) + .25 * chemicalUnits(state.body,state.body.massPoints[i],chemistry);
    } else if (d[j+ROLE] !== N.EYE) hits++;
    d[j+RESISTANCE] = costs[i];
  }
  d[at+CACHED_RESISTANCE] = hits;
}

// An intervening birth or sprout can deplete just one occupied tile.
// Reprice that cell locally, without throwing away the other results.
export function matchesRate(d, j, p, rules, depth, nutrient, land) {
  const band = p.dyeAffinity ?? 0;
  if (d[j+5] !== band) {
    // Only the opening job touches the price rows. Correct the gene for
    // the next turn and keep this turn on the live accounting path.
    d[j+5] = band;
    return false;
  }
  return d[j+1] === nutrient && d[j] === depth && d[j+2] === (p.reclaim ?? 0) &&
    (!land || d[j+3] === (p.shell ?? 0)) && d[j+ROLE] === p.nodeType && !p.detached &&
    d[j+4] === tissueFactor(p, rules);
}

export function validRates(d, at, body, config) {
  const g = body.surfaceGenes;
  return Number.isFinite(d[at]) && d[at] === body.tunedDepth && d[at+1] === g.breadth &&
    d[at+2] === g.affinity && d[at+3] === g.plasticity && d[at+4] === g.recycling &&
    d[at+13] === (g.chemoreception ?? 0) &&
    d[at+5] === config.MIN_NUTRIENT_VALUE && d[at+6] === config.globalNutrientMultiplier &&
    d[at+7] === config.BASE_NODE_EXISTENCE_COST && d[at+8] === config.EVOLUTION_RULES &&
    d[at+9] === body.chemistry?.Cyan && d[at+10] === body.chemistry.Amber &&
    d[at+11] === body.chemistry.Violet && d[at+12] === body.chemistry.Red;
}
