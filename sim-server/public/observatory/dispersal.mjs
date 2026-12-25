import { JAW_RULES, mutateJaws } from '../full-sim/js/classes/jawGenes.mjs';
import { RESPONSE_RULES, mutateResponse } from '../full-sim/js/classes/membraneResponse.mjs';
import { LATE_POLICY_RULES, retainLatePolicy } from '../full-sim/js/classes/policySnapshot.mjs';
import { OPENING_RULES, canOpen, openingQuote, gatherOpeningLight } from './seedOpening.mjs';
import { inDeepWater } from '../full-sim/js/engine/deepPassage.mjs';
import { TOUCH_RULES, mutateTouchBias } from '../full-sim/js/classes/touchResponse.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES, mutateRenewalBias } from '../full-sim/js/classes/renewal.mjs';
import { FRINGE_RULES } from '../full-sim/js/classes/mouthFringe.mjs';
import { FILTER_RULES } from '../full-sim/js/classes/filterGenes.mjs';
import { DEFENSE_RULES, FANG_GENES } from '../full-sim/js/classes/fangDefense.mjs';
import { FAMILY_RULES, crossFamilies } from '../full-sim/js/classes/temporal.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { POLARITY_RULES, TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { PROVISION_RULES, seedProvisions, inheritProvisions } from '../full-sim/js/classes/provisions.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { RECYCLING_RULES } from '../full-sim/js/classes/recycling.mjs';
import { MEMBRANE_RULES, seedMembrane, inheritMembrane } from '../full-sim/js/classes/membrane.mjs';
import { INVESTMENT_RULES, invest } from '../full-sim/js/classes/investment.mjs';
import { PERIODIC_RULES, binRuns, wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { groundAt } from '../full-sim/js/engine/land.mjs';
import { LIFE_RULES, pollenRateScale } from '../full-sim/js/engine/germline.mjs';
import { PRESSURE_RULES, ruptures, sinkReserve } from './seedPressure.mjs';
import { OCEAN_RULES, wetSeed } from './seaExposure.mjs';
import { SEED_DIET_RULES, seedDiet, inheritDiet } from './seedDiet.mjs';
import { AFFINITY_RULES, mutateAffinities } from '../full-sim/js/classes/dyeAffinity.mjs';
import { LOCAL_COAT_RULES, mutateCoatTargets, SURFACE_RULES, seedSurface, inheritSurface, inheritAllele } from '../full-sim/js/classes/surfaceGenes.mjs';
import { seedMeals } from './seedFeeding.mjs';
import { seedModulation, inheritModulation, transmitModulation } from '../full-sim/js/classes/modulation.mjs';
import { DYE_CHEMISTRY_RULES, neutralChemistry, seedChemistry, inheritChemistry } from '../full-sim/js/classes/dyeChemistry.mjs';
import { EYE_RESPONSE_RULES, BEARING_RULES, seedEyeResponses, inheritEyes, eyePlan, releaseEyes } from '../full-sim/js/classes/eyeResponses.mjs';
import { seedMotion, inheritMotion, THRUST_RULES, DEPTH_DRIVE_RULES, DEPTH_SENSE_RULES,
  FOOD_SENSE_RULES, PREY_SENSE_RULES, SPACING_RULES, HABITAT_RULES, APPETITE_RULES,
  PURSUIT_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { WEAPON_RULES, mutateFangBias, mutateWeapons } from '../full-sim/js/classes/weaponGenes.mjs';
import { FANG_BIAS_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { MOTOR_GAIN_RULES, mutateMotorGains } from '../full-sim/js/classes/motorGains.mjs';
import { KIN_RULES, mutateKin } from '../full-sim/js/classes/kinGene.mjs';
import { CLASP_RULES, mutateClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { SEED_RADIUS, SEED_TRAVEL_RULES, inheritTravel, floatingTime, responseTime, rootingTime, rootingLight, entrainSeed, moveSeed, beached } from './seedTravel.mjs';
import { JOURNEY_RULES, seedJourney } from './seedJourney.mjs';
import { copyProfile } from '../full-sim/js/classes/growthPairs.mjs';
import { crossCoupling } from '../full-sim/js/classes/propulsion.mjs';
import { inspectPollen, receiverClock, receiverEnergy, seedCharge, seedGrant } from './pollenReception.mjs';
import { donorState } from './donor-state.mjs';
import { donorForCross, restDonor } from './dormant-donor.mjs';
import { pollenDraws, tractDraws } from './pollenDraws.mjs';
import { LINK_RULES, linksCost, copyLinkTract } from '../full-sim/js/engine/linkGenes.mjs';
import { copyTract } from './tract.mjs';
import { recordSource, TRACTS } from './alleleSource.mjs';
import { compactRelease } from './drifting-policy.mjs';
import { seedState } from './seed-state.mjs';
import { restSeed } from './dormant-seed.mjs';
import { createBirthSpace } from '../full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../full-sim/js/engine/reproductionIndex.mjs';
import { buildTissue } from '../full-sim/js/classes/tissue.mjs';
import { snapshotPolicy, unpackPolicy } from './pollen-policy.mjs';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { withRandomSource } from '../full-sim/js/engine/randomScope.mjs';
import { applyReproductionResourceDebit } from '../full-sim/js/engine/reproductionControls.mjs';
import { incidentLight } from '../full-sim/js/classes/organSenses.mjs';

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const blend = (a, b, weight) => a + (b - a) * weight;
const hueDelta = (a, b) => ((b - a + 1.5) % 1) - 0.5;

// Affinity is circular. A pollen grain has one recognition threshold for its
// whole life, so lingering at one cell cannot brute-force an incompatible match.
export function compatibility(a, b) {
  const distance = hueDelta(a.affinity, b.affinity);
  const width = (a.tolerance + b.tolerance) / 2;
  return Math.max(0, 1 - (distance / width) ** 2);
}

// Pollen must survive the donor. Keep its inherited program but no live body,
// world references, learned weights or recursively expanding family tree.
function captureGamete(body, rules) {
  // The binary snapshot already detaches the blueprint. Preserve the
  // old structured clone's removal of the non-enumerable normalization
  // marker without copying thousands of scalar profile fields twice.
  const genome = body.exportBlueprint();
  if (body.motionGene) genome.motionGene = { ...body.motionGene };
  if (body.eyeResponses) genome.eyeGenes = eyePlan(body);
  if (body.dyeReceptors) genome.dyeGenes = eyePlan(body, body.dyeReceptors);
  if (body.chemistry) genome.chemistry = { ...body.chemistry };
  if (body.modulation) genome.modulationGene = body.modulation.gene;
  if (genome.growthGenome?.__growthGenomeSanitized)
    genome.growthGenome = copyProfile(genome.growthGenome);
  genome.shapeType = body.shapeType;
  const record = {
    id: body.id,
    lineageRootId: body.lineageRootId,
    // Each gamete is archived separately. Detach shared trait and ancestry
    // arrays once at capture so embryos of related parents have the same
    // reference graph with and without a save between release and fusion.
    descent: rules >= 5 ? structuredClone(body.observation?.descent) : body.observation?.descent,
    generation: body.generation,
    reproductionCooldownGene: body.reproductionCooldownGene,
    blueprintPoints: genome.blueprintPoints.map(({ nodeType }) => ({ nodeType })),
    observation: {
      ancestors: structuredClone(body.observation?.ancestors.slice(-3) ?? []),
      change: body.observation?.change ?? 'Founder',
    },
  };
  const source = { genome, record, genes: { ...body.dispersalGenes } };
  const held = restDonor(source);
  if (held === source) source.genome = structuredClone(genome);
  return held;
}

// Recombine connected structures as units. One parent contributes a complete
// spring graph and the other its developmental program. Quantitative traits
// blend before the ordinary SoftBody constructor mutates and validates them.
function cross(mother, father, rng, assortment) {
  const [frame, program] = rng() < 0.5 ? [mother, father] : [father, mother];
  const hybrid = {
    ...frame.genome,
    growthGenome: program.genome.growthGenome,
    id: mother.record.id,
    lineageRootId: mother.record.lineageRootId,
    generation: Math.max(mother.record.generation, father.record.generation),
  };
  for (const name of [
    'motorImpulseMagnitudeCap',
    'springDamping',
    'offspringSpawnRadius',
    'pointAddChance',
    'reproductionCooldownGene',
    'defaultActivationLevel',
    'jetMaxVelocityGene',
    'dyeResponseGain',
  ]) {
    hybrid[name] = blend(mother.genome[name], father.genome[name], 0.25 + rng() * 0.5);
  }
  if (mother.genome.waterCoupling !== undefined && father.genome.waterCoupling !== undefined)
    hybrid.waterCoupling = crossCoupling(mother.genome.waterCoupling, father.genome.waterCoupling, 0.25 + rng() * 0.5);
  if (!assortment) return { hybrid };
  const { blueprintPoints, loci } = copyTract(frame.genome, program.genome, assortment);
  hybrid.blueprintPoints = blueprintPoints;
  hybrid.blueprintSprings = copyLinkTract(frame.genome, program.genome, loci);
  return { hybrid, frame, program, loci };
}

// Ordinary founders retain their original independent streams. A later
// introduction creates its own streams, including after a checkpoint, so
// it never consumes the next inheritance or pollen draw.
function founderStreams(config, genetic, adaptive, pollenSeed) {
  const opening = config.EVOLUTION_RULES >= OPENING_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x524f4f54) : null;
  const persistent = config.EVOLUTION_RULES >= SEED_TRAVEL_RULES;
  const edible = config.EVOLUTION_RULES >= SEED_DIET_RULES;
  const dietFounders = edible ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x2a179504) : null;
  const surface = config.EVOLUTION_RULES >= SURFACE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x53524643) : null;
  const membrane = config.EVOLUTION_RULES >= MEMBRANE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x504f5245) : null;
  const packing = config.EVOLUTION_RULES >= PROVISION_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x5041434b) : null;
  const sensitivity = config.EVOLUTION_RULES >= RECEPTOR_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x52455449) : null;
  const directionality = config.EVOLUTION_RULES >= DIRECTIONAL_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x44495245) : null;
  const trace = config.EVOLUTION_RULES >= TRACE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x54524345) : null;
  const polarity = config.EVOLUTION_RULES >= POLARITY_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x504f4c52) : null;
  const memory = config.EVOLUTION_RULES >= CHANGE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x4d454d52) : null;
  const fringe = config.EVOLUTION_RULES >= FRINGE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x46524e47) : null;
  const mucus = config.EVOLUTION_RULES >= FILTER_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x4d554355) : null;
  const defenses = config.EVOLUTION_RULES >= DEFENSE_RULES ? {
    retraction: mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x52455452),
    toxin: mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x544f584e),
    resistance: mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x5253544e),
  } : null;
  const renewal = config.EVOLUTION_RULES >= RENEWAL_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x52454e57) : null;
  const recycling = config.EVOLUTION_RULES >= RECYCLING_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x52454359) : null;
  const modulation = adaptive ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x41445054) : null;
  const motion = genetic || adaptive ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x4d4f544e) : null;
  const steering = motion && config.EVOLUTION_RULES >= THRUST_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x53545247) : null;
  const depthDrive = motion && config.EVOLUTION_RULES >= DEPTH_DRIVE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x44524956) : null;
  const depthSense = adaptive && depthDrive
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x4453454e) : null;
  const depthResponses = motion && config.EVOLUTION_RULES >= DEPTH_SENSE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x47524144) : null;
  const foodResponses = motion && config.EVOLUTION_RULES >= FOOD_SENSE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x4653454e) : null;
  const preyResponses = motion && config.EVOLUTION_RULES >= PREY_SENSE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x5053454e) : null;
  const spacingResponses = motion && config.EVOLUTION_RULES >= SPACING_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x53504143) : null;
  const habitatResponses = motion && config.EVOLUTION_RULES >= HABITAT_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x48414249) : null;
  const appetiteResponses = motion && config.EVOLUTION_RULES >= APPETITE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x41505045) : null;
  const pursuitResponses = motion && config.EVOLUTION_RULES >= PURSUIT_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x50555253) : null;
  const chemistry = config.EVOLUTION_RULES >= DYE_CHEMISTRY_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x52534953) : null;
  const receptors = chemistry && motion ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x4348454d) : null;
  const eyes = motion && config.EVOLUTION_RULES >= EYE_RESPONSE_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x45594553) : null;
  const bearing = eyes && config.EVOLUTION_RULES >= BEARING_RULES
    ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x42454152) : null;
  const founders = persistent ? mulberry32((pollenSeed ?? config.EXPLORATION_SEED) ^ 0x5ab817e9) : null;
  return {
    opening, persistent, edible, dietFounders, surface, membrane, packing,
    sensitivity, directionality, trace, polarity, memory, fringe, mucus,
    defenses, renewal, recycling, modulation, motion, steering, depthDrive,
    depthSense, depthResponses, foodResponses, preyResponses, spacingResponses, habitatResponses,
    appetiteResponses, pursuitResponses, chemistry, receptors, eyes, bearing, founders, dyes: config.DYES_ENABLED !== false,
  };
}

