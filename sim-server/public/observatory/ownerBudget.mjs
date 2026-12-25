// Run SoftBody's normal metabolism on its resident mesh. Neither a worker
// retry nor a rejected result may debit a world tile or a live observer.
import { runSteering } from './ownerSteering.mjs';
import config from '../full-sim/js/config.js';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { RATE_STRIDE, REUSED } from '../full-sim/js/engine/metabolicRates.mjs';

export const budgetKeys = [
  'EVOLUTION_RULES', 'CONTRACTILE_SPRINGS', 'DYE_ECOLOGY_ENABLED',
  'RED_DYE_POISON_STRENGTH', 'globalNutrientMultiplier', 'MIN_NUTRIENT_VALUE',
  'globalLightMultiplier', 'PHOTOSYNTHESIS_EFFICIENCY', 'PREDATOR_RADIUS_GENE_MAX',
  'ACTUATION_UPKEEP_COST_FRACTION', 'ACTUATION_ACTIVATION_COST_MULTIPLIER',
  'BASE_NODE_EXISTENCE_COST', 'EMITTER_NODE_ENERGY_COST', 'EATER_NODE_ENERGY_COST',
  'PREDATOR_NODE_ENERGY_COST', 'NEURON_NODE_ENERGY_COST', 'SWIMMER_NODE_ENERGY_COST',
  'PHOTOSYNTHETIC_NODE_ENERGY_COST', 'GRABBING_NODE_ENERGY_COST', 'EYE_NODE_ENERGY_COST',
  'JET_NODE_ENERGY_COST', 'ATTRACTOR_NODE_ENERGY_COST', 'REPULSOR_NODE_ENERGY_COST',
];

// Only enable the resident metabolic draft for rules tested against the
// serial turn. New rules may require additional inputs or settlement.
export const supportsOwnerRules = rules => Number.isInteger(rules) && rules >= 204 && rules <= 222;

// Legacy poison, body-center dye responses and private experiments stay local.
export function eligibleBudget(body) {
  const grid = body.spatialGrid;
  return supportsOwnerRules(config.EVOLUTION_RULES) && !config.DYE_ECOLOGY_ENABLED &&
    config.RED_DYE_POISON_STRENGTH === 0 && !!body.surfaceGenes &&
    body._updateEnergyBudget === SoftBody.prototype._updateEnergyBudget &&
    !grid?.quoteMaintenance && !grid?.expressRecycling && !grid?.observeRecycling &&
    !grid?.nutrientExchange?.observer && !grid?.expressRenewal && !grid?.renewalTrial &&
    grid?.fullFangBillAt !== body && !grid?.weaponAudit && !grid?.observeStripLight && !grid?.observeNectar;
}

// Recurrent controllers stay on the host. The worker uses the expressed
// traits for metabolism and, on eligible turns, the inherited controller.
export function seedBudget(body) {
  const gene = body.modulation?.gene, brain = body.brain?.brainNode;
  return {
    id: body.id, surfaceGenes: body.surfaceGenes, chemistry: body.chemistry,
    dyeReceptors: body.dyeReceptors, motionGene: body.motionGene,
    modulation: gene && { gene: { enabled: gene.enabled, reliance: gene.reliance } },
    brain: brain && { brainNode: { neuronData: { localMemory: !!brain.neuronData?.localMemory } } },
  };
}

// Balances are updated in place. Keep the cumulative counters so the worker
// accrues small charges in the same order as the main thread. Negative one
// means a lazily allocated cost counter has never been used.
const MAX = 21, TICK = 22, ACTIVE = 23, WORK = 24, LOST = 25, RATES = 26, CHANGED = 27, HEADER = 28;
const CLAIM = 2;
export function budgetSize(body) {
  return HEADER + CLAIM * body.massPoints.length;
}

