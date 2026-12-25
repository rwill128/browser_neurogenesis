import { JAW_RULES, JAW_FIELDS, validJawGenes } from '../classes/jawGenes.mjs';
// Only a real fracture supplies a repair site. Neither an unexpressed gene
// nor an organ lost to age gets a free route back into the living mesh.
import { MassPoint, assignOrigin } from '../classes/MassPoint.js';
import { forgetRegeneration } from '../classes/bodySlots.mjs';
import { Spring } from '../classes/Spring.js';
import { NodeType } from '../classes/constants.js';
import { WEAPON_FIELDS } from '../classes/thornVenom.mjs';
import { CLASP_FIELDS, validClaspGenes } from '../classes/claspGenes.mjs';
import { RESPONSE_FIELDS, validResponse } from '../classes/membraneResponse.mjs';
import { AFFINITY_RULES, validAffinity } from '../classes/dyeAffinity.mjs';
import { LOCAL_COAT_RULES, validCoatTarget } from '../classes/surfaceGenes.mjs';
import { validFangBias, validWeaponGenes } from '../classes/weaponGenes.mjs';
import { FANG_BIAS_RULES } from '../classes/fangControl.mjs';
import { MOTOR_GAIN_RULES, MOTOR_GAIN_FIELDS, validMotorGains } from '../classes/motorGains.mjs';
import { KIN_RULES } from '../classes/kinGene.mjs';
import { tissueEnergy } from '../classes/tissue.mjs';
import { invest } from '../classes/investment.mjs';
import { availableLocal, spendLocal } from './localEnergy.mjs';
import { computeGrowthSizeCostMultiplier } from './growthControls.mjs';
import { bodyCellLimit } from './bodyCapacity.mjs';
import { FOOT_RULES } from './land.mjs';
import { LINK_RULES, copyLinkGenes, linkCost } from './linkGenes.mjs';
import { startRegeneration } from './maturation.mjs';
import { blockedSpan } from './closingSpan.mjs';
import { FRACTURE_RULES } from './fracture.mjs';
import { validPointProof } from './materialIdentity.mjs';
import { mulberry32 } from './random.mjs';
import { withRandomSource } from './randomScope.mjs';

// These are static values, never a copy of the removed cell. In particular
// no reserve, poison, shell, grip, motor command, age or learned weight
// survives a cut here. Blueprint cells need only their inherited address.
// A postnatal organ has no blueprint row, so retain its developmental recipe.
const originalTraits = [...WEAPON_FIELDS, ...CLASP_FIELDS, ...RESPONSE_FIELDS, 'renewalBias', 'touchBias'];
const coatTraits = [...originalTraits, 'coatTarget'];
const affinityTraits = [...coatTraits, 'dyeAffinity'];
const fangBiasTraits = [...affinityTraits, 'fangBias'];
const motorTraits = [...fangBiasTraits, ...MOTOR_GAIN_FIELDS];
const kinTraits = [...motorTraits, 'spareKin'];
const jawTraits = [...kinTraits, ...JAW_FIELDS];
function traitsFor(rules, point) {
  if (rules === undefined ? point?.fangReach !== undefined : rules >= JAW_RULES) return jawTraits;
  if (rules === undefined ? point?.spareKin !== undefined : rules >= KIN_RULES) return kinTraits;
  if (rules === undefined ? point?.foodGain !== undefined : rules >= MOTOR_GAIN_RULES) return motorTraits;
  if (rules === undefined ? point?.fangBias !== undefined : rules >= FANG_BIAS_RULES) return fangBiasTraits;
  if (rules === undefined) return point?.dyeAffinity !== undefined ? affinityTraits :
    point?.coatTarget !== undefined ? coatTraits : originalTraits;
  return rules >= AFFINITY_RULES ? affinityTraits : rules >= LOCAL_COAT_RULES ? coatTraits : originalTraits;
}
const template = (body, id) => body.blueprintPoints.find(p => p.policyLocus === id);
const profile = body => body._resolveGrowthProfileForAge(body.growthGenome, body.absoluteAgeTicks);
const other = (s, p) => s.p1 === p ? s.p2 : s.p2 === p ? s.p1 : null;
const angle = (a, b) => Math.atan2(b.pos.y - a.pos.y, b.pos.x - a.pos.x);
const direction = (a,b) => Math.atan2(b.relY - a.relY,b.relX - a.relX);
const jobLimit = rules => 3 * bodyCellLimit(rules);

function recipe(body, point) {
  const active = body.maturation?.active;
  const growing = active?.point === point;
  return {
    mass: growing ? active.grownMass : point.mass,
    radius: growing ? active.grownRadius : point.radius,
    nodeType: point.nodeType, movementType: point.movementType, dyeColor: point.dyeColor.slice(),
    canBeGrabber: point.canBeGrabber, activationIntervalGene: point.activationIntervalGene,
    predatorRadiusGene: point.predatorRadiusGene, eyeTargetType: point.eyeTargetType,
    hidden: point.neuronData?.hiddenLayerSize, branchDepth: point.branchDepth,
    traits: traitsFor(undefined,point).map(k => point[k]),
    materialProof: point.materialProof,
  };
}