function initializeFounder(body, rng, {
    opening, persistent, edible, dietFounders, surface, membrane, packing,
    sensitivity, directionality, trace, polarity, memory, fringe, mucus,
    defenses, renewal, recycling, modulation, motion, steering, depthDrive,
    depthSense, depthResponses, foodResponses, preyResponses, spacingResponses, habitatResponses,
    appetiteResponses, pursuitResponses, chemistry, receptors, eyes, bearing, founders, dyes,
  }) {
  if (motion) {
    body.motionGene = seedMotion(motion, steering, depthDrive, depthResponses, foodResponses,
      preyResponses, spacingResponses, habitatResponses, appetiteResponses, pursuitResponses);
    if (modulation) body.modulation = seedModulation(modulation, depthSense);
    if (eyes) seedEyeResponses(body, eyes, false, bearing);
    if (receptors) seedEyeResponses(body, receptors, true);
    body.brain.initialize();
  }
  if (chemistry) body.chemistry = dyes ? seedChemistry(chemistry) : neutralChemistry();
  if (surface) body.surfaceGenes ??= seedSurface(surface);
  if (membrane && body.surfaceGenes.optimum === undefined) seedMembrane(body, membrane);
  if (packing && body.surfaceGenes.packing === undefined) seedProvisions(body, packing);
  if (sensitivity) body.surfaceGenes.sensitivity ??= sensitivity();
  if (directionality) body.surfaceGenes.directionality ??= directionality();
  if (recycling) body.surfaceGenes.recycling ??= recycling();
  if (trace) body.surfaceGenes.chemoreception ??= trace();
  if (polarity) body.surfaceGenes.tracePolarity ??= polarity();
  if (memory) body.surfaceGenes.traceMemory ??= memory();
  if (fringe) body.surfaceGenes.fringe ??= fringe();
  if (mucus) body.surfaceGenes.mucus ??= mucus();
  if (defenses) for (const key of FANG_GENES) body.surfaceGenes[key] ??= defenses[key]();
  if (renewal) body.surfaceGenes.renewal ??= renewal();
  body.dispersalGenes ??= {
    allocation: 0.12 + 0.76 * rng(), // pollen investment vs seed provisioning
    affinity: rng(),
    tolerance: 0.13 + 0.3 * rng(),
    dormancy: rng(),
  };
  if (persistent) {
    if (opening) body.dispersalGenes.mobilization ??= opening() ** 2;
    body.dispersalGenes.buoyancy ??= founders();
    body.dispersalGenes.inertia ??= founders();
    if (edible) seedDiet(body.dispersalGenes, dietFounders);
  }
}