// A synchronous turn never calls back into the solver while assembling
// these scalars. Keep the staging row private to this JS context. The
// shared row holds the last publication even if we switch worker lanes.
const balances = new Float64Array(MAX);
function writeBalances(b, data, at, carry) {
  const d = balances;
  d[0] = b.creatureEnergy;
  d[1] = b.tunedDepth;
  d[2] = b.energyCostFromBaseNodes;
  d[3] = b.energyCostFromEmitterNodes;
  d[4] = b.energyCostFromEaterNodes;
  d[5] = b.energyCostFromPredatorNodes;
  d[6] = b.energyCostFromNeuronNodes;
  d[7] = b.energyCostFromSwimmerNodes;
  d[8] = b.energyCostFromPhotosyntheticNodes;
  d[9] = b.energyCostFromGrabbingNodes;
  d[10] = b.energyCostFromEyeNodes;
  d[11] = b.energyCostFromJetNodes;
  d[12] = b.energyCostFromAttractorNodes;
  d[13] = b.energyCostFromRepulsorNodes;
  d[14] = b.energyCostFromActuationUpkeep;
  d[15] = b.energyCostFromActuationEvents;
  d[16] = b.energyGainedFromPhotosynthesis;
  d[17] = b.energyGainedFromPhotosynthesisThisTick ?? 0;
  d[18] = b.energyCostFromRenewal ?? -1;
  d[19] = b.energyCostFromFootNodes ?? -1;
  d[20] = b.energyCostFromMuscleTension ?? -1;
  let sum = 0, changed = 0;
  for (let i = 0; i < MAX; ++i) {
    const amount = d[i];
    sum += amount;
    if (Object.is(amount, data[at+i])) continue;
    data[at+i] = amount;
    changed |= 1 << i;
  }
  // A new or rejected draft can contain counters from another turn.
  // Rehydrate it completely even if the shared row happens to agree.
  data[at+CHANGED] = carry ? changed : -1;
  return Number.isFinite(sum) && b.creatureEnergy > 0;
}

function readBalances(b, d, h, restoring) {
  const changed = d[h+CHANGED];
  // Shell maintenance and flexion can spend energy after publication.
  // Refresh the core balances even on an unchanged opening.
  b.creatureEnergy = d[h];
  b.tunedDepth = d[h+1];
  b.energyCostFromBaseNodes = d[h+2];
  if (changed & (1 << 3)) b.energyCostFromEmitterNodes = d[h+3];
  if (changed & (1 << 4)) b.energyCostFromEaterNodes = d[h+4];
  if (changed & (1 << 5)) b.energyCostFromPredatorNodes = d[h+5];
  if (changed & (1 << 6)) b.energyCostFromNeuronNodes = d[h+6];
  if (changed & (1 << 7)) b.energyCostFromSwimmerNodes = d[h+7];
  if (changed & (1 << 8)) b.energyCostFromPhotosyntheticNodes = d[h+8];
  if (changed & (1 << 9)) b.energyCostFromGrabbingNodes = d[h+9];
  if (changed & (1 << 10)) b.energyCostFromEyeNodes = d[h+10];
  if (changed & (1 << 11)) b.energyCostFromJetNodes = d[h+11];
  if (changed & (1 << 12)) b.energyCostFromAttractorNodes = d[h+12];
  if (changed & (1 << 13)) b.energyCostFromRepulsorNodes = d[h+13];
  if (changed & (1 << 14)) b.energyCostFromActuationUpkeep = d[h+14];
  if (changed & (1 << 15)) b.energyCostFromActuationEvents = d[h+15];
  if (changed & (1 << 16)) b.energyGainedFromPhotosynthesis = d[h+16];
  b.energyGainedFromPhotosynthesisThisTick = d[h+17];
  if ((changed & (1 << 18)) && (restoring || d[h+18] >= 0)) b.energyCostFromRenewal = d[h+18] < 0 ? undefined : d[h+18];
  if ((changed & (1 << 19)) && (restoring || d[h+19] >= 0)) b.energyCostFromFootNodes = d[h+19] < 0 ? undefined : d[h+19];
  if ((changed & (1 << 20)) && (restoring || d[h+20] >= 0)) b.energyCostFromMuscleTension = d[h+20] < 0 ? undefined : d[h+20];
}

export function packBudget(body, data, at, carry = false) {
  if (at < 0 || at + budgetSize(body) > data.length) return false;
  data[at+MAX] = body.currentMaxEnergy;
  data[at+TICK] = body.spatialGrid?.surfaceTick ?? 0;
  data[at+ACTIVE] = body.spatialGrid?.nutrientExchange?.active ? 1 : 0;
  data[at+WORK] = body.energyCostFromMuscleWork ?? 0;
  if (!(body.currentMaxEnergy > 0) || !Number.isFinite(data[at+MAX] + data[at+TICK] + data[at+WORK]))
    return false;
  if (!carry) return writeBalances(body, data, at, false);
  // Only metabolic work changes the other lifetime counters. Shells,
  // clasps and barbs add to base costs, and a strike bills its fang.
  // The tissue protocol permits carry only after the same worker's
  // immediately preceding bill was applied to this exact live body.
  data[at] = body.creatureEnergy;
  data[at+1] = body.tunedDepth;
  data[at+2] = body.energyCostFromBaseNodes;
  data[at+5] = body.energyCostFromPredatorNodes;
  data[at+CHANGED] = 1 << 5;
  return body.creatureEnergy > 0 &&
    Number.isFinite(data[at] + data[at+1] + data[at+2] + data[at+5]);
}