function bud(body, a, b, axis) {
  const from = template(body,a.policyOrigin), to = template(body,b.policyOrigin);
  const ref = axis && template(body,axis.policyOrigin);
  // Restore a limb's unloaded opening relative to a living spoke. For
  // postnatal tissue there may be no blueprint coordinates. Keep its
  // orientation at separation, never the stretched length of the wound.
  const turn = from && to && ref
    ? direction(from,to) - direction(from,ref)
    : angle(a,b) - (axis ? angle(a,axis) : 0);
  return { axis:axis?.policyOrigin, turn, jet:b.maxEffectiveJetVelocity,
    recipe:to ? undefined : recipe(body,b) };
}

// Called after compaction with the previous rod list. Traverse from the
// survivor outwards. Each new site requires a live parent, and each extra
// chord requires both endpoints to have grown back. Repeated cuts cannot
// retain unbounded tissue histories or entire dead controller graphs.
export function rememberCut(body, spring, removed, springs, config) {
  if (!(config.EVOLUTION_RULES >= FRACTURE_RULES && config.GROWTH_ENABLED)) return;
  const reached = new Set(body.massPoints), jobs = [], supports = body.springs.slice();
  const lost = springs.filter(s => s === spring || removed.has(s.p1) || removed.has(s.p2));
  // A single severed edge is the only path from the retained component.
  for (const a of reached) {
    for (const s of lost) {
      const b = other(s,a);
      if (!b || supports.includes(s)) continue;
      const fresh = !reached.has(b);
      const axis = fresh && supports.find(link => other(link,a));
      const rod = body.maturation?.active?.rods.find(r => r.s === s);
      jobs.push({
        ...(config.EVOLUTION_RULES >= LINK_RULES ? copyLinkGenes({}, s) : {}),
        a:a.policyOrigin, b:b.policyOrigin, length:rod?.end ?? s.matureLength ?? s.restLength,
        rigid:s.isRigid, stiffness:s.stiffness, damping:s.dampingFactor,
        interval:s.activationIntervalGene, contractility:s.contractility,
        bud:fresh ? bud(body,a,b,axis ? other(axis,a) : undefined) : undefined,
      });
      supports.push(s);
      reached.add(b);
    }
  }
  if (!jobs.length) return;
  const ready = body.absoluteAgeTicks + profile(body).growthCooldownTicks;
  // A later injury has first claim on the new supports needed by an old one.
  // Restart the construction interval so a due purchase cannot instantly
  // undo this fresh wound. Recut sites replace their old instructions.
  const prior = body.regeneration?.jobs;
  if (prior) for (const job of prior) {
    if (job.bud && jobs.some(j => j.bud && j.b === job.b)) continue;
    if (!job.bud && jobs.some(j => j.a === job.a && j.b === job.b || j.b === job.a && j.a === job.b)) continue;
    jobs.push(job);
  }
  body.regeneration = { ready, jobs:jobs.slice(0,jobLimit(config.EVOLUTION_RULES)) };
}

function newRod(a,b,job) {
  const s = new Spring(a,b,job.stiffness,job.damping,job.length,job.rigid);
  if (job.girth !== undefined) copyLinkGenes(s, job);
  s.activationIntervalGene = job.interval;
  s.actuationCooldownByChannel = { edge:0 };
  if (!s.isRigid && job.contractility > 0) s.contractility = job.contractility;
  return s;
}

