// The finished bud proposes a real link
// but pays only after collisions, newborn admission and reef correction.
// Never store a pending proposal on the body or in a checkpoint.
import { LINK_RULES, copyLinkGenes, linkCost } from './linkGenes.mjs';
import { closingSpan } from './closingSpan.mjs';
import { buildReproductionIndex } from './reproductionIndex.mjs';
import { computeGrowthSizeCostMultiplier } from './growthControls.mjs';
import { Spring } from '../classes/Spring.js';
import { tissueEnergy } from '../classes/tissue.mjs';
import { invest } from '../classes/investment.mjs';
import { settleLocal } from './localEnergy.mjs';
import { CLOSING_REACH_RULES, closingSiteForTip } from './closingReach.mjs';
import { organismDraws } from './organismDraws.mjs';
import { withRandomSource } from './randomScope.mjs';
import { awaitSupportStrain, settleSupportStrain } from '../classes/pruneDeferred.mjs';

// A proposal only lasts until contact resolution on this tick. Keep it
// out of snapshots, hereditary data and the next update's broad phase.
const pending = new WeakMap();
export function offerSupport(body, active, config, reefs) {
  if (!(config.EVOLUTION_RULES >= CLOSING_REACH_RULES) || active.rods.length !== 1) return;
  const site = closingSiteForTip(body, active.point);
  const reach = site?.closingReach;
  if (!(reach >= config.GROWTH_DISTANCE_MIN && reach <= config.GROWTH_DISTANCE_MAX)) return;
  const span = closingSpan(body,active,reach,config,reefs);
  if (!span) return;
  const grid = body.spatialGrid;
  let queue = pending.get(grid);
  if (!queue) pending.set(grid,queue=[]);
  queue.push({body,active,reach,span,site:site.id});
  if (!body.motionGene) awaitSupportStrain(body,span);
}

export function finishGrowthSupports(w, onBuilt) {
  if (!(w.rules >= CLOSING_REACH_RULES)) return;
  const queue = pending.get(w.state.spatialGrid);
  if (!queue?.length) return;
  // Private replays can withhold just one otherwise available purchase.
  // Ordinary worlds never install a treatment.
  const trial = w.state.spatialGrid.supportTreatment;
  if (trial && (w.rules!==161 || w.controller!=='adaptive' || typeof trial!=='function'))
    throw Error('Support controls require an adaptive R161 replay');
  settle(w,queue,trial??'support',({body,site},status,span,price,edge)=>{
    if (!body.motionGene) settleSupportStrain(body,!!edge);
    if (status !== 'ready') return;
    if (!edge) {
      // The chart must follow the actual reserves in both controls.
      onBuilt?.(body,edge,price);
      return;
    }
    edge.closingSite = site;
    // Neural inputs include strain on each spring. Resizing them must
    // not spend the next organism's random draws or add a motor.
    if (!body.motionGene) {
      const source = organismDraws(w.seed ^ 0x54495053).update(body.id,w.tick);
      withRandomSource(source,()=>body.initializeBrain());
    }
    onBuilt?.(body,edge,price);
  });
}

export function linkPrice(body, length, config) {
  const size = computeGrowthSizeCostMultiplier({
    currentPoints: body.massPoints.length,
    maxPoints: config.GROWTH_SIZE_COST_REFERENCE ?? config.GROWTH_MAX_POINTS_PER_CREATURE,
    exponent: config.GROWTH_SIZE_COST_EXPONENT,
    maxMultiplier: config.GROWTH_SIZE_COST_MAX_MULTIPLIER,
  });
  const price = config.GROWTH_ENERGY_COST_SCALAR * size *
    (config.GROWTH_COST_PER_EDGE + length * config.GROWTH_COST_PER_EDGE_LENGTH);
  if (!(price > 0 && Number.isFinite(price))) throw Error('Invalid growth price');
  return price;
}

// No new actuator, no draw from the organism's stream. Store material on
// both endpoints like a bud, preserving the tissue they already contain.
function build(body, span, price, config, mode) {
  if (mode === 'original') return null;
  const {p1, p2, stem, spoke, length} = span;
  const stiffness = Math.min(config.NEW_EDGE_STIFFNESS_MAX,
    Math.max(config.NEW_EDGE_STIFFNESS_MIN,(stem.stiffness+spoke.stiffness)/2));
  const interval = Math.round((stem.activationIntervalGene+spoke.activationIntervalGene)/2);
  const damping = (stem.dampingFactor+spoke.dampingFactor)/2;
  if (![stiffness,damping,interval].every(v=>Number.isFinite(v) && v>0))
    throw Error('Unavailable spring material');
  body.creatureEnergy -= price;
  body.totalGrowthEnergySpent += price;
  invest(body,price);
  p1.tissueEnergy = tissueEnergy(p1) + 0.25*price;
  p2.tissueEnergy = tissueEnergy(p2) + 0.25*price;
  settleLocal(body);
  if (mode === 'cost') return null;
  const edge = new Spring(p1,p2,stiffness,damping,length,false);
  if (config.EVOLUTION_RULES >= LINK_RULES) copyLinkGenes(edge,stem);
  edge.activationIntervalGene = interval;
  edge.actuationCooldownByChannel = {edge:0};
  body.springs.push(edge);
  return edge;
}

// Tests of the mechanical effect use adaptive/genetic rhythms only. A
// neural-only animal would also need to remap its strain input layout.
export function finishSupport(w, queue, mode, notify) {
  if (!['original','cost','support'].includes(mode) || !['adaptive','genetic'].includes(w.controller) ||
      !(w.rules>=158 && w.rules<=160)) throw Error('Only private R158–160 rhythm trials are supported');
  settle(w,queue,mode,notify);
}

function settle(w, queue, mode, notify) {
  if (!queue.length) return;
  const proposals=queue.splice(0);
  // A physical bud can finish once. In an invalid experiment a repeated
  // offer would charge the cost control twice while the spring arm could
  // reject it as already attached. Refuse the batch before any payment.
  if (new Set(proposals.map(p=>p.active.point)).size!==proposals.length)
    throw Error('Duplicate tip proposal');
  const config = w.fluid.config;
  // A second broad phase is needed only on ticks with a proposal. The
  // previous grid predates contact resolution. All newborns are now live.
  const index = buildReproductionIndex(w.population,w.population,config);
  const space = {
    clearNewLinks:()=>true,
    clearLiveLinks:(parent,anchors,x,y,r)=>index.isBudClear(parent,anchors,x,y,r),
  };
  for (const proposal of proposals) {
    const {body,active,span,reach} = proposal;
    if (w.living.get(body.id)!==body || body.isUnstable) {
      notify(proposal,'gone');
      continue;
    }
    const report = {};
    const final = closingSpan(body,active,reach,config,w.reefs,report,space);
    if (!final || final.p1!==span.p1 || final.p2!==span.p2) {
      notify(proposal,final?'changed':report.code);
      continue;
    }
    const price = linkPrice(body,final.length,config) +
      (config.EVOLUTION_RULES >= LINK_RULES ? linkCost(final.stem,final.length) : 0);
    if (!(body.creatureEnergy>=price)) {
      notify(proposal,'unfunded');
      continue;
    }
    const treatment = typeof mode==='function' ? mode(proposal,final,price) : mode;
    if (treatment!=='support' && treatment!=='original' && treatment!=='cost')
      throw Error('Unknown growth treatment');
    const edge = build(body,final,price,config,treatment);
    // Adding a chord inside the old disk bounds does not change index
    // bounds. Subsequent queries test the real springs on the live body.
    notify(proposal,'ready',final,price,edge);
  }
}