// A valid quote already contains the opening stock, reuse and full-supply
// prediction. Only send its tile. For an individually repriced cell, negate
// tile+1 and supply the new fraction in the second half of the claim area.
// Never edit the quote: a late worker may race a local fallback reading it.
class Claims {
  startBody() { return this; }
  request(body, receipt, point, index, dt, reused, trait, price, charged, raw, opening, work, nextStock) {
    const i = this.count++;
    if (point !== body.massPoints[i] || !Number.isInteger(index) || index < 0 ||
        index >= body.nutrientField.length || !(reused >= 0 && reused <= 1)) {
      this.invalid = true;
      return;
    }
    const j = this.start + i;
    if (nextStock === undefined) {
      this.data[j] = -1 - index;
      this.data[j + body.massPoints.length] = reused;
    } else this.data[j] = index;
  }
}

const neutral = { response: 0, overexposure: 0, emitterInhibitionScale: 1 };
function neutralDye() { return neutral; }
function recordLoss(body, lost) { this.nutrientExchange.lost = lost; }

export function initBudget(body, seed) {
  Object.assign(body, seed);
  const grid = body.spatialGrid = Object.create(body.spatialGrid ?? null);
  grid.nutrientExchange = new Claims();
  grid.observeLightLoss = recordLoss;
  body._getDyeEcologyStateAtBodyCenter = neutralDye;
}

export function runBudget(body, data, at, water, cells, dt, steering) {
  if (!(dt > 0) || !water.nutrientField || !water.depthField || !water.lightField ||
      at < 0 || at + budgetSize(body) > data.length) return false;
  const grid = body.spatialGrid, claims = grid.nutrientExchange;
  claims.data = data;
  claims.active = data[at+ACTIVE] === 1;
  claims.start = at + HEADER;
  claims.count = claims.lost = 0;
  claims.invalid = false;
  grid.surfaceTick = data[at+TICK];
  body.nutrientField = water.nutrientField;
  body.lightField = water.lightField;
  body.currentMaxEnergy = data[at+MAX];
  body.energyCostFromMuscleWork = data[at+WORK];
  readBalances(body, data, at, true);
  if (steering && !runSteering(body,steering,data,water,cells,dt)) {
    claims.data = body.lightField = body.nutrientField = null;
    return false;
  }
  body._updateEnergyBudget(dt, water, body.nutrientField, body.lightField, cells);
  data[at+RATES] = cells?.rateStart ?? 0;
  // Retired bodies can outlive an arena expansion in the plan cache.
  // Drop the job views so they cannot pin the previous shared buffer.
  claims.data = body.lightField = body.nutrientField = null;
  data[at+LOST] = claims.lost;
  return !body.isUnstable && !claims.invalid && Number.isFinite(claims.lost) &&
    (!claims.active || claims.count === body.massPoints.length) && writeBalances(body, data, at, true);
}

export function commitBudget(body, data, at, dt, owner) {
  const grid = body.spatialGrid;
  const pool = data[at+ACTIVE] && grid.nutrientExchange;
  const receipt = pool && pool.startBody(body);
  readBalances(body, data, at, false);
  if (pool) {
    const first = at + HEADER, rates = data[at+RATES];
    if (pool.lane && owner) pool.lane.add(body.id,receipt,owner.sites,first,owner.sites.length,
      rates,owner.stock,body.surfaceGenes.recycling);
    else if (pool.requestOwner) pool.requestOwner(body, receipt, data, first, rates, dt);
    else {
      const n = body.massPoints.length;
      for (let i = 0, row = rates; i < n; ++i, row += RATE_STRIDE) {
        const tile = data[first+i];
        pool.request(body, receipt, body.massPoints[i], tile < 0 ? -1 - tile : tile, dt,
          tile < 0 ? data[first+n+i] : data[row+REUSED], body.surfaceGenes.recycling);
      }
    }
  }
  if (data[at+LOST] > 0) grid?.observeLightLoss?.(body, data[at+LOST]);
}