function sprout(body, a, axis, job, price, config, reefs) {
  const { bud } = job;
  const plan = bud.recipe ?? template(body,job.b);
  // The new lifespan draw belongs to this attempt. A site that fails
  // clearance must not reroll the ordinary growth program later this tick.
  const ageDraw = mulberry32(0x52454745 ^ Math.imul(body.id+1,1664525) ^ body.absoluteAgeTicks);
  // A postnatal recipe already recorded a live radius. Only inherited
  // sites still use blueprint units. Cut rods always store physical lengths.
  const radius = bud.recipe ? plan.radius : plan.radius * (config.BODY_LENGTH_SCALE ?? 1);
  const p = withRandomSource(ageDraw,()=>new MassPoint(a.pos.x,a.pos.y,plan.mass,radius));
  p.nodeType = plan.nodeType;
  p.movementType = plan.movementType;
  p.dyeColor = plan.dyeColor.slice();
  p.canBeGrabber = plan.canBeGrabber;
  p.eyeTargetType = plan.eyeTargetType ?? 0;
  p.activationIntervalGene = plan.activationIntervalGene;
  p.predatorRadiusGene = plan.predatorRadiusGene;
  p.branchDepth = plan.branchDepth;
  p.maxEffectiveJetVelocity = bud.jet;
  const traits = traitsFor(config.EVOLUTION_RULES,plan);
  for (const [i,k] of traits.entries()) p[k] = bud.recipe ? plan.traits[i] : plan[k];
  p.actuationCooldownByChannel = {node:0,grabber:0,default_pattern:0};
  p.swimmerActuation = {magnitude:0,angle:0};
  if (p.nodeType === NodeType.NEURON) p.neuronData = {
    isBrain:false, hiddenLayerSize:plan.hidden ?? plan.neuronDataBlueprint?.hiddenLayerSize,
    sensorPointIndex:-1, effectorPointIndex:-1,
  };
  assignOrigin(p,job.b);
  p.materialProof = plan.materialProof;
  p.localReserve = 0;
  const material = bud.recipe ? undefined : template(body,job.a)?.bending;
  return startRegeneration(body,newRod(a,p,job),axis,bud.turn,material,price,config,reefs);
}

function purchase(body,a,b,axis,job,config,reefs) {
  const size = computeGrowthSizeCostMultiplier({
    currentPoints:body.massPoints.length + (job.bud ? 1 : 0),
    maxPoints:config.GROWTH_SIZE_COST_REFERENCE ?? config.GROWTH_MAX_POINTS_PER_CREATURE,
    exponent:config.GROWTH_SIZE_COST_EXPONENT, maxMultiplier:config.GROWTH_SIZE_COST_MAX_MULTIPLIER,
  });
  const price = config.GROWTH_ENERGY_COST_SCALAR * size * (
    (job.bud ? config.GROWTH_COST_PER_NODE : 0) +
    config.GROWTH_COST_PER_EDGE + job.length * config.GROWTH_COST_PER_EDGE_LENGTH) +
    (config.EVOLUTION_RULES >= LINK_RULES ? linkCost(job, job.length) : 0);
  const share = job.bud ? price : price/2;
  if (!(price > 0 && body.creatureEnergy > price && availableLocal(body,a) >= share &&
      (job.bud || availableLocal(body,b) >= share))) return false;
  const before = body.massPoints.length;
  if (job.bud) {
    if (before >= config.GROWTH_MAX_POINTS_PER_CREATURE ||
        !sprout(body,a,axis,job,price,config,reefs)) return false;
  } else {
    // Do not pull two distant cells together or inject a large impulse
    // by closing a strut across a deformed frame.
    const d = Math.hypot(a.pos.x-b.pos.x,a.pos.y-b.pos.y);
    const space = body.spatialGrid?.growthSpace;
    if (!(d > a.radius + b.radius && Math.abs(d-job.length) <= job.length*.08) ||
        !space?.clearLiveLinks || !space.clearNewLinks || blockedSpan(body,a,b,space,reefs)) return false;
    body.springs.push(newRod(a,b,job));
    a.tissueEnergy = tissueEnergy(a) + price/4;
    b.tissueEnergy = tissueEnergy(b) + price/4;
    spendLocal(body,b,share);
  }
  spendLocal(body,a,share);
  body.creatureEnergy -= price;
  body.totalGrowthEnergySpent += price;
  invest(body,price);
  body.growthEventsCompleted++;
  body._registerGrowth(before);
  body.spatialGrid?.observeRegeneration?.(body,body.springs.at(-1),!!job.bud,price);
  return true;
}

export function tryRegeneration(body,config,reefs) {
  const repair = body.regeneration;
  if (!(repair && config.EVOLUTION_RULES >= FRACTURE_RULES && config.GROWTH_ENABLED) ||
      body.isUnstable || body.maturation || body.growthCooldownRemaining > 0 ||
      body.absoluteAgeTicks < repair.ready) return false;
  const stage = profile(body);
  repair.ready = body.absoluteAgeTicks + stage.growthCooldownTicks;
  const cells = new Map(body.massPoints.map(p => [p.policyOrigin,p]));
  const pending = new Set(repair.jobs.filter(j=>j.bud).map(j=>j.b));
  let bought = false;
  repair.jobs = repair.jobs.filter(job => {
    const a = cells.get(job.a), b = cells.get(job.b), axis = cells.get(job.bud?.axis);
    if (job.bud ? b : a && b && body.springs.some(s => other(s,a) === b)) return false;
    // A missing site from ordinary aging cannot regenerate. Keep a dependent
    // job only if a prior purchase could still supply that site.
    if (!a && !pending.has(job.a) || !job.bud && !b && !pending.has(job.b) ||
        job.bud?.axis && !axis && !pending.has(job.bud.axis)) {
      pending.delete(job.b);
      return false;
    }
    if (bought || !a || (!job.bud && !b) || (job.bud?.axis && !axis) ||
        body.creatureEnergy < body.currentMaxEnergy * stage.minEnergyRatioToGrow) return true;
    if (!purchase(body,a,b,axis,job,config,reefs)) return true;
    body.growthCooldownRemaining = stage.growthCooldownTicks;
    bought = true;
    return false;
  });
  if (!repair.jobs.length) forgetRegeneration(body, config.EVOLUTION_RULES);
  return bought;
}

