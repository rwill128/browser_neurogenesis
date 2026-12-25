import { FIELD_ORGAN_RULES, sameFeatures } from './worldFeatures.mjs';
import { depthOf, hasIntactSpine, segmentEdit } from '../full-sim/js/engine/segmentPlan.mjs';
import { AFFINITY_RULES } from '../full-sim/js/classes/dyeAffinity.mjs';
import { transportDye } from './dyeTransport.mjs';
import { islands } from './tidelands.mjs';
import { groundAt } from '../full-sim/js/engine/land.mjs';
import { bankRecolonization, recolonization } from './recolonization.mjs';
import { solarCompetitionAt } from '../full-sim/js/engine/solarBudget.mjs';
import { REGIONAL_RULES, climateFor } from './regionalClimate.mjs';
import { EPOCH_RULES, epochAt, noteEpoch } from './epochs.mjs';
import { DYE_CHEMISTRY_RULES } from '../full-sim/js/classes/dyeChemistry.mjs';
import { TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { releaseFoodTrace } from './foodTrace.mjs';
import { SOLUTE_RULES, TRANSPORT_INTERVAL, RECOVERY_INTERVAL, RECOVERY_SHARE } from './solute.mjs';
import { EXCHANGE_RULES } from '../full-sim/js/classes/recycling.mjs';
import { NutrientExchange } from './exchange.mjs';
import { FOOD_YIELD, BIRTH_DEBIT } from '../full-sim/js/classes/provisions.mjs';
import { MEMBRANE_RULES } from '../full-sim/js/classes/membrane.mjs';
import { MEAL_HISTORY_RULES, beginMeals, closeMealTick } from './firstMeals.mjs';
import { startSeverView } from './severView.mjs';
import { PATH_RULES, startPath, extendPath, markFirstChild } from './lifePath.mjs';
import { BALANCE_RULES, finishReserveSample } from './energyTrail.mjs';
import { PERIODIC_RULES, wrap, wrapDelta, wrapBody } from '../full-sim/js/engine/topology.mjs';
import { PASSAGE_RULES, passageSurvey } from './passages.mjs';
import { TERRAIN_INTERVAL } from './terrainEpoch.mjs';
import { CLOSING_REACH_RULES } from '../full-sim/js/engine/closingReach.mjs';
import { finishGrowthSupports } from '../full-sim/js/engine/tipSupport.mjs';
import { nodeNames, repeatedChanges } from './tissues.mjs';
export { nodeNames } from './tissues.mjs';
import { pigment, formColorIndex } from './pigment.mjs';
import { REMNANT_RULES } from './remnantView.mjs';
export { palette, pigment } from './pigment.mjs';
import config from '../full-sim/js/config.js';
import { philox4x32 } from '../full-sim/js/engine/counterRandom.mjs';
import { organismDraws } from '../full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { spaceInitialPopulation } from '../full-sim/js/engine/birthSpace.mjs';
import { withRandomSource } from '../full-sim/js/engine/randomScope.mjs';
import { createWorldState } from '../full-sim/js/engine/worldState.mjs';
import { runtimeState, syncRuntimeState } from '../full-sim/js/engine/runtimeState.js';
import {
  initializeSpatialGrid,
  initializeEnvironmentMaps,
  initializeParticles,
  initializePopulation,
} from '../full-sim/js/engine/initWorld.mjs';
import { LIFE_RULES } from '../full-sim/js/engine/germline.mjs';
import { lifeCohorts, validBasinCohorts } from './lifeCohorts.mjs';
import { recordChild } from './experience.mjs';
import { beginBirthTurns, admitGripBirth } from './birthTurns.mjs';
import { stepWorld } from '../full-sim/js/engine/stepWorld.mjs';
import { recycle } from './recycling.mjs';
import { Particle } from '../full-sim/js/classes/Particle.js';
import { PLANKTON_RULES, TIDAL_FOOD_RULES, loadPlankton } from '../full-sim/js/classes/plankton.mjs';
import { createFlow } from './flow.mjs';
import { CLASP_RULES } from '../full-sim/js/classes/claspGenes.mjs';
import { ClaspPass } from '../full-sim/js/engine/clasps.mjs';
import { PARENT_GRIP_RULES, beginParentGrip, finishParentGrip } from './parentGrip.mjs';
import { GRIP_HISTORY_RULES, recordGrips, GRIP_COMBAT_RULES, recordPartnerWound,
  WASH_HISTORY_RULES, recordWash } from './gripHistory.mjs';
import { releaseBindings } from './basinBindings.mjs';
import { createDescent } from './descent.mjs';
import { pinAncestralRegions } from './ancestralRegions.mjs';
import { drawNutrients, nutrientFootprint } from './nutrients.mjs';
import { advanceInitialStock, particleDraws, planktonFlux, PROPOSALS } from './foodLight.mjs';
import { planktonSource } from './archipelago.mjs';
import { createRegions } from './regions.mjs';
import { createReefs } from './reefs.mjs';
import { COAST_RULES, coastalSites, coastalCurrents, reefDrag } from './coast.mjs';
import { createDispersal } from './dispersal.mjs';
import { Founder, seedFounderTraits } from './founders.mjs';
import { maintainPlanFloor } from './introduceBody.mjs';
import { initialPlanFloor, setPlanFloor, PLAN_KINDS, validPlanKinds, FEATURE_RULES } from './planFloor.mjs';

import { hasShelves, EYE_REACH, WIDTH, HEIGHT, CURRENT_RULES, LOW_MUTATION_RULES, EYE_SPAWN_RULES, allowsNeurons, POPULATION_REFERENCE, OFFSPRING_SHARE, bodyCellLimit, dispersalLimit, populationLimit, dimensions, validateRules, validBodyScale } from './dimensions.mjs';
export * from './dimensions.mjs';
export const DT = 1 / 60;
export const learningDiscount = rules => rules >= 27 ? 0.98 : 0.99;

const DEFAULT_MUTATION = 10;
export const habitats = {
  basin: { name: 'Tidal Basin', light: 100, food: 100, current: 65, mutation: DEFAULT_MUTATION },
  archipelago: { name: 'Archipelago', light: 100, food: 100, current: 65, mutation: DEFAULT_MUTATION },
  tidelands: { name: 'Tidelands', light: 100, food: 100, current: 65, mutation: DEFAULT_MUTATION },
  twilight: { name: 'Twilight Reef', light: 24, food: 165, current: 35, mutation: DEFAULT_MUTATION },
  rapids: { name: 'Fast Channel', light: 85, food: 85, current: 175, mutation: DEFAULT_MUTATION },
};

// Historical launches and the environment reset button share the same preset.
export function habitatDefaults(habitat, rules = CURRENT_RULES) {
  const controls = { ...habitats[habitat] };
  if (rules < 185) controls.mutation = habitat === 'rapids' ? 125 : 80;
  else if (rules < LOW_MUTATION_RULES) controls.mutation = habitat === 'rapids' ? 120 : 75;
  return controls;
}

// The legacy engine imports this singleton from its classes. Install the basin
// profile only in this entry point. The original full-sim retains its defaults.
const profile = {
  WORLD_WIDTH: WIDTH,
  WORLD_HEIGHT: HEIGHT,
  GRID_CELL_SIZE: 24,
  GRID_COLS: Math.ceil(WIDTH / 24),
  GRID_ROWS: Math.ceil(HEIGHT / 24),
  PARTICLE_POPULATION_FLOOR: 0,
  PARTICLE_POPULATION_CEILING: 1200,
  PARTICLE_BASE_LIFE_DECAY: 0.0005,
  PARTICLE_LIFE_DECAY_RANDOM_FACTOR: 0.0014,
  PARTICLE_FLUID_INFLUENCE: 0.26,
  PARTICLES_PER_SECOND: 0,
  particleEmissionDebt: 0,
  FLUID_GRID_SIZE_CONTROL: 96,
  FLUID_ACTIVE_TILE_SIZE_CELLS: 8,
  FLUID_FORCE_FULL_DOMAIN: true,
  MAX_FLUID_VELOCITY_COMPONENT: 1.5,
  BODY_FLUID_ENTRAINMENT_FACTOR: 0.18,
  FLUID_CURRENT_STRENGTH_ON_BODY: 5.5,
  BODY_FLUID_CARRY_MAX_DISPLACEMENT_PER_STEP: 0.4,
  BODY_TO_FLUID_FEEDBACK_RIGID: 0.007,
  BODY_TO_FLUID_FEEDBACK_SOFT: 0.004,
  SWIMMER_TO_FLUID_FEEDBACK: 0.018,
  MAX_SWIMMER_OUTPUT_MAGNITUDE: 6,
  MAX_JET_OUTPUT_MAGNITUDE: 0.18,
  RED_DYE_POISON_STRENGTH: 0.03,
  FORCE_ALL_SPRINGS_RIGID: false,
  RIGID_SPRING_STIFFNESS: 260,
  RIGID_CONSTRAINT_PROJECTION_ITERATIONS: 3,
  NEW_EDGE_STIFFNESS_MIN: 120,
  NEW_EDGE_STIFFNESS_MAX: 270,
  NEWBORN_NON_RIGID_STIFFNESS_BASE_CAP: 450,
  BODY_REPULSION_RADIUS_FACTOR: 1.65,
  BODY_REPULSION_STRENGTH: 105,
  INTRA_BODY_REPULSION_SKIP_CONNECTED: false,
  INTRA_BODY_REPULSION_RADIUS_FACTOR: 0.95,
  FORAGING_REFLEX_ENABLED: false,
  TRANSMIT_LEARNING: true,
  RECURRENT_LEARNING: true,
  SENSORY_CONTROL: true,
  NUMERIC_POLICY_INPUTS: true,
  RLRewardStrategy_MUTATION_CHANCE: 0,
  LEARNING_RATE: 0.01,
  GRABBING_NODE_ENERGY_COST: 0.75,
  EYE_NODE_ENERGY_COST: 0.35,
  ATTRACTOR_NODE_ENERGY_COST: 1.2,
  REPULSOR_NODE_ENERGY_COST: 1.2,
  VARY_ANATOMY: true,
  EYE_DETECTION_RADIUS: EYE_REACH,
  EATING_RADIUS_MULTIPLIER_BASE: 1.4,
  EATING_RADIUS_MULTIPLIER_MAX_BONUS: 2.6,
  PREDATOR_SELF_DAMAGE_BASE: 0.003,
  PREDATOR_SELF_DAMAGE_MAX_BONUS: 0.007,
  ENERGY_SAPPED_PER_PREDATION_BASE: 1.0,
  ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 1.7,
  ENERGY_PER_PARTICLE: FOOD_YIELD,
  PHOTOSYNTHESIS_EFFICIENCY: 88,
  BASE_NODE_EXISTENCE_COST: 1.05,
  SWIMMER_NODE_ENERGY_COST: 3,
  PREDATOR_NODE_ENERGY_COST: 1.8,
  EATER_NODE_ENERGY_COST: 0.85,
  NEURON_NODE_ENERGY_COST: 0.8,
  JET_NODE_ENERGY_COST: 2,
  EMITTER_NODE_ENERGY_COST: 0.45,
  INITIAL_REPRODUCTION_COOLDOWN_GENE_MIN: 94,
  INITIAL_REPRODUCTION_COOLDOWN_GENE_MAX: 220,
  NODE_MAX_AGE_TICKS_MIN: 1160,
  NODE_MAX_AGE_TICKS_MAX: 1610,
  OFFSPRING_PLACEMENT_CLEARANCE_RADIUS: 3,
  OFFSPRING_PLACEMENT_ATTEMPTS: 3,
  OFFSPRING_INITIAL_ENERGY_SHARE: OFFSPRING_SHARE,
  FAILED_REPRODUCTION_COOLDOWN_TICKS: 45,
  // Let light act through photosynthetic intake. Grazers can breed in darkness.
  REPRO_RESOURCE_MIN_NUTRIENT: 0.58,
  REPRO_RESOURCE_MIN_LIGHT: 0,
  REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING: BIRTH_DEBIT,
  REPRO_LOCAL_DENSITY_RADIUS: 45,
  REPRO_FERTILITY_LOCAL_SOFT_NEIGHBORS: 2,
  REPRO_FERTILITY_LOCAL_HARD_NEIGHBORS: 7,
  REPRO_FERTILITY_GLOBAL_SOFT_MULTIPLIER: 1.25,
  GROWTH_BASE_CHANCE_MIN: 0.0007,
  GROWTH_BASE_CHANCE_MAX: 0.004,
  GROWTH_SIZE_COST_REFERENCE: 14,
  GROWTH_DISTANCE_MIN: 4,
  GROWTH_DISTANCE_MAX: 9,
  GROWTH_ENERGY_COST_SCALAR: 0.55,
  EDGE_LENGTH_TELEMETRY_ENABLED: false,
};

const names = [
  'Aster',
  'Calyx',
  'Mira',
  'Sol',
  'Nori',
  'Lyra',
  'Fern',
  'Iris',
  'Ember',
  'Nacre',
  'Viola',
  'Clover',
];
const epithets = ['minor', 'aurea', 'borealis', 'nova', 'luna'];
// Only established divergences receive a display name, keyed by the earliest shifted individual.
export function branchName(id) {
  const page = Math.floor(id / (names.length * epithets.length));
  return (
    names[id % names.length] +
    ' ' +
    epithets[Math.floor(id / names.length) % epithets.length] +
    (page ? ' · ' + (page + 1) : '')
  );
}


/** A cell mix counts inherited roles, independent of ordering, geometry and aging. */
export function cellMix(body) {
  return body.blueprintPoints
    .map((p) => p.nodeType)
    .sort((a, b) => a - b)
    .join(',');
}

/** Compare inherited points, distinct from changes due to aging and development. */
export function compareTraits(parent, child) {
  const a = parent.blueprintPoints,
    b = child.blueprintPoints;
  const changes = [];
  const { buds, ray, shaftFork } = child.planChange ?? {};
  if (a.length !== b.length)
    changes.push((b.length > a.length ? '+' : '−') + Math.abs(b.length - a.length) + ' inherited cell' +
      (Math.abs(b.length - a.length) > 1 ? 's' : ''));
  const before = new Int32Array(nodeNames.length);
  for (const p of a) before[p.nodeType]--;
  for (const p of b) before[p.nodeType]++;
  // Keep the historical cell-mix counter. Name a shared change once,
  // including transitions between a thorn and a fang of the same type.
  const anatomyChanged = changes.length > 0 || before.some(n => n !== 0);
  if (b.some(p => p.organRepeat)) {
    for (const { row, copies, oldRole, newRole, from, to } of repeatedChanges(parent, child)) {
      changes.push(oldRole + ' → ' + newRole + ' on ' + copies + (row >= 16 ? ' linked sites' : ' arms'));
      before[from] += copies;
      before[to] -= copies;
    }
  }
  before.forEach((n, i) => {
    if (n) changes.push((n > 0 ? 'Gained ' : 'Lost ') + nodeNames[i].toLowerCase());
  });
  if (child.pollenParentId==null && b.length===a.length &&
      b.some((p,i)=>p.segmentSite && p.segmentSite!==a[i].segmentSite) && hasIntactSpine(child)) {
    const prior = a.filter(p=>p.segmentSite && !depthOf(p)).length;
    if (prior>0 && prior<3 && b.every(p=>p.policyLocus && a.some(q=>q.policyLocus===p.policyLocus))) {
      const sections = b.filter(p=>p.segmentSite && !depthOf(p)).length;
      changes.unshift('Spine formed from '+sections+' existing cells');
    }
  }
  if (child.pollenParentId==null && b.length!==a.length && b.some(p=>p.segmentSite)) {
    const edit=segmentEdit(a,b);
    if (edit?.kind==='axis') changes.unshift('New spine with '+edit.to+' sections');
    if (edit?.kind==='row') changes.unshift(edit.pairs===1 ? 'Added a pair of limbs' : 'Added '+edit.pairs+' pairs of limbs');
    if (edit?.kind==='tips') changes.unshift(edit.pairs===1 ? 'Extended one pair of limbs' : 'Extended '+edit.pairs+' pairs of limbs');
    if (edit?.kind==='splice') changes.unshift((edit.to>edit.from ? 'Added' : 'Lost')+
      ' section '+edit.section+' · '+edit.from+' → '+edit.to+' sections');
  }
  if (shaftFork) {
    const { copies, sides, depth } = shaftFork;
    const action = depth > 1 ? 'Branched again' : 'Added ' + (sides === 2 ? 'opposite branches' : 'a side branch');
    changes.unshift(action + (copies === 1 ? ' on one shaft' : ' on ' + copies + ' matching shafts'));
  }
  if (ray) changes.unshift('Gained a radial arm · ' + ray.from + ' → ' + ray.to);
  if (buds) changes.unshift((buds.fork ? 'Side branches added to ' : 'Tips extended on ') + buds.copies + ' arms');
  if (child.planChange?.scale) changes.push('Frame resized');
  if (child.planChange?.joint) changes.push('Joint reshaped');
  if (child.planChange?.duplication)
    changes.push(child.planChange.duplication.mirrored ? 'Mirrored a branch' : 'Rotated copies of a branch');
  if (child.planChange?.repeat) changes.push('Repeated arms reshaped');
  if (child.planChange?.tissue) changes.push('Tissue redistributed');
  if (Number.isInteger(child.planChange?.division)) changes.push('Cell divided along a link');
  if (child.planChange?.fusion) changes.push('Joint fused');
  if (child.planChange?.brace) changes.push(child.planChange.brace.added ? 'Added a brace' : 'Released a brace');
  if (!anatomyChanged && parent.reproductionCooldownGene !== child.reproductionCooldownGene) {
    changes.push('Maturity gene ' + parent.reproductionCooldownGene + ' → ' + child.reproductionCooldownGene);
  }
  return { anatomyChanged, description: changes.join(' · ') || 'Same cell mix and maturity gene' };
}

/** Maintain a finite history, plus a record for each living body and its immediate parent. */
export async function createBasin({
  seed = 1321,
  habitat = 'basin',
  gpu = true,
  scale = 1,
  resume = null,
  bodyScale = resume?.bodyScale === undefined ? 1 : resume.bodyScale,
  controller = resume?.controller ?? 'neural',
  // Low-level experiments stay closed unless the launcher requests introductions.
  planFloorEnabled = false,
  dyes = resume?.dyes ?? true,
  planKinds = resume?.planKinds ?? PLAN_KINDS,
  beforeBind,
  rules = resume ? (resume.rules ?? 1) : CURRENT_RULES,
  fieldOrgans = resume ? (resume.fieldOrgans ?? true) : rules < FIELD_ORGAN_RULES,
  spawnEyes = rules < EYE_SPAWN_RULES ? true : resume ? resume.spawnEyes : false,
} = {}) {
  validateRules(rules);
  if (typeof fieldOrgans !== 'boolean' || (rules < FIELD_ORGAN_RULES && !fieldOrgans))
    throw new RangeError('Invalid attractor and repulsor setting for this world.');
  if (typeof dyes !== 'boolean' || !validPlanKinds(planKinds) ||
      (rules < FEATURE_RULES && (!dyes || planKinds.length !== PLAN_KINDS.length)) ||
      (resume && !sameFeatures({ dyes, planKinds, fieldOrgans }, resume)))
    throw new RangeError('Invalid dye, body plan or field organ setting for this world.');
  planKinds = Object.freeze([...planKinds]);
  if (typeof spawnEyes !== 'boolean' || (rules < EYE_SPAWN_RULES && !spawnEyes) ||
      (resume && spawnEyes !== (resume.spawnEyes ?? true)))
    throw new RangeError('Invalid eye setting for this world.');
  if (!validBodyScale(bodyScale, rules) || (resume && bodyScale !== (resume.bodyScale ?? 1)))
    throw new RangeError('Invalid creature size for this world.');
  const adaptive = controller === 'adaptive';
  const genetic = adaptive || controller === 'genetic';
  if ((!genetic && controller !== 'neural') || (genetic && rules < 147) ||
      (resume && controller !== (resume.controller ?? 'neural')))
    throw new Error('Invalid controller for this world.');
  const periodic = rules >= PERIODIC_RULES;
  const size = dimensions(scale, rules, habitat);
  const archipelago = hasShelves(habitat);
  const coastal = archipelago && rules >= COAST_RULES;
  const { width, height, area, fieldSize } = size;
  const controls = habitatDefaults(habitat, rules);
  const epochOrigin = resume?.epochOrigin;
  const regional = rules >= REGIONAL_RULES;
  let tracker, bankTracker;
  const initialEpoch = !regional && rules >= EPOCH_RULES ? epochAt(seed, resume?.world?.tick ?? 0, epochOrigin) : null;
  const settings = {
    ...profile,
    EVOLUTION_RULES: rules,
    BODY_LENGTH_SCALE: bodyScale,
    SPAWN_EYES: spawnEyes,
    DYES_ENABLED: dyes,
    FIELD_ORGANS_ENABLED: fieldOrgans,
    PLAN_KINDS: planKinds,
    // Older Genetic rhythms runs deliberately kept neural anatomy for
    // matched comparisons. New ones can invest those cells in other organs.
    SPAWN_NEURONS: allowsNeurons(rules, controller),
    OFFSPRING_PLACEMENT_CLEARANCE_RADIUS: profile.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS * bodyScale,
    REEF_DRAG: coastal,
    DRY_LAND: habitat === 'tidelands',
    ADAPTIVE_RHYTHMS: adaptive,
    // Local reversible chemistry replaces broad hue multipliers and the
    // old raw red-channel drain. Restore both on earlier saves.
    DYE_ECOLOGY_ENABLED: rules < DYE_CHEMISTRY_RULES,
    RED_DYE_POISON_STRENGTH: rules >= DYE_CHEMISTRY_RULES ? 0 : profile.RED_DYE_POISON_STRENGTH,
    // Larger reserves must still be filled. Provisioning, thresholds and
    // tissue shed on breakage use the same capacity as the living animal.
    // Install both profiles explicitly when switching an active basin.
    ENERGY_PER_MASS_POINT_BONUS: rules >= LIFE_RULES ? 100 : 25,
    NODE_MAX_AGE_TICKS_MIN: profile.NODE_MAX_AGE_TICKS_MIN * (rules >= LIFE_RULES ? 4 : 1),
    NODE_MAX_AGE_TICKS_MAX: profile.NODE_MAX_AGE_TICKS_MAX * (rules >= LIFE_RULES ? 4 : 1),
    IS_WORLD_WRAPPING: periodic,
    EXPLORATION_SEED: seed >>> 0,
    // The same compliant contact law still permits 5% compression before
    // pushing back. Restore the historical slope explicitly on old saves.
    INTRA_BODY_REPULSION_STRENGTH: rules >= 30 ? 450 : 10,
    // The delayed learner uses the same decay inside and across batches.
    DISCOUNT_FACTOR_GAMMA: learningDiscount(rules),
    CONTRACTILE_SPRINGS: rules >= 14,
    GROWTH_MAX_POINTS_PER_CREATURE: bodyCellLimit(rules),
    // Validate connected physical structures. A mutation can leave an
    // organism sessile, uniform, or dependent on a future growth event.
    OFFSPRING_MIN_SPRING_TO_POINT_RATIO: rules >= 10 ? 0 : 1,
    OFFSPRING_MIN_NODE_TYPE_DIVERSITY: rules >= 10 ? 1 : 2,
    OFFSPRING_REQUIRE_HARVESTER_NODE: rules < 10,
    OFFSPRING_REQUIRE_ACTUATOR_NODE: rules < 10,
    WORLD_WIDTH: width,
    WORLD_HEIGHT: height,
    GRID_COLS: Math.ceil(width / profile.GRID_CELL_SIZE),
    GRID_ROWS: Math.ceil(height / profile.GRID_CELL_SIZE),
    // The engine also uses this reference in growth and fertility controls.
    // The starting count is independent. Automatic replacement is disabled.
    CREATURE_POPULATION_FLOOR: POPULATION_REFERENCE * area,
    CREATURE_POPULATION_CEILING: populationLimit(area, rules),
    // Local competition still applies. A population on the other side
    // of the world no longer changes the fertility roll of this parent.
    REPRO_FERTILITY_GLOBAL_MIN_SCALE: rules >= 22 ? 1 : 0.1,
    PARTICLE_POPULATION_CEILING: 1200 * area,
    FLUID_GRID_SIZE_CONTROL: fieldSize,
    FLUID_REFERENCE_SIZE: 96,
    NEWBORN_STIFFNESS_WORLD_REF_DIM: 1200 * scale,
    globalLightMultiplier: rules >= EPOCH_RULES
      ? (resume?.controls?.light ?? controls.light) / 100 * (initialEpoch?.light ?? 1) : controls.light / 100,
    solarCompetition: 1,
    globalNutrientMultiplier: 1,
    GLOBAL_MUTATION_RATE_MODIFIER: (resume?.controls?.mutation ?? controls.mutation) / 100,
  };
  const rng = mulberry32(seed);
  // Adapter setup can yield while another basin is running. Give the water
  // solver its own dimensions and constants before waiting for a device.
  const fluid = await createFlow({ ...config, ...settings }, { gpu });
  if (settings.DRY_LAND) {
    const { land, elevation } = islands(seed, fluid);
    fluid.elevation = elevation;
    fluid.setLand(land);
  }
  const state = createWorldState({ fluidField: fluid });
  beforeBind?.(fluid);

  // Legacy body methods read the active profile and runtime bindings. Only
  // touch these between synchronous operations, never across an await.
  // Define new keys together to keep config on V8's fast property path.
  Object.defineProperties(config, Object.getOwnPropertyDescriptors(settings));
  initializeSpatialGrid(state, config);
  if (resume) {
    // Allocate only the field storage. Restoration consumes no organism
    // constructors, initial population or random draws.
    for (const name of ['lightField', 'nutrientField', 'viscosityField'])
      state[name] = new Float32Array(fieldSize ** 2);
  } else initializeEnvironmentMaps(state, { config, rng });
  // Install shared planes before terrain, organisms or the loader
  // take references. Only the world writes them. Metabolic readers check
  // the sampled values again when a cell actually pays for the work.
  if (fluid.solver && rules >= AFFINITY_RULES && globalThis.crossOriginIsolated &&
      typeof SharedArrayBuffer !== 'undefined') {
    for (const name of ['nutrientField', 'lightField']) {
      const field = new Float32Array(new SharedArrayBuffer(state[name].byteLength));
      if (!resume) field.set(state[name]);
      state[name] = field;
    }
    fluid.lightField = state.lightField;
    state.depthField = new Float32Array(new SharedArrayBuffer(state.nutrientField.byteLength));
  }
  const regions = createRegions({ state, config, rng, archipelago, snapshot: resume?.regions });
  // The terrain updates this plane in place, including after a restore.
  if (rules >= MEMBRANE_RULES) fluid.depthField = state.depthField;
  if (rules >= TRACE_RULES) fluid.foodTrace = new Float32Array(fieldSize ** 2);
  const baseNutrients = state.nutrientField.slice();
  // Recover a fraction of the deficit every twelve ticks. Full patches
  // keep their local carrying value and distant bodies have no effect.
  const nutrientRecovery = rules >= 23 ? RECOVERY_SHARE : 0.026;
  const uptake = nutrientFootprint(fluid, rules);
  const exchange = rules >= EXCHANGE_RULES ? new NutrientExchange(fieldSize, uptake) : null;
  if (exchange) Object.defineProperty(state.spatialGrid, 'nutrientExchange', { value: exchange });
  const baseLight = state.lightField.slice();
  // Keep the starting maps intact for geographic comparisons and exact
  // reconstruction. Plankton and local recovery follow the same new slopes.
  const terrain = regions.seabed?.attach(
    baseLight, baseNutrients, config.MIN_NUTRIENT_VALUE, config.MAX_NUTRIENT_VALUE,
  );
  const targetLight = terrain?.light ?? baseLight, targetNutrients = terrain?.nutrients ?? baseNutrients;
  // baseLight describes the clear-water potential used to identify banks.
  // Actual light includes transmission both at startup and during recovery.
  // Restores load the existing shade and depletion after this setup.
  const { transmission } = regions;
  let supply = initialEpoch?.food ?? 1;
  const ambient = transmission || regional ? particleDraws(seed) : null;
  if (transmission) {
    if (!resume) {
      advanceInitialStock(rng, width, height, size.particles, planktonSource(fluid, baseLight, baseNutrients));
      for (let i = 0; i < baseLight.length; i++) state.lightField[i] = baseLight[i] * transmission[i] / 255;
    }
    const flux = planktonFlux(seed, fluid, state.depthField, targetNutrients);
    state.ambientFood = (x, y, draw) =>
      draw() < flux(x, y) * (fluid.climate ? fluid.climate.foodAt(x, y) : supply) *
        // Fertile soil can support stationary food under the same local
        // supply and climate limits. Dry grains still decay in place.
        (fluid.land && rules < TIDAL_FOOD_RULES ? Math.max(0, 1 - 2*groundAt(fluid, x, y)) : 1);
    state.ambientDraw = ambient.next;
  } else if (archipelago) state.ambientFood = planktonSource(fluid, targetLight, targetNutrients);
  fluid.setViscosityField(state.viscosityField);
  if (!resume) initializeParticles(state, {
    config, rng, ParticleClass: Particle, count: size.particles * (transmission ? PROPOSALS : 1),
  });
  if (!resume) {
    const spawnMargin = periodic ? 0 : 19;
    initializePopulation(state, {
      config, rng, SoftBodyClass: Founder, count: size.founders, spawnMargin, newbornDt: DT,
    });
    seedFounderTraits(state.softBodyPopulation, seed, rules);
    if (rules >= 8) {
      spaceInitialPopulation(state.softBodyPopulation, config, mulberry32(seed ^ 0x67d04ab1), spawnMargin);
    }
  }
  const population = state.softBodyPopulation;
  function bindState() {
    syncRuntimeState({ fluidField: fluid, softBodyPopulation: population, mutationStats: state.mutationStats });
  }
  // initializePopulation installs a new population array. Wait for it before
  // binding. A restored population can also receive a new mutation ledger.
  bindState();
  function activate() {
    if (runtimeState.fluidField === fluid && runtimeState.mutationStats === state.mutationStats) return;
    Object.assign(config, settings);
    bindState();
  }
  const descent = createDescent({ rules });
  const coves = coastal ? coastalSites(fluid, state.depthField, seed) : null;
  const reefs = createReefs({ state, config, rng, snapshot: resume?.rocks, coves });
  fluid.reefs = reefs;
  const circulate = coastal && coastalCurrents(fluid, regions.currents, coves);
  if (coastal) {
    fluid.reefDrag = reefDrag(fluid, reefs.rocks);
    fluid.solver?.setReefDrag(fluid.reefDrag);
  }
  const local = rules >= 49 ? organismDraws(seed) : null;
  let survey, cohorts;
  const living = new Map();
  if (rules >= CLASP_RULES) state.claspPass = new ClaspPass();
  const pendingGrips=rules>=PARENT_GRIP_RULES ? [] : null;
  const dispersal = createDispersal({
    genetic, adaptive,
    archipelago,
    onPollination(row,seed,bearer,donor) {
      survey?.pollination(row);
      if (pendingGrips && state.claspPass.rows.length) {
        const record=beginParentGrip(seed,bearer,living.get(donor),state.claspPass.rows);
        if (record) pendingGrips.push(record);
      }
    },
    onLanding: row => survey?.landing(row),
    organismDraws: local,
    state, config, rng, regions, living, maxMotes: dispersalLimit(area, rules),
    pollenSeed: rules >= 48 ? seed : undefined,
  });
  const admissions = rules >= 22 && rules < 26
    ? { limit: config.CREATURE_POPULATION_CEILING, delayedTicks: 0, parentTicks: 0, seedTicks: 0 }
    : undefined;
  const history = [],
    events = [],
    ripples = [];
  const world = {
    ...size,
    bodyScale,
    spawnEyes,
    dyes, planKinds, fieldOrgans,
    ...(state.claspPass && { clasps: state.claspPass.rows }),
    ...(genetic && { controller }),
    rules,
    ...(epochOrigin !== undefined && { epochOrigin }),
    ...(regional && resume?.regionalStart !== undefined && { regionalStart: resume.regionalStart }),
    get recolonization() { return tracker?.report(); },
    get bankRecolonization() { return bankTracker?.report(); },
    ...(initialEpoch && { epochCensus: resume?.epochCensus ?? [] }),
    descent,
    // Optional observation only. Pin at a complete tick boundary, without
    // advancing the random stream, the clock or the intervention revision.
    get passages() { return survey?.report; },
    get cohorts() { return cohorts?.report(); },
    get referenceBanks() { return survey?.banks; },
    get bankArrival() { return survey?.bankArrival; },
    startPassages() {
      if (!archipelago || rules < 78 || survey) throw new Error('Crossing survey unavailable.');
      survey = passageSurvey(world);
      return world.tick;
    },
    ancestralRegions: undefined,
    pinAncestry() {
      world.ancestralRegions = pinAncestralRegions(world);
      return world.tick;
    },
    clearAncestry() {
      world.ancestralRegions = undefined;
    },
    reefs,
    rocks: reefs.rocks,
    dispersal,
    regions,
    terrain,
    ...(rules >= SOLUTE_RULES && { targetNutrients }),
    state,
    fluid,
    seed,
    habitat,
    controls,
    population,
    living,
    history,
    events,
    ripples,
    // Recovery maps and the exact PRNG cursor belong to this world.
    checkpoint: {
      rng,
      // Keep older archive streams identical when replaying recorded runs.
      motorSamples: resume ? resume.motorSamples === true : rules >= 26,
      // Earlier rules stored directional examples. Preserve that record for
      // exact replays, and derive the paired view only at a survey boundary.
      setSurvey(report) {
        world.divergence = descent.survey(report, world.tick);
        this.divergence = rules < 5 ? report : world.divergence;
      },
      baseNutrients,
      baseLight,
      passageSnapshot: () => survey?.snapshot(),
      cohortSnapshot: () => cohorts?.snapshot(),
      restoreCohorts(saved) {
        if (rules < 97 || cohorts || !validBasinCohorts(saved?.report, world.tick, world.births))
          throw new Error('Invalid birth history in checkpoint.');
        cohorts = lifeCohorts(world, saved);
      },
      restorePassages(saved) {
        if (!archipelago || rules < 78 || survey) throw new Error('Invalid crossing survey in checkpoint.');
        survey = passageSurvey(world,saved);
      },
      restoreRecolonization(saved, bankSaved) {
        tracker = recolonization(world, saved);
        bankTracker = bankRecolonization(world, bankSaved);
        if (bankSaved !== undefined && !bankTracker) throw new Error('No habitat banks for this history.');
      },
      bankRecolonizationSnapshot: () => bankTracker?.snapshot(),
      recolonizationSnapshot: () => tracker?.snapshot(),
      previousIntake: [0, 0, 0],
      // Another world may be active when this one is saved or restored.
      emissionDebt: 0,
    },
    planFloor: initialPlanFloor(rules, !resume && planFloorEnabled),
    setPlanFloor(enabled, minimum) { setPlanFloor(world,enabled,minimum); },
    paintVersion: 0,
    tick: 0,
    births: 0,
    admissions,
    deaths: 0,
    maxGeneration: 0,
    changed: 0,
    step,
    brush,
    dispose() {
      state.drift?.close();
      releaseBindings(fluid);
      fluid.dispose();
      // A subsequent restore snapshots these legacy bindings for rollback.
      // Release only the references this basin still owns.
      if (runtimeState.fluidField === fluid) runtimeState.fluidField = null;
      if (runtimeState.softBodyPopulation === population) runtimeState.softBodyPopulation = [];
      if (runtimeState.mutationStats === state.mutationStats) runtimeState.mutationStats = {};
    },
  };
  if (regional) {
    fluid.climate = climateFor(world);
    if (resume) fluid.climate.advance(resume.world.tick);
    // Keep the initial stock unchanged. Subsequent arrivals use the local
    // conditions at each proposed position, including outside Archipelago.
    if (!transmission) {
      state.ambientDraw = ambient.next;
      state.ambientFood = (x, y, draw) => draw() < fluid.climate.foodAt(x, y);
    }
  }
  if (!resume && archipelago && rules >= PASSAGE_RULES) world.startPassages();
  const opts = {
    organismDraws: local,
    dispersal,
    admissions,
    config,
    rng,
    ParticleClass: Particle,
    remnantColor: rules >= REMNANT_RULES ? formColorIndex : null,
    maintainCreatureFloor: false,
    maintainParticleFloor: false,
    applySelectedPointPush: false,
    applyEmitters: false,
    captureStepTiming: false,
    captureRemovalDetails: false,
    maxRecentInstabilityDeaths: 16,
  };

  if (rules >= 97 && !resume) cohorts = lifeCohorts(world);

  function register(b) {
    const parent = living.get(b.parentBodyId) ?? b.seedParents?.[0];
    const donor = living.get(b.pollenParentId) ?? b.seedParents?.[1];
    const traits = parent ? compareTraits(parent, b) : null;
    b.observation = {
      tick: world.tick,
      cellMix: cellMix(b),
      offspring: 0,
      ...(rules >= LIFE_RULES && { experience: { choices: 0, updates: 0, first: null } }),
      lastMeal: -100,
      eaten: 0,
      prey: 0,
      change: traits?.description ?? (b.birthOrigin === 'floor_spawn' ? 'Introduced by the population floor' : 'Founder'),
      parent: b.parentBodyId,
      donor: b.pollenParentId ?? null,
      donorRoot: b.pollenRootId ?? null,
      // Keep a short, immutable family record without retaining any dead bodies.
      ancestors: parent
        ? [
            ...parent.observation.ancestors.slice(-3),
            {
              id: parent.id,
              generation: parent.generation,
              change: parent.observation.change,
              cells: parent.blueprintPoints.length,
            },
          ]
        : [],
    };
    if (donor) {
      const journey = dispersal.takeJourney(b, b.observation);
      if (journey) b.observation.journey = journey;
      const bite = dispersal.takeSeedBite(b);
      if (bite) b.observation.seedBite = bite;
    }
    b.observation.descent = descent.birth(b, world.tick);
    if (rules >= PATH_RULES) b.observation.path = startPath(b, b.getAveragePosition(), world);
    if (rules >= MEAL_HISTORY_RULES) beginMeals(world,b);
    regions.register(b);
    world.ancestralRegions?.admit(b);
    living.set(b.id, b);
    if (!parent) return;
    survey?.birth(b);
    if (living.has(parent.id)) {
      recordChild(parent, b.id, donor ? 'seed' : 'direct');
      if (!donor) admitGripBirth(world,b);
      if (rules >= PATH_RULES) markFirstChild(parent, world);
    }
    if (donor && living.has(donor.id)) {
      recordChild(donor, b.id, 'pollen');
      if (rules >= PATH_RULES) markFirstChild(donor, world);
    }
    cohorts?.admit(b);
    world.maxGeneration = Math.max(world.maxGeneration, b.generation);
    if (traits.anatomyChanged) world.changed++;
    events.unshift({
      tick: world.tick,
      root: b.lineageRootId,
      id: b.id,
      text: traits.anatomyChanged || b.planChange ? traits.description : 'Born · Generation ' + b.generation,
    });
    if (events.length > 36) events.pop();
    ripples.push({
      ...b.getAveragePosition(),
      color: pigment(b.lineageRootId),
      tick: world.tick,
      birth: true,
    });
  }

  for (const b of population) {
    b.creatureEnergy = b.currentMaxEnergy * (0.56 + rng() * 0.38);
    // Retain the historical phase draw to keep every later starting reserve
    // paired. A new body starts at the beginning of its own cycle.
    const phase = rng();
    b.ticksSinceBirth = rules >= LIFE_RULES ? 0 : Math.floor(phase * b.effectiveReproductionCooldown);
    register(b);
  }

  function sample() {
    regions.sample(population);
    if (world.tick % 120 === 0) world.checkpoint.setSurvey(descent.sample(population, world.tick));
    const roots = new Set(population.map((b) => b.lineageRootId));
    // Removed bodies transfer their lifetime counters to the world. Differences
    // of these totals capture meals even when a predator dies between samples.
    const { photosynthesis, eating, predation } = state.globalEnergyGains;
    const total = [photosynthesis, eating, predation];
    for (const b of population) {
      total[0] += b.energyGainedFromPhotosynthesis;
      total[1] += b.energyGainedFromEating;
      total[2] += b.energyGainedFromPredation;
    }
    const intake = total.map((v, i) => Math.max(0, v - world.checkpoint.previousIntake[i]));
    world.checkpoint.previousIntake = total;
    history.push({ tick: world.tick, count: population.length, roots: roots.size, intake });
    if (history.length > 121) history.shift();
  }
  if (!resume) {
    sample();
    if (initialEpoch) noteEpoch(world, initialEpoch);
    if (regional) world.checkpoint.restoreRecolonization();
  }

  // Passive inflow feeds the detritus cycle. Dead bodies return a few edible particles.
  function feed(x, y, count, spread, source = rng) {
    for (let i = 0; i < count && state.particles.length < config.PARTICLE_POPULATION_CEILING; i++) {
      const a = source() * Math.PI * 2,
        r = Math.sqrt(source()) * spread;
      const px = periodic ? wrap(x + r * Math.cos(a), width) : Math.max(2, Math.min(width - 2, x + r * Math.cos(a)));
      const py = periodic ? wrap(y + r * Math.sin(a), height) : Math.max(2, Math.min(height - 2, y + r * Math.sin(a)));
      const p = withRandomSource(source, () => new Particle(px, py, fluid));
      if (rules >= PLANKTON_RULES) loadPlankton(p, state, rules);
      state.particles.push(p);
    }
  }

  /** Local interventions affect the same fields sampled by SoftBody. */
  function brush(tool, x, y, dx = 0, dy = 0) {
    activate();
    world.paintVersion++;
    if (periodic) {
      x = wrap(x, width);
      y = wrap(y, height);
      dx = wrapDelta(dx, width);
      dy = wrapDelta(dy, height);
    }
    if (tool === 'feed') {
      if (rules < 36) return feed(x, y, 15, 17);
      // Isolate user-added particles from pollen, growth and other
      // decisions. Both the tick and intervention serial survive a save.
      const words = new Uint32Array(4), serial = world.paintVersion;
      philox4x32(world.tick | 0, (world.tick / 2 ** 32) | 0, serial | 0, (serial / 2 ** 32) | 0,
        seed | 0, 0x46454544, words);
      return feed(x, y, 15, 17, mulberry32(words[0]));
    }
    const cx = Math.floor(x / fluid.scaleX),
      cy = Math.floor(y / fluid.scaleY);
    const radius = tool === 'shade' ? 9 : 4;
    for (let j = -radius; j <= radius; j++)
      for (let i = -radius; i <= radius; i++) {
        const weight = 1 - (i * i + j * j) / (radius * radius);
        const gx = cx + i,
          gy = cy + j;
        if (weight <= 0 || (!periodic && (gx < 0 || gy < 0 || gx >= fluid.size || gy >= fluid.size))) continue;
        const index = fluid.IX(gx, gy);
        if (tool === 'shade') state.lightField[index] *= 1 - weight * 0.98;
        if (tool === 'stir') {
          fluid.addVelocity(gx, gy, (dx * 0.14 - j * 0.42) * weight, (dy * 0.14 + i * 0.42) * weight);
          fluid.addDensity(gx, gy, 63, 175, 249, weight * 360);
        }
      }
  }

  function observeBody(b) {
    const previous = b.observation?.regionId;
    if (periodic) wrapBody(b, width, height);
    if (!b.observation) register(b);
    else {
      const center = regions.track(b);
      if (rules >= PATH_RULES && center) extendPath(b.observation.path, center, world.tick - b.observation.tick, world, b);
      if (rules >= MEAL_HISTORY_RULES) closeMealTick(world,b,world.tick - b.observation.tick);
    }
    tracker?.observe(b, previous);
    bankTracker?.observe(b, previous);
    const obs = b.observation;
    if (b.energyGainedFromEating > obs.eaten || b.energyGainedFromPredation > obs.prey) {
      obs.lastMeal = world.tick;
      obs.eaten = b.energyGainedFromEating;
      obs.prey = b.energyGainedFromPredation;
    }
  }

  if (rules >= BALANCE_RULES) state.spatialGrid.observeLightLoss = (body, lost) => {
    body.observation.path.lostLight += lost;
  };
  if (rules>=WASH_HISTORY_RULES) state.spatialGrid.recordWash=(a,p,b,q,mask,cost,before,after)=>{
    recordWash(world.tick,a,p,b,q,mask,cost,before,after);
  };
  if (rules>=GRIP_COMBAT_RULES) state.spatialGrid.observePartnerWound=(a,b,p,q,removed,credited,thorn)=>{
    recordPartnerWound(world.tick,a,b,removed,credited,thorn);
    state.spatialGrid.observeWashedBite?.(a,p,b,q,removed,thorn);
  };

  function step() {
    if (fluid.transportPending) throw new Error('Await fluid.settled() before advancing the next nutrient step.');
    if (rules >= AFFINITY_RULES && fluid.solver?.pending.size)
      throw new Error('Await fluid.settled() before the next dye transport step.');
    activate();
    config.particleEmissionDebt = world.checkpoint.emissionDebt;
    world.tick++;
    const t = world.tick * DT;
    config.EXPLORATION_SEED = seed >>> 0;
    if (regional) fluid.climate.advance(world.tick);
    const epoch = initialEpoch ? epochAt(seed, world.tick, epochOrigin) : null;
    config.globalLightMultiplier = controls.light / 100 * (epoch?.light ?? 1);
    supply = epoch?.food ?? 1;
    if (epoch || regional) {
      settings.globalLightMultiplier = fluid.config.globalLightMultiplier = config.globalLightMultiplier;
      // An imported colony grew under unlimited diffuse light. Phase in the
      // budget without a discontinuity on its first day under the new sky.
      if (epochOrigin !== undefined) config.solarCompetition = solarCompetitionAt(world.tick, epochOrigin);
    }
    // Resource competition stays local. A crowded coast must not starve
    // communities thousands of units away.
    config.globalNutrientMultiplier = 1;
    config.GLOBAL_MUTATION_RATE_MODIFIER = controls.mutation / 100;
    ambient?.start(world.tick);
    config.PARTICLES_PER_SECOND = (42 * area * controls.food) / 100 * (transmission ? PROPOSALS : supply);
    for (const { gx, gy, phase, rate, strength } of regions.currents) {
      const a = phase + rate * t,
        f = strength * controls.current * 0.002;
      fluid.addVelocity(gx, gy, f * Math.cos(a), f * Math.sin(a));
    }
    if (circulate) circulate(t, controls.current);
    // Use one completed snapshot, including outstanding deposits, before
    // either the parallel CPU or WebGPU solver takes ownership of the water.
    const isolatedWater = !opts.applyEmitters && !opts.applySelectedPointPush &&
      !config.LANDSCAPE_DYE_EMITTERS_ENABLED && !config.LANDSCAPE_VELOCITY_EMITTERS_ENABLED &&
      config.FLUID_STEP_EVERY_N_TICKS === 1;
    if (dyes && rules >= AFFINITY_RULES) {
      // Synchronous probes need the exact transferred mass before bodies
      // move. Ordinary displays only need each tissue's active colors.
      if (isolatedWater && fluid.solver?.prepareDye && !state.spatialGrid.observeDyeTransport)
        fluid.solver.prepareDye(population, world.tick);
      else transportDye(fluid, population, DT, world.tick, state.spatialGrid);
    }
    if (fluid.overlap && isolatedWater)
      fluid.overlap.launch(DT);
    if (terrain && world.tick % TERRAIN_INTERVAL === 0) terrain.refresh(world);
    if (world.tick % RECOVERY_INTERVAL === 0) {
      for (let i = 0; i < baseLight.length; i++) {
        state.nutrientField[i] += (targetNutrients[i] - state.nutrientField[i]) * nutrientRecovery;
        const light = transmission ? targetLight[i] * transmission[i] / 255 : targetLight[i];
        state.lightField[i] += (light - state.lightField[i]) * 0.012;
      }
      if (!exchange) for (const b of population)
        drawNutrients(state.nutrientField, fluid, uptake, b.getAveragePosition(), b.massPoints.length);
    }
    // Preserve the last location before senescence removes the final cell.
    for (const b of population)
      if (b.absoluteAgeTicks >= config.NODE_MAX_AGE_TICKS_MIN - 1) {
        b.observation.lastPosition = b.getAveragePosition();
      }
    const delayedBefore = admissions && admissions.parentTicks + admissions.seedTicks;
    exchange?.begin(state.spatialGrid);
    const result = withRandomSource(rng, () => stepWorld(state, DT, opts));
    const birthTurns = beginBirthTurns(world,result.reproductionTelemetry.successfulParents);
    if (rules >= GRIP_HISTORY_RULES && state.claspPass.links.length)
      recordGrips(state.claspPass.links,world.tick,birthTurns);
    if (pendingGrips?.length) {
      for (const record of pendingGrips) finishParentGrip(record,state.claspPass.rows);
      pendingGrips.length=0;
    }
    exchange?.finish(state.nutrientField, DT);
    world.checkpoint.emissionDebt = config.particleEmissionDebt;
    if (admissions && admissions.parentTicks + admissions.seedTicks > delayedBefore) admissions.delayedTicks++;
    reefs.step(DT, dispersal.motes, regions, observeBody);
    world.births += result.spawnTelemetry.reproductionBirths;
    world.deaths += result.removedCount;
    for (const { bodyId } of result.removedBodies) {
      const b = living.get(bodyId);
      if (!b) continue;
      const { x, y } = b.massPoints.length ? b.getAveragePosition() : (b.observation.lastPosition ?? {});
      if (Number.isFinite(x + y)) {
        if (rules >= 15) recycle(b, state, config, local ? local.recycle(b.id, state.simulationStep) : rng, DT);
        else feed(x, y, Math.min(5, b.blueprintPoints.length), 6);
        ripples.push({ x, y, color: pigment(b.lineageRootId), tick: world.tick, birth: false });
      }
      descent.death(bodyId);
      regions.remove(b);
      cohorts?.death(b);
      living.delete(bodyId);
    }
    if (rules >= CLOSING_REACH_RULES) finishGrowthSupports(world,finishReserveSample);
    state.spatialGrid.observeFood?.finishEncounters?.(world);
    maintainPlanFloor(world, observeBody);
    cohorts?.endTick();
    world.ancestralRegions?.settle(population, dispersal.motes);
    survey?.retire();
    while (ripples.length && world.tick - ripples[0].tick > 48) ripples.shift();
    if (world.tick % 15 === 0) sample();
    if (epoch) noteEpoch(world, epoch);
    tracker?.finish();
    bankTracker?.finish();
    // The next sensory pass sees the transported stock. Recovery above
    // stays local to the bed and is deliberately outside this transfer.
    if (rules >= SOLUTE_RULES && world.tick % TRANSPORT_INTERVAL === 0) {
      if (fluid.foodTrace) releaseFoodTrace(fluid, state.particles);
      fluid.carry(state.nutrientField, fluid.foodTrace);
    }
  }
  startSeverView(world);
  return world;
}