/**
 * Optional basin life cycle. Call step after grid/flow updates and before the
 * normal reproduction loop. Its return value initializes the same admission
 * queue as direct offspring, so the engine alone assigns IDs and stabilizes
 * newborns. Call inherit once per direct offspring before admitting it.
 *
 * Motes are separate from edible particles and brushes. Velocities use the
 * Particle convention (one velocity unit = 100 world units/s). All clocks
 * use seconds. Only pollen and legacy seeds have a remaining lifetime.
 */
export function createDispersal({
  archipelago = false,
  state, config, rng, regions, pollenSeed, organismDraws, genetic = false, adaptive = false, living, onPollination, onLanding, maxMotes = Math.max(1, 4 * config.CREATURE_POPULATION_CEILING),
}) {
  const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
  const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
  const runs = [];
  const exposed = config.EVOLUTION_RULES >= OCEAN_RULES && archipelago;
  const streams = founderStreams(config, genetic, adaptive, pollenSeed);
  const {
    opening, persistent, edible, surface, membrane, packing, sensitivity,
    directionality, trace, polarity, memory, fringe, mucus, defenses,
    renewal, recycling, modulation, motion, foodResponses, preyResponses, spacingResponses, habitatResponses,
    appetiteResponses, pursuitResponses, chemistry, receptors, eyes, bearing,
  } = streams;
  const releaseAt = pollenSeed === undefined ? null : pollenDraws(pollenSeed);
  const tractAt = config.EVOLUTION_RULES >= TRACTS && pollenSeed !== undefined ? tractDraws(pollenSeed) : null;
  const motes = [];
  // No population history or carrier IDs. The short-lived association
  // bridges germination and the assignment of a real ID at registration.
  const journeys = config.EVOLUTION_RULES >= JOURNEY_RULES ? new WeakMap() : null;
  const survivors = edible ? new WeakMap() : null;
  const stats = { released: 0, pollinated: 0, germinated: 0, expiredPollen: 0, expiredSeeds: 0 };
  if (persistent) stats.oldestAtSprout = 0;
  if (exposed) stats.waterlogged = 0;
  const pressure = exposed && config.EVOLUTION_RULES >= PRESSURE_RULES;
  if (pressure) Object.assign(stats, { ruptured: 0, rupturedAfterBite: 0, ruptureEnergy: 0, buriedEnergy: 0 });
  const meals = edible ? seedMeals(motes, stats, config) : null;
  // Gametes share a germline snapshot. A neural imprint belongs to one
  // release, since learning can continue after a grain has drifted away.
  // A WeakMap lets the body die even with its pollen still in circulation.
  const snapshots = new WeakMap();
  function gamete(body) {
    if (!snapshots.has(body)) snapshots.set(body, captureGamete(body, config.EVOLUTION_RULES));
    return snapshots.get(body);
  }
  const fluid = state.fluidField;
  const index = (m) => fluid.IX(Math.floor(m.x / fluid.scaleX), Math.floor(m.y / fluid.scaleY));
  const offshore = p => inDeepWater(config.EVOLUTION_RULES, state.depthField?.[index(p.pos)]);
  for (const body of state.softBodyPopulation) initializeFounder(body, rng, streams);

  function inherit(child, parent, donor = null, draw = rng) {
    if (config.EVOLUTION_RULES >= WEAPON_RULES) {
      const weapon = draw.weapon ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x574d5554);
      mutateWeapons(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, weapon);
    }
    if (config.EVOLUTION_RULES >= FANG_BIAS_RULES) {
      const bias = draw.fangBias ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x46424941);
      mutateFangBias(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, bias);
    }
    if (config.EVOLUTION_RULES >= MOTOR_GAIN_RULES) {
      const gains = draw.motorGains ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x4d474149);
      mutateMotorGains(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, gains);
    }
    if (config.EVOLUTION_RULES >= KIN_RULES) {
      const kin = draw.spareKin ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x4b494e31);
      mutateKin(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, kin);
    }
    if (config.EVOLUTION_RULES >= JAW_RULES) {
      const jaws = draw.jaws ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x4a415731);
      mutateJaws(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, jaws);
    }
    if (config.EVOLUTION_RULES >= CLASP_RULES) {
      const clasp = draw.clasp ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x434d5554);
      mutateClaspGenes(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, clasp);
    }
    if (config.EVOLUTION_RULES >= RESPONSE_RULES) {
      const response = draw.response ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x5253504e);
      mutateResponse(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, response);
    }
    if (config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES) {
      const bias = draw.renewalBias ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x42554453);
      mutateRenewalBias(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, bias);
    }
    if (config.EVOLUTION_RULES >= TOUCH_RULES) {
      const touch = draw.touchBias ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x544f5543);
      mutateTouchBias(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, touch);
    }
    if (config.EVOLUTION_RULES >= LOCAL_COAT_RULES) {
      const coat = draw.coatTarget ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x434d5553);
      mutateCoatTargets(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, coat);
    }
    if (config.DYES_ENABLED !== false && config.EVOLUTION_RULES >= AFFINITY_RULES) {
      const affinity = draw.dyeAffinity ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x44414646);
      mutateAffinities(child, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, affinity);
    }
    const a = parent.dispersalGenes;
    const b = donor?.dispersalGenes ?? a;
    if (motion) child.motionGene = inheritMotion(parent.motionGene, donor?.motionGene,
      config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, draw.motion ?? draw,
      foodResponses && (draw.motion?.food ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x46534d55)),
      preyResponses && (draw.motion?.prey ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x50534d55)),
      spacingResponses && (draw.motion?.spacing ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x53504d55)),
      habitatResponses && (draw.motion?.habitat ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x48414d55)),
      appetiteResponses && (draw.motion?.appetite ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x41504d55)),
      pursuitResponses && (draw.motion?.pursuit ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x50554d55)));
    if (modulation) child.modulation = inheritModulation(parent.modulation, donor?.modulationGene, donor?.changes,
      config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, draw.modulation ?? draw);
    if (eyes) inheritEyes(child, parent, donor,
      config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, draw.eyes ?? draw, false,
      bearing && (draw.bearing ?? mulberry32(config.EXPLORATION_SEED ^ parent.id ^ state.simulationStep ^ 0x42454152)));
    if (chemistry) child.chemistry = config.DYES_ENABLED === false ? neutralChemistry() : inheritChemistry(parent.chemistry, donor?.chemistry,
      config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, draw.chemistry ?? draw);
    if (receptors) inheritEyes(child, parent, donor,
      config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER, draw.receptors ?? draw, true);
    if (surface) child.surfaceGenes = inheritSurface(parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.surface ?? surface);
    if (membrane) inheritMembrane(child, parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.membrane ?? membrane);
    if (packing) inheritProvisions(child, parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.packing ?? packing);
    if (sensitivity) child.surfaceGenes.sensitivity = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.sensitivity ?? sensitivity, 'sensitivity');
    if (directionality) child.surfaceGenes.directionality = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.directionality ?? directionality, 'directionality');
    if (trace) child.surfaceGenes.chemoreception = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.trace ?? trace, 'chemoreception');
    if (polarity) child.surfaceGenes.tracePolarity = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.tracePolarity ?? polarity, 'tracePolarity');
    if (memory) child.surfaceGenes.traceMemory = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.traceMemory ?? memory, 'traceMemory');
    if (fringe) child.surfaceGenes.fringe = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.fringe ?? fringe, 'fringe');
    if (mucus) child.surfaceGenes.mucus = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.mucus ?? mucus, 'mucus');
    if (defenses) for (const key of FANG_GENES) child.surfaceGenes[key] = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw[key] ?? defenses[key], key);
    if (renewal) child.surfaceGenes.renewal = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.renewal ?? renewal, 'renewal');
    if (recycling) child.surfaceGenes.recycling = inheritAllele(
      parent.surfaceGenes, donor?.surfaceGenes ?? parent.surfaceGenes,
      config.GLOBAL_MUTATION_RATE_MODIFIER, draw.recycling ?? recycling, 'recycling');
    // Adding one and wrapping can round an already valid affinity.
    if (!donor && config.EVOLUTION_RULES >= 32 && config.GLOBAL_MUTATION_RATE_MODIFIER === 0) {
      child.dispersalGenes = { ...a };
      return;
    }
    const mutate = () => (draw() - draw()) * 0.09 * config.GLOBAL_MUTATION_RATE_MODIFIER;
    const trait = (key) => blend(a[key], b[key], 0.25 + 0.5 * draw()) + mutate();
    child.dispersalGenes = {
      allocation: clamp(trait('allocation')),
      affinity: (a.affinity + hueDelta(a.affinity, b.affinity) * (0.25 + 0.5 * draw()) + mutate() + 1) % 1,
      tolerance: clamp(trait('tolerance'), 0.025, 0.5),
      dormancy: clamp(trait('dormancy')),
    };
    if (opening) child.dispersalGenes.mobilization = inheritAllele(
      a,b,config.GLOBAL_MUTATION_RATE_MODIFIER,draw.mobilization ?? opening,'mobilization');
    if (edible) inheritDiet(child.dispersalGenes, a, b, config.GLOBAL_MUTATION_RATE_MODIFIER, draw.seedDiet ?? draw);
    if (persistent) inheritTravel(child.dispersalGenes, a, b, config.GLOBAL_MUTATION_RATE_MODIFIER, draw.seedTravel ?? draw);
  }

  function launch(kind, body, point, life, draw = rng) {
    const center = body.getAveragePosition();
    const { x, y } = point.pos;
    const angle = Math.atan2(y - center.y, x - center.x) + (draw() - 0.5) * Math.PI;
    // In still water the inherited dispersal radius sets the range of the
    // initial impulse. Both pollen and floating seeds then entrain in the flow.
    const speed = ((0.7 + 0.6 * draw()) * body.offspringSpawnRadius) / 70;
    // Use the same field order as restored motes. Region, optional
    // learned policy and parent references follow the motion data.
    const mote = {};
    mote.kind = kind;
    mote.x = periodic ? wrap(x, width) : x;
    mote.y = periodic ? wrap(y, height) : y;
    mote.vx = speed * Math.cos(angle);
    mote.vy = speed * Math.sin(angle);
    mote.age = 0;
    mote.life = life;
    mote.landed = false;
    return mote;
  }

  const deflect = fluid.reefs?.deflect;
  function advect(m, dt) {
    const x0 = m.x, y0 = m.y;
    let saturated = false;
    if (persistent && m.kind === 'seed') {
      entrainSeed(m, fluid, dt);
      moveSeed(m, width, height, dt, periodic);
      if (exposed) saturated = wetSeed(m, x0, y0, fluid, state.depthField, dt);
    } else {
      const i = index(m);
      const drag = 1 - Math.exp(-dt / 0.7);
      // Pollen still coasts away from its donor on land. Only submerged
      // grains pick up an impulse from passing water.
      const wet = fluid.land ? Math.max(0, 1 - 2 * groundAt(fluid, m.x, m.y)) : 1;
      m.vx = blend(m.vx, wet * fluid.Vx[i], drag);
      m.vy = blend(m.vy, wet * fluid.Vy[i], drag);
      m.x += m.vx * 100 * dt;
      m.y += m.vy * 100 * dt;
      if (!periodic) {
        m.x = clamp(m.x, 0, width - 0.001);
        m.y = clamp(m.y, 0, height - 0.001);
      }
    }
    deflect?.(m, x0, y0);
    if (periodic) {
      m.x = wrap(m.x, width);
      m.y = wrap(m.y, height);
    }
    return saturated;
  }

  function release(body, dt) {
    if (body.isUnstable || !body.massPoints.length || body.canReproduce) return;
    const { allocation } = body.dispersalGenes;
    const maturity = body.ticksSinceBirth / body.effectiveReproductionCooldown;
    if (maturity < 0.3 || maturity > 0.85 || body.creatureEnergy < 0.52 * body.currentMaxEnergy) return;
    // Keep both the release gate and all properties of a successful
    // grain local to this organism, even if earlier donors are ineligible.
    const draw = releaseAt ? releaseAt(body.id, state.simulationStep) : rng;
    const rateScale = config.EVOLUTION_RULES >= LIFE_RULES ? pollenRateScale(body) : 1;
    if (draw() >= 1 - Math.exp(-dt * 1.8 * allocation * rateScale)) return;
    const point = body.massPoints[Math.floor(draw() * body.massPoints.length)];
    if (offshore(point)) return;
    const cost = body.currentMaxEnergy * (0.008 + 0.018 * allocation);
    body.creatureEnergy -= cost;
    if (config.EVOLUTION_RULES >= INVESTMENT_RULES) invest(body, cost);
    const grain = launch('pollen', body, point, 6 + 4 * allocation, draw);
    const donor = gamete(body);
    grain.energy = cost * 0.5;
    grain.threshold = draw();
    if (journeys) {
      grain.releaseX = grain.x;
      grain.releaseY = grain.y;
    }
    motes.push(grain);
    let policy;
    if (config.EVOLUTION_RULES >= 3 && config.TRANSMIT_LEARNING) {
      // An independent segregation draw keeps the recurrent controller
      // together. It does not depend on the scaffold or either parent's
      // behavior. A parent without a brain passes no neural information.
      grain.passesPolicy = draw() < 0.5;
      if (grain.passesPolicy) {
        const captured = snapshotPolicy(body.brain?.brainNode?.neuronData);
        if (captured) policy = compactRelease(captured);
      }
    }
    if (regions) grain.regionId = undefined;
    if (policy) grain.policy = policy;
    if (modulation) grain.modulationChanges = transmitModulation(body.modulation);
    if (eyes) grain.eyeChanges = releaseEyes(body);
    if (receptors) grain.dyeChanges = releaseEyes(body, body.dyeReceptors);
    grain.donor = donor;
    regions?.trackMote(grain);
    stats.released++;
  }

  // Each receptive point contributes to every bin touched by its contact
  // disk. Append in body and tissue order so equal gaps keep the first match.
  // Slot zero ends each chain. A tail is valid only while its head is set.
  const heads = new Uint32Array(config.GRID_COLS * config.GRID_ROWS);
  const tails = new Uint32Array(heads.length);
  const links = [0], owners = [null], tissue = [null];
  let count = 0;
  function indexBody(body) {
    const size = config.GRID_CELL_SIZE;
    const a = body.dispersalGenes.allocation;
    if (body.ticksSinceBirth < receiverClock(body.effectiveReproductionCooldown, a)) return;
    if (body.creatureEnergy < receiverEnergy(body.currentMaxEnergy, a)) return;
    for (const p of body.massPoints) {
      const r = p.radius + 2.2;
      const x0 = Math.max(0, Math.floor((p.pos.x - r) / size));
      const x1 = Math.min(config.GRID_COLS - 1, Math.floor((p.pos.x + r) / size));
      const y0 = Math.max(0, Math.floor((p.pos.y - r) / size));
      const y1 = Math.min(config.GRID_ROWS - 1, Math.floor((p.pos.y + r) / size));
      const edge = periodic && (p.pos.x < r || p.pos.y < r || p.pos.x + r >= width || p.pos.y + r >= height);
      const end = edge ? binRuns(runs, p.pos.x - r, p.pos.y - r, p.pos.x + r, p.pos.y + r, width, height, size) : 0;
      for (let y = edge ? 0 : y0; edge ? y < end : y <= y1; y += edge ? 2 : 1) {
        const last = edge ? runs[y + 1] : y * config.GRID_COLS + x1;
        for (let k = edge ? runs[y] : y * config.GRID_COLS + x0; k <= last; k++) {
          links[++count] = 0;
          owners[count] = body;
          tissue[count] = p;
          if (heads[k]) links[tails[k]] = count;
          else heads[k] = count;
          tails[k] = count;
        }
      }
    }
  }

  function prepareReceivers() {
    count = 0;
    if (!config.canCreaturesReproduceGlobally || !motes.length) return null;
    heads.fill(0);
    return indexBody;
  }

  function contact(m) {
    const x = Math.floor(m.x / config.GRID_CELL_SIZE);
    const y = Math.floor(m.y / config.GRID_CELL_SIZE);
    let source;
    let nearest = 2.2;
    let match = null;
    for (let i = heads[y * config.GRID_COLS + x]; i; i = links[i]) {
      const body = owners[i], p = tissue[i];
      // A successful contact resets this clock immediately, even within the same tick.
      if (!body.ticksSinceBirth) continue;
      const dx = periodic ? wrapDelta(p.pos.x - m.x, width) : p.pos.x - m.x,
        dy = periodic ? wrapDelta(p.pos.y - m.y, height) : p.pos.y - m.y;
      const gap = Math.sqrt(dx * dx + dy * dy) - p.radius;
      if (gap >= nearest) continue;
      source ??= donorState(m.donor);
      if (body.id === source.record.id) continue;
      const g = body.dispersalGenes;
      if (m.threshold >= compatibility(source.genes, g) * (1 - g.allocation)) continue;
      // A seed forms at the receiving tissue. Leave the pollen afloat if
      // only deep contacts are available, even on a body spanning the shelf.
      if (offshore(p)) continue;
      nearest = gap;
      match = { body, point: p };
    }
    return match;
  }

  function fertilize(pollen, { body, point }, dt) {
    const mother = donorForCross(gamete(body));
    const donor = donorForCross(pollen.donor);
    // A donor releases at most once per tick and a grain is consumed on
    // first contact, including a failed fertilization. Its age already
    // includes this fixed step. Recover the release tick from saved data.
    const release = state.simulationStep - Math.round(pollen.age / dt);
    const draw = organismDraws ? organismDraws.fertilize(donor.record.id, release) : rng;
    const assortment = config.EVOLUTION_RULES >= TRACTS
      ? tractAt?.(donor.record.id, release) ?? rng
      : null;
    const { hybrid, frame, program, loci } = cross(mother, donor, draw, assortment);
    // Fix the genotype at fertilization, not each time germination is retried.
    const transmit = config.EVOLUTION_RULES >= 3 && config.TRANSMIT_LEARNING;
    const policy = !transmit ? null : pollen.passesPolicy
      ? unpackPolicy(pollen.policy) : body.brain?.brainNode?.neuronData ?? null;
    // The two recipes exist even when neither parent has a living core.
    // Assort once at conception, independently of the policy and mutation.
    if (config.EVOLUTION_RULES >= FAMILY_RULES) {
      hybrid.temporalGene = crossFamilies(mother.genome.temporalGene, donor.genome.temporalGene,
        pollen.passesPolicy, draw.sensory ?? draw);
    } else if (config.EVOLUTION_RULES >= 33) {
      hybrid.temporalGene = (pollen.passesPolicy ? donor : mother).genome.temporalGene;
    }
    const child = withRandomSource(draw, () => new SoftBody(-1, point.pos.x, point.pos.y, hybrid, false, policy));
    if (policy && child.brain?.brainNode?.neuronData?.inheritedParameters > 0) {
      child.policyParentId = pollen.passesPolicy ? donor.record.id : body.id;
    }
    if (!child._evaluateBlueprintViability().ok) return null;
    inherit(child, body, {
      dispersalGenes: donor.genes, surfaceGenes: donor.genome.surfaceGenes, motionGene: donor.genome.motionGene,
      modulationGene: donor.genome.modulationGene, changes: pollen.modulationChanges,
      chemistry: donor.genome.chemistry, dyeGenes: donor.genome.dyeGenes, dyeChanges: pollen.dyeChanges,
      eyeGenes: donor.genome.eyeGenes, eyeChanges: pollen.eyeChanges, donorFrame: frame === donor, loci,
    }, draw);
    child.pollenParentId = donor.record.id;
    child.pollenRootId = donor.record.lineageRootId;
    child.seedParents = [mother.record, donor.record];
    if (loci) recordSource(child, frame, program, loci);

    const reserve = seedGrant(body.currentMaxEnergy, mother.genes.allocation, config.OFFSPRING_INITIAL_ENERGY_SHARE);
    const cost = seedCharge(reserve, config.REPRODUCTION_ADDITIONAL_COST_FACTOR) +
      (config.EVOLUTION_RULES >= LINK_RULES ? linksCost(child.springs) : 0);
    if (body.creatureEnergy <= cost) return null;
    body.creatureEnergy -= cost;
    body.energyTransferredToOffspring = (body.energyTransferredToOffspring || 0) + reserve;
    if (config.EVOLUTION_RULES >= INVESTMENT_RULES) invest(body, cost - reserve);
    body.ticksSinceBirth = 0;
    body.canReproduce = false;
    body.justReproduced = true;
    body.reproductionEventsCompleted++;
    body.ticksSinceLastReproduction = 0;
    child.creatureEnergy = Math.min(child.currentMaxEnergy, reserve + pollen.energy);
    if (config.EVOLUTION_RULES >= 15) buildTissue(child.massPoints, cost - reserve);
    const delay = child.dispersalGenes.dormancy;
    stats.pollinated++;
    // Null is an absent countdown. Infinity would be lost on a JSON round trip.
    const seed = launch('seed', body, point, persistent ? null : 11 + 14 * delay, draw);
    seed.settleAt = persistent ? floatingTime(child.dispersalGenes.buoyancy) : 1.1 + 1.6 * delay;
    seed.readyAt = rootingTime(delay);
    if (opening) seed.solarWork = 0;
    if (exposed) seed.exposure = 0;
    if (persistent) seed.response = responseTime(child.dispersalGenes.inertia);
    if (edible) {
      seed.coat = mother.genes.coat ?? 0.5;
      seed.leaving = body.id;
    }
    // Reuse the consumed grain's detached policy when it was the donor.
    // The live recipient instead supplies its weights at fertilization.
    if (config.EVOLUTION_RULES >= LATE_POLICY_RULES && policy)
      retainLatePolicy(child, pollen.passesPolicy ? donor.record.id : body.id, policy,
        pollen.passesPolicy ? pollen.policy : null);
    if (journeys) seedJourney(pollen, seed, release, state.simulationStep);
    onPollination?.(seed.journey,seed,body,donor.record.id);
    if (regions) seed.regionId = undefined;
    return restSeed(seed, child, config.EVOLUTION_RULES);
  }

  // Lazily index the same exclusion circles used by direct reproduction.
  // A circle may cover multiple bins. Querying its full bounding rectangle
  // avoids relying on a constant maximum radius for evolved body plans.
  const bins = new Map();
  const binSize = Math.max(48, config.GRID_CELL_SIZE);
  const columns = Math.ceil(config.WORLD_WIDTH / binSize);
  // Match the clipping of occupied() even if a whole body has passed a
  // boundary. The direct-birth index also retains circles outside this grid.
  const touchesGrid = (x, y, r) => x + r >= 0 && y + r >= 0 && Math.floor((x - r) / binSize) < columns;
  function occupied(x, y, radius, reserve = false) {
    const circle = reserve ? { x, y, radius } : null;
    const x0 = Math.max(0, Math.floor((x - radius) / binSize));
    const x1 = Math.min(columns - 1, Math.floor((x + radius) / binSize));
    const y0 = Math.max(0, Math.floor((y - radius) / binSize));
    const y1 = Math.floor((y + radius) / binSize);
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const id = j * columns + i;
        const bucket = bins.get(id);
        if (reserve) {
          if (bucket) bucket.push(circle);
          else bins.set(id, [circle]);
        } else if (bucket) {
          for (const b of bucket) {
            if ((x - b.x) ** 2 + (y - b.y) ** 2 < (radius + b.radius) ** 2) return true;
          }
        }
      }
    }
    return false;
  }

  // Test the real substrate without moving the embryo, consuming resources
  // or reserving its location. This also measures pressure at the limit.
  let nursery = null, seedIndex = null;
  function canGerminate(m, centers, quote) {
    const i = index(m);
    const child = seedState(m);
    if (opening) {
      if (inDeepWater(config.EVOLUTION_RULES, quote.depth)) return false;
      if (!canOpen(quote,config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING)) return false;
      // A floating casing must survive descent before lodging voluntarily.
      // A failed probe leaves it in the current. Forced landings above
      // undergo the existing rupture and detritus accounting exactly once.
      if (pressure && !m.landed && ruptures(quote.depth,m.exposure)) return false;
    } else {
      const nutrient = state.nutrientField[i] * config.globalNutrientMultiplier;
      if (nutrient < config.REPRO_RESOURCE_MIN_NUTRIENT) return false;
      const light = incidentLight(fluid, state.lightField[i], m.x, m.y) * config.globalLightMultiplier;
      if (light < rootingLight(child.dispersalGenes.dormancy)) return false;
    }
    if (config.EVOLUTION_RULES >= 29) {
      const population = state.softBodyPopulation, center = child.getAveragePosition();
      nursery ??= createBirthSpace(config, fluid.reefs);
      const index = centers ?? (seedIndex ??= buildReproductionIndex(population, population, config));
      return nursery.canPlace(child, null, population, index, m.x - center.x, m.y - center.y);
    }
    const r = child.blueprintRadius;
    // Occupied substrate cannot accept a dormant seed.
    if (
      fluid.reefs
        ?.visible(m.x - r, m.y - r, m.x + r, m.y + r)
        .some((rock) => (rock.x - m.x) ** 2 + (rock.y - m.y) ** 2 < (r + rock.radius) ** 2)
    )
      return false;
    if (m.x < r || m.y < r || m.x + r > config.WORLD_WIDTH || m.y + r > config.WORLD_HEIGHT) return false;
    const clearance = r + config.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS;
    if (centers) {
      if (!centers.isSpotClear(null, m.x, m.y, clearance, 0, touchesGrid)) return false;
    } else if (!bins.size) {
      for (const body of state.softBodyPopulation) {
        if (body.isUnstable) continue;
        const pos = body.getAveragePosition();
        occupied(pos.x, pos.y, body.blueprintRadius, true);
      }
    }
    // Pending seeds exclude each other but don't enter the live body index.
    return !occupied(m.x, m.y, clearance);
  }

  function germinate(m, queue, quote) {
    const child = m.embryo;
    if (quote) {
      child.creatureEnergy -= quote.paid;
      m.opening = quote;
    }
    // An editor may place a seed directly on the bed. Without a measured
    // first landing, never present a partial route as a complete one.
    if (journeys && m.journey?.length === 12) {
      m.journey.push(state.simulationStep, m.x, m.y);
      journeys.set(child, m);
    }
    const i = index(m);
    const r = child.blueprintRadius;
    if (!nursery) occupied(m.x, m.y, r, true); // Reserve immediately for other seeds this tick.

    const center = child.getAveragePosition();
    child.translateBody(m.x - center.x, m.y - center.y);
    nursery?.reserve(child);
    child.setNutrientField(state.nutrientField);
    child.setLightField(state.lightField);
    child.setSpatialGrid(state.spatialGrid);
    child.setParticles(state.particles);
    applyReproductionResourceDebit({
      nutrientField: state.nutrientField,
      lightField: state.lightField,
      index: i,
      nutrientDebit: config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING,
      lightDebit: opening ? 0 : config.REPRO_RESOURCE_LIGHT_DEBIT_PER_OFFSPRING,
    });
    queue.push(child);
    if (persistent) stats.oldestAtSprout = Math.max(stats.oldestAtSprout, m.age);
    if (edible && m.bitten) {
      stats.sproutedAfterBite++;
      survivors.set(child, { ...m.bitten, remaining: quote?.before ?? child.creatureEnergy });
    }
    stats.germinated++;
  }

  // This preflight only decides whether to prepare the shared index. The
  // live step below still resolves every landing in order against local
  // resources, reefs, and seeds admitted earlier in that same step.
  function hasReadySeed(dt) {
    if (!config.canCreaturesReproduceGlobally) return false;
    for (const m of motes) {
      if (m.kind !== 'seed' || m.age + dt < m.readyAt) continue;
      if (persistent || (m.life > dt && (m.landed || m.age + dt >= m.settleAt))) return true;
    }
    return false;
  }

  // A seed starts at the centre of the receiving cell. That initial
  // overlap is part of release, not a new feeding contact. Once the seed
  // has cleared all of that parent's tissue it can be eaten on return.
  function clearParent(m) {
    const parent = living ? living.get(m.leaving) : state.softBodyPopulation.find(b => b.id === m.leaving);
    if (parent && !parent.isUnstable) {
      for (const p of parent.massPoints) {
        if (p.detached) continue;
        const dx = periodic ? wrapDelta(p.pos.x - m.x, width) : p.pos.x - m.x;
        const dy = periodic ? wrapDelta(p.pos.y - m.y, height) : p.pos.y - m.y;
        if (dx * dx + dy * dy <= (p.radius + SEED_RADIUS) ** 2) return;
      }
    }
    m.leaving = null;
  }

  function land(m) {
    // A drifting rock can still shift a seed after this first landing.
    if (journeys && m.journey) m.journey.push(state.simulationStep, m.x, m.y, 0);
    onLanding?.(m.journey);
    m.landed = true;
    m.vx = m.vy = 0;
  }

  function step(dt, slots, centers = null, admissions = null, prepared = null) {
    const queue = [];
    bins.clear();
    nursery = seedIndex = null;
    const enabled = config.canCreaturesReproduceGlobally;
    // Standalone callers can skip grid construction. Only this basin's own
    // callback indicates that this pass already collected the candidates.
    if (prepared !== indexBody && prepareReceivers()) {
      for (const body of state.softBodyPopulation) if (!body.isUnstable) indexBody(body);
    }
    // Drop references to departed tissue when the receptive population shrinks.
    owners.length = tissue.length = count + 1;
    meals?.reset(dt, motes.length, state.simulationStep);
    // Compact in place to retain the renderer's reference and bound memory.
    let keep = 0;
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.age += dt;
      if (!persistent || m.kind === 'pollen') {
        m.life -= dt;
        if (m.life <= 0) {
          if (m.kind === 'seed') stats.expiredSeeds++;
          else stats.expiredPollen++;
          continue;
        }
      }
      if (edible && m.leaving != null) clearParent(m);
      const x0 = m.x, y0 = m.y;
      const saturated = !m.landed && advect(m, dt);
      if (!persistent || !m.landed) regions?.trackMote(m);
      if (m.kind === 'pollen') {
        const recipient = enabled && contact(m);
        if (recipient) {
          const seed = fertilize(m, recipient, dt);
          if (seed) {
            regions?.trackMote(seed);
            motes[keep++] = seed;
          } else stats.expiredPollen++;
          continue;
        }
      } else {
        if (!persistent) seedState(m).creatureEnergy *= Math.exp(-0.018 * dt);
        if (saturated) stats.waterlogged++;
        if (!m.landed && (saturated || m.age >= m.settleAt || beached(m, fluid))) {
          land(m);
          const depth = pressure && state.depthField[index(m)];
          if (pressure && ruptures(depth, m.exposure)) {
            // Terminal mote, like m.consumed. Only a recorder following
            // this exact object can see the cause after compaction.
            m.ruptureDepth = depth;
            sinkReserve(m, stats, state, config);
            continue;
          }
        }
        if (opening) gatherOpeningLight(m,state,config,index(m),dt);
        // A root-ready seed can lodge while passing over a viable site.
        // A failed probe in open water never anchors it. Once waterlogged
        // an intact seed waits on the bed with its remaining provisioning.
        if (enabled && (persistent || m.landed) && m.age >= m.readyAt) {
          const quote = opening ? openingQuote(m,state,config) : undefined;
          if (queue.length < slots) {
            const fits = canGerminate(m, centers, quote);
            if (fits && !m.landed) land(m);
            // The journey counts attempts at or after actual landing.
            if (journeys && m.journey?.length === 12) m.journey[11]++;
            if (fits) {
              germinate(m, queue, quote);
              continue;
            }
            m.readyAt = m.age + 0.25;
          } else if (admissions && canGerminate(m, centers, quote)) admissions.seedTicks++;
        }
        meals?.index(keep, m, x0, y0);
      }
      motes[keep++] = m;
    }
    motes.length = keep;
    if (enabled) {
      for (const body of state.softBodyPopulation) {
        if (motes.length >= maxMotes) break;
        release(body, dt);
      }
    }
    return queue;
  }
  return {
    motes,
    meals,
    stats,
    step,
    hasReadySeed,
    prepareReceivers,
    initializeArrival(body, draw) {
      const streams = founderStreams(config, genetic, adaptive, Math.floor(draw() * 2**32));
      withRandomSource(draw, () => initializeFounder(body, draw, streams));
    },
    // A development preview can advance the body without advancing the world.
    inspectPollen: (body, life) => life.age <= state.simulationStep ? inspectPollen(body, life, config) : undefined,
    inherit,
    takeSeedBite(body) {
      const bite = survivors?.get(body);
      if (bite) survivors.delete(body);
      return bite;
    },
    takeJourney(body, observation) {
      const seed = journeys?.get(body);
      if (!seed) return;
      journeys.delete(body);
      if (observation && seed.parentGrip) observation.parentGrip=seed.parentGrip;
      if (observation && seed.opening) observation.opening = seed.opening;
      if (exposed && observation) observation.seedExposure = seed.exposure;
      return seed.journey;
    },
    cachedGamete: (body) => snapshots.get(body),
    restoreGamete: (body, gamete) => snapshots.set(body, gamete),
  };
}