const positive = n => Number.isFinite(n) && n > 0;
const site = s => typeof s === 'string' && s.length <= 216 && /^(locus|grown|dev)\//.test(s);
function validRecipe(body,job,postnatalOrigin,traits,rules) {
  const plan = job.bud.recipe;
  if (!plan) return plan === undefined && !!template(body,job.b);
  if (template(body,job.b) || !Array.isArray(plan.traits) || plan.traits.length !== traits.length) return false;
  const genes = Object.fromEntries(traits.map((k,i) => [k,plan.traits[i]]));
  const point = {policyOrigin:job.b,materialProof:plan.materialProof};
  return (postnatalOrigin ? postnatalOrigin(body,point) :
    /^(dev|grown)\//.test(job.b) && validPointProof(point)) &&
    validWeaponGenes(genes) && validClaspGenes(genes) && validResponse(genes) &&
    Number.isFinite(genes.renewalBias) && Math.abs(genes.renewalBias) <= 1 &&
    Number.isFinite(genes.touchBias) && Math.abs(genes.touchBias) <= 1 &&
    (traits === originalTraits || validCoatTarget(genes.coatTarget)) &&
    (traits.length < affinityTraits.length || validAffinity(genes.dyeAffinity)) &&
    (traits.length < fangBiasTraits.length || validFangBias(genes.fangBias)) &&
    (traits.length < motorTraits.length || validMotorGains(genes)) &&
    (traits.length < kinTraits.length || typeof genes.spareKin === 'boolean') &&
    (traits !== jawTraits || validJawGenes(genes)) &&
    positive(plan.radius) && plan.radius <= 12 && positive(plan.mass) && plan.mass <= 2.5 &&
    Number.isInteger(plan.nodeType) && plan.nodeType >= 0 &&
    plan.nodeType <= (rules < FOOT_RULES ? NodeType.REPULSOR : NodeType.FOOT) &&
    [0,1,2].includes(plan.movementType) && typeof plan.canBeGrabber === 'boolean' &&
    [0,1].includes(plan.eyeTargetType) && positive(plan.activationIntervalGene) &&
    positive(plan.predatorRadiusGene) && Array.isArray(plan.dyeColor) && plan.dyeColor.length === 3 &&
    plan.dyeColor.every(v => Number.isFinite(v) && v >= 0 && v <= 255) &&
    (plan.nodeType !== NodeType.NEURON || (Number.isInteger(plan.hidden) && plan.hidden >= 1 && plan.hidden <= 512)) &&
    (plan.branchDepth === undefined || Number.isSafeInteger(plan.branchDepth) && plan.branchDepth >= 0);
}

export function validRegeneration(body,rules,postnatalOrigin) {
  const r = body.regeneration;
  if (r === undefined) return true;
  if (rules < FRACTURE_RULES || !(body.id >= 0 && Number.isSafeInteger(r?.ready) && r.ready >= 0 &&
      Array.isArray(r.jobs) && r.jobs.length > 0 && r.jobs.length <= jobLimit(rules))) return false;
  // A standalone specimen has no world header. Its plan and all repair
  // jobs must still agree on which generation of traits they carry.
  const traits = traitsFor(rules,body.blueprintPoints[0]);
  const buds = new Set();
  for (const j of r.jobs) {
    if (!site(j?.a) || !site(j.b) || j.a === j.b ||
        !(positive(j.length) && j.length <= 256 && positive(j.stiffness) && j.stiffness <= 100000 &&
          positive(j.damping) && j.damping <= 1000 && positive(j.interval) && typeof j.rigid === 'boolean') ||
        !(j.contractility === undefined || Number.isFinite(j.contractility) && j.contractility >= 0 && j.contractility <= .3))
      return false;
    if (j.bud === undefined) continue;
    if (!j.bud || buds.has(j.b) || body.massPoints.some(p => p.policyOrigin === j.b) ||
        !(j.bud.axis === undefined || site(j.bud.axis) && j.bud.axis !== j.a && j.bud.axis !== j.b) ||
        !(Number.isFinite(j.bud.turn) &&
        Math.abs(j.bud.turn) <= 2*Math.PI && Number.isFinite(j.bud.jet) && j.bud.jet >= 0) ||
        !validRecipe(body,j,postnatalOrigin,traits,rules)) return false;
    buds.add(j.b);
  }
  return true;
}
