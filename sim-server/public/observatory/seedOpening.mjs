// A folded embryo exposes at most the width of the casing to light. Its
// captured work can open the seed once. It cannot be eaten, credited as
// income, transferred to a sprout or used for the local nutrient debit.
import { BIRTH_DEBIT } from '../full-sim/js/classes/provisions.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { incidentLight } from '../full-sim/js/classes/organSenses.mjs';
import { basalRate, membraneUpkeep, transport } from '../full-sim/js/classes/membrane.mjs';
import { machineryCost } from '../full-sim/js/classes/recycling.mjs';
import { harvestLight } from '../full-sim/js/engine/deepPassage.mjs';
import { SEED_RADIUS } from './seedTravel.mjs';
import { seedState } from './seed-state.mjs';

export const OPENING_RULES = 137;
export const reserveShare = gene => .25 * gene;

// Cold seeds cache two scalars, leaving the live organs in their archive.
// Recompute them when a user wakes the embryo and edits its anatomy.
export function foldedCollectors(b) {
  if (b.collectors !== undefined) return b;
  let collectors = 0, width = 0;
  for (const p of b.massPoints) if (p.nodeType === NodeType.PHOTOSYNTHETIC && !p.detached) {
    collectors++;
    width += p.radius;
  }
  return {collectors, aperture:Math.min(width,SEED_RADIUS)};
}

function lightAt(m, state, config, i) {
  const usable = harvestLight(config.EVOLUTION_RULES, state.depthField?.[i], state.lightField[i]);
  return incidentLight(state.fluidField,usable,m.x,m.y) * config.globalLightMultiplier;
}

export function gatherOpeningLight(m, state, config, i, dt) {
  const b = seedState(m), cap = b.massPoints.length * config.BASE_NODE_EXISTENCE_COST;
  if (m.solarWork >= cap) return;
  const {aperture} = foldedCollectors(b);
  if (!aperture) return;
  const gain = lightAt(m,state,config,i) * config.PHOTOSYNTHESIS_EFFICIENCY * (aperture/5) * dt;
  if (gain > 0) m.solarWork = Math.min(cap,m.solarWork + gain);
}

function openingCost(g, cells, depth, nutrient, config) {
  const price = 1/transport(g,g.optimum,depth,Math.max(config.MIN_NUTRIENT_VALUE,nutrient));
  return cells * basalRate(config.BASE_NODE_EXISTENCE_COST,price+machineryCost(g.recycling),membraneUpkeep(g));
}

// Opening costs one reference second of base turnover for each empty cell,
// using the inherited membrane before first acclimation. The embryo is
// still folded at a single site. There is no assumed future meal or sun.
export function openingQuote(m, state, config) {
  const b = seedState(m), g = b.surfaceGenes, f = state.fluidField;
  const i = f.IX(Math.floor(m.x/f.scaleX),Math.floor(m.y/f.scaleY));
  const water = state.nutrientField[i], nutrient = water*config.globalNutrientMultiplier;
  const depth = state.depthField[i], light = lightAt(m,state,config,i);
  const cells = b.massPoints.length, {collectors} = foldedCollectors(b);
  const work = openingCost(g,cells,depth,nutrient,config);
  const solar = Math.min(work,m.solarWork), paid = work-solar, before = b.creatureEnergy;
  const limit = reserveShare(b.dispersalGenes.mobilization) * before;
  return {cells,collectors,depth,nutrient,water,light,work,solar,paid,before,limit};
}

export function canOpen(q, debit) {
  return q.water >= debit && q.nutrient >= debit && q.paid <= q.limit && q.before > q.paid;
}

const nonnegative = x => Number.isFinite(x) && x >= 0;
const fraction = n => nonnegative(n) && n <= 1;
export function validMobilization(genes, rules) {
  return rules >= OPENING_RULES ? fraction(genes?.mobilization) : genes?.mobilization === undefined;
}

export function validSolarWork(m, child, config) {
  if (!(config.EVOLUTION_RULES >= OPENING_RULES)) return m.solarWork === undefined;
  const work = m.solarWork;
  return nonnegative(work) && work <= child.massPoints.length*config.BASE_NODE_EXISTENCE_COST &&
    (!work || (m.age > 0 && foldedCollectors(child).collectors > 0));
}

export function validOpening(q, genes, body, config) {
  return !!q && Number.isSafeInteger(q.cells) && q.cells > 0 &&
    Number.isSafeInteger(q.collectors) && q.collectors >= 0 && q.collectors <= q.cells &&
    fraction(q.depth) && [q.nutrient,q.water,q.light,q.work,q.solar,q.paid,q.before,q.limit].every(nonnegative) &&
    q.work > 0 && q.solar <= q.work && (q.collectors > 0 || q.solar === 0) &&
    q.paid === q.work-q.solar && q.limit <= reserveShare(1)*q.before &&
    (!genes || q.limit === reserveShare(genes.mobilization)*q.before) && canOpen(q,BIRTH_DEBIT) &&
    (!body || (q.solar <= q.cells*config.BASE_NODE_EXISTENCE_COST &&
      q.work === openingCost(body.surfaceGenes,q.cells,q.depth,q.nutrient,config)));
}

// These cutoffs are for observation only. Use the true light and depth
// at emergence even if the animal or the bed has moved since then.
export const dimOpening = q => q?.light < .08;
export const deepOpening = q => q?.depth >= .82;
export const openingFilters = [
  ['dimSprout','Sprouted below 8% light'],
  ['deepSprout','Sprouted in deep water'],
  ['reserveSprout','Spent reserve to sprout'],
];
