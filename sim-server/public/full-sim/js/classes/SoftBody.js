import { articulate } from './jawDrive.mjs';
import { JAW_RULES, copyJawGenes } from './jawGenes.mjs';
import { WaterContact, waterSettings, publishContact, clipWake, rigidShare } from './waterContact.mjs';
import { FOOT_RULES } from '../engine/land.mjs';
import { exposedRate, footing, footStroke, submerged } from '../engine/footing.mjs';
import { TOUCH_RULES } from './touchResponse.mjs';
import { localPower, setLocalPower } from './tissuePower.mjs';
import { LOCAL_ENERGY_RULES, creditLocal, spendLocal, availableLocal, openLocal } from '../engine/localEnergy.mjs';
import { LATE_POLICY_RULES, retainLatePolicy } from './policySnapshot.mjs';
import { FRINGE_RULES, fringeUpkeep, feedingRadius } from './mouthFringe.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES, expressedRenewal, renewCell } from './renewal.mjs';
import { RECYCLING_RULES, collectionRate, machineryCost, materialPrice, reclaimCapacity, retained, reuseFraction } from './recycling.mjs';
import { RATE_STRIDE, PRICE, REUSED, UPKEEP, RESISTANCE, NEXT_STOCK, matchesRate } from '../engine/metabolicRates.mjs';
import { PROVISION_RULES, SITE_PAYMENT_RULES, FOOD_YIELD, emptyProvisions, packMeal, needed, sitePayment, spendProvisions } from './provisions.mjs';
import { harvestLight, inDeepWater } from '../engine/deepPassage.mjs';
import { MEMBRANE_RULES, acclimate, basalRate, maintenancePrice, membraneUpkeep, transport } from './membrane.mjs';
import { INVESTMENT_RULES, invest } from './investment.mjs';
import { MATERIAL_AXIS_RULES, inheritedHeading, materialHeading } from './materialAxis.mjs';
import { duplicateArm } from '../engine/duplicateArm.mjs';
import { FRAME_RULES, DUPLICATION_RULES, BUD_RULES, RAY_RULES, frameSite } from '../engine/embryonicStroke.mjs';
import { varyShaftFork } from '../engine/forkMutation.mjs';
import { SHAFT_FORK_RULES, validForkSite } from '../engine/shaftForks.mjs';
import { varyFrameBuds } from '../engine/frameBuds.mjs';
import { nearJoin, seamSight } from './periodicSenses.mjs';
import { PERIODIC_RULES, wrapDelta, binRuns } from '../engine/topology.mjs';
import { ELASTIC_RULES, elasticSteps, advanceElastic } from '../engine/elasticSteps.mjs';
import { SEQUENCE_RULES } from '../engine/sequenceGene.mjs';
import { proposeStage } from '../engine/stageGrowth.mjs';
import { activeStroke, STROKE_RULES } from '../engine/growthStroke.mjs';
import { MOUNT_RULES } from '../engine/mountGene.mjs';
import { RETURN_RULES, returnIndex } from '../engine/growthReturn.mjs';
import { proposeStrokes } from '../engine/strokeField.mjs';
import { compactGrowth, growthPairs, copyProfile, growthNodeTypes } from './growthPairs.mjs';
import { instructionGrowthChance, attempts, planGrowCopy, editProgram, varyAttempts, validPeriod, varyPeriods } from '../engine/developmentTiming.mjs';
import { FAMILY_RULES, temporalUnits, initialGene, varyGene } from './temporal.mjs';
import { contactCandidates } from './contactCandidates.mjs';
import { bodyPrefix, reserveBody, prepareHeader } from './bodySlots.mjs';
import { createBirthSpace, nearbyBirth } from '../engine/birthSpace.mjs';
import { selfContact, supportLoad } from '../engine/selfContact.mjs';
import { reflectAtWalls } from '../engine/arenaWalls.mjs';
import { braceSkew, splitBrace } from '../engine/growthShape.mjs';
import { cleanSite, expression, mutateSites } from '../engine/developmentLoci.mjs';
import { buildTissue } from './tissue.mjs';
import { AFFINITY_RULES, seedAffinities, affinityUpkeep } from './dyeAffinity.mjs';
import { LOCAL_COAT_RULES, seedCoatTargets, SURFACE_RULES, validSurface } from './surfaceGenes.mjs';
import { feedLinks } from '../engine/linkFeeding.mjs';
import { LINK_RULES, MOUTH_LINK_RULES } from '../engine/linkTissue.mjs';
import { maintainLinks } from '../engine/linkMetabolism.mjs';
import { FANG_PASS_RULES } from '../engine/fangPass.mjs';
import { FANG_BIAS_RULES, FANG_CONTROL_RULES, hasFangOutput, moveFang } from './fangControl.mjs';
import { WEAPON_RULES, seedWeapons, setWeaponGenes, isThorn,
    isSurfaceThorn, tissueBasalRate, FANG_UPKEEP_RULES, surfaceThornCost } from './weaponGenes.mjs';
import { MOTOR_GAIN_RULES, copyMotorGains } from './motorGains.mjs';
import { KIN_RULES } from './kinGene.mjs';
import { CLASP_RULES, seedClaspGenes, setClaspGenes } from './claspGenes.mjs';
import { RESPONSE_RULES, copyResponse, seedResponse, validResponse } from './membraneResponse.mjs';
import { TOOTH_REACH, toothAxis, considerSurface, exposed, strike, depositShell } from './livingSurface.mjs';
import config from '../config.js';
import { varyGeometry, canAttach } from '../engine/inheritedGeometry.mjs';
import { copyLinkGenes, linksCost, seedLinks, varyLinks } from '../engine/linkGenes.mjs';
import { varyBrace } from '../engine/braces.mjs';
import { varyJoints } from '../engine/intercalation.mjs';
import { reproductionWait, roundCooldown, varyOrganGenes } from '../engine/germline.mjs';
import { advanceMaturation, growthReference, startMaturation } from '../engine/maturation.mjs';
import { NECTAR_RULES, retainNectar } from '../engine/nectar.mjs';
import { RESERVOIR_RULES, reserveDye } from '../engine/reservoir.mjs';
import { tryRegeneration } from '../engine/regeneration.mjs';
import { budSite, carryBud, clearGrowthSite, growthFrame, reflectSite } from '../engine/growthSites.mjs';
import { applyBends, bending, bindBends, varyBending } from '../engine/bending.mjs';
import { branchGenes, duplicateBranch, mutateBranchGenes } from '../engine/branches.mjs';
import { applyLinkDrag } from '../engine/linkDrag.mjs';
import { FLEXION_RULES, developFlexors, activateFlexion, validFlexGene } from '../engine/flexion.mjs';
import { varySegments } from '../engine/segmentMutation.mjs';
import { SEGMENT_RULES, validSegmentSite } from '../engine/segmentPlan.mjs';
import { PLAN_KINDS, classifyPlan } from '../engine/planKind.mjs';
import { ORGAN_PATTERN_RULES, varyPattern } from '../engine/organPattern.mjs';
import { forage, varyAnatomy } from '../engine/foraging.mjs';
import {convexHull, Vec2} from '../utils.js';
import { NodeType, RLRewardStrategy, RLAlgorithmType, EyeTargetType, MovementType } from './constants.js';
import {MassPoint} from "./MassPoint.js";
import { MAX_PARTICLE_RADIUS, takeFood } from './Particle.js';
import { PLANKTON_RULES, foodConcentration, grainMass } from './plankton.mjs';
import {Spring, assignBudMuscle} from "./Spring.js";
import {Brain} from "./Brain.js";
import { applyGeneticMotion, scheduleMotor } from './geneticMotion.mjs';
import { pruneDeferred } from './pruneDeferred.mjs';
import { localUnits } from './tissuePolicy.mjs';
import { ensurePolicyOrigin, setOrganLoci } from './neuralInheritance.mjs';
import { SEED_SIGHT_RULES } from './seedPigment.mjs';
import { incidentLight, sightCandidate, exposeEye, adaptEye } from './organSenses.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES, EYE_UPKEEP_RULES } from './receptorGenes.mjs';
import { aimEyes } from './eyeAperture.mjs';
import { receiveMeal, UPTAKE_RULES } from './uptake.mjs';
import { MIN_RESPONSE, receptorGain } from './photoreceptor.mjs';

// Only immutable, decoded worker meshes hold this cache. The live animal
// can grow, lose a limb or be pinned and always uses its current topology.
export const residentTopology = Symbol();

// Shared only during synchronous local interactions. No object references.
const contactRuns = [];
import { shedDisconnected } from './connectivity.mjs';
import { compactTissue } from '../engine/sever.mjs';
import { noteFeeding, WAKE, TOUCH, ATE } from './firstMeals.mjs';
import { setMotorFlow } from './motorFlow.mjs';
import { GRIP_SWITCHED, LATCH_RULES, NODE_EVALUATED, GRIP_EVALUATED } from './gripLatch.mjs';
import { AGING_FIELD_RULES, AGING_JET_RULES, senescenceScale } from './senescence.mjs';
import { tissueActivity, feedingActivity, chemistryMaintenance, chemicalUnits } from './dyeChemistry.mjs';
import { Propulsion, varyCoupling, STROKE_GATE_RULES, JET_MIN_EFFORT, SWIMMER_MIN_STRENGTH, motorCapacity, swimStrength } from './propulsion.mjs';
import { capacity, varyMuscles, activateMuscles, debitMuscleWork } from './muscles.mjs';
import { runtimeState } from "../engine/runtimeState.js";
import {
    computeGrowthPopulationThrottle,
    computeGrowthSizeCostMultiplier
} from '../engine/growthControls.mjs';
import {
    computeDensityFertilityScale,
    evaluateResourceCoupling,
    applyReproductionResourceDebit
} from '../engine/reproductionControls.mjs';

// Reuse the counter names. Each body still owns its evaluations and skips.
const nodeKeys = [];
for (const type of Object.values(NodeType)) nodeKeys[type] = `node_${type}`;

function reproductionTile(fluid, x, y) {
    return fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
}

// Older archives coerced null to 0, favoring fangs even for an untargeted GROW.
function growthTarget(value) {
    if (config.EVOLUTION_RULES >= 7) {
        return growthNodeTypes(config).includes(value) ? value : null;
    }
    return Number.isFinite(Number(value)) ? Math.floor(Number(value)) : null;
}

// Feet sort after the two field organs. A numeric upper bound alone
// cannot exclude those roles on a land map when copying a donor branch.
function excludedField(type) {
    return config.FIELD_ORGANS_ENABLED === false && (type === NodeType.ATTRACTOR || type === NodeType.REPULSOR);
}

function blueprintType(value) {
    const type = Math.floor(Number(value));
    if (!Number.isFinite(type) || excludedField(type)) return NodeType.EATER;
    return Math.max(NodeType.PREDATOR, Math.min(growthNodeTypes(config).at(-1), type));
}

// Sanitizing the parent has already detached every weight and age interval.
// Only small instruction records still need the old JSON conversions (such
// as omitting an invalid site). Preserve the full conversion for imported
// range labels with nested data and type IDs carrying a negative zero.
function prepareGrowthMutation(genome) {
    const ordinary = profile =>
        profile.distanceRangeWeights.every(range => typeof range.key === 'string') &&
        profile.newNodeTypeWeights.every(entry => !Object.is(entry.nodeType, -0)) &&
        profile.anchorNodeTypeWeights.every(entry => !Object.is(entry.nodeType, -0));
    if (!ordinary(genome) || !genome.growthStages.every(stage => ordinary(stage.profile))) {
        return JSON.parse(JSON.stringify(genome));
    }
    genome.growthPlan = JSON.parse(JSON.stringify(genome.growthPlan));
    genome.growthProgram = JSON.parse(JSON.stringify(genome.growthProgram));
    return genome;
}

function randomGrowthTarget() {
    if (Math.random() >= 0.5) return null;
    if (config.EVOLUTION_RULES >= 7) {
        const types = growthNodeTypes(config);
        return types[Math.floor(Math.random() * types.length)];
    }
    return Math.floor(Math.random() * 11);
}

const DYE_AFFINITY_KEYS = ['EATER', 'PREDATOR', 'PHOTOSYNTHETIC', 'SWIMMER', 'JET', 'EMITTER'];

// Calibrate formerly independent draws to the same 80% reference in all
// habitats. At reference strength keep every old draw and result unchanged.
const MUTATION_REFERENCE = 0.8;
function variationScale() {
    return config.EVOLUTION_RULES >= 32 ? config.GLOBAL_MUTATION_RATE_MODIFIER / MUTATION_REFERENCE : 1;
}

// Flooring an arbitrarily small signed change loses a tick half the time.
// Below the reference thin whole interval proposals instead. Conditional on
// a hit the same uniform draw supplies the original signed perturbation.
function varyInterval(value, amount, reference, scale) {
    const draw = Math.random();
    if (scale >= 1) return value * (1 + (draw - 0.5) * 2 * amount);
    if (draw >= scale) return value;
    return value * (1 + (draw / scale - 0.5) * 2 * reference);
}

function validGrowthRegister(value) {
    return Number.isInteger(value) && value >= -100000 && value <= 100000 && !Object.is(value, -0);
}

function clampNumber(value, lo, hi) {
    const n = Number(value);
    if (!Number.isFinite(n)) return lo;
    return Math.max(lo, Math.min(hi, n));
}

function computeHueFromRgb(r, g, b) {
    const rn = clampNumber(r, 0, 255) / 255;
    const gn = clampNumber(g, 0, 255) / 255;
    const bn = clampNumber(b, 0, 255) / 255;

    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    if (d <= 1e-8) return 0;

    let h = 0;
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = ((bn - rn) / d) + 2;
    else h = ((rn - gn) / d) + 4;

    h /= 6;
    if (h < 0) h += 1;
    return h;
}

function circularHueDistance(a, b) {
    const da = Math.abs((Number(a) || 0) - (Number(b) || 0));
    return Math.min(da, 1 - da);
}

// Internal dye samples belong to one body. Diagnostic calls always get
// independent snapshots, even when the simulation advances again.
const dyeSamples = new WeakMap();
const clearWater = Object.freeze({
    r: 0, g: 0, b: 0, intensity: 0, hue: 0, saturation: 0,
    match: .5, preferredMatch: .5, response: 0, overexposure: 0, emitterInhibitionScale: 1,
});
const motorSchedules = new WeakMap();

// Prepare the restored layout for each type on first use. Frequent counters
// can take fractions even when all of their initial values are integers.
const preparedHeaders = new WeakMap();

// --- SoftBody Class ---
export class SoftBody {
    // Use the same layout for restored adults and new offspring.
    // The reader supplies every field. Skip construction and random draws.
    static #restore = Symbol();
    static forRestore() {
        return new SoftBody(SoftBody.#restore);
    }

    constructor(id, initialX, initialY, creationData = null, isBlueprint = false, inheritedPolicy = undefined, founderPlan = undefined) {
        if (id === SoftBody.#restore) return;
        this.id = id;
        this.massPoints = [];
        this.springs = [];
        this.nutrientField = null;
        this.lightField = null;
        this.particles = null;
        this.spatialGrid = null;

        // The birth record stays with this organism and never becomes a gene.
        if (config.EVOLUTION_RULES >= 28) this.planChange = null;
        if (config.EVOLUTION_RULES >= 41) this.bends = null;

        // Genetic blueprint
        this.blueprintPoints = []; // Array of { relX, relY, radius, mass, nodeType, movementType, dyeColor, canBeGrabber, neuronDataBlueprint, activationIntervalGene, predatorRadiusGene }
        this.blueprintSprings = []; // Array of { p1Index, p2Index, restLength, isRigid, activationIntervalGene } (indices refer to blueprintPoints)

        this.isUnstable = false;
        // First fatal condition assigned during lifetime (used by instability telemetry).
        this.unstableReason = null;
        this.unstableReasonDetails = null;
        this.ticksSinceBirth = 0;
        this.absoluteAgeTicks = 0;
        this.canReproduce = false;
        this.shapeType = creationData ? creationData.shapeType : Math.floor(Math.random() * 3);
        this.justReproduced = false; // New: Flag for reproduction reward

        // Lifecycle provenance metadata for instability diagnostics.
        this.birthOrigin = 'unknown';
        this.parentBodyId = null;
        this.lineageRootId = Number.isFinite(Number(id)) ? Number(id) : null;
        this.generation = 0;
        this.reproductionEventsCompleted = 0;
        this.ticksSinceLastReproduction = null;

        this.energyGainedFromPhotosynthesis = 0;
        this.energyGainedFromEating = 0;
        this.energyGainedFromPredation = 0;

        // New: Energy cost accumulators
        this.energyCostFromBaseNodes = 0;
        this.energyCostFromEmitterNodes = 0;
        this.energyCostFromEaterNodes = 0;
        this.energyCostFromPredatorNodes = 0;
        this.energyCostFromNeuronNodes = 0;
        this.energyCostFromSwimmerNodes = 0;
        this.energyCostFromPhotosyntheticNodes = 0;
        this.energyCostFromGrabbingNodes = 0;
        this.energyCostFromEyeNodes = 0;
        this.energyCostFromJetNodes = 0;
        this.energyCostFromAttractorNodes = 0;
        this.energyCostFromRepulsorNodes = 0;

        this.currentMaxEnergy = config.BASE_MAX_CREATURE_ENERGY; // Initial placeholder
        this.blueprintRadius = 0; // New: Approximate radius based on blueprint points

        // Node counts for brain initialization optimization
        this.numEmitterNodes = 0;
        this.numSwimmerNodes = 0;
        this.numEaterNodes = 0;
        this.numPredatorNodes = 0;
        this.numEyeNodes = 0;
        this.numJetNodes = 0;
        this.numPotentialGrabberNodes = 0;
        this.numAttractorNodes = 0;
        this.numRepulsorNodes = 0;
        if (config.EVOLUTION_RULES >= FOOT_RULES) this.numFootNodes = 0;

        this.failedReproductionCooldown = 0; // New: Cooldown after a failed reproduction attempt
        this.energyGainedFromPhotosynthesisThisTick = 0; // New: Photosynthesis gain in the current tick

        // Growth/development state (new): creatures can probabilistically add nodes over lifetime.
        this.growthGenome = null;
        this.growthProgramState = null;
        this.growthProgramNoveltyScore = 0;
        this.growthCooldownRemaining = 0;
        this.growthEventsCompleted = 0;
        this.growthNodesAdded = 0;
        this.totalGrowthEnergySpent = 0;
        this.growthSuppressedByPopulation = 0;
        this.growthSuppressedByEnergy = 0;
        this.growthSuppressedByCooldown = 0;
        // Growth telemetry (new): make non-growth outcomes observable in soak/UI diagnostics.
        this.growthSuppressedByMaxPoints = 0;
        this.growthSuppressedByNoCapacity = 0;
        this.growthSuppressedByChanceRoll = 0;
        this.growthSuppressedByPlacement = 0;
        this.nnTopologyVersion = 0;
        this.rlBufferResetsDueToTopology = 0;

        // Reproduction control telemetry (new): observability for density/resource coupling.
        this.reproductionSuppressedByDensity = 0;
        this.reproductionSuppressedByResources = 0;
        this.reproductionSuppressedByFertilityRoll = 0;
        this.reproductionSuppressedByDye = 0;
        this.reproductionResourceDebitApplied = 0;

        // Heritable dye ecology genes/state (new): color niche + response profile.
        this.dyePreferredHue = Math.random();
        this.dyeHueTolerance = 0.2;
        this.dyeResponseGain = 1.0;
        this.dyeResponseSign = 1;
        this.dyeNodeTypeAffinity = {};
        this.lastDyeEcologyState = null;

        // Growth telemetry (new): track dye-driven suppression independently.
        this.growthSuppressedByDye = 0;

        // Actuation telemetry (new): evaluative throttling observability.
        this.actuationEvaluations = 0;

        // Fluid coupling telemetry (new): explicit two-way coupling observability for GPU shadow path and CPU path.
        this.fluidCouplingCarryDisplacement = 0;
        this.fluidCouplingSoftCarryDisplacement = 0;
        this.fluidCouplingRigidCarryDisplacement = 0;
        this.fluidCouplingDragForce = 0;
        this.fluidCouplingSoftDragForce = 0;
        this.fluidCouplingRigidDragForce = 0;
        this.fluidCouplingBodyToFluidImpulse = 0;
        this.fluidCouplingSwimToFluidImpulse = 0;
        this.fluidCouplingSoftFeedbackImpulse = 0;
        this.fluidCouplingRigidFeedbackImpulse = 0;
        this.fluidCouplingSamples = 0;
        this.actuationSkips = 0;
        this.actuationEvaluationsByNodeType = {};
        this.actuationSkipsByNodeType = {};
        this.actuationIntervalSamples = 0;
        this.actuationIntervalTotal = 0;
        this.energyCostFromActuationUpkeep = 0;
        this.energyCostFromActuationEvents = 0;

        // Edge-length hard-cap telemetry (optional geometric projection guardrail).
        this.edgeLengthClampEvents = 0;
        this.edgeLengthClampTotalCorrection = 0;
        this.edgeLengthClampMaxRatioBefore = 0;

        // Motion guard telemetry (acceleration / implicit-velocity clamps and force sanitization).
        this.motionGuardAccelerationClampEvents = 0;
        this.motionGuardVelocityClampEvents = 0;
        this.motionGuardNonFiniteForceResets = 0;
        this.motionGuardPositionResets = 0;
        this.motionGuardMaxAccelerationBefore = 0;
        this.motionGuardMaxVelocityBefore = 0;

        // Rigid-constraint projection telemetry.
        this.rigidConstraintProjectionCorrections = 0;
        this.rigidConstraintProjectionMaxRelativeError = 0;

        // Initialize heritable/mutable properties
        if (isBlueprint && creationData) {
            // --- CREATION FROM IMPORTED BLUEPRINT ---
            const blueprint = creationData;
            this.birthOrigin = 'imported_blueprint';
            this.parentBodyId = null;
            this.lineageRootId = Number.isFinite(Number(this.id)) ? Number(this.id) : null;
            this.generation = 0;
            this.reproductionEventsCompleted = 0;
            this.ticksSinceLastReproduction = null;
            this.stiffness = blueprint.stiffness;
            this.springDamping = blueprint.springDamping;
            this.motorImpulseInterval = blueprint.motorImpulseInterval;
            this.motorImpulseMagnitudeCap = blueprint.motorImpulseMagnitudeCap;
            this.emitterStrength = blueprint.emitterStrength;
            this.emitterDirection = new Vec2(blueprint.emitterDirection.x, blueprint.emitterDirection.y);
            this.numOffspring = blueprint.numOffspring;
            this.offspringSpawnRadius = blueprint.offspringSpawnRadius;
            this.pointAddChance = blueprint.pointAddChance;
            this.springConnectionRadius = blueprint.springConnectionRadius;
            this.jetMaxVelocityGene = blueprint.jetMaxVelocityGene;
            this.reproductionEnergyThreshold = blueprint.reproductionEnergyThreshold;
            this.reproductionCooldownGene = blueprint.reproductionCooldownGene;
            this.defaultActivationPattern = blueprint.defaultActivationPattern;
            this.defaultActivationLevel = blueprint.defaultActivationLevel;
            this.defaultActivationPeriod = blueprint.defaultActivationPeriod;
            this.defaultActivationPhaseOffset = blueprint.defaultActivationPhaseOffset;
            this.rlAlgorithmType = blueprint.rlAlgorithmType;
            this.rewardStrategy = blueprint.rewardStrategy;
            this.growthGenome = this._sanitizeGrowthGenome(blueprint.growthGenome || this._createRandomGrowthGenome());
            this.dyePreferredHue = Number(blueprint.dyePreferredHue);
            this.dyeHueTolerance = Number(blueprint.dyeHueTolerance);
            this.dyeResponseGain = Number(blueprint.dyeResponseGain);
            this.dyeResponseSign = Number(blueprint.dyeResponseSign);
            this.dyeNodeTypeAffinity = blueprint.dyeNodeTypeAffinity || {};
            this._sanitizeDyeEcologyGenes();

            // Directly use the blueprint's structure
            this.blueprintPoints = JSON.parse(JSON.stringify(blueprint.blueprintPoints));
            this.blueprintSprings = JSON.parse(JSON.stringify(blueprint.blueprintSprings));
            this.blueprintPoints.forEach((bp) => {
                bp.activationIntervalGene = this._sanitizeActivationIntervalGene(
                    bp.activationIntervalGene ?? this._randomActivationIntervalGene()
                );
                bp.predatorRadiusGene = this._sanitizePredatorRadiusGene(
                    bp.predatorRadiusGene ?? this._randomPredatorRadiusGene()
                );
            });
            this.blueprintSprings.forEach((bs) => {
                bs.activationIntervalGene = this._sanitizeActivationIntervalGene(
                    bs.activationIntervalGene ?? this._randomActivationIntervalGene()
                );
            });
            this._instantiatePhenotypeFromBlueprint(initialX, initialY);

        } else {
            // --- CREATION FROM PARENT (REPRODUCTION) OR FROM SCRATCH ---
            const parentBody = creationData; // In this case, creationData is the parentBody
            if (parentBody) {
                this.birthOrigin = 'reproduction_offspring';
                this.parentBodyId = Number.isFinite(Number(parentBody.id)) ? Number(parentBody.id) : null;
                this.lineageRootId = Number.isFinite(Number(parentBody.lineageRootId))
                    ? Number(parentBody.lineageRootId)
                    : (Number.isFinite(Number(parentBody.id)) ? Number(parentBody.id) : this.lineageRootId);
                this.generation = Math.max(0, Math.floor(Number(parentBody.generation) || 0) + 1);
                this.reproductionEventsCompleted = 0;
                this.ticksSinceLastReproduction = null;

                this.stiffness = parentBody.stiffness * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER));
                if (this.stiffness !== parentBody.stiffness) runtimeState.mutationStats.springStiffness = (runtimeState.mutationStats.springStiffness || 0) + 1;
                this.springDamping = parentBody.springDamping * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER));
                if (this.springDamping !== parentBody.springDamping) runtimeState.mutationStats.springDamping = (runtimeState.mutationStats.springDamping || 0) + 1;

                const scale = variationScale();
                let oldMotorInterval = parentBody.motorImpulseInterval;
                this.motorImpulseInterval = varyInterval(oldMotorInterval, config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER,
                    config.MUTATION_RATE_PERCENT * MUTATION_REFERENCE, scale);
                if (Math.floor(this.motorImpulseInterval) !== Math.floor(oldMotorInterval)) runtimeState.mutationStats.motorInterval = (runtimeState.mutationStats.motorInterval || 0) + 1;

                let oldMotorCap = parentBody.motorImpulseMagnitudeCap;
                this.motorImpulseMagnitudeCap = parentBody.motorImpulseMagnitudeCap * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER));
                if (this.motorImpulseMagnitudeCap !== oldMotorCap) runtimeState.mutationStats.motorCap = (runtimeState.mutationStats.motorCap || 0) + 1;

                let oldEmitterStrength = parentBody.emitterStrength;
                this.emitterStrength = parentBody.emitterStrength * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER));
                if (this.emitterStrength !== oldEmitterStrength) runtimeState.mutationStats.emitterStrength = (runtimeState.mutationStats.emitterStrength || 0) + 1;

                let oldJetMaxVel = parentBody.jetMaxVelocityGene;
                this.jetMaxVelocityGene = parentBody.jetMaxVelocityGene * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER));
                if (this.jetMaxVelocityGene !== oldJetMaxVel) runtimeState.mutationStats.jetMaxVelocityGene = (runtimeState.mutationStats.jetMaxVelocityGene || 0) + 1;

                let offspringNumChange = (Math.random() < Math.max(0, Math.min(1, config.MUTATION_CHANCE_BOOL * config.GLOBAL_MUTATION_RATE_MODIFIER))) ? (Math.random() < 0.5 ? -1 : 1) : 0;
                this.numOffspring = parentBody.numOffspring + offspringNumChange;
                if (offspringNumChange !== 0) runtimeState.mutationStats.numOffspring = (runtimeState.mutationStats.numOffspring || 0) + 1;

                let oldOffspringSpawnRadius = parentBody.offspringSpawnRadius;
                this.offspringSpawnRadius = parentBody.offspringSpawnRadius * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER * 0.5));
                if (this.offspringSpawnRadius !== oldOffspringSpawnRadius) runtimeState.mutationStats.offspringSpawnRadius = (runtimeState.mutationStats.offspringSpawnRadius || 0) + 1;

                let oldPointAddChance = parentBody.pointAddChance;
                this.pointAddChance = parentBody.pointAddChance * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER * 2));
                if (this.pointAddChance !== oldPointAddChance) runtimeState.mutationStats.pointAddChanceGene = (runtimeState.mutationStats.pointAddChanceGene || 0) + 1;

                let oldSpringConnectionRadius = parentBody.springConnectionRadius;
                this.springConnectionRadius = parentBody.springConnectionRadius * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER));
                if (this.springConnectionRadius !== oldSpringConnectionRadius) runtimeState.mutationStats.springConnectionRadiusGene = (runtimeState.mutationStats.springConnectionRadiusGene || 0) + 1;

                if (parentBody.emitterDirection) {
                    const oldEmitterDirX = parentBody.emitterDirection.x;
                    const angleMutation = (Math.random() - 0.5) * Math.PI * 0.2 * config.GLOBAL_MUTATION_RATE_MODIFIER;
                    const cosA = Math.cos(angleMutation);
                    const sinA = Math.sin(angleMutation);
                    this.emitterDirection = scale === 0
                        ? new Vec2(oldEmitterDirX, parentBody.emitterDirection.y)
                        : new Vec2(parentBody.emitterDirection.x * cosA - parentBody.emitterDirection.y * sinA, parentBody.emitterDirection.x * sinA + parentBody.emitterDirection.y * cosA).normalize();
                    if (this.emitterDirection.x !== oldEmitterDirX) runtimeState.mutationStats.emitterDirection = (runtimeState.mutationStats.emitterDirection || 0) + 1; // Simplified check
                } else {
                    this.emitterDirection = new Vec2(Math.random()*2-1, Math.random()*2-1).normalize();
                    console.warn(`Parent body ${parentBody.id} was missing emitterDirection. Offspring ${this.id} gets random emitterDirection.`);
                    runtimeState.mutationStats.emitterDirection = (runtimeState.mutationStats.emitterDirection || 0) + 1; // Count as a change if parent was missing it
                }

                let oldReproThreshold = parentBody.reproductionEnergyThreshold;
                this.reproductionEnergyThreshold = parentBody.reproductionEnergyThreshold; 
                // Mutation of reproductionEnergyThreshold happens later, after currentMaxEnergy is set for the offspring

                // Inherit and mutate activation pattern properties
                if (Math.random() < config.ACTIVATION_PATTERN_MUTATION_CHANCE * scale) {
                    const patterns = Object.values(config.ActivationPatternType);
                    this.defaultActivationPattern = patterns[Math.floor(Math.random() * patterns.length)];
                } else {
                    this.defaultActivationPattern = parentBody.defaultActivationPattern;
                }
                const amplitude = config.ACTIVATION_PARAM_MUTATION_MAGNITUDE * scale;
                this.defaultActivationLevel = parentBody.defaultActivationLevel * (1 + (Math.random() - 0.5) * 2 * amplitude);
                this.defaultActivationPeriod = varyInterval(parentBody.defaultActivationPeriod, amplitude,
                    config.ACTIVATION_PARAM_MUTATION_MAGNITUDE, scale);
                this.defaultActivationPhaseOffset = parentBody.defaultActivationPhaseOffset + (Math.random() - 0.5) * (parentBody.defaultActivationPeriod * 0.2) * scale;

                // Inherit/Mutate Reward Strategy
                if (Math.random() < config.RLRewardStrategy_MUTATION_CHANCE * scale) {
                    const strategies = Object.values(RLRewardStrategy);
                    let newStrategy = strategies[Math.floor(Math.random() * strategies.length)];
                    if (newStrategy !== parentBody.rewardStrategy) {
                        this.rewardStrategy = newStrategy;
                        runtimeState.mutationStats.rewardStrategyChange = (runtimeState.mutationStats.rewardStrategyChange || 0) + 1;
                    } else {
                        if (strategies.length > 1) {
                            let tempStrategies = strategies.filter(s => s !== parentBody.rewardStrategy);
                            if (tempStrategies.length > 0) {
                                this.rewardStrategy = tempStrategies[Math.floor(Math.random() * tempStrategies.length)];
                                runtimeState.mutationStats.rewardStrategyChange = (runtimeState.mutationStats.rewardStrategyChange || 0) + 1; 
                            } else {
                                this.rewardStrategy = parentBody.rewardStrategy;
                            }
                        } else {
                            this.rewardStrategy = parentBody.rewardStrategy;
                        }
                    }
                } else {
                    this.rewardStrategy = parentBody.rewardStrategy;
                }
                // RL Algorithm type inheritance (can add mutation if needed)
                this.rlAlgorithmType = parentBody.rlAlgorithmType || RLAlgorithmType.REINFORCE;

                // Inherit and mutate reproductionCooldownGene
                this.reproductionCooldownGene = parentBody.reproductionCooldownGene * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER * 0.2));
                this.reproductionCooldownGene = config.EVOLUTION_RULES >= 2
                    ? roundCooldown(this.reproductionCooldownGene)
                    : Math.max(50, Math.min(Math.floor(this.reproductionCooldownGene), 20000));
                if (this.reproductionCooldownGene !== parentBody.reproductionCooldownGene) {
                    runtimeState.mutationStats.reproductionCooldownGene = (runtimeState.mutationStats.reproductionCooldownGene || 0) + 1;
                }

                const growthMutation = this._mutateGrowthGenomeFromParent(parentBody.growthGenome || null);
                this.growthGenome = growthMutation.genome;
                if (growthMutation.didMutate) {
                    runtimeState.mutationStats.growthGenomeMutations = (runtimeState.mutationStats.growthGenomeMutations || 0) + 1;
                }

                this._inheritAndMutateDyeEcologyGenes(parentBody);

            } else {
                // Initial defaults for brand new creatures
                const edgeStiffnessMin = Number.isFinite(Number(config.NEW_EDGE_STIFFNESS_MIN)) ? Number(config.NEW_EDGE_STIFFNESS_MIN) : 500;
                const edgeStiffnessMax = Number.isFinite(Number(config.NEW_EDGE_STIFFNESS_MAX))
                    ? Math.max(edgeStiffnessMin, Number(config.NEW_EDGE_STIFFNESS_MAX))
                    : 3000;
                const edgeDampingMin = Number.isFinite(Number(config.NEW_EDGE_DAMPING_MIN)) ? Number(config.NEW_EDGE_DAMPING_MIN) : 5;
                const edgeDampingMax = Number.isFinite(Number(config.NEW_EDGE_DAMPING_MAX))
                    ? Math.max(edgeDampingMin, Number(config.NEW_EDGE_DAMPING_MAX))
                    : 25;
                const connectionRadiusMin = Number.isFinite(Number(config.INITIAL_SPRING_CONNECTION_RADIUS_MIN))
                    ? Number(config.INITIAL_SPRING_CONNECTION_RADIUS_MIN)
                    : 40;
                const connectionRadiusMax = Number.isFinite(Number(config.INITIAL_SPRING_CONNECTION_RADIUS_MAX))
                    ? Math.max(connectionRadiusMin, Number(config.INITIAL_SPRING_CONNECTION_RADIUS_MAX))
                    : 80;

                this.stiffness = edgeStiffnessMin + Math.random() * (edgeStiffnessMax - edgeStiffnessMin);
                this.springDamping = edgeDampingMin + Math.random() * (edgeDampingMax - edgeDampingMin);
                this.motorImpulseInterval = 30 + Math.floor(Math.random() * 90);
                this.motorImpulseMagnitudeCap = 0.5 + Math.random() * 2.0;
                this.emitterStrength = 0.2 + Math.random() * 1.0;
                this.emitterDirection = new Vec2(Math.random()*2-1, Math.random()*2-1).normalize();
                this.numOffspring = 1 + Math.floor(Math.random() * 3);
                this.offspringSpawnRadius = 50 + Math.random() * 50;
                this.pointAddChance = 0.02 + Math.random() * 0.06;
                this.springConnectionRadius = connectionRadiusMin + Math.random() * (connectionRadiusMax - connectionRadiusMin);
                this.jetMaxVelocityGene = config.JET_MAX_VELOCITY_GENE_DEFAULT * (0.8 + Math.random() * 0.4);
                this.reproductionEnergyThreshold = config.BASE_MAX_CREATURE_ENERGY; // Will be refined based on actual max energy

                // Default Activation Pattern Properties for new creature
                const patterns = Object.values(config.ActivationPatternType);
                this.defaultActivationPattern = patterns[Math.floor(Math.random() * patterns.length)];
                this.defaultActivationLevel = config.DEFAULT_ACTIVATION_LEVEL_MIN + Math.random() * (config.DEFAULT_ACTIVATION_LEVEL_MAX - config.DEFAULT_ACTIVATION_LEVEL_MIN);
                this.defaultActivationPeriod = config.DEFAULT_ACTIVATION_PERIOD_MIN_TICKS + Math.floor(Math.random() * (config.DEFAULT_ACTIVATION_PERIOD_MAX_TICKS - config.DEFAULT_ACTIVATION_PERIOD_MIN_TICKS + 1));
                this.defaultActivationPhaseOffset = Math.random() * this.defaultActivationPeriod;

                // Default RL Algorithm for brand new creatures
                this.rlAlgorithmType = RLAlgorithmType.REINFORCE; 

                // New: Default Reward Strategy for brand new creatures
                const strategies = Object.values(RLRewardStrategy);
                this.rewardStrategy = strategies[Math.floor(Math.random() * strategies.length)];

                // Initialize reproductionCooldownGene for new creatures (configurable range).
                const reproCooldownMin = Number.isFinite(Number(config.INITIAL_REPRODUCTION_COOLDOWN_GENE_MIN))
                    ? Math.max(1, Math.floor(Number(config.INITIAL_REPRODUCTION_COOLDOWN_GENE_MIN)))
                    : 100;
                const reproCooldownMax = Number.isFinite(Number(config.INITIAL_REPRODUCTION_COOLDOWN_GENE_MAX))
                    ? Math.max(reproCooldownMin, Math.floor(Number(config.INITIAL_REPRODUCTION_COOLDOWN_GENE_MAX)))
                    : 5000;
                this.reproductionCooldownGene = reproCooldownMin + Math.floor(Math.random() * (reproCooldownMax - reproCooldownMin + 1));
                this.growthGenome = this._createRandomGrowthGenome();
                this._initializeRandomDyeEcologyGenes();
            }

            // Clamp activation properties after they've been set/inherited/mutated
            this.defaultActivationLevel = Math.max(config.DEFAULT_ACTIVATION_LEVEL_MIN * 0.1, Math.min(this.defaultActivationLevel, config.DEFAULT_ACTIVATION_LEVEL_MAX * 2.0)); // Wider clamping for more variance
            this.defaultActivationPeriod = Math.max(config.DEFAULT_ACTIVATION_PERIOD_MIN_TICKS * 0.25, Math.min(this.defaultActivationPeriod, config.DEFAULT_ACTIVATION_PERIOD_MAX_TICKS * 2.0));
            this.defaultActivationPeriod = Math.floor(this.defaultActivationPeriod);
            if (this.defaultActivationPeriod === 0) this.defaultActivationPeriod = 1; // Avoid division by zero
            if (this.defaultActivationPhaseOffset < 0) this.defaultActivationPhaseOffset += this.defaultActivationPeriod;
            this.defaultActivationPhaseOffset %= this.defaultActivationPeriod;

            // Clamp other properties (already existing logic)
            this.stiffness = Math.max(100, Math.min(this.stiffness, 10000));
            this.springDamping = Math.max(0.1, Math.min(this.springDamping, 50));
            this.motorImpulseInterval = Math.max(10, Math.floor(this.motorImpulseInterval));
            this.motorImpulseMagnitudeCap = Math.max(0, Math.min(this.motorImpulseMagnitudeCap, 5.0));
            this.emitterStrength = Math.max(0, Math.min(this.emitterStrength, 3.0));
            this.numOffspring = Math.max(1, Math.min(this.numOffspring, 5));
            this.offspringSpawnRadius = Math.max(20, Math.min(this.offspringSpawnRadius, 150));
            this.pointAddChance = Math.max(0, Math.min(0.5, this.pointAddChance));
            const springConnectionRadiusMin = Number.isFinite(Number(config.SPRING_CONNECTION_RADIUS_MIN))
                ? Number(config.SPRING_CONNECTION_RADIUS_MIN)
                : 10;
            const springConnectionRadiusMax = Number.isFinite(Number(config.SPRING_CONNECTION_RADIUS_MAX))
                ? Math.max(springConnectionRadiusMin, Number(config.SPRING_CONNECTION_RADIUS_MAX))
                : 100;
            this.springConnectionRadius = Math.max(springConnectionRadiusMin, Math.min(this.springConnectionRadius, springConnectionRadiusMax));
            this.jetMaxVelocityGene = Math.max(0.1, Math.min(this.jetMaxVelocityGene, 50.0));
            this.growthGenome = this._sanitizeGrowthGenome(this.growthGenome || this._createRandomGrowthGenome());
            this._sanitizeDyeEcologyGenes();

            this.fluidEntrainment = config.BODY_FLUID_ENTRAINMENT_FACTOR;
            this.fluidCurrentStrength = config.FLUID_CURRENT_STRENGTH_ON_BODY;
            this.bodyPushStrength = config.SOFT_BODY_PUSH_STRENGTH;

            // 1. Create shape (points and initial springs)
            // If created from blueprint, this is already done.
            if (!isBlueprint) {
                this.createShape(initialX, initialY, parentBody, founderPlan);
            }

            // 2. Body Scale Mutation (if offspring)
            const parentBodyForMutation = isBlueprint ? null : creationData;
            if (parentBodyForMutation && !(config.EVOLUTION_RULES >= 28) && Math.random() < config.BODY_SCALE_MUTATION_CHANCE) {
                const scaleFactor = 1.0 + (Math.random() - 0.5) * 2 * config.BODY_SCALE_MUTATION_MAGNITUDE;
                if (scaleFactor > 0.1 && Math.abs(scaleFactor - 1.0) > 0.001) { // Check if it actually scaled
                    this.springs.forEach(spring => {
                        spring.restLength *= scaleFactor;
                        spring.restLength = Math.max(1, spring.restLength); 
                    });
                    this.massPoints.forEach(point => {
                        point.radius *= scaleFactor;
                        point.radius = Math.max(0.5, point.radius); 
                    });
                    this.offspringSpawnRadius *= scaleFactor;
                    this.offspringSpawnRadius = Math.max(10, this.offspringSpawnRadius); 
                    runtimeState.mutationStats.bodyScale = (runtimeState.mutationStats.bodyScale || 0) + 1;
                }
            }

            // 3. Calculate dynamic max energy based on final point count
            this.calculateCurrentMaxEnergy();

            // A new frame and each attached bud update the reproductive clock.
            this.effectiveReproductionCooldown = reproductionWait(this.reproductionCooldownGene, this.massPoints, config.EVOLUTION_RULES);

            // 4. Set initial creature energy
            this.creatureEnergy = this.currentMaxEnergy * config.OFFSPRING_INITIAL_ENERGY_SHARE;

            let oldReproThresholdForStat = this.reproductionEnergyThreshold; // Capture before mutation
            if (!isBlueprint && parentBodyForMutation) {
                this.reproductionEnergyThreshold = this.reproductionEnergyThreshold * (1 + (Math.random() - 0.5) * 2 * (config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER * 0.2));
            } else if (!parentBodyForMutation) { // This is for brand new from scratch or imported
                this.reproductionEnergyThreshold = this.currentMaxEnergy * (0.75 + Math.random() * 0.2);
            }
            // For blueprints, the threshold is already set, but we still clamp it.
            this.reproductionEnergyThreshold = Math.max(this.currentMaxEnergy * 0.05, Math.min(this.reproductionEnergyThreshold, this.currentMaxEnergy));
            this.reproductionEnergyThreshold = Math.round(this.reproductionEnergyThreshold);
            if (parentBodyForMutation && this.reproductionEnergyThreshold !== oldReproThresholdForStat) { // Only count if from parent and changed
                runtimeState.mutationStats.reproductionEnergyThreshold = (runtimeState.mutationStats.reproductionEnergyThreshold || 0) + 1;
            }

        }

        this.growthGenome = this._sanitizeGrowthGenome(this.growthGenome || this._createRandomGrowthGenome());

        if (config.NUMERIC_POLICY_INPUTS) this.growthGenome = compactGrowth(this.growthGenome);
        this.primaryEyePoint = null; // New: For the creature's main eye
        if (this.massPoints.length > 0) {
            // Attempt to find an existing EYE node to designate as primary
            for (const point of this.massPoints) {
                if (point.nodeType === NodeType.EYE) {
                    this.primaryEyePoint = point;
                    point.isDesignatedEye = true;
                    break; 
                }
            }
            // If no EYE node found, and we want to ensure one, we could designate/change one here.
            // For now, it's only set if an EYE node is already present (e.g., from mutation or initial gen).
            // If still null, the NN input for eye will be default/neutral.
        }

        // A seed can inherit neural parameters from either parent. For
        // direct reproduction the single parent's live policy is available.
        const parentPolicy = inheritedPolicy === undefined
            ? creationData?.brain?.brainNode?.neuronData : inheritedPolicy;
        // Keep sensory plasticity in the germline even when a body loses
        // its core or does not grow one. Only a live policy supplies weights.
        const hasGene = config.EVOLUTION_RULES >= 33 && config.RECURRENT_LEARNING && config.SENSORY_CONTROL;
        if (hasGene) {
            // Reserve the same field before Brain binds muscles, regardless
            // of whether the first core will need to draw a new allele.
            this.temporalGene = null;
            // For a fertilized seed the policy still describes the source
            // layout. Build the child from the separately crossed recipe.
            const gene = config.EVOLUTION_RULES >= FAMILY_RULES && inheritedPolicy !== undefined
                ? creationData?.temporalGene ?? parentPolicy?.temporal?.gene
                : parentPolicy?.temporal?.gene ?? creationData?.temporalGene;
            if (gene) {
                const mutation = isBlueprint ? 0 : config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER;
                this.temporalGene = varyGene(gene, mutation, Math.random, config.EVOLUTION_RULES);
            }
        }
        this.brain = new Brain(this, !isBlueprint && config.TRANSMIT_LEARNING ? parentPolicy : null,
            config.SPAWN_NEURONS === false || config.ADAPTIVE_RHYTHMS || !!creationData?.motionGene);
        if (hasGene) this.temporalGene ??= initialGene(Math.random, config.EVOLUTION_RULES);

        // Temporary vectors for calculations to reduce allocations
        this._tempVec1 = new Vec2();
        this._tempVec2 = new Vec2();
        this._tempVec3 = new Vec2();
        if (config.NUMERIC_POLICY_INPUTS) {
            const fields = Object.keys(this);
            const end = bodyPrefix(fields);
            if (end > 0 && preparedHeaders.get(new.target) !== end) {
                // Select the actual prototype without calling a subclass constructor.
                const blank = Reflect.construct(SoftBody, [SoftBody.#restore], new.target);
                prepareHeader(blank, fields, end);
                preparedHeaders.set(new.target, end);
            }
            reserveBody(this, fields, end);
        }
        if (config.EVOLUTION_RULES >= MATERIAL_AXIS_RULES) {
            this.restAxis = inheritedHeading(creationData, this.blueprintPoints);
        }
        if (config.EVOLUTION_RULES >= 62) {
            const rate = isBlueprint ? 0 : config.MUTATION_RATE_PERCENT * config.GLOBAL_MUTATION_RATE_MODIFIER;
            this.waterCoupling = varyCoupling(creationData?.waterCoupling, rate);
            // Imported plans bypass the ordinary offspring setup above.
            if (isBlueprint) {
                this.fluidEntrainment = config.BODY_FLUID_ENTRAINMENT_FACTOR;
                this.fluidCurrentStrength = config.FLUID_CURRENT_STRENGTH_ON_BODY;
            }
        }
        if (isBlueprint && config.EVOLUTION_RULES >= SURFACE_RULES && validSurface(creationData?.surfaceGenes)) {
            this.surfaceGenes = { ...creationData.surfaceGenes };
            if (config.EVOLUTION_RULES >= MEMBRANE_RULES) this.tunedDepth = this.surfaceGenes.optimum;
            if (config.EVOLUTION_RULES >= PROVISION_RULES) this.provisions = emptyProvisions();
        }
    }

    calculateCurrentMaxEnergy() {
        if (this.massPoints.length === 0) {
            this.currentMaxEnergy = 0; 
        } else {
            this.currentMaxEnergy = this.massPoints.length * config.ENERGY_PER_MASS_POINT_BONUS;
            // Ensure currentMaxEnergy is at least 1 if points exist and ENERGY_PER_MASS_POINT_BONUS might be zero or very small.
            if (this.currentMaxEnergy < 1) { 
                this.currentMaxEnergy = 1;
            }
        }
    }

    _sanitizeActivationIntervalGene(value) {
        const min = Math.max(1, Math.floor(config.ACTUATION_INTERVAL_GENE_MIN || 1));
        const max = Math.max(min, Math.floor(config.ACTUATION_INTERVAL_GENE_MAX || min));
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return min;
        return Math.max(min, Math.min(max, Math.round(parsed)));
    }

    _randomActivationIntervalGene() {
        const min = Math.max(1, Math.floor(config.ACTUATION_INTERVAL_GENE_MIN || 1));
        const max = Math.max(min, Math.floor(config.ACTUATION_INTERVAL_GENE_MAX || min));
        return min + Math.floor(Math.random() * (max - min + 1));
    }

    _mutateActivationIntervalGene(parentGene) {
        const gene = this._sanitizeActivationIntervalGene(parentGene);
        if (Math.random() >= Math.max(0, Math.min(1, Number(config.ACTUATION_INTERVAL_GENE_MUTATION_CHANCE) || 0))) {
            return { gene, didMutate: false };
        }

        const step = Math.max(1, Math.floor(Number(config.ACTUATION_INTERVAL_GENE_MUTATION_STEP) || 1));
        const direction = Math.random() < 0.5 ? -1 : 1;
        const mutated = this._sanitizeActivationIntervalGene(gene + (direction * step));
        return { gene: mutated, didMutate: mutated !== gene };
    }

    _sanitizePredatorRadiusGene(value) {
        const min = Math.max(0.05, Number(config.PREDATOR_RADIUS_GENE_MIN) || 0.2);
        const max = Math.max(min, Number(config.PREDATOR_RADIUS_GENE_MAX) || min);
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return min;
        return Math.max(min, Math.min(max, parsed));
    }

    _randomPredatorRadiusGene() {
        const min = Math.max(0.05, Number(config.PREDATOR_RADIUS_GENE_MIN) || 0.2);
        const max = Math.max(min, Number(config.PREDATOR_RADIUS_GENE_MAX) || min);
        return min + Math.random() * (max - min);
    }

    _mutatePredatorRadiusGene(parentGene) {
        const gene = this._sanitizePredatorRadiusGene(parentGene);
        const chance = Math.max(0, Math.min(1, Number(config.PREDATOR_RADIUS_GENE_MUTATION_CHANCE) || 0));
        if (Math.random() >= chance) {
            return { gene, didMutate: false };
        }

        const magnitude = Math.max(0, Number(config.PREDATOR_RADIUS_GENE_MUTATION_MAGNITUDE) || 0);
        const jitter = (Math.random() - 0.5) * 2 * magnitude;
        const mutated = this._sanitizePredatorRadiusGene(gene * (1 + jitter));
        return { gene: mutated, didMutate: Math.abs(mutated - gene) > 1e-6 };
    }

    _computePredatorRadiusMultiplier(point) {
        const gene = this._sanitizePredatorRadiusGene(point?.predatorRadiusGene ?? this._randomPredatorRadiusGene());
        return gene;
    }

    _computePredatorRadius(point) {
        const exertion = Math.max(0, Math.min(1, Number(point?.currentExertionLevel) || 0));
        const multiplier = this._computePredatorRadiusMultiplier(point);
        return Math.max(0, Number(point?.radius) || 0) * multiplier * exertion;
    }

    _createRandomDyeAffinityMap() {
        const out = {};
        for (const key of DYE_AFFINITY_KEYS) {
            out[key] = 0.6 + Math.random() * 0.8;
        }
        return out;
    }

    _sanitizeDyeAffinityMap(rawMap = {}) {
        const out = {};
        for (const key of DYE_AFFINITY_KEYS) {
            const raw = Number(rawMap?.[key]);
            out[key] = Number.isFinite(raw) ? Math.max(0.05, Math.min(3.0, raw)) : 1.0;
        }
        return out;
    }

    _initializeRandomDyeEcologyGenes() {
        this.dyePreferredHue = Math.random();
        this.dyeHueTolerance = (Number(config.DYE_RECEPTOR_HUE_TOLERANCE_MIN) || 0.04)
            + Math.random() * Math.max(0.001, (Number(config.DYE_RECEPTOR_HUE_TOLERANCE_MAX) || 0.35) - (Number(config.DYE_RECEPTOR_HUE_TOLERANCE_MIN) || 0.04));
        this.dyeResponseGain = (Number(config.DYE_RECEPTOR_RESPONSE_GAIN_MIN) || 0.25)
            + Math.random() * Math.max(0.001, (Number(config.DYE_RECEPTOR_RESPONSE_GAIN_MAX) || 1.5) - (Number(config.DYE_RECEPTOR_RESPONSE_GAIN_MIN) || 0.25));
        this.dyeResponseSign = Math.random() < 0.5 ? -1 : 1;
        this.dyeNodeTypeAffinity = this._createRandomDyeAffinityMap();
        this._sanitizeDyeEcologyGenes();
    }

    _sanitizeDyeEcologyGenes() {
        // These legacy fields still enter the inherited-form comparison.
        // Keep their historical random draws independent of the other genes,
        // but never count unused hue differences as biological divergence.
        if (config.DYES_ENABLED === false) {
            this.dyePreferredHue = this.dyeResponseGain = 0;
            this.dyeHueTolerance = .2;
            this.dyeResponseSign = 1;
            this.dyeNodeTypeAffinity = this._sanitizeDyeAffinityMap();
            return;
        }
        const tolMin = Math.max(0.005, Number(config.DYE_RECEPTOR_HUE_TOLERANCE_MIN) || 0.04);
        const tolMax = Math.max(tolMin, Number(config.DYE_RECEPTOR_HUE_TOLERANCE_MAX) || 0.35);
        const gainMin = Math.max(0, Number(config.DYE_RECEPTOR_RESPONSE_GAIN_MIN) || 0.25);
        const gainMax = Math.max(gainMin, Number(config.DYE_RECEPTOR_RESPONSE_GAIN_MAX) || 1.5);

        const hue = Number(this.dyePreferredHue) || 0;
        this.dyePreferredHue = variationScale() === 0 && hue >= 0 && hue < 1 ? hue : (hue % 1 + 1) % 1;
        this.dyeHueTolerance = clampNumber(this.dyeHueTolerance, tolMin, tolMax);
        this.dyeResponseGain = clampNumber(this.dyeResponseGain, gainMin, gainMax);
        this.dyeResponseSign = Number(this.dyeResponseSign) < 0 ? -1 : 1;
        this.dyeNodeTypeAffinity = this._sanitizeDyeAffinityMap(this.dyeNodeTypeAffinity || {});
    }

    _inheritAndMutateDyeEcologyGenes(parentBody) {
        if (!parentBody) {
            this._initializeRandomDyeEcologyGenes();
            return;
        }

        this.dyePreferredHue = Number(parentBody.dyePreferredHue);
        this.dyeHueTolerance = Number(parentBody.dyeHueTolerance);
        this.dyeResponseGain = Number(parentBody.dyeResponseGain);
        this.dyeResponseSign = Number(parentBody.dyeResponseSign) < 0 ? -1 : 1;
        this.dyeNodeTypeAffinity = this._sanitizeDyeAffinityMap(parentBody.dyeNodeTypeAffinity || {});

        const mutationChance = Math.max(0, Math.min(1, (Number(config.DYE_RECEPTOR_MUTATION_CHANCE) || 0) * variationScale()));
        const mutationMagnitude = Math.max(0, Number(config.DYE_RECEPTOR_MUTATION_MAGNITUDE) || 0);

        if (Math.random() < mutationChance) {
            this.dyePreferredHue = ((this.dyePreferredHue + ((Math.random() - 0.5) * 2 * mutationMagnitude)) % 1 + 1) % 1;
            this._bumpMutationStat('dyePreferredHue');
        }
        if (Math.random() < mutationChance) {
            this.dyeHueTolerance += (Math.random() - 0.5) * 2 * mutationMagnitude * 0.2;
            this._bumpMutationStat('dyeHueTolerance');
        }
        if (Math.random() < mutationChance) {
            this.dyeResponseGain += (Math.random() - 0.5) * 2 * mutationMagnitude;
            this._bumpMutationStat('dyeResponseGain');
        }
        if (Math.random() < mutationChance * 0.5) {
            this.dyeResponseSign = this.dyeResponseSign < 0 ? 1 : -1;
            this._bumpMutationStat('dyeResponseSign');
        }

        for (const key of DYE_AFFINITY_KEYS) {
            if (Math.random() < mutationChance) {
                this.dyeNodeTypeAffinity[key] = (Number(this.dyeNodeTypeAffinity[key]) || 1)
                    + ((Math.random() - 0.5) * 2 * mutationMagnitude);
                this._bumpMutationStat('dyeNodeTypeAffinity');
            }
        }

        this._sanitizeDyeEcologyGenes();
    }

    _sampleLocalDyeAt(worldX, worldY, out) {
        const fluid = runtimeState.fluidField;
        if (!fluid || !fluid.scaleX || !fluid.scaleY) {
            return { r: 0, g: 0, b: 0, intensity: 0, hue: 0, saturation: 0 };
        }

        const gx = Math.floor(worldX / fluid.scaleX);
        const gy = Math.floor(worldY / fluid.scaleY);
        const idx = fluid.IX(gx, gy);

        const r = Number(fluid.densityR?.[idx]) || 0;
        const g = Number(fluid.densityG?.[idx]) || 0;
        const b = Number(fluid.densityB?.[idx]) || 0;
        // Often the centre is still in the same water after integration.
        // Read all channels again since a nearby outlet can change the cell
        // in place, but only convert to hue and intensity on a change.
        if (out && out.r === r && out.g === g && out.b === b) return out;

        const maxCh = Math.max(r, g, b) / 255;
        const minCh = Math.min(r, g, b) / 255;
        const intensity = Math.max(0, Math.min(1, (r + g + b) / (255 * 3)));
        const saturation = maxCh <= 1e-8 ? 0 : Math.max(0, Math.min(1, (maxCh - minCh) / Math.max(maxCh, 1e-8)));
        const hue = computeHueFromRgb(r, g, b);

        if (!out) return { r, g, b, intensity, hue, saturation };
        out.r = r; out.g = g; out.b = b;
        out.intensity = intensity; out.hue = hue; out.saturation = saturation;
        return out;
    }

    _computeDyeEcologyStateAt(worldX, worldY, out) {
        if (config.DYES_ENABLED === false) return clearWater;
        if (!config.DYE_ECOLOGY_ENABLED) {
            const sample = this._sampleLocalDyeAt(worldX, worldY, out);
            sample.match = sample.preferredMatch = .5;
            sample.response = sample.overexposure = 0;
            sample.emitterInhibitionScale = 1;
            return sample;
        }

        const sample = this._sampleLocalDyeAt(worldX, worldY, out);
        // Hue alone stays constant even as a plume fades to zero. Weight its
        // effect by absolute chroma, so clear water and gray mixtures produce
        // no hue-specific response. Total pigment still affects exposure,
        // emitter inhibition and optical transmission independently.
        const chroma = config.EVOLUTION_RULES >= 4
            ? (Math.max(sample.r, sample.g, sample.b) - Math.min(sample.r, sample.g, sample.b)) / 255
            : 1;
        let match = 0.5;
        if (chroma > 0) {
            const hueDist = circularHueDistance(sample.hue, this.dyePreferredHue);
            const tol = Math.max(0.005, Number(this.dyeHueTolerance) || 0.1);
            const affinity = Math.exp(-(hueDist * hueDist) / Math.max(1e-6, 2 * tol * tol));
            match = chroma >= 1 ? affinity : 0.5 + (affinity - 0.5) * chroma;
        }
        const preferredMatch = this.dyeResponseSign >= 0 ? match : (1 - match);
        const centered = (preferredMatch - 0.5) * 2;
        const response = centered * (Number(this.dyeResponseGain) || 1);

        const overThresh = Math.max(0, Math.min(1, Number(config.DYE_OVEREXPOSURE_THRESHOLD) || 0.82));
        const overexposure = sample.intensity > overThresh
            ? Math.max(0, Math.min(1, (sample.intensity - overThresh) / Math.max(1e-6, 1 - overThresh)))
            : 0;

        const inhibThresh = Math.max(0, Math.min(1, Number(config.DYE_EMITTER_SELF_INHIBITION_THRESHOLD) || 0.6));
        const inhibStrength = Math.max(0, Number(config.DYE_EMITTER_SELF_INHIBITION_STRENGTH) || 0.55);
        const inhibNorm = sample.intensity > inhibThresh
            ? Math.max(0, Math.min(1, (sample.intensity - inhibThresh) / Math.max(1e-6, 1 - inhibThresh)))
            : 0;
        const emitterInhibitionScale = Math.max(0.1, 1 - inhibNorm * inhibStrength);

        sample.match = match;
        sample.preferredMatch = preferredMatch;
        sample.response = response;
        sample.overexposure = overexposure;
        sample.emitterInhibitionScale = emitterInhibitionScale;
        return sample;
    }

    _resolveDyeEffectScale(state, { weight = 1, affinityKey = null, includeEmitterInhibition = false } = {}) {
        if (!config.DYE_ECOLOGY_ENABLED || config.DYES_ENABLED === false) return 1;

        const minScale = Math.max(0.05, Number(config.DYE_EFFECT_MIN_SCALE) || 0.35);
        const maxScale = Math.max(minScale, Number(config.DYE_EFFECT_MAX_SCALE) || 1.9);

        let affinity = 1;
        if (affinityKey) {
            affinity = Number(this.dyeNodeTypeAffinity?.[affinityKey]);
            if (!Number.isFinite(affinity)) affinity = 1;
        }

        const base = 1 + ((Number(state?.response) || 0) * weight * affinity);
        let out = Math.max(minScale, Math.min(maxScale, base));

        if (includeEmitterInhibition) {
            out *= Math.max(0.1, Number(state?.emitterInhibitionScale) || 1);
            out = Math.max(0.05, Math.min(maxScale, out));
        }

        return out;
    }

    _getDyeEcologyStateAtBodyCenter(reuse = false, center) {
        if (config.DYES_ENABLED === false) return clearWater;
        const c = center ?? this.getAveragePosition();
        const prior = reuse ? dyeSamples.get(this) : null;
        const state = this._computeDyeEcologyStateAt(c.x, c.y, prior);
        if (reuse && state !== prior) dyeSamples.set(this, state);
        this.lastDyeEcologyState = state;
        return state;
    }

    _resolveActuationCooldownMultiplier(point, channel = 'node') {
        if (channel === 'grabber') {
            return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_GRABBER) || 1);
        }
        if (channel === 'default_pattern') {
            return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_DEFAULT_PATTERN) || 1);
        }

        switch (point?.nodeType) {
            case NodeType.EMITTER:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_EMITTER) || 1);
            case NodeType.FOOT:
            case NodeType.SWIMMER:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_SWIMMER) || 1);
            case NodeType.EATER:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_EATER) || 1);
            case NodeType.PREDATOR:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_PREDATOR) || 1);
            case NodeType.JET:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_JET) || 1);
            case NodeType.ATTRACTOR:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_ATTRACTOR) || 1);
            case NodeType.REPULSOR:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_REPULSOR) || 1);
            default:
                return Math.max(0.05, Number(config.ACTUATION_COOLDOWN_MULTIPLIER_DEFAULT) || 1);
        }
    }

    _computeEffectiveActuationInterval(point, channel = 'node') {
        const baseGene = this._sanitizeActivationIntervalGene(point?.activationIntervalGene);
        const multiplier = this._resolveActuationCooldownMultiplier(point, channel);
        const scaled = this._sanitizeActivationIntervalGene(baseGene * multiplier);
        return Math.max(1, scaled);
    }

    _getActuationTelemetryKey(point, channel = 'node') {
        if (channel === 'grabber') return 'grabber';
        if (channel === 'edge') return 'muscle';
        if (channel === 'default_pattern') return 'default_pattern';
        const type = Number(point?.nodeType);
        if (Number.isInteger(type) && type >= 0 && type < nodeKeys.length && nodeKeys[type]) return nodeKeys[type];
        return `node_${Number.isFinite(type) ? type : -1}`;
    }

    _recordActuationDecision(point, channel, evaluated, effectiveInterval) {
        const key = this._getActuationTelemetryKey(point, channel);

        this.actuationIntervalSamples += 1;
        this.actuationIntervalTotal += effectiveInterval;

        if (evaluated) {
            this.actuationEvaluations += 1;
            this.actuationEvaluationsByNodeType[key] = (this.actuationEvaluationsByNodeType[key] || 0) + 1;
        } else {
            this.actuationSkips += 1;
            this.actuationSkipsByNodeType[key] = (this.actuationSkipsByNodeType[key] || 0) + 1;
        }
    }

    _prepareActuationStateForTick(plan) {
        let brainNode;
        // Every cell in this pass sees the same limits. Leave valid genes
        // alone and keep the legacy draw order for incomplete specimens.
        const min = Math.max(1, Math.floor(config.ACTUATION_INTERVAL_GENE_MIN || 1));
        const max = Math.max(min, Math.floor(config.ACTUATION_INTERVAL_GENE_MAX || min));
        const rMin = Math.max(0.05, Number(config.PREDATOR_RADIUS_GENE_MIN) || 0.2);
        const rMax = Math.max(rMin, Number(config.PREDATOR_RADIUS_GENE_MAX) || rMin);
        if (plan) {
            plan.min = min;
            plan.max = max;
        }
        for (let i = 0; i < this.massPoints.length; i++) {
            const point = this.massPoints[i];
            if (!brainNode && point.neuronData?.isBrain) brainNode = point;
            point.__actuationEvaluatedThisTick = false;
            const interval = point.activationIntervalGene;
            if (!(Number.isInteger(interval) && interval >= min && interval <= max)) {
                point.activationIntervalGene = this._sanitizeActivationIntervalGene(
                    Number.isFinite(interval) ? interval : this._randomActivationIntervalGene());
            }
            const radius = point.predatorRadiusGene;
            if (!(Number.isFinite(radius) && radius >= rMin && radius <= rMax)) {
                point.predatorRadiusGene = this._sanitizePredatorRadiusGene(
                    Number.isFinite(radius) ? radius : this._randomPredatorRadiusGene());
            }

            if (!point.actuationCooldownByChannel || typeof point.actuationCooldownByChannel !== 'object') {
                point.actuationCooldownByChannel = {};
            }
            // Legacy compatibility: migrate single cooldown into node channel once.
            if (
                Number.isFinite(point.actuationCooldownRemaining) &&
                !Number.isFinite(point.actuationCooldownByChannel.node)
            ) {
                point.actuationCooldownByChannel.node = Number(point.actuationCooldownRemaining);
            }

            if (!point.swimmerActuation) {
                point.swimmerActuation = { magnitude: 0, angle: 0 };
            }
            if (plan) {
                scheduleMotor(this, point, plan);
                if (point.__actuationEvaluatedThisTick && plan.due) plan.due[plan.count++] = i;
            }
        }
        return brainNode;
    }

    _shouldEvaluatePointActuation(point, channel = 'node', plan) {
        let effectiveInterval;
        if (plan?.min) {
            // The clock pass already validated this gene and the world
            // limits. Scale just the channel that will actually be sampled.
            const scaled = point.activationIntervalGene * this._resolveActuationCooldownMultiplier(point, channel);
            effectiveInterval = Number.isFinite(scaled)
                ? Math.max(plan.min, Math.min(plan.max, Math.round(scaled))) : plan.min;
        } else effectiveInterval = this._computeEffectiveActuationInterval(point, channel);
        const key = String(channel || 'node');
        let clocks = point.actuationCooldownByChannel;
        if (!clocks || typeof clocks !== 'object') clocks = point.actuationCooldownByChannel = {};
        const remaining = clocks[key];
        const evaluated = !Number.isFinite(remaining) || remaining <= 0;
        clocks[key] = evaluated ? Math.max(0, effectiveInterval - 1) : remaining - 1;
        if (evaluated) {
            if (config.EVOLUTION_RULES >= 59 && channel !== 'edge') {
                point.__actuationEvaluatedThisTick |= channel === 'grabber' ? GRIP_EVALUATED : NODE_EVALUATED;
            } else point.__actuationEvaluatedThisTick = true;
        }
        this._recordActuationDecision(point, channel, evaluated, effectiveInterval);
        return evaluated;
    }


    _getGrowthEdgePairKey(nodeTypeA, nodeTypeB) {
        const a = Math.floor(Number(nodeTypeA));
        const b = Math.floor(Number(nodeTypeB));
        if (!Number.isInteger(a) || !Number.isInteger(b)) return null;
        return a <= b ? `${a}:${b}` : `${b}:${a}`;
    }

    _createRandomGrowthEdgePairWeights() {
        const entries = [];
        const types = growthNodeTypes(config);
        for (let i = 0; i < types.length; i++) {
            const a = types[i];
            for (let j = i; j < types.length; j++) {
                const b = types[j];
                entries.push({
                    nodeTypeA: a,
                    nodeTypeB: b,
                    weight: config.GROWTH_MIN_WEIGHT + Math.random()
                });
            }
        }
        return entries;
    }

    _buildGrowthEdgePairWeightMap(entries) {
        const map = new Map();
        for (const entry of entries || []) {
            const key = this._getGrowthEdgePairKey(entry?.nodeTypeA, entry?.nodeTypeB);
            if (!key) continue;
            const weight = Math.max(0, Number(entry?.weight) || 0);
            map.set(key, weight);
        }
        return map;
    }

    _resolveGrowthProfileForAge(genome, ageTicks) {
        if (!genome || typeof genome !== 'object') return this._sanitizeGrowthGenome(null);
        const age = Math.max(0, Math.floor(Number(ageTicks) || 0));
        const stages = Array.isArray(genome.growthStages) ? genome.growthStages : [];
        for (const stage of stages) {
            const start = Math.max(0, Math.floor(Number(stage?.startAgeTicks) || 0));
            const end = Math.max(start, Math.floor(Number(stage?.endAgeTicks) || start));
            if (age >= start && age <= end && stage?.profile && typeof stage.profile === 'object') {
                return stage.profile;
            }
        }
        return genome;
    }

    /**
     * Create a random heritable growth genome for new creatures.
     *
     * The genome controls growth probability, size, anchor preferences,
     * node-type preferences, edge preferences, and target distance bands.
     */
    _createRandomGrowthGenome() {
        const randomWeight = () => config.GROWTH_MIN_WEIGHT + Math.random();
        const midStart = Math.max(config.GROWTH_DISTANCE_MIN + 1, config.GROWTH_DISTANCE_MID);
        const maxDist = Math.max(midStart + 1, config.GROWTH_DISTANCE_MAX);
        const farStart = Math.max(midStart + 1, Math.floor((midStart + maxDist) * 0.5));

        const randomSymmetryMode = () => {
            const r = Math.random();
            if (r < 0.5) return 'none';
            if (r < 0.85) return 'bilateral';
            return 'radial3';
        };

        const baseGenome = {
            growthChancePerTick: config.GROWTH_BASE_CHANCE_MIN + Math.random() * Math.max(0.0001, (config.GROWTH_BASE_CHANCE_MAX - config.GROWTH_BASE_CHANCE_MIN)),
            minEnergyRatioToGrow: config.GROWTH_MIN_ENERGY_RATIO_MIN + Math.random() * Math.max(0.0001, (config.GROWTH_MIN_ENERGY_RATIO_MAX - config.GROWTH_MIN_ENERGY_RATIO_MIN)),
            growthCooldownTicks: Math.floor(config.GROWTH_COOLDOWN_MIN + Math.random() * Math.max(1, (config.GROWTH_COOLDOWN_MAX - config.GROWTH_COOLDOWN_MIN + 1))),
            nodesPerGrowthWeights: [
                { count: 1, weight: randomWeight() },
                { count: 2, weight: randomWeight() },
                { count: 3, weight: randomWeight() }
            ],
            newNodeTypeWeights: growthNodeTypes(config).map((nodeType) => ({ nodeType, weight: randomWeight() })),
            anchorNodeTypeWeights: growthNodeTypes(config).map((nodeType) => ({ nodeType, weight: randomWeight() })),
            anchorEdgeNodePairWeights: this._createRandomGrowthEdgePairWeights(),
            distanceRangeWeights: [
                { key: 'near', min: config.GROWTH_DISTANCE_MIN, max: midStart, weight: randomWeight() },
                { key: 'mid', min: midStart, max: farStart, weight: randomWeight() },
                { key: 'far', min: farStart, max: maxDist, weight: randomWeight() }
            ],
            edgeTypeWeights: [
                { type: 'soft', weight: randomWeight() },
                { type: 'rigid', weight: randomWeight() }
            ],
            edgeStiffnessScale: 0.6 + Math.random() * 1.2,
            edgeDampingScale: 0.6 + Math.random() * 1.2,
            nodeActivationIntervalBias: (Math.random() - 0.5) * 2,
            edgeActivationIntervalBias: (Math.random() - 0.5) * 2,
            activationIntervalJitter: Math.random() * 1.5,
            growthPlan: {
                symmetryMode: randomSymmetryMode(),
                symmetryCoupling: 0.9,
                appendageBias: (Math.random() - 0.5) * 2,
                branchDepthCap: 1 + Math.floor(Math.random() * 3)
            },
            growthProgram: [
                { op: 'GROW' },
                { op: 'GOTO', line: 0 }
            ]
        };

        if (config.GROWTH_STAGE_GENETICS_ENABLED === false) {
            return this._sanitizeGrowthGenome(baseGenome);
        }

        const stageMin = Math.max(1, Math.floor(Number(config.GROWTH_STAGE_COUNT_MIN) || 1));
        const stageMax = Math.max(stageMin, Math.floor(Number(config.GROWTH_STAGE_COUNT_MAX) || stageMin));
        const stageCount = stageMin + Math.floor(Math.random() * Math.max(1, stageMax - stageMin + 1));
        // Only seed the initial schedule here. Descendants inherit and mutate
        // the actual boundaries. The base profile applies outside those windows.
        const maxAgeTicks = config.EVOLUTION_RULES >= 7
            ? Math.floor((config.NODE_MAX_AGE_TICKS_MIN + config.NODE_MAX_AGE_TICKS_MAX) / 2)
            : Math.max(60, Math.floor(Number(config.MAX_CREATURE_AGE_TICKS) || 10000));

        // These six generated lists contain flat records. Only their
        // weights change before the sanitizer constructs private profiles.
        // Keep the jitter draws in the same list and entry order.
        const jitterWeightList = (list) => list.map(entry => ({
            ...entry,
            weight: Math.max(0, (Number(entry.weight) || 0) * (0.4 + Math.random() * 1.6))
        }));
        const growthStages = [];
        const stageSpan = Math.max(1, Math.floor(maxAgeTicks / stageCount));
        for (let i = 0; i < stageCount; i++) {
            const startAgeTicks = i * stageSpan;
            const endAgeTicks = (i === stageCount - 1)
                ? maxAgeTicks
                : Math.max(startAgeTicks, ((i + 1) * stageSpan) - 1);

            const profile = {
                ...baseGenome,
                nodesPerGrowthWeights: jitterWeightList(baseGenome.nodesPerGrowthWeights),
                newNodeTypeWeights: jitterWeightList(baseGenome.newNodeTypeWeights),
                anchorNodeTypeWeights: jitterWeightList(baseGenome.anchorNodeTypeWeights),
                anchorEdgeNodePairWeights: jitterWeightList(baseGenome.anchorEdgeNodePairWeights),
                distanceRangeWeights: jitterWeightList(baseGenome.distanceRangeWeights),
                edgeTypeWeights: jitterWeightList(baseGenome.edgeTypeWeights)
            };

            profile.growthChancePerTick = Math.max(
                config.GROWTH_BASE_CHANCE_MIN,
                Math.min(config.GROWTH_BASE_CHANCE_MAX, (Number(profile.growthChancePerTick) || config.GROWTH_BASE_CHANCE_MIN) * (0.6 + Math.random() * 1.2))
            );
            profile.minEnergyRatioToGrow = Math.max(
                config.GROWTH_MIN_ENERGY_RATIO_MIN,
                Math.min(config.GROWTH_MIN_ENERGY_RATIO_MAX, (Number(profile.minEnergyRatioToGrow) || config.GROWTH_MIN_ENERGY_RATIO_MIN) * (0.7 + Math.random() * 0.6))
            );

            growthStages.push({ startAgeTicks, endAgeTicks, profile });
        }

        return this._sanitizeGrowthGenome({
            ...baseGenome,
            growthStages
        });
    }

    /**
     * Normalize and clamp growth-gene values to safe runtime bounds.
     */
    _sanitizeGrowthGenome(genome) {
        if (!genome || typeof genome !== 'object') {
            genome = {
                growthChancePerTick: config.GROWTH_BASE_CHANCE_MIN,
                minEnergyRatioToGrow: config.GROWTH_MIN_ENERGY_RATIO_MIN,
                growthCooldownTicks: config.GROWTH_COOLDOWN_MIN,
                nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
                newNodeTypeWeights: growthNodeTypes(config).map((nodeType) => ({ nodeType, weight: 1 })),
                anchorNodeTypeWeights: growthNodeTypes(config).map((nodeType) => ({ nodeType, weight: 1 })),
                anchorEdgeNodePairWeights: this._createRandomGrowthEdgePairWeights(),
                distanceRangeWeights: [{ key: 'near', min: config.GROWTH_DISTANCE_MIN, max: config.GROWTH_DISTANCE_MAX, weight: 1 }],
                edgeTypeWeights: [{ type: 'soft', weight: 1 }],
                edgeStiffnessScale: 1,
                edgeDampingScale: 1,
                nodeActivationIntervalBias: 0,
                edgeActivationIntervalBias: 0,
                activationIntervalJitter: 0.5,
                growthPlan: {
                    symmetryMode: 'none',
                    symmetryCoupling: 0.9,
                    appendageBias: 0,
                    branchDepthCap: 2
                },
                growthProgram: [
                    { op: 'GROW' },
                    { op: 'GOTO', line: 0 }
                ],
                growthStages: []
            };
        }

        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        // Reapplying a minimum to normalized probabilities can itself change
        // the inherited program. At zero copy a valid distribution exactly.
        const preserve = variationScale() === 0;
        const normalizeWeights = (entries, mapFn) => {
            const out = (entries || []).map(mapFn).filter(Boolean);
            if (out.length === 0) return [];
            if (preserve && out.every(e => e.weight >= 0) &&
                Math.abs(out.reduce((sum, e) => sum + e.weight, 0) - 1) < 1e-12) return out;
            let total = 0;
            for (const e of out) {
                e.weight = Math.max(config.GROWTH_MIN_WEIGHT, Number(e.weight) || config.GROWTH_MIN_WEIGHT);
                total += e.weight;
            }
            if (total <= 0) {
                const equal = 1 / out.length;
                out.forEach((e) => { e.weight = equal; });
                return out;
            }
            out.forEach((e) => { e.weight /= total; });
            return out;
        };

        const normalizePairWeights = (entries) => {
            const out = [];
            let total = 0;
            for (const e of entries || []) {
                // Match _getGrowthEdgePairKey numerically, including its
                // conversion of -0 to +0. Repeated pairs keep their own
                // weights and mutation draws in the original entry order.
                const a = Math.floor(Number(e?.nodeTypeA));
                const b = Math.floor(Number(e?.nodeTypeB));
                if (!Number.isInteger(a) || !Number.isInteger(b) || excludedField(a) || excludedField(b)) continue;
                const nodeTypeA = Math.min(a, b) || 0;
                const nodeTypeB = Math.max(a, b) || 0;
                const weight = Math.max(0, Number(e?.weight) || 0);
                out.push({ nodeTypeA, nodeTypeB, weight });
                total += weight;
            }
            if (out.length === 0) return [];
            if (preserve && Math.abs(total - 1) < 1e-12) return out;
            if (total <= 0) {
                const equal = 1 / out.length;
                out.forEach((e) => { e.weight = equal; });
                return out;
            }
            out.forEach((e) => { e.weight /= total; });
            return out;
        };

        const sanitizeGrowthPlan = (rawPlan) => {
            const plan = rawPlan && typeof rawPlan === 'object' ? rawPlan : {};
            const symmetryRaw = String(plan.symmetryMode || 'none').toLowerCase();
            const symmetryMode = ['none', 'bilateral', 'radial3'].includes(symmetryRaw) ? symmetryRaw : 'none';
            return {
                symmetryMode,
                ...(config.EVOLUTION_RULES >= 12 ? branchGenes(plan) : {}),
                ...(config.EVOLUTION_RULES >= 41 ? { bending: bending(plan.bending) } : {}),
                symmetryCoupling: clamp(Number(plan.symmetryCoupling) || 0.9, 0, 1),
                appendageBias: clamp(Number(plan.appendageBias) || 0, -1, 1),
                branchDepthCap: Math.max(1, Math.min(8, Math.floor(Number(plan.branchDepthCap) || 2)))
            };
        };

        const sanitizeGrowthProgram = (rawProgram) => {
            const program = Array.isArray(rawProgram) ? rawProgram : [];
            const out = [];
            for (const rawInstr of program) {
                if (!rawInstr || typeof rawInstr !== 'object') continue;
                const op = String(rawInstr.op || '').toUpperCase();
                if (op === 'GROW') {
                    const distanceKeyRaw = rawInstr.distanceKey == null ? null : String(rawInstr.distanceKey).toLowerCase();
                    out.push({
                        op: 'GROW',
                        ...(config.EVOLUTION_RULES >= 24 && rawInstr.site ? { site: cleanSite(rawInstr.site) } : {}),
                        ...(config.EVOLUTION_RULES >= 34 && attempts(rawInstr.attempts) > 1 ? { attempts: attempts(rawInstr.attempts) } : {}),
                        ...(config.EVOLUTION_RULES >= 37 && validPeriod(rawInstr.patternPeriod) ? { patternPeriod: rawInstr.patternPeriod } : {}),
                        newNodeType: growthTarget(rawInstr.newNodeType),
                        anchorNodeType: growthTarget(rawInstr.anchorNodeType),
                        edgeType: rawInstr.edgeType === 'rigid' ? 'rigid' : (rawInstr.edgeType === 'soft' ? 'soft' : null),
                        distanceKey: distanceKeyRaw && distanceKeyRaw.length > 0 ? distanceKeyRaw : null,
                        chanceScale: clamp(Number(rawInstr.chanceScale) || 1, 0.1, 4),
                        cooldownScale: clamp(Number(rawInstr.cooldownScale) || 1, 0.2, 4)
                    });
                } else if (op === 'GOTO') {
                    out.push({ op: 'GOTO', line: Math.max(0, Math.floor(Number(rawInstr.line) || 0)) });
                } else if (op === 'IF_ENERGY_GOTO') {
                    out.push({
                        op: 'IF_ENERGY_GOTO',
                        minRatio: clamp(Number(rawInstr.minRatio) || 0.5, 0, 5),
                        line: Math.max(0, Math.floor(Number(rawInstr.line) || 0))
                    });
                } else if (op === 'WAIT') {
                    out.push({ op: 'WAIT', ticks: Math.max(1, Math.min(5000, Math.floor(Number(rawInstr.ticks) || 1))) });
                } else if (op === 'INC') {
                    out.push({ op: 'INC', reg: Math.max(0, Math.min(3, Math.floor(Number(rawInstr.reg) || 0))) });
                } else if (op === 'DEC') {
                    out.push({ op: 'DEC', reg: Math.max(0, Math.min(3, Math.floor(Number(rawInstr.reg) || 0))) });
                } else if (op === 'IF_REG_GOTO') {
                    out.push({
                        op: 'IF_REG_GOTO',
                        reg: Math.max(0, Math.min(3, Math.floor(Number(rawInstr.reg) || 0))),
                        gte: Math.max(-100000, Math.min(100000, Math.floor(Number(rawInstr.gte) || 0))),
                        line: Math.max(0, Math.floor(Number(rawInstr.line) || 0))
                    });
                } else if (op === 'HALT') {
                    out.push({ op: 'HALT' });
                }
            }
            if (out.length === 0) {
                out.push({ op: 'GROW' });
                out.push({ op: 'GOTO', line: 0 });
            }
            return out.slice(0, 32);
        };

        const sanitizeProfile = (rawProfile) => {
            const profile = rawProfile && typeof rawProfile === 'object' ? rawProfile : {};
            const sanitized = {
                growthChancePerTick: clamp(Number(profile.growthChancePerTick) || config.GROWTH_BASE_CHANCE_MIN, config.GROWTH_BASE_CHANCE_MIN, config.GROWTH_BASE_CHANCE_MAX),
                minEnergyRatioToGrow: clamp(Number(profile.minEnergyRatioToGrow) || config.GROWTH_MIN_ENERGY_RATIO_MIN, config.GROWTH_MIN_ENERGY_RATIO_MIN, config.GROWTH_MIN_ENERGY_RATIO_MAX),
                growthCooldownTicks: Math.floor(clamp(Number(profile.growthCooldownTicks) || config.GROWTH_COOLDOWN_MIN, config.GROWTH_COOLDOWN_MIN, config.GROWTH_COOLDOWN_MAX)),
                nodesPerGrowthWeights: normalizeWeights(profile.nodesPerGrowthWeights, (e) => {
                    const count = Math.max(1, Math.min(5, Math.floor(Number(e?.count) || 1)));
                    return { count, weight: Number(e?.weight) || 0 };
                }),
                newNodeTypeWeights: normalizeWeights(profile.newNodeTypeWeights, (e) => {
                    const nodeType = Math.floor(Number(e?.nodeType));
                    if (!Number.isInteger(nodeType) || excludedField(nodeType)) return null;
                    return { nodeType, weight: Number(e?.weight) || 0 };
                }),
                anchorNodeTypeWeights: normalizeWeights(profile.anchorNodeTypeWeights, (e) => {
                    const nodeType = Math.floor(Number(e?.nodeType));
                    if (!Number.isInteger(nodeType) || excludedField(nodeType)) return null;
                    return { nodeType, weight: Number(e?.weight) || 0 };
                }),
                anchorEdgeNodePairWeights: normalizePairWeights(growthPairs(profile)),
                distanceRangeWeights: normalizeWeights(profile.distanceRangeWeights, (e) => {
                    let min = Number(e?.min);
                    let max = Number(e?.max);
                    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
                    min = clamp(min, config.GROWTH_DISTANCE_MIN, config.GROWTH_DISTANCE_MAX);
                    max = clamp(max, config.GROWTH_DISTANCE_MIN, config.GROWTH_DISTANCE_MAX);
                    if (max <= min) max = Math.min(config.GROWTH_DISTANCE_MAX, min + 1);
                    return { key: e?.key || 'custom', min, max, weight: Number(e?.weight) || 0 };
                }),
                edgeTypeWeights: normalizeWeights(profile.edgeTypeWeights, (e) => {
                    const type = e?.type === 'rigid' ? 'rigid' : 'soft';
                    return { type, weight: Number(e?.weight) || 0 };
                }),
                edgeStiffnessScale: clamp(Number(profile.edgeStiffnessScale) || 1, 0.1, 5),
                edgeDampingScale: clamp(Number(profile.edgeDampingScale) || 1, 0.1, 5),
                nodeActivationIntervalBias: clamp(Number(profile.nodeActivationIntervalBias) || 0, -3, 3),
                edgeActivationIntervalBias: clamp(Number(profile.edgeActivationIntervalBias) || 0, -3, 3),
                activationIntervalJitter: clamp(Number(profile.activationIntervalJitter) || 0.5, 0, 3)
            };

            if (sanitized.nodesPerGrowthWeights.length === 0) sanitized.nodesPerGrowthWeights = [{ count: 1, weight: 1 }];
            if (sanitized.newNodeTypeWeights.length === 0) sanitized.newNodeTypeWeights = growthNodeTypes(config).map((nodeType) => ({ nodeType, weight: 1 / growthNodeTypes(config).length }));
            if (sanitized.anchorNodeTypeWeights.length === 0) sanitized.anchorNodeTypeWeights = growthNodeTypes(config).map((nodeType) => ({ nodeType, weight: 1 / growthNodeTypes(config).length }));
            if (sanitized.anchorEdgeNodePairWeights.length === 0) {
                const fallback = this._createRandomGrowthEdgePairWeights();
                sanitized.anchorEdgeNodePairWeights = normalizePairWeights(fallback);
            }
            if (sanitized.distanceRangeWeights.length === 0) sanitized.distanceRangeWeights = [{ key: 'near', min: config.GROWTH_DISTANCE_MIN, max: config.GROWTH_DISTANCE_MAX, weight: 1 }];
            if (sanitized.edgeTypeWeights.length === 0) sanitized.edgeTypeWeights = [{ type: 'soft', weight: 1 }];

            return sanitized;
        };

        const sanitized = sanitizeProfile(genome);
        sanitized.growthPlan = sanitizeGrowthPlan(genome.growthPlan);
        sanitized.growthProgram = sanitizeGrowthProgram(genome.growthProgram);

        const maxStageAge = Math.max(60, Math.floor(Number(config.MAX_CREATURE_AGE_TICKS) || 10000));
        const rawStages = Array.isArray(genome.growthStages) ? genome.growthStages.slice() : [];
        rawStages.sort((a, b) => (Number(a?.startAgeTicks) || 0) - (Number(b?.startAgeTicks) || 0));

        const growthStages = [];
        let lastEnd = -1;
        for (const rawStage of rawStages) {
            let startAgeTicks = Math.max(0, Math.floor(Number(rawStage?.startAgeTicks) || 0));
            let endAgeTicks = Math.max(startAgeTicks, Math.floor(Number(rawStage?.endAgeTicks) || startAgeTicks));

            if (startAgeTicks <= lastEnd) startAgeTicks = lastEnd + 1;
            if (startAgeTicks > maxStageAge) continue;
            endAgeTicks = Math.min(maxStageAge, Math.max(startAgeTicks, endAgeTicks));

            const stageProfileRaw = rawStage?.profile && typeof rawStage.profile === 'object'
                ? rawStage.profile
                : rawStage;

            growthStages.push({
                startAgeTicks,
                endAgeTicks,
                profile: sanitizeProfile(stageProfileRaw)
            });
            lastEnd = endAgeTicks;
        }

        sanitized.growthStages = growthStages;
        try {
            Object.defineProperty(sanitized, '__growthGenomeSanitized', {
                value: true,
                writable: true,
                configurable: true,
                enumerable: false
            });
        } catch (_) {
            sanitized.__growthGenomeSanitized = true;
        }
        return sanitized;
    }

    /**
     * Inherit growth genes from parent and mutate them probabilistically.
     */
    _mutateGrowthGenomeFromParent(parentGenome) {
        if (!parentGenome || typeof parentGenome !== 'object') {
            return { genome: this._createRandomGrowthGenome(), didMutate: false };
        }

        const genome = prepareGrowthMutation(this._sanitizeGrowthGenome(parentGenome));
        const mutationChance = Math.max(0, Math.min(1, config.GROWTH_GENE_MUTATION_CHANCE * config.GLOBAL_MUTATION_RATE_MODIFIER));
        const mutationMagnitude = Math.max(0, config.GROWTH_GENE_MUTATION_MAGNITUDE * config.GLOBAL_MUTATION_RATE_MODIFIER);
        let didMutate = false;

        const mutateProfile = (profile) => {
            if (!profile || typeof profile !== 'object') return;

            const mutateScalar = (key, lo, hi) => {
                if (Math.random() >= mutationChance) return;
                const old = Number(profile[key]) || lo;
                const mutated = old * (1 + (Math.random() - 0.5) * 2 * mutationMagnitude);
                profile[key] = Math.max(lo, Math.min(hi, mutated));
                didMutate = didMutate || Math.abs(profile[key] - old) > 1e-6;
            };

            mutateScalar('growthChancePerTick', config.GROWTH_BASE_CHANCE_MIN, config.GROWTH_BASE_CHANCE_MAX);
            mutateScalar('minEnergyRatioToGrow', config.GROWTH_MIN_ENERGY_RATIO_MIN, config.GROWTH_MIN_ENERGY_RATIO_MAX);
            if (Math.random() < mutationChance) {
                const delta = Math.round((Math.random() - 0.5) * 2 * mutationMagnitude * 20);
                profile.growthCooldownTicks = Math.max(config.GROWTH_COOLDOWN_MIN, Math.min(config.GROWTH_COOLDOWN_MAX, Math.floor((Number(profile.growthCooldownTicks) || config.GROWTH_COOLDOWN_MIN) + delta)));
                didMutate = didMutate || delta !== 0;
            }

            mutateScalar('edgeStiffnessScale', 0.1, 5);
            mutateScalar('edgeDampingScale', 0.1, 5);
            mutateScalar('nodeActivationIntervalBias', -3, 3);
            mutateScalar('edgeActivationIntervalBias', -3, 3);
            mutateScalar('activationIntervalJitter', 0, 3);

            const mutateWeights = (entries, minWeight = config.GROWTH_MIN_WEIGHT, onEntry = null) => {
                for (const e of entries || []) {
                    const roll = Math.random();
                    if (roll < mutationChance) {
                        e.weight = Math.max(minWeight, (Number(e.weight) || minWeight) * (1 + (Math.random() - 0.5) * 2 * mutationMagnitude));
                        didMutate = true;
                    }
                    if (onEntry) onEntry(e, roll);
                }
            };

            // One quarter of changes to a build-size weight can move that
            // interval by one cell. Preserve its position in the distribution,
            // including when adjacent intervals now specify the same size.
            mutateWeights(profile.nodesPerGrowthWeights, config.GROWTH_MIN_WEIGHT, (entry, roll) => {
                if (!(config.EVOLUTION_RULES >= 47) || !mutationMagnitude || roll >= mutationChance / 4) return;
                const delta = roll < mutationChance / 8 ? -1 : 1;
                entry.count = Math.max(1, Math.min(5, entry.count + delta));
            });
            mutateWeights(profile.newNodeTypeWeights, config.GROWTH_MIN_WEIGHT);
            mutateWeights(profile.anchorNodeTypeWeights, config.GROWTH_MIN_WEIGHT);
            mutateWeights(profile.edgeTypeWeights, config.GROWTH_MIN_WEIGHT);
            mutateWeights(profile.anchorEdgeNodePairWeights, 0);
            mutateWeights(profile.distanceRangeWeights, config.GROWTH_MIN_WEIGHT, (entry) => {
                if (Math.random() < mutationChance) {
                    const span = Math.max(1, entry.max - entry.min);
                    const shift = span * (Math.random() - 0.5) * mutationMagnitude;
                    entry.min = Math.max(config.GROWTH_DISTANCE_MIN, Math.min(config.GROWTH_DISTANCE_MAX - 1, entry.min + shift));
                    entry.max = Math.max(entry.min + 1, Math.min(config.GROWTH_DISTANCE_MAX, entry.max + shift));
                    didMutate = true;
                }
            });
        };

        mutateProfile(genome);

        for (const stage of genome.growthStages || []) {
            if (Math.random() < mutationChance) {
                const shift = Math.round((Math.random() - 0.5) * 2 * mutationMagnitude * 300);
                stage.startAgeTicks = Math.max(0, Math.floor((Number(stage.startAgeTicks) || 0) + shift));
                didMutate = didMutate || shift !== 0;
            }
            if (Math.random() < mutationChance) {
                const shift = Math.round((Math.random() - 0.5) * 2 * mutationMagnitude * 300);
                stage.endAgeTicks = Math.max(Number(stage.startAgeTicks) || 0, Math.floor((Number(stage.endAgeTicks) || 0) + shift));
                didMutate = didMutate || shift !== 0;
            }
            mutateProfile(stage.profile);
        }

        const growthPlan = genome.growthPlan && typeof genome.growthPlan === 'object' ? genome.growthPlan : {};
        if (Math.random() < mutationChance) {
            const modes = ['none', 'bilateral', 'radial3'];
            const current = modes.includes(String(growthPlan.symmetryMode)) ? String(growthPlan.symmetryMode) : 'none';
            const alternatives = modes.filter((m) => m !== current);
            growthPlan.symmetryMode = alternatives[Math.floor(Math.random() * alternatives.length)] || current;
            didMutate = true;
        }
        if (Math.random() < mutationChance) {
            const old = Number(growthPlan.symmetryCoupling);
            const base = Number.isFinite(old) ? old : 0.9;
            const next = base + (Math.random() - 0.5) * 2 * mutationMagnitude;
            growthPlan.symmetryCoupling = Math.max(0, Math.min(1, next));
            didMutate = didMutate || Math.abs(growthPlan.symmetryCoupling - base) > 1e-6;
        }
        if (Math.random() < mutationChance) {
            const old = Number(growthPlan.appendageBias) || 0;
            const next = old + (Math.random() - 0.5) * 2 * mutationMagnitude;
            growthPlan.appendageBias = Math.max(-1, Math.min(1, next));
            didMutate = didMutate || Math.abs(growthPlan.appendageBias - old) > 1e-6;
        }
        if (Math.random() < mutationChance) {
            const delta = Math.round((Math.random() - 0.5) * 2 * mutationMagnitude * 4);
            const old = Math.floor(Number(growthPlan.branchDepthCap) || 2);
            growthPlan.branchDepthCap = Math.max(1, Math.min(8, old + delta));
            didMutate = didMutate || growthPlan.branchDepthCap !== old;
        }
        if (config.EVOLUTION_RULES >= 12 && mutateBranchGenes(growthPlan, mutationChance, mutationMagnitude, Math.random)) {
            didMutate = true;
        }
        if (config.EVOLUTION_RULES >= 41 && mutationChance > 0 && Math.random() < mutationChance) {
            const old = growthPlan.bending;
            growthPlan.bending = varyBending(old, mutationMagnitude, Math.random);
            didMutate = didMutate || growthPlan.bending !== old;
        }
        genome.growthPlan = growthPlan;

        const program = Array.isArray(genome.growthProgram) ? genome.growthProgram : [{ op: 'GROW' }, { op: 'GOTO', line: 0 }];
        if (Math.random() < mutationChance) {
            const idx = Math.floor(Math.random() * program.length);
            const instr = program[idx] || { op: 'GROW' };
            const ops = ['GROW', 'GOTO', 'IF_ENERGY_GOTO', 'WAIT', 'INC', 'DEC', 'IF_REG_GOTO', 'HALT'];
            const nextOp = ops[Math.floor(Math.random() * ops.length)];
            if (nextOp === 'GOTO') {
                program[idx] = { op: 'GOTO', line: Math.floor(Math.random() * Math.max(1, program.length)) };
            } else if (nextOp === 'IF_ENERGY_GOTO') {
                program[idx] = {
                    op: 'IF_ENERGY_GOTO',
                    minRatio: Math.max(0, Math.min(5, (Number(instr.minRatio) || 0.5) + (Math.random() - 0.5) * 2 * mutationMagnitude)),
                    line: Math.floor(Math.random() * Math.max(1, program.length))
                };
            } else if (nextOp === 'WAIT') {
                program[idx] = { op: 'WAIT', ticks: Math.max(1, Math.min(5000, Math.floor((Number(instr.ticks) || 5) + (Math.random() - 0.5) * 2 * 100 * mutationMagnitude))) };
            } else if (nextOp === 'INC') {
                program[idx] = { op: 'INC', reg: Math.floor(Math.random() * 4) };
            } else if (nextOp === 'DEC') {
                program[idx] = { op: 'DEC', reg: Math.floor(Math.random() * 4) };
            } else if (nextOp === 'IF_REG_GOTO') {
                program[idx] = {
                    op: 'IF_REG_GOTO',
                    reg: Math.floor(Math.random() * 4),
                    gte: Math.floor((Math.random() - 0.5) * 20),
                    line: Math.floor(Math.random() * Math.max(1, program.length))
                };
            } else if (nextOp === 'HALT') {
                program[idx] = { op: 'HALT' };
            } else {
                program[idx] = {
                    op: 'GROW',
                    newNodeType: randomGrowthTarget(),
                    anchorNodeType: randomGrowthTarget(),
                    edgeType: Math.random() < 0.33 ? 'soft' : (Math.random() < 0.5 ? 'rigid' : null),
                    distanceKey: Math.random() < 0.4 ? (['near', 'mid', 'far'][Math.floor(Math.random() * 3)]) : null,
                    chanceScale: Math.max(0.1, Math.min(4, 1 + (Math.random() - 0.5) * 2 * mutationMagnitude * 2)),
                    cooldownScale: Math.max(0.2, Math.min(4, 1 + (Math.random() - 0.5) * 2 * mutationMagnitude * 2))
                };
            }
            didMutate = true;
        }
        if (Math.random() < mutationChance * 0.5 && program.length < 32) {
            const insertAt = Math.floor(Math.random() * (program.length + 1));
            const roll = Math.random();
            const op = roll < 0.7 ? 'GROW' : 'GOTO';
            // Split the existing copy interval evenly without consuming a new draw.
            const copy = config.EVOLUTION_RULES >= 34 && roll < 0.35
                ? planGrowCopy(program, insertAt, config.EVOLUTION_RULES >= 46 && roll < 0.175)
                : null;
            if (config.EVOLUTION_RULES >= 46 && copy?.sourceId) copy.instruction.site.copiedFrom = copy.sourceId;
            const instr = copy?.instruction ?? (op === 'GOTO'
                ? { op: 'GOTO', line: Math.floor(Math.random() * Math.max(1, program.length + 1)) }
                : {
                    op: 'GROW',
                    newNodeType: randomGrowthTarget(),
                    anchorNodeType: randomGrowthTarget(),
                    edgeType: Math.random() < 0.33 ? 'soft' : (Math.random() < 0.5 ? 'rigid' : null),
                    distanceKey: Math.random() < 0.4 ? (['near', 'mid', 'far'][Math.floor(Math.random() * 3)]) : null,
                    chanceScale: Math.max(0.1, Math.min(4, 0.8 + Math.random() * 1.6)),
                    cooldownScale: Math.max(0.2, Math.min(4, 0.8 + Math.random() * 1.6))
                });
            if (config.EVOLUTION_RULES >= 34) editProgram(program, copy?.index ?? insertAt, instr);
            else program.splice(insertAt, 0, instr);
            didMutate = true;
        }
        if (Math.random() < mutationChance * 0.3 && program.length > 2) {
            const index = Math.floor(Math.random() * program.length);
            if (config.EVOLUTION_RULES >= 34) editProgram(program, index);
            else program.splice(index, 1);
            didMutate = true;
        }
        if (config.EVOLUTION_RULES >= 24 && mutateSites(program, mutationChance, mutationMagnitude)) didMutate = true;
        if (config.EVOLUTION_RULES >= 34 && varyAttempts(program, mutationChance, mutationMagnitude)) didMutate = true;
        if (config.EVOLUTION_RULES >= 37 && mutationMagnitude > 0 && varyPeriods(program, mutationChance)) didMutate = true;
        genome.growthProgram = program;

        return {
            genome: this._sanitizeGrowthGenome(genome),
            didMutate
        };
    }

    /**
     * Weighted random sampler for gene-defined categorical choices.
     */
    _sampleWeightedEntry(entries, fallback = null, draw = undefined) {
        if (!Array.isArray(entries) || entries.length === 0) return fallback;
        let total = 0;
        for (const e of entries) {
            total += Math.max(0, Number(e.weight) || 0);
        }
        if (total <= 0) return entries[0] || fallback;

        let r = (draw ?? Math.random()) * total;
        for (const e of entries) {
            r -= Math.max(0, Number(e.weight) || 0);
            if (r <= 0) return e;
        }
        return entries[entries.length - 1] || fallback;
    }

    _ensureGrowthProgramState(programLength = 0) {
        const len = Math.max(1, Math.floor(Number(programLength) || 1));
        if (!this.growthProgramState || typeof this.growthProgramState !== 'object') {
            this.growthProgramState = { ip: 0, halted: false, executed: 0, waitRemaining: 0, regs: [0, 0, 0, 0], backwardsJumpsInWindow: 0, opCounts: {} };
        }
        this.growthProgramState.ip = Math.max(0, Math.min(len - 1, Math.floor(Number(this.growthProgramState.ip) || 0)));
        this.growthProgramState.halted = Boolean(this.growthProgramState.halted);
        this.growthProgramState.executed = Math.max(0, Math.floor(Number(this.growthProgramState.executed) || 0));
        this.growthProgramState.waitRemaining = Math.max(0, Math.floor(Number(this.growthProgramState.waitRemaining) || 0));
        this.growthProgramState.backwardsJumpsInWindow = Math.max(0, Math.floor(Number(this.growthProgramState.backwardsJumpsInWindow) || 0));
        if (!this.growthProgramState.opCounts || typeof this.growthProgramState.opCounts !== 'object') this.growthProgramState.opCounts = {};
        // Most instructions only read the registers. INC and DEC copy
        // before writing, preserving any previously held register values.
        const regs = this.growthProgramState.regs;
        if (!Array.isArray(regs)) this.growthProgramState.regs = [0, 0, 0, 0];
        else if (regs.length !== 4 || !regs.every(validGrowthRegister)) {
            const values = regs.slice(0, 4).map((v) => Math.max(-100000, Math.min(100000, Math.floor(Number(v) || 0))));
            while (values.length < 4) values.push(0);
            this.growthProgramState.regs = values;
        }
        return this.growthProgramState;
    }

    _applyGrowthInstructionPatch(profile, rawPatch) {
        const patch = rawPatch && typeof rawPatch === 'object' ? rawPatch : null;
        if (!patch) return profile;

        const out = {
            ...copyProfile(profile),
            newNodeTypeWeights: Array.isArray(profile.newNodeTypeWeights) ? profile.newNodeTypeWeights.map((e) => ({ ...e })) : [],
            anchorNodeTypeWeights: Array.isArray(profile.anchorNodeTypeWeights) ? profile.anchorNodeTypeWeights.map((e) => ({ ...e })) : [],
            edgeTypeWeights: Array.isArray(profile.edgeTypeWeights) ? profile.edgeTypeWeights.map((e) => ({ ...e })) : [],
            distanceRangeWeights: Array.isArray(profile.distanceRangeWeights) ? profile.distanceRangeWeights.map((e) => ({ ...e })) : []
        };

        const newNodeType = growthTarget(patch.newNodeType);
        if (newNodeType !== null) {
            out.newNodeTypeWeights = out.newNodeTypeWeights.map((e) => ({ ...e, weight: (e.nodeType === newNodeType ? e.weight * 3 : e.weight * 0.6) }));
        }
        const anchorNodeType = growthTarget(patch.anchorNodeType);
        if (anchorNodeType !== null) {
            out.anchorNodeTypeWeights = out.anchorNodeTypeWeights.map((e) => ({ ...e, weight: (e.nodeType === anchorNodeType ? e.weight * 3 : e.weight * 0.6) }));
        }
        if (patch.edgeType === 'rigid' || patch.edgeType === 'soft') {
            out.edgeTypeWeights = out.edgeTypeWeights.map((e) => ({ ...e, weight: (e.type === patch.edgeType ? e.weight * 4 : e.weight * 0.25) }));
        }
        if (patch.distanceKey) {
            const key = String(patch.distanceKey).toLowerCase();
            out.distanceRangeWeights = out.distanceRangeWeights.map((e) => ({
                ...e,
                weight: (String(e.key || '').toLowerCase().includes(key) ? e.weight * 3 : e.weight * 0.5)
            }));
        }

        out.growthChancePerTick = instructionGrowthChance(profile, patch);
        out.growthCooldownTicks = Math.max(1, Math.floor(Number(out.growthCooldownTicks || 1) * Math.max(0.2, Math.min(4, Number(patch.cooldownScale) || 1))));
        return out;
    }

    _executeGrowthProgramStep(genome, energyRatio) {
        const program = Array.isArray(genome?.growthProgram) ? genome.growthProgram : [];
        if (program.length === 0) return { allowGrowth: true, reason: 'no_program', growPatch: null };

        const state = this._ensureGrowthProgramState(program.length);
        if (state.halted) return { allowGrowth: false, reason: 'halted' };

        if (state.waitRemaining > 0) {
            state.waitRemaining -= 1;
            return { allowGrowth: false, reason: 'wait' };
        }

        const instr = program[state.ip] || { op: 'GROW' };
        const op = String(instr.op || 'GROW').toUpperCase();
        // A scheduled site owns its cursor until a stage is paid. The
        // physical maturation queue runs before this interpreter resumes.
        const sequence = config.EVOLUTION_RULES >= SEQUENCE_RULES && op === 'GROW'
            && instr.site?.id && instr.site.sequence;
        const stage = sequence && sequence.stages[state.siteUses?.get(instr.site.id) ?? 0];
        if (stage) {
            const elapsed = this.absoluteAgeTicks - stage.age;
            if (elapsed < 0) return { allowGrowth:false, reason:'before_stage' };
            // Retry at most once per eight ticks after the onset. Waiting
            // for energy or space must not reroll the material or the site.
            if (elapsed % 8) return { allowGrowth:false, reason:'stage_wait' };
        } else if (sequence && !sequence.plastic) {
            // Finished sites fall through to other instructions. A closed
            // program with no remaining builds can release deferred inputs.
            if (!program.some(p => p.op === 'GROW' && (!p.site?.sequence || p.site.sequence.plastic ||
                (state.siteUses?.get(p.site.id) ?? 0) < p.site.sequence.stages.length))) {
                state.halted = true;
                return { allowGrowth:false, reason:'halt' };
            }
            const next = state.ip + 1;
            const resume = next === program.length ? returnIndex(program) : -1;
            if (next === program.length && resume < 0) {
                state.halted = true;
                return { allowGrowth:false, reason:'halt' };
            }
            state.ip = resume >= 0 ? resume : next;
            return { allowGrowth:false, reason:'sequence_complete' };
        }
        // The instruction can be inherited long before it is expressed.
        // Waiting for its onset spends neither a visit nor a chance roll.
        // Like WAIT, this holds the cursor. A late arrival past the window
        // falls through to ordinary development at the same site.
        if (config.EVOLUTION_RULES >= STROKE_RULES && op === 'GROW'
            && !stage && instr.site?.stroke?.enabled && this.absoluteAgeTicks < instr.site.stroke.onset) {
            return { allowGrowth: false, reason: 'before_onset' };
        }
        state.executed += 1;
        state.opCounts[op] = (Number(state.opCounts[op]) || 0) + 1;
        const uniqueOps = Object.keys(state.opCounts).length;
        this.growthProgramNoveltyScore = Math.max(0, Math.min(1, (uniqueOps / 8) * Math.min(1, state.executed / 32)));

        const jumpTo = (line, reason) => {
            const next = Math.max(0, Math.min(program.length - 1, Math.floor(Number(line) || 0)));
            if (next <= state.ip) {
                state.backwardsJumpsInWindow += 1;
                if (state.backwardsJumpsInWindow > 64) {
                    state.halted = true;
                    return { allowGrowth: false, reason: 'loop_guard_halt' };
                }
            } else {
                state.backwardsJumpsInWindow = 0;
            }
            state.ip = next;
            return { allowGrowth: false, reason };
        };

        if (op === 'GOTO') {
            return jumpTo(instr.line, 'goto');
        }
        if (op === 'IF_ENERGY_GOTO') {
            const minRatio = Number(instr.minRatio) || 0;
            if (energyRatio >= minRatio) {
                return jumpTo(instr.line, 'if_goto_taken');
            }
            state.ip = Math.min(program.length - 1, state.ip + 1);
            return { allowGrowth: false, reason: 'if_goto_not_taken' };
        }
        if (op === 'IF_REG_GOTO') {
            const reg = Math.max(0, Math.min(3, Math.floor(Number(instr.reg) || 0)));
            const gte = Math.floor(Number(instr.gte) || 0);
            if ((Number(state.regs[reg]) || 0) >= gte) {
                return jumpTo(instr.line, 'if_reg_goto_taken');
            }
            state.ip = Math.min(program.length - 1, state.ip + 1);
            return { allowGrowth: false, reason: 'if_reg_goto_not_taken' };
        }
        if (op === 'WAIT') {
            state.waitRemaining = Math.max(0, Math.floor(Number(instr.ticks) || 1));
            state.ip = Math.min(program.length - 1, state.ip + 1);
            return { allowGrowth: false, reason: 'wait_set' };
        }
        if (op === 'INC') {
            const reg = Math.max(0, Math.min(3, Math.floor(Number(instr.reg) || 0)));
            state.regs = state.regs.slice();
            state.regs[reg] = Math.max(-100000, Math.min(100000, (Number(state.regs[reg]) || 0) + 1));
            state.ip = Math.min(program.length - 1, state.ip + 1);
            return { allowGrowth: false, reason: 'inc' };
        }
        if (op === 'DEC') {
            const reg = Math.max(0, Math.min(3, Math.floor(Number(instr.reg) || 0)));
            state.regs = state.regs.slice();
            state.regs[reg] = Math.max(-100000, Math.min(100000, (Number(state.regs[reg]) || 0) - 1));
            state.ip = Math.min(program.length - 1, state.ip + 1);
            return { allowGrowth: false, reason: 'dec' };
        }
        if (op === 'HALT') {
            state.halted = true;
            return { allowGrowth: false, reason: 'halt' };
        }

        // Charge one attempt before any energy, chance or placement failure.
        // Ineligible times (maturation, cooldown, cap) cannot execute a step.
        state.backwardsJumpsInWindow = 0;
        // A named return changes only the next visit. The current site
        // consumes this tick and must still fit and pay for any growth.
        const resume = config.EVOLUTION_RULES >= RETURN_RULES && state.ip === program.length - 1 &&
            instr.site?.resumeAt !== undefined ? returnIndex(program) : -1;
        if (stage) return { allowGrowth:true, reason:'stage', site:instr.site, stage };
        if (config.EVOLUTION_RULES >= 34 && instr.attempts > 1 && (state.ip < program.length - 1 || resume >= 0)) {
            const remaining = attempts(state.growRemaining || instr.attempts);
            state.growRemaining = remaining - 1;
            if (!state.growRemaining) state.ip = resume >= 0 ? resume : state.ip + 1;
        } else state.ip = resume >= 0 ? resume : Math.min(program.length - 1, state.ip + 1);
        if (resume >= 0 && !state.growRemaining) this.spatialGrid?.observeGrowthReturn?.(this, resume);
        return {
            allowGrowth: true,
            reason: 'grow',
            site: instr.site,
            ...(resume >= 0 ? { resume } : {}),
            ...(config.EVOLUTION_RULES >= 37 && instr.patternPeriod ? { patternPeriod: instr.patternPeriod } : {}),
            growPatch: {
                newNodeType: growthTarget(instr.newNodeType),
                anchorNodeType: growthTarget(instr.anchorNodeType),
                edgeType: instr.edgeType === 'rigid' ? 'rigid' : (instr.edgeType === 'soft' ? 'soft' : null),
                distanceKey: instr.distanceKey == null ? null : String(instr.distanceKey).toLowerCase(),
                chanceScale: Math.max(0.1, Math.min(4, Number(instr.chanceScale) || 1)),
                cooldownScale: Math.max(0.2, Math.min(4, Number(instr.cooldownScale) || 1))
            }
        };
    }

    _bumpMutationStat(key, amount = 1) {
        if (!runtimeState.mutationStats || typeof runtimeState.mutationStats !== 'object') return;
        if (config.DYES_ENABLED === false && key.startsWith('dye')) return;
        runtimeState.mutationStats[key] = (runtimeState.mutationStats[key] || 0) + amount;
    }

    _sanitizeBlueprintDataInPlace() {
        const sanitizedPoints = [];
        for (const rawPoint of this.blueprintPoints || []) {
            if (!rawPoint || typeof rawPoint !== 'object') continue;

            const nodeType = blueprintType(rawPoint.nodeType);

            let movementType = Number.isFinite(Number(rawPoint.movementType))
                ? Math.max(MovementType.FIXED, Math.min(MovementType.NEUTRAL, Math.floor(Number(rawPoint.movementType))))
                : MovementType.NEUTRAL;
            if (nodeType === NodeType.SWIMMER || nodeType === NodeType.FOOT) movementType = MovementType.NEUTRAL;

            const dyeColor = Array.isArray(rawPoint.dyeColor) && rawPoint.dyeColor.length >= 3
                ? rawPoint.dyeColor.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.floor(Number(v) || 0))))
                : [200, 50, 50];

            const isNeuron = nodeType === NodeType.NEURON;
            let neuronDataBlueprint = null;
            if (isNeuron) {
                const hiddenLayerSize = Number(rawPoint?.neuronDataBlueprint?.hiddenLayerSize);
                neuronDataBlueprint = {
                    hiddenLayerSize: Math.max(
                        config.DEFAULT_HIDDEN_LAYER_SIZE_MIN,
                        Math.min(
                            config.DEFAULT_HIDDEN_LAYER_SIZE_MAX,
                            Number.isFinite(hiddenLayerSize) ? Math.floor(hiddenLayerSize) : config.DEFAULT_HIDDEN_LAYER_SIZE_MIN
                        )
                    )
                };
            }

            sanitizedPoints.push({
                ...(config.EVOLUTION_RULES >= 11 ? { policyLocus: rawPoint.policyLocus } : {}),
                ...(config.EVOLUTION_RULES >= 41 ? { bending: bending(rawPoint.bending) } : {}),
                ...(config.EVOLUTION_RULES >= SHAFT_FORK_RULES && validForkSite(rawPoint.fork)
                    ? { fork: { ...rawPoint.fork } } : {}),
                ...(config.EVOLUTION_RULES >= FRAME_RULES && frameSite(rawPoint.frameSite) ? { frameSite: rawPoint.frameSite } : {}),
                ...(config.EVOLUTION_RULES >= SEGMENT_RULES && validSegmentSite(rawPoint.segmentSite, config.EVOLUTION_RULES)
                    ? { segmentSite: rawPoint.segmentSite, segmentGroup: rawPoint.segmentGroup } : {}),
                ...(config.EVOLUTION_RULES >= ORGAN_PATTERN_RULES && rawPoint.organRepeat === true &&
                    ((rawPoint.frameSite && frameSite(rawPoint.frameSite)) ||
                     (config.EVOLUTION_RULES >= SHAFT_FORK_RULES && validForkSite(rawPoint.fork)) ||
                     (config.EVOLUTION_RULES >= SEGMENT_RULES && validSegmentSite(rawPoint.segmentSite, config.EVOLUTION_RULES)))
                    ? { organRepeat: true } : {}),
                ...(config.EVOLUTION_RULES >= FLEXION_RULES && validFlexGene(rawPoint.flexGene)
                    ? { flexGene: { ...rawPoint.flexGene } } : {}),
                ...(config.EVOLUTION_RULES >= BUD_RULES && rawPoint.frameBud === true ? { frameBud: true } : {}),
                ...(config.EVOLUTION_RULES >= RAY_RULES && rawPoint.frameRay === true ? { frameRay: true } : {}),
                relX: Number(rawPoint.relX) || 0,
                relY: Number(rawPoint.relY) || 0,
                radius: Math.max(0.5, Math.min(12, Number(rawPoint.radius) || 1)),
                mass: Math.max(0.1, Math.min(2.5, Number(rawPoint.mass) || 0.5)),
                nodeType,
                movementType,
                dyeColor,
                canBeGrabber: Boolean(rawPoint.canBeGrabber),
                neuronDataBlueprint,
                activationIntervalGene: this._sanitizeActivationIntervalGene(rawPoint.activationIntervalGene ?? this._randomActivationIntervalGene()),
                predatorRadiusGene: this._sanitizePredatorRadiusGene(rawPoint.predatorRadiusGene ?? this._randomPredatorRadiusGene()),
                ...(config.EVOLUTION_RULES >= WEAPON_RULES ? setWeaponGenes({}, rawPoint) : {}),
                ...(config.EVOLUTION_RULES >= CLASP_RULES ? setClaspGenes({}, rawPoint) : {}),
                ...(config.EVOLUTION_RULES >= RESPONSE_RULES && validResponse(rawPoint) ? copyResponse({}, rawPoint) : {}),
                ...(config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES && { renewalBias: rawPoint.renewalBias ?? 0 }),
                ...(config.EVOLUTION_RULES >= TOUCH_RULES && { touchBias: rawPoint.touchBias ?? 0 }),
                ...(config.EVOLUTION_RULES >= LOCAL_COAT_RULES && { coatTarget: rawPoint.coatTarget }),
                ...(config.EVOLUTION_RULES >= AFFINITY_RULES && { dyeAffinity: rawPoint.dyeAffinity }),
                ...(config.EVOLUTION_RULES >= MOTOR_GAIN_RULES && copyMotorGains({}, rawPoint)),
                ...(config.EVOLUTION_RULES >= KIN_RULES && { spareKin: rawPoint.spareKin ?? false }),
                // Founders can carry a latent target before a cell becomes an eye.
                eyeTargetType: nodeType === NodeType.EYE || (variationScale() === 0 && rawPoint.eyeTargetType != null)
                    ? (Number(rawPoint.eyeTargetType) === EyeTargetType.FOREIGN_BODY_POINT
                        ? EyeTargetType.FOREIGN_BODY_POINT
                        : EyeTargetType.PARTICLE)
                    : undefined
            });
        }

        const sanitizedSprings = [];
        const pointCount = sanitizedPoints.length;
        const seenEdgeKeys = new Set();

        for (const rawSpring of this.blueprintSprings || []) {
            const p1Index = Math.floor(Number(rawSpring?.p1Index));
            const p2Index = Math.floor(Number(rawSpring?.p2Index));
            if (!Number.isInteger(p1Index) || !Number.isInteger(p2Index)) continue;
            if (p1Index < 0 || p2Index < 0 || p1Index >= pointCount || p2Index >= pointCount) continue;
            if (p1Index === p2Index) continue;

            const edgeKey = p1Index < p2Index ? `${p1Index}:${p2Index}` : `${p2Index}:${p1Index}`;
            if (seenEdgeKeys.has(edgeKey)) continue;
            seenEdgeKeys.add(edgeKey);

            const p1 = sanitizedPoints[p1Index];
            const p2 = sanitizedPoints[p2Index];
            const dx = p1.relX - p2.relX;
            const dy = p1.relY - p2.relY;
            const geometricLength = Math.sqrt(dx * dx + dy * dy);

            sanitizedSprings.push({
                ...(config.EVOLUTION_RULES >= LINK_RULES && rawSpring.girth !== undefined ? copyLinkGenes({}, rawSpring) : {}),
                ...(config.CONTRACTILE_SPRINGS && rawSpring.contractility > 0 ? { contractility: capacity(rawSpring.contractility) } : {}),
                p1Index,
                p2Index,
                restLength: Math.max(1, Number(rawSpring?.restLength) || geometricLength || 1),
                isRigid: Boolean(rawSpring?.isRigid),
                stiffness: Math.max(100, Math.min(10000, Number(rawSpring?.stiffness) || this.stiffness)),
                damping: Math.max(0.1, Math.min(50, Number(rawSpring?.damping) || this.springDamping)),
                activationIntervalGene: this._sanitizeActivationIntervalGene(rawSpring?.activationIntervalGene ?? this._randomActivationIntervalGene())
            });
        }

        this.blueprintPoints = sanitizedPoints;
        this.blueprintSprings = sanitizedSprings;
        this._enforcePhotosyntheticBlueprintConstraints();
    }

    _enforcePhotosyntheticBlueprintConstraints() {
        const points = Array.isArray(this.blueprintPoints) ? this.blueprintPoints : [];
        const springs = Array.isArray(this.blueprintSprings) ? this.blueprintSprings : [];
        if (points.length === 0 || springs.length === 0) return;

        const forceRigid = config.PHOTOSYNTH_FORCE_RIGID_CONNECTED_SPRINGS === true;
        const neutralizeNeighbors = config.PHOTOSYNTH_NEUTRALIZE_NON_PHOTOSYNTH_NEIGHBORS === true;
        if (!forceRigid && !neutralizeNeighbors) return;

        const adjacency = Array.from({ length: points.length }, () => new Set());

        for (const spring of springs) {
            const a = Math.floor(Number(spring?.p1Index));
            const b = Math.floor(Number(spring?.p2Index));
            if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue;
            if (a < 0 || b < 0 || a >= points.length || b >= points.length) continue;

            adjacency[a].add(b);
            adjacency[b].add(a);

            const aPhoto = points[a]?.nodeType === NodeType.PHOTOSYNTHETIC;
            const bPhoto = points[b]?.nodeType === NodeType.PHOTOSYNTHETIC;
            if (forceRigid && (aPhoto || bPhoto)) spring.isRigid = true;
        }

        if (neutralizeNeighbors) {
            for (let i = 0; i < points.length; i++) {
                const p = points[i];
                if (!p || p.nodeType !== NodeType.PHOTOSYNTHETIC) continue;
                for (const nIdx of adjacency[i]) {
                    const n = points[nIdx];
                    if (!n) continue;
                    if (n.nodeType !== NodeType.PHOTOSYNTHETIC) {
                        n.movementType = MovementType.NEUTRAL;
                    }
                }
            }
        }
    }

    _enforcePhotosyntheticPhenotypeConstraints() {
        const points = Array.isArray(this.massPoints) ? this.massPoints : [];
        const springs = Array.isArray(this.springs) ? this.springs : [];
        if (points.length === 0 || springs.length === 0) return;

        const forceRigid = config.PHOTOSYNTH_FORCE_RIGID_CONNECTED_SPRINGS === true;
        const neutralizeNeighbors = config.PHOTOSYNTH_NEUTRALIZE_NON_PHOTOSYNTH_NEIGHBORS === true;
        if (!forceRigid && !neutralizeNeighbors) return;

        const pointIndex = new Map();
        points.forEach((p, idx) => pointIndex.set(p, idx));
        const adjacency = Array.from({ length: points.length }, () => new Set());

        for (const spring of springs) {
            const a = pointIndex.get(spring?.p1);
            const b = pointIndex.get(spring?.p2);
            if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue;

            adjacency[a].add(b);
            adjacency[b].add(a);

            const aPhoto = points[a]?.nodeType === NodeType.PHOTOSYNTHETIC;
            const bPhoto = points[b]?.nodeType === NodeType.PHOTOSYNTHETIC;
            if (forceRigid && (aPhoto || bPhoto)) {
                spring.isRigid = true;
                spring.stiffness = config.RIGID_SPRING_STIFFNESS;
                spring.dampingFactor = config.RIGID_SPRING_DAMPING;
            }
        }

        if (neutralizeNeighbors) {
            for (let i = 0; i < points.length; i++) {
                const p = points[i];
                if (!p || p.nodeType !== NodeType.PHOTOSYNTHETIC) continue;
                for (const nIdx of adjacency[i]) {
                    const n = points[nIdx];
                    if (!n) continue;
                    if (n.nodeType !== NodeType.PHOTOSYNTHETIC) {
                        n.movementType = MovementType.NEUTRAL;
                    }
                }
            }
        }
    }

    _buildBlueprintAdjacency() {
        const adjacency = Array.from({ length: this.blueprintPoints.length }, () => []);
        for (const spring of this.blueprintSprings) {
            if (!spring) continue;
            const a = Math.floor(Number(spring.p1Index));
            const b = Math.floor(Number(spring.p2Index));
            if (!Number.isInteger(a) || !Number.isInteger(b)) continue;
            if (a < 0 || b < 0 || a >= adjacency.length || b >= adjacency.length || a === b) continue;
            adjacency[a].push(b);
            adjacency[b].push(a);
        }
        return adjacency;
    }

    _countConnectedBlueprintPoints() {
        if (!Array.isArray(this.blueprintPoints) || this.blueprintPoints.length === 0) return 0;
        const adjacency = this._buildBlueprintAdjacency();
        const visited = new Set();
        const stack = [0];
        visited.add(0);

        while (stack.length) {
            const current = stack.pop();
            for (const next of adjacency[current] || []) {
                if (visited.has(next)) continue;
                visited.add(next);
                stack.push(next);
            }
        }

        return visited.size;
    }

    _collectBlueprintBoundaryEdges() {
        const points = Array.isArray(this.blueprintPoints) ? this.blueprintPoints : [];
        const springs = Array.isArray(this.blueprintSprings) ? this.blueprintSprings : [];
        if (points.length < 3 || springs.length < 3) return [];

        const adjacency = Array.from({ length: points.length }, () => new Set());
        const edgeMap = new Map();
        const edgeKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

        for (const spring of springs) {
            const a = Math.floor(Number(spring?.p1Index));
            const b = Math.floor(Number(spring?.p2Index));
            if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue;
            if (a < 0 || b < 0 || a >= points.length || b >= points.length) continue;

            const key = edgeKey(a, b);
            if (edgeMap.has(key)) continue;

            edgeMap.set(key, { a, b, spring });
            adjacency[a].add(b);
            adjacency[b].add(a);
        }

        const boundaryEdges = [];
        for (const edge of edgeMap.values()) {
            const neighborsA = adjacency[edge.a];
            const neighborsB = adjacency[edge.b];
            if (!neighborsA || !neighborsB) continue;

            const common = [];
            const [small, big] = neighborsA.size <= neighborsB.size
                ? [neighborsA, neighborsB]
                : [neighborsB, neighborsA];

            for (const n of small) {
                if (n === edge.a || n === edge.b) continue;
                if (big.has(n)) common.push(n);
            }

            // Boundary edge for manifold triangle mesh: exactly one adjacent triangle.
            if (common.length === 1) {
                boundaryEdges.push({
                    a: edge.a,
                    b: edge.b,
                    interiorThird: common[0],
                    spring: edge.spring
                });
            }
        }

        return boundaryEdges;
    }

    _attemptTriangleBoundaryExtrusionMutation() {
        this._bumpMutationStat('triangleExtrusionAttempt');

        const points = Array.isArray(this.blueprintPoints) ? this.blueprintPoints : [];
        const springs = Array.isArray(this.blueprintSprings) ? this.blueprintSprings : [];
        const maxTotalPoints = Math.max(1, Math.floor(Number(config.GROWTH_MAX_POINTS_PER_CREATURE) || 80));
        if (points.length >= maxTotalPoints) {
            this._bumpMutationStat('triangleExtrusionRejectedCapacity');
            return false;
        }

        const candidates = this._collectBlueprintBoundaryEdges();
        if (!Array.isArray(candidates) || candidates.length === 0) {
            this._bumpMutationStat('triangleExtrusionRejectedNoBoundaryEdge');
            return false;
        }

        const startIndex = Math.floor(Math.random() * candidates.length);
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[(startIndex + i) % candidates.length];
            const idxA = candidate.a;
            const idxB = candidate.b;
            const idxInterior = candidate.interiorThird;
            const pA = points[idxA];
            const pB = points[idxB];
            if (!pA || !pB) continue;

            const ax = Number(pA.relX) || 0;
            const ay = Number(pA.relY) || 0;
            const bx = Number(pB.relX) || 0;
            const by = Number(pB.relY) || 0;
            const dx = bx - ax;
            const dy = by - ay;
            const baseLen = Math.sqrt(dx * dx + dy * dy);
            if (!(baseLen > 1e-6)) continue;

            const midX = (ax + bx) * 0.5;
            const midY = (ay + by) * 0.5;

            // Candidate normal and orientation toward outside.
            let nx = -dy / baseLen;
            let ny = dx / baseLen;

            const pInterior = points[idxInterior];
            let orientedByInterior = false;
            if (pInterior) {
                const tx = (Number(pInterior.relX) || 0) - midX;
                const ty = (Number(pInterior.relY) || 0) - midY;
                const side = nx * tx + ny * ty;
                if (Number.isFinite(side) && Math.abs(side) > 1e-9) {
                    // Interior lies on this side; outside is opposite side.
                    if (side > 0) {
                        nx *= -1;
                        ny *= -1;
                    }
                    orientedByInterior = true;
                }
            }

            if (!orientedByInterior) {
                let centroidX = 0;
                let centroidY = 0;
                for (const p of points) {
                    centroidX += Number(p?.relX) || 0;
                    centroidY += Number(p?.relY) || 0;
                }
                centroidX /= Math.max(1, points.length);
                centroidY /= Math.max(1, points.length);
                const outwardScore = nx * (midX - centroidX) + ny * (midY - centroidY);
                if (!(outwardScore > 0)) {
                    nx *= -1;
                    ny *= -1;
                }
            }

            // Equilateral extrusion: AC == BC == AB.
            const sideLength = baseLen;
            const halfBase = baseLen * 0.5;
            const height = Math.sqrt(Math.max(0, sideLength * sideLength - halfBase * halfBase));
            if (!(height > 0)) continue;

            const newX = midX + nx * height;
            const newY = midY + ny * height;
            if (!Number.isFinite(newX) || !Number.isFinite(newY)) continue;

            const radiusA = Math.max(0.5, Number(pA.radius) || 0.5);
            const radiusB = Math.max(0.5, Number(pB.radius) || 0.5);
            const newRadius = Math.max(0.5, Math.min(12, (radiusA + radiusB) * 0.5));

            const clearanceFactor = Math.max(0, Number(config.GROWTH_MIN_POINT_CLEARANCE_FACTOR) || 1.4);
            let blocked = false;
            for (let j = 0; j < points.length; j++) {
                if (j === idxA || j === idxB) continue;
                const q = points[j];
                if (!q) continue;
                const qx = Number(q.relX) || 0;
                const qy = Number(q.relY) || 0;
                const qRadius = Math.max(0.5, Number(q.radius) || 0.5);
                const ddx = qx - newX;
                const ddy = qy - newY;
                const d = Math.sqrt(ddx * ddx + ddy * ddy);
                const minDist = (qRadius + newRadius) * clearanceFactor;
                if (d < minDist) {
                    blocked = true;
                    break;
                }
            }
            if (blocked) continue;

            if (config.EVOLUTION_RULES >= 28 && !canAttach(
                points, springs, { relX: newX, relY: newY, radius: newRadius }, [idxA, idxB]
            )) continue;
            const sourcePoint = Math.random() < 0.5 ? pA : pB;
            const nodeType = blueprintType(sourcePoint?.nodeType);
            let movementType = Number.isFinite(Number(sourcePoint?.movementType))
                ? Math.max(MovementType.FIXED, Math.min(MovementType.NEUTRAL, Math.floor(Number(sourcePoint.movementType))))
                : MovementType.NEUTRAL;
            if (nodeType === NodeType.SWIMMER || nodeType === NodeType.FOOT) movementType = MovementType.NEUTRAL;

            const dyeA = Array.isArray(pA.dyeColor) ? pA.dyeColor : [200, 50, 50];
            const dyeB = Array.isArray(pB.dyeColor) ? pB.dyeColor : [200, 50, 50];
            const dyeColor = [0, 1, 2].map((k) => Math.max(0, Math.min(255,
                Math.floor((((Number(dyeA[k]) || 0) + (Number(dyeB[k]) || 0)) * 0.5)))));

            let neuronDataBlueprint = null;
            if (nodeType === NodeType.NEURON) {
                const hiddenFromA = Number(pA?.neuronDataBlueprint?.hiddenLayerSize);
                const hiddenFromB = Number(pB?.neuronDataBlueprint?.hiddenLayerSize);
                const baseHidden = Number.isFinite(hiddenFromA)
                    ? hiddenFromA
                    : (Number.isFinite(hiddenFromB) ? hiddenFromB : config.DEFAULT_HIDDEN_LAYER_SIZE_MIN);
                neuronDataBlueprint = {
                    hiddenLayerSize: Math.max(
                        config.DEFAULT_HIDDEN_LAYER_SIZE_MIN,
                        Math.min(config.DEFAULT_HIDDEN_LAYER_SIZE_MAX, Math.floor(baseHidden))
                    )
                };
            }

            const activationA = this._sanitizeActivationIntervalGene(pA.activationIntervalGene ?? this._randomActivationIntervalGene());
            const activationB = this._sanitizeActivationIntervalGene(pB.activationIntervalGene ?? this._randomActivationIntervalGene());
            const springActivation = this._sanitizeActivationIntervalGene(candidate?.spring?.activationIntervalGene ?? this._randomActivationIntervalGene());
            const newActivation = this._sanitizeActivationIntervalGene((activationA + activationB + springActivation) / 3);

            const predA = this._sanitizePredatorRadiusGene(pA.predatorRadiusGene ?? this._randomPredatorRadiusGene());
            const predB = this._sanitizePredatorRadiusGene(pB.predatorRadiusGene ?? this._randomPredatorRadiusGene());

            const newPoint = {
                relX: newX,
                relY: newY,
                radius: newRadius,
                mass: Math.max(0.1, Math.min(2.5, ((Number(pA.mass) || 0.5) + (Number(pB.mass) || 0.5)) * 0.5)),
                nodeType,
                movementType,
                dyeColor,
                canBeGrabber: Boolean(sourcePoint?.canBeGrabber),
                neuronDataBlueprint,
                activationIntervalGene: newActivation,
                predatorRadiusGene: this._sanitizePredatorRadiusGene((predA + predB) * 0.5),
                ...(config.EVOLUTION_RULES >= WEAPON_RULES ? setWeaponGenes({}, sourcePoint) : {}),
                ...(config.EVOLUTION_RULES >= CLASP_RULES ? setClaspGenes({}, sourcePoint) : {}),
                ...(config.EVOLUTION_RULES >= RESPONSE_RULES && validResponse(sourcePoint) ? copyResponse({}, sourcePoint) : {}),
                ...(config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES && { renewalBias: sourcePoint.renewalBias ?? 0 }),
                ...(config.EVOLUTION_RULES >= TOUCH_RULES && { touchBias: sourcePoint.touchBias ?? 0 }),
                ...(config.EVOLUTION_RULES >= LOCAL_COAT_RULES && { coatTarget: sourcePoint.coatTarget }),
                ...(config.EVOLUTION_RULES >= AFFINITY_RULES && { dyeAffinity: sourcePoint.dyeAffinity }),
                ...(config.EVOLUTION_RULES >= MOTOR_GAIN_RULES && copyMotorGains({}, sourcePoint)),
                ...(config.EVOLUTION_RULES >= KIN_RULES && { spareKin: sourcePoint.spareKin ?? false }),
                eyeTargetType: nodeType === NodeType.EYE
                    ? (Number(sourcePoint?.eyeTargetType) === EyeTargetType.FOREIGN_BODY_POINT
                        ? EyeTargetType.FOREIGN_BODY_POINT
                        : EyeTargetType.PARTICLE)
                    : undefined
            };

            const newPointIndex = this.blueprintPoints.length;
            this.blueprintPoints.push(newPoint);

            const stiffness = Math.max(100, Math.min(10000, Number(candidate?.spring?.stiffness) || this.stiffness));
            const damping = Math.max(0.1, Math.min(50, Number(candidate?.spring?.damping) || this.springDamping));
            const isRigid = Boolean(candidate?.spring?.isRigid);
            const restLength = Math.max(1, sideLength);

            this.blueprintSprings.push({
                p1Index: idxA,
                p2Index: newPointIndex,
                restLength,
                isRigid,
                stiffness,
                damping,
                activationIntervalGene: newActivation
            });
            this.blueprintSprings.push({
                p1Index: idxB,
                p2Index: newPointIndex,
                restLength,
                isRigid,
                stiffness,
                damping,
                activationIntervalGene: newActivation
            });

            this._bumpMutationStat('triangleExtrusionApplied');
            this._bumpMutationStat('pointAddActual');
            this._bumpMutationStat('springAddition', 2);
            return true;
        }

        this._bumpMutationStat('triangleExtrusionRejectedPlacement');
        return false;
    }

    _evaluateBlueprintViability() {
        const points = this.blueprintPoints || [];
        const springs = this.blueprintSprings || [];

        const reasons = {
            structure: false,
            diversity: false,
            harvest: false,
            actuator: false
        };

        const pointCount = points.length;
        const minPoints = Math.max(1, Math.floor(Number(config.OFFSPRING_MIN_BLUEPRINT_POINTS) || 1));
        const springRatio = Math.max(0, Number(config.OFFSPRING_MIN_SPRING_TO_POINT_RATIO) || 0);
        const minSprings = Math.max(Math.max(0, pointCount - 1), Math.floor(pointCount * springRatio));

        if (pointCount < minPoints || springs.length < minSprings) {
            reasons.structure = true;
        }

        if (!reasons.structure) {
            const connectedCount = this._countConnectedBlueprintPoints();
            if (connectedCount < pointCount) reasons.structure = true;
        }

        this._calculateBlueprintRadius();
        const maxWorldDim = Math.max(1, Math.max(config.WORLD_WIDTH, config.WORLD_HEIGHT));
        const maxRadiusFraction = Math.max(0.05, Math.min(1, Number(config.OFFSPRING_MAX_BLUEPRINT_RADIUS_WORLD_FRACTION) || 0.45));
        const maxRadius = maxWorldDim * maxRadiusFraction;
        if (!Number.isFinite(this.blueprintRadius) || this.blueprintRadius <= 0 || this.blueprintRadius > maxRadius) {
            reasons.structure = true;
        }

        if (!config.OFFSPRING_REQUIRE_HARVESTER_NODE && !config.OFFSPRING_REQUIRE_ACTUATOR_NODE &&
            config.OFFSPRING_MIN_NODE_TYPE_DIVERSITY <= 1) {
            return { ok: !reasons.structure, reasons };
        }
        const nodeTypeSet = new Set(points.map((p) => p?.nodeType));
        const minDiversity = Math.max(1, Math.floor(Number(config.OFFSPRING_MIN_NODE_TYPE_DIVERSITY) || 1));
        if (nodeTypeSet.size < minDiversity) {
            reasons.diversity = true;
        }

        const harvestTypes = new Set([NodeType.EATER, NodeType.PHOTOSYNTHETIC, NodeType.PREDATOR]);
        const actuatorTypes = new Set([NodeType.SWIMMER, NodeType.EMITTER, NodeType.JET, NodeType.ATTRACTOR, NodeType.REPULSOR, NodeType.FOOT]);

        const hasHarvestNode = points.some((p) => harvestTypes.has(p?.nodeType)) ||
            (config.EVOLUTION_RULES >= MOUTH_LINK_RULES && springs.some(s => s.mouth > 0 || s.photo > 0));
        const hasActuatorNode = points.some((p) => actuatorTypes.has(p?.nodeType));

        if (config.OFFSPRING_REQUIRE_HARVESTER_NODE && !hasHarvestNode) reasons.harvest = true;
        if (config.OFFSPRING_REQUIRE_ACTUATOR_NODE && !hasActuatorNode) reasons.actuator = true;

        return {
            ok: !reasons.structure && !reasons.diversity && !reasons.harvest && !reasons.actuator,
            reasons
        };
    }

    _sampleConnectedDonorModuleIndices(donor) {
        const donorPoints = Array.isArray(donor?.blueprintPoints) ? donor.blueprintPoints : [];
        const donorSprings = Array.isArray(donor?.blueprintSprings) ? donor.blueprintSprings : [];
        if (donorPoints.length < 2) return [];

        const minTake = Math.max(1, Math.floor(Number(config.HGT_GRAFT_MIN_POINTS) || 2));
        const maxTake = Math.max(minTake, Math.floor(Number(config.HGT_GRAFT_MAX_POINTS) || minTake));
        const target = Math.min(donorPoints.length, minTake + Math.floor(Math.random() * (maxTake - minTake + 1)));

        const adjacency = Array.from({ length: donorPoints.length }, () => []);
        for (const spring of donorSprings) {
            const a = Math.floor(Number(spring?.p1Index));
            const b = Math.floor(Number(spring?.p2Index));
            if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue;
            if (a < 0 || b < 0 || a >= donorPoints.length || b >= donorPoints.length) continue;
            adjacency[a].push(b);
            adjacency[b].push(a);
        }

        const seed = Math.floor(Math.random() * donorPoints.length);
        const visited = new Set([seed]);
        const queue = [seed];

        while (queue.length > 0 && visited.size < target) {
            const current = queue.shift();
            const neighbors = [...(adjacency[current] || [])];
            for (let i = neighbors.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [neighbors[i], neighbors[j]] = [neighbors[j], neighbors[i]];
            }
            for (const next of neighbors) {
                if (visited.has(next)) continue;
                visited.add(next);
                queue.push(next);
                if (visited.size >= target) break;
            }
        }

        return [...visited];
    }

    _attemptDonorModuleGraftMutation(parentBody) {
        this._bumpMutationStat('hgtDonorGraftAttempt');

        const population = Array.isArray(runtimeState.softBodyPopulation) ? runtimeState.softBodyPopulation : [];
        const parentCenter = parentBody?.getAveragePosition ? parentBody.getAveragePosition() : this.getAveragePosition();
        const donorSearchRadius = Math.max(0, Number(config.HGT_GRAFT_DONOR_SEARCH_RADIUS) || 0);

        const donorCandidates = population.filter((candidate) => {
            if (!candidate || candidate === parentBody || candidate === this || candidate.isUnstable) return false;
            if (!Array.isArray(candidate.blueprintPoints) || candidate.blueprintPoints.length < 2) return false;
            if (!Array.isArray(candidate.blueprintSprings) || candidate.blueprintSprings.length < 1) return false;
            if (donorSearchRadius <= 0 || !parentCenter || typeof candidate.getAveragePosition !== 'function') return true;
            const c = candidate.getAveragePosition();
            let dx = c.x - parentCenter.x;
            let dy = c.y - parentCenter.y;
            if (config.EVOLUTION_RULES >= PERIODIC_RULES) {
                dx = wrapDelta(dx, config.WORLD_WIDTH);
                dy = wrapDelta(dy, config.WORLD_HEIGHT);
            }
            return (dx * dx + dy * dy) <= donorSearchRadius * donorSearchRadius;
        });

        if (donorCandidates.length === 0) {
            this._bumpMutationStat('hgtDonorGraftRejectedNoDonor');
            return false;
        }

        const donor = donorCandidates[Math.floor(Math.random() * donorCandidates.length)];
        const donorIndices = this._sampleConnectedDonorModuleIndices(donor);
        if (donorIndices.length < Math.max(1, Math.floor(Number(config.HGT_GRAFT_MIN_POINTS) || 2))) {
            this._bumpMutationStat('hgtDonorGraftRejectedInvalid');
            return false;
        }

        const maxTotalPoints = Math.max(1, Math.floor(Number(config.HGT_GRAFT_MAX_TOTAL_POINTS) || config.GROWTH_MAX_POINTS_PER_CREATURE));
        if (this.blueprintPoints.length + donorIndices.length > maxTotalPoints) {
            this._bumpMutationStat('hgtDonorGraftRejectedCapacity');
            return false;
        }

        const startPointCount = this.blueprintPoints.length;
        const startSpringCount = this.blueprintSprings.length;

        const mapOldToNew = new Map();
        const modulePoints = donorIndices.map((idx) => donor.blueprintPoints[idx]).filter(Boolean);
        if (modulePoints.length < 2) {
            this._bumpMutationStat('hgtDonorGraftRejectedInvalid');
            return false;
        }

        const moduleCentroid = modulePoints.reduce((acc, p) => {
            acc.x += Number(p.relX) || 0;
            acc.y += Number(p.relY) || 0;
            return acc;
        }, { x: 0, y: 0 });
        moduleCentroid.x /= modulePoints.length;
        moduleCentroid.y /= modulePoints.length;

        const anchorIndex = this.blueprintPoints.length > 0
            ? Math.floor(Math.random() * this.blueprintPoints.length)
            : -1;
        const anchorPoint = anchorIndex >= 0 ? this.blueprintPoints[anchorIndex] : null;

        let moduleRadius = 1;
        for (const p of modulePoints) {
            const dx = (Number(p.relX) || 0) - moduleCentroid.x;
            const dy = (Number(p.relY) || 0) - moduleCentroid.y;
            moduleRadius = Math.max(moduleRadius, Math.sqrt(dx * dx + dy * dy) + Math.max(0.5, Number(p.radius) || 0));
        }

        const angle = Math.random() * Math.PI * 2;
        const anchorX = anchorPoint ? Number(anchorPoint.relX) || 0 : 0;
        const anchorY = anchorPoint ? Number(anchorPoint.relY) || 0 : 0;
        const anchorRadius = anchorPoint ? Math.max(0.5, Number(anchorPoint.radius) || 0.5) : 0.5;
        const placementDistance = anchorRadius + moduleRadius + 2 + Math.random() * 6;
        const tx = anchorX + Math.cos(angle) * placementDistance - moduleCentroid.x;
        const ty = anchorY + Math.sin(angle) * placementDistance - moduleCentroid.y;

        for (const oldIndex of donorIndices) {
            const src = donor.blueprintPoints[oldIndex];
            if (!src) continue;

            const nodeType = blueprintType(src.nodeType);
            let movementType = Number.isFinite(Number(src.movementType))
                ? Math.max(MovementType.FIXED, Math.min(MovementType.NEUTRAL, Math.floor(Number(src.movementType))))
                : MovementType.NEUTRAL;
            if (nodeType === NodeType.SWIMMER || nodeType === NodeType.FOOT) movementType = MovementType.NEUTRAL;

            const point = {
                relX: (Number(src.relX) || 0) + tx,
                relY: (Number(src.relY) || 0) + ty,
                radius: Math.max(0.5, Math.min(12, Number(src.radius) || 1)),
                mass: Math.max(0.1, Math.min(2.5, Number(src.mass) || 0.5)),
                nodeType,
                movementType,
                dyeColor: Array.isArray(src.dyeColor) ? src.dyeColor.slice(0, 3) : [200, 50, 50],
                canBeGrabber: Boolean(src.canBeGrabber),
                neuronDataBlueprint: nodeType === NodeType.NEURON
                    ? {
                        hiddenLayerSize: Math.max(
                            config.DEFAULT_HIDDEN_LAYER_SIZE_MIN,
                            Math.min(
                                config.DEFAULT_HIDDEN_LAYER_SIZE_MAX,
                                Number(src?.neuronDataBlueprint?.hiddenLayerSize) || config.DEFAULT_HIDDEN_LAYER_SIZE_MIN
                            )
                        )
                    }
                    : null,
                activationIntervalGene: this._sanitizeActivationIntervalGene(src.activationIntervalGene ?? this._randomActivationIntervalGene()),
                predatorRadiusGene: this._sanitizePredatorRadiusGene(src.predatorRadiusGene ?? this._randomPredatorRadiusGene()),
                ...(config.EVOLUTION_RULES >= WEAPON_RULES ? setWeaponGenes({}, src) : {}),
                ...(config.EVOLUTION_RULES >= CLASP_RULES ? setClaspGenes({}, src) : {}),
                ...(config.EVOLUTION_RULES >= RESPONSE_RULES && validResponse(src) ? copyResponse({}, src) : {}),
                ...(config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES && { renewalBias: src.renewalBias ?? 0 }),
                ...(config.EVOLUTION_RULES >= TOUCH_RULES && { touchBias: src.touchBias ?? 0 }),
                ...(config.EVOLUTION_RULES >= LOCAL_COAT_RULES && { coatTarget: src.coatTarget }),
                ...(config.EVOLUTION_RULES >= AFFINITY_RULES && { dyeAffinity: src.dyeAffinity }),
                ...(config.EVOLUTION_RULES >= MOTOR_GAIN_RULES && copyMotorGains({}, src)),
                ...(config.EVOLUTION_RULES >= KIN_RULES && { spareKin: src.spareKin ?? false }),
                eyeTargetType: nodeType === NodeType.EYE
                    ? (Number(src.eyeTargetType) === EyeTargetType.FOREIGN_BODY_POINT
                        ? EyeTargetType.FOREIGN_BODY_POINT
                        : EyeTargetType.PARTICLE)
                    : undefined
            };

            const newIndex = this.blueprintPoints.length;
            this.blueprintPoints.push(point);
            mapOldToNew.set(oldIndex, newIndex);
        }

        let addedSprings = 0;

        for (const donorSpring of donor.blueprintSprings || []) {
            const a = Math.floor(Number(donorSpring?.p1Index));
            const b = Math.floor(Number(donorSpring?.p2Index));
            if (!mapOldToNew.has(a) || !mapOldToNew.has(b)) continue;

            const p1Index = mapOldToNew.get(a);
            const p2Index = mapOldToNew.get(b);
            if (p1Index === p2Index) continue;

            this.blueprintSprings.push({
                p1Index,
                p2Index,
                restLength: Math.max(1, Number(donorSpring?.restLength) || 1),
                isRigid: Boolean(donorSpring?.isRigid),
                stiffness: Math.max(100, Math.min(10000, Number(donorSpring?.stiffness) || this.stiffness)),
                damping: Math.max(0.1, Math.min(50, Number(donorSpring?.damping) || this.springDamping)),
                activationIntervalGene: this._sanitizeActivationIntervalGene(donorSpring?.activationIntervalGene ?? this._randomActivationIntervalGene())
            });
            addedSprings += 1;
        }

        const attachmentTargetCount = Math.max(1, Math.floor(Number(config.HGT_GRAFT_ATTACHMENT_SPRINGS) || 1));
        const preGraftIndices = Array.from({ length: startPointCount }, (_, i) => i);
        const graftIndices = Array.from(mapOldToNew.values());

        const usedAttachmentPairs = new Set();
        for (let i = 0; i < attachmentTargetCount && preGraftIndices.length > 0 && graftIndices.length > 0; i++) {
            const baseIdx = preGraftIndices[Math.floor(Math.random() * preGraftIndices.length)];
            const graftIdx = graftIndices[Math.floor(Math.random() * graftIndices.length)];
            if (baseIdx === graftIdx) continue;

            const edgeKey = baseIdx < graftIdx ? `${baseIdx}:${graftIdx}` : `${graftIdx}:${baseIdx}`;
            if (usedAttachmentPairs.has(edgeKey)) continue;
            usedAttachmentPairs.add(edgeKey);

            const pA = this.blueprintPoints[baseIdx];
            const pB = this.blueprintPoints[graftIdx];
            if (!pA || !pB) continue;
            const dx = (Number(pA.relX) || 0) - (Number(pB.relX) || 0);
            const dy = (Number(pA.relY) || 0) - (Number(pB.relY) || 0);
            const dist = Math.sqrt(dx * dx + dy * dy);

            const pAGene = this._sanitizeActivationIntervalGene(pA.activationIntervalGene ?? this._randomActivationIntervalGene());
            const pBGene = this._sanitizeActivationIntervalGene(pB.activationIntervalGene ?? this._randomActivationIntervalGene());

            this.blueprintSprings.push({
                p1Index: baseIdx,
                p2Index: graftIdx,
                restLength: Math.max(1, dist || 1),
                isRigid: Math.random() < (config.CHANCE_FOR_RIGID_SPRING * 0.5),
                stiffness: this.stiffness,
                damping: this.springDamping,
                activationIntervalGene: this._sanitizeActivationIntervalGene((pAGene + pBGene) * 0.5)
            });
            addedSprings += 1;
        }

        if (addedSprings <= 0) {
            this.blueprintPoints.length = startPointCount;
            this.blueprintSprings.length = startSpringCount;
            this._bumpMutationStat('hgtDonorGraftRejectedInvalid');
            return false;
        }

        this._bumpMutationStat('hgtDonorGraftApplied');
        this._bumpMutationStat('pointAddActual', this.blueprintPoints.length - startPointCount);
        this._bumpMutationStat('springAddition', this.blueprintSprings.length - startSpringCount);
        return true;
    }

    /**
     * Recompute cached node-type counters used by brain sizing and diagnostics.
     */
    _recountNodeTypeCaches() {
        this.numEmitterNodes = 0;
        this.numSwimmerNodes = 0;
        this.numEaterNodes = 0;
        this.numPredatorNodes = 0;
        this.numEyeNodes = 0;
        this.numJetNodes = 0;
        this.numPotentialGrabberNodes = 0;
        this.numAttractorNodes = 0;
        this.numRepulsorNodes = 0;

        const landMotion = config.EVOLUTION_RULES >= FOOT_RULES;
        if (landMotion) this.numFootNodes = 0;
        this.primaryEyePoint = null;
        for (const p of this.massPoints) {
            if (landMotion) {
                if (p.nodeType === NodeType.FOOT) {
                    this.numFootNodes++;
                    p.footActuation ??= { angle: 0, magnitude: 0 };
                } else if (p.footActuation) p.footActuation = undefined;
            }
            p.isDesignatedEye = false;

            if (p.nodeType === NodeType.EMITTER) this.numEmitterNodes++;
            else if (p.nodeType === NodeType.SWIMMER) this.numSwimmerNodes++;
            else if (p.nodeType === NodeType.EATER) this.numEaterNodes++;
            else if (p.nodeType === NodeType.PREDATOR) this.numPredatorNodes++;
            else if (p.nodeType === NodeType.EYE) {
                this.numEyeNodes++;
                if (!this.primaryEyePoint) this.primaryEyePoint = p;
            }
            else if (p.nodeType === NodeType.JET) this.numJetNodes++;
            else if (p.nodeType === NodeType.ATTRACTOR) this.numAttractorNodes++;
            else if (p.nodeType === NodeType.REPULSOR) this.numRepulsorNodes++;

            if (p.canBeGrabber) this.numPotentialGrabberNodes++;
        }

        if (this.primaryEyePoint) {
            this.primaryEyePoint.isDesignatedEye = true;
        }
    }

    /**
     * Mark this body as unstable once, preserving first failure reason for telemetry.
     */
    _markUnstable(reason = 'unknown', details = null) {
        if (this.isUnstable) return;
        this.isUnstable = true;
        this.unstableReason = reason;
        this.unstableReasonDetails = details ? JSON.parse(JSON.stringify(details)) : null;
    }

    /**
     * Per-node aging: remove nodes that reach max age, and drop attached springs.
     */
    _applyNodeAgingAndSenescence(scatter) {
        if (!Array.isArray(this.massPoints) || this.massPoints.length === 0) return 0;

        // Most ticks have no senescent nodes. Allocate only on a removal.
        let toRemove = null;
        for (const p of this.massPoints) {
            if (!p || typeof p !== 'object') continue;
            p.ageTicks = Math.max(0, Math.floor(Number(p.ageTicks) || 0) + 1);
            const maxAge = Math.max(1, Math.floor(Number(p.maxAgeTicks) || Number(config.NODE_MAX_AGE_TICKS_MIN) || 1));
            const wear = p.ageTicks - (p.renewedTicks ?? 0);
            p.senescenceScale = senescenceScale(wear, maxAge);
            if (wear >= maxAge) (toRemove ??= new Set()).add(p);
        }

        if (!toRemove) return 0;
        const bearing = this.restAxis === undefined ? undefined : materialHeading(this);

        if (config.EVOLUTION_RULES >= 9) {
            const expired = toRemove.size, lost = this.energyLostToShedding ?? 0;
            shedDisconnected(this, toRemove, config.ENERGY_PER_MASS_POINT_BONUS, scatter, config.EVOLUTION_RULES >= 15);
            // The set starts with cells past their wear limit. Only the
            // appended cells lost their connection to the retained mesh.
            if (toRemove.size > expired)
                this.spatialGrid?.observeBranchLoss?.(this, toRemove, expired, this.energyLostToShedding - lost);
            // Tick-start spatial buckets outlive point removal. A later animal
            // must not sense or feed on this body through an absent endpoint.
            for (const point of toRemove) point.detached = true;
        }

        compactTissue(this, toRemove, bearing, config);
        return toRemove.size;
    }

    /**
     * Keep blueprintRadius conservative when phenotype grows at runtime.
     */
    _updateBlueprintRadiusFromCurrentPhenotype() {
        if (!this.massPoints || this.massPoints.length === 0) return;
        const center = this.getAveragePosition();
        let maxDistSq = 0;
        for (const p of this.massPoints) {
            const dx = p.pos.x - center.x;
            const dy = p.pos.y - center.y;
            const d = Math.sqrt(dx * dx + dy * dy) + (p.radius || 0);
            const dSq = d * d;
            if (dSq > maxDistSq) maxDistSq = dSq;
        }
        this.blueprintRadius = Math.max(this.blueprintRadius || 0, Math.sqrt(maxDistSq));
    }

    // Prepare one primary cell. This includes its age draw, even when
    // the caller later rejects the proposed links for lack of clearance.
    _createGrowthPoint({ x, y, mass, radius, nodeType, anchor, growthProfile, development, movementChoices }) {
        const newPoint = new MassPoint(x, y, mass, radius);
        newPoint.nodeType = nodeType;
        newPoint.movementType = nodeType === NodeType.SWIMMER || nodeType === NodeType.FOOT
            ? MovementType.NEUTRAL
            : movementChoices[Math.floor(Math.random() * movementChoices.length)];
        newPoint.dyeColor = [
            Math.floor(Math.random() * 255),
            Math.floor(Math.random() * 255),
            Math.floor(Math.random() * 255)
        ];
        newPoint.canBeGrabber = (development?.roll(7) ?? Math.random()) < 0.15;

        // Growth-genome driven actuation interval inheritance:
        // anchor gene + heritable bias + jitter.
        const intervalJitter = (Math.random() - 0.5) * 2 * (growthProfile.activationIntervalJitter || 0);
        const inheritedNodeInterval = this._sanitizeActivationIntervalGene(
            (anchor.activationIntervalGene ?? this._randomActivationIntervalGene()) +
            (growthProfile.nodeActivationIntervalBias || 0) +
            intervalJitter
        );
        newPoint.activationIntervalGene = inheritedNodeInterval;
        const parentPredatorRadiusGene = this._sanitizePredatorRadiusGene(anchor.predatorRadiusGene ?? this._randomPredatorRadiusGene());
        newPoint.predatorRadiusGene = this._sanitizePredatorRadiusGene(
            parentPredatorRadiusGene * (0.9 + Math.random() * 0.2)
        );
        if (config.EVOLUTION_RULES >= WEAPON_RULES) setWeaponGenes(newPoint, anchor);
        if (config.EVOLUTION_RULES >= CLASP_RULES) setClaspGenes(newPoint, anchor);
        if (config.EVOLUTION_RULES >= RESPONSE_RULES) copyResponse(newPoint, anchor);
        if (config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES) newPoint.renewalBias = anchor.renewalBias;
        if (config.EVOLUTION_RULES >= TOUCH_RULES) newPoint.touchBias = anchor.touchBias;
        if (config.EVOLUTION_RULES >= LOCAL_COAT_RULES) newPoint.coatTarget = anchor.coatTarget;
        if (config.EVOLUTION_RULES >= AFFINITY_RULES) newPoint.dyeAffinity = anchor.dyeAffinity;
        if (config.EVOLUTION_RULES >= MOTOR_GAIN_RULES) copyMotorGains(newPoint, anchor);
        if (config.EVOLUTION_RULES >= KIN_RULES) newPoint.spareKin = anchor.spareKin ?? false;
        newPoint.actuationCooldownByChannel = { node: 0, grabber: 0, default_pattern: 0 };
        newPoint.swimmerActuation = { magnitude: 0, angle: 0 };
        newPoint.eyeTargetType = (development?.roll(6) ?? Math.random()) < 0.5 ? EyeTargetType.PARTICLE : EyeTargetType.FOREIGN_BODY_POINT;
        newPoint.maxEffectiveJetVelocity = this.jetMaxVelocityGene * (0.8 + Math.random() * 0.4);

        if (nodeType === NodeType.NEURON) {
            const sizeRoll = config.EVOLUTION_RULES >= 25 ? (development?.roll(11) ?? Math.random()) : Math.random();
            newPoint.neuronData = {
                isBrain: false,
                hiddenLayerSize: config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + Math.floor(sizeRoll * Math.max(1, (config.DEFAULT_HIDDEN_LAYER_SIZE_MAX - config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + 1))),
                sensorPointIndex: -1,
                effectorPointIndex: -1
            };
        } else {
            newPoint.neuronData = null;
        }
        return newPoint;
    }

    // Append the primary links and return their material for a possible
    // reflection. Placement, identity, payment and rollback stay with the caller.
    _appendGrowthSprings(newPoint, { anchor, springAnchors, targetRestLength, growthProfile, development, bud, split }) {
        const edgeType = this._sampleWeightedEntry(growthProfile.edgeTypeWeights, { type: 'soft' }, development?.roll(8))?.type || 'soft';
        const stiffness = Math.max(100, this.stiffness * growthProfile.edgeStiffnessScale * (0.8 + Math.random() * 0.4));
        const damping = Math.max(0.1, this.springDamping * growthProfile.edgeDampingScale * (0.8 + Math.random() * 0.4));

        let edgeLengthThisPlacement = 0;
        for (const springAnchor of springAnchors) {
            if (!springAnchor || springAnchor === newPoint) continue;
            const length = split ? (springAnchor === anchor ? split.first : split.second) : targetRestLength;
            const spring = new Spring(springAnchor, newPoint, stiffness, damping, length, edgeType === 'rigid');
            if (!spring.isRigid && bud?.source.contractility > 0) assignBudMuscle(spring, bud.source.contractility);
            const parentIntervalA = springAnchor.activationIntervalGene ?? this._randomActivationIntervalGene();
            const parentIntervalB = newPoint.activationIntervalGene ?? this._randomActivationIntervalGene();
            const edgeIntervalBase = (parentIntervalA + parentIntervalB) * 0.5;
            const edgeIntervalJitter = (Math.random() - 0.5) * 2 * (growthProfile.activationIntervalJitter || 0);
            spring.activationIntervalGene = this._sanitizeActivationIntervalGene(
                edgeIntervalBase + (growthProfile.edgeActivationIntervalBias || 0) + edgeIntervalJitter
            );
            spring.actuationCooldownByChannel = { edge: 0 };
            if (config.EVOLUTION_RULES >= LINK_RULES) {
                const source = bud?.source ?? this.springs.find(s => s.p1 === springAnchor || s.p2 === springAnchor);
                copyLinkGenes(spring, source, config.EVOLUTION_RULES);
            }
            this.springs.push(spring);
            // A split moves material between two rods. Charge the original
            // half-perimeter twice to retain the exact construction price.
            edgeLengthThisPlacement += targetRestLength;
        }
        return { edgeType, stiffness, damping, length: edgeLengthThisPlacement };
    }

    /**
     * Advance a paid bud, an inherited sequence, or a probabilistic growth instruction.
     */
    _attemptGrowthStep(dt, fluidFieldRef = runtimeState.fluidField) {
        if (!config.GROWTH_ENABLED || this.isUnstable || this.massPoints.length === 0) return false;

        if (this.maturation && config.EVOLUTION_RULES >= 19) {
            const before = this.massPoints.length;
            if (this.growthCooldownRemaining > 0) this.growthCooldownRemaining--;
            if (!advanceMaturation(this, dt, config, fluidFieldRef?.reefs)) {
                if (!this.maturation && config.EVOLUTION_RULES >= 40) pruneDeferred(this);
                return false;
            }
            this._registerGrowth(before);
            return true;
        }

        // Telemetry: distinguish hard point-cap suppression from other non-growth outcomes.
        if (this.massPoints.length >= config.GROWTH_MAX_POINTS_PER_CREATURE) {
            this.growthSuppressedByMaxPoints += 1;
            return false;
        }

        if (this.growthCooldownRemaining > 0) {
            this.growthCooldownRemaining--;
            this.growthSuppressedByCooldown += 1;
            return false;
        }

        let genome = this.growthGenome;
        if (!genome || typeof genome !== 'object' || genome.__growthGenomeSanitized !== true) {
            genome = this._sanitizeGrowthGenome(genome || this._createRandomGrowthGenome());
            this.growthGenome = genome;
        }

        const energyRatio = this.currentMaxEnergy > 0 ? this.creatureEnergy / this.currentMaxEnergy : 0;
        const programStep = this._executeGrowthProgramStep(genome, energyRatio);
        if (!programStep.allowGrowth) {
            if (config.EVOLUTION_RULES >= 40 && (programStep.reason === 'halt' || programStep.reason === 'loop_guard_halt')) {
                pruneDeferred(this);
            }
            return false;
        }
        const baseGrowthProfile = this._resolveGrowthProfileForAge(genome, this.absoluteAgeTicks);
        if (energyRatio < baseGrowthProfile.minEnergyRatioToGrow) {
            this.growthSuppressedByEnergy += 1;
            return false;
        }

        // The world-wide allocation limit governs births. Developing a
        // tissue depends on this animal's resources, geometry and signals.
        let growthScale = 1;
        if (!(config.EVOLUTION_RULES >= 7)) {
            const population = Array.isArray(runtimeState.softBodyPopulation)
                ? runtimeState.softBodyPopulation.length
                : config.CREATURE_POPULATION_FLOOR;
            const popThrottle = computeGrowthPopulationThrottle({
                population,
                floor: config.CREATURE_POPULATION_FLOOR,
                ceiling: config.CREATURE_POPULATION_CEILING,
                softLimitMultiplier: config.GROWTH_POP_SOFT_LIMIT_MULTIPLIER,
                hardLimitMultiplier: config.GROWTH_POP_HARD_LIMIT_MULTIPLIER,
                minThrottleScale: config.GROWTH_MIN_THROTTLE_SCALE
            });

            if (!popThrottle.allowGrowth) {
                this.growthSuppressedByPopulation += 1;
                return false;
            }
            growthScale = popThrottle.scale;
        }

        const dtScale = Math.max(0.1, dt * 60);
        const baseChance = programStep.stage ? 1 : instructionGrowthChance(baseGrowthProfile, programStep.growPatch);
        const dyeState = this._getDyeEcologyStateAtBodyCenter(true);
        const dyeGrowthScale = this._resolveDyeEffectScale(dyeState, {
            weight: Math.max(0, Number(config.DYE_GROWTH_EFFECT_WEIGHT) || 0.7)
        });
        const growthChance = (1 - Math.pow(1 - baseChance, dtScale)) * growthScale * dyeGrowthScale;
        const growthRoll = Math.random();
        this.spatialGrid?.observeGrowthRoll?.(this, programStep, baseGrowthProfile, growthChance, growthRoll);
        if (growthRoll >= growthChance) {
            this.growthSuppressedByChanceRoll += 1;
            if (dyeGrowthScale < 1) this.growthSuppressedByDye += 1;
            return false;
        }

        // The instruction has already run. Only a successful roll needs
        // the patched node, edge and distance distributions for placement.
        const growthProfile = this._applyGrowthInstructionPatch(baseGrowthProfile, programStep.growPatch);
        const growthPlan = genome.growthPlan && typeof genome.growthPlan === 'object'
            ? genome.growthPlan
            : { symmetryMode: 'none', symmetryCoupling: 0.9, appendageBias: 0, branchDepthCap: 2 };
        const development = config.EVOLUTION_RULES >= 24 && programStep.site ? expression(this, programStep.site, programStep.patternPeriod, !!programStep.stage) : null;
        const startPointCount = this.massPoints.length;
        const startSpringCount = this.springs.length;
        const stroke = !programStep.stage && config.EVOLUTION_RULES >= STROKE_RULES && development
            ? activeStroke(programStep.site, this.absoluteAgeTicks) : null;
        // A stroke replaces this visit's individual placements. Both paths
        // pay for exactly the proposed material and mature on the same clock.
        const proposal = programStep.stage
            ? proposeStage(this, programStep.site, growthProfile, development, config, fluidFieldRef?.reefs)
            : stroke
            ? proposeStrokes(this, stroke, growthProfile, development, config, fluidFieldRef?.reefs,
                config.EVOLUTION_RULES >= MOUNT_RULES ? programStep.site.mount : undefined)
            : this._proposeGrowth(growthProfile, development, growthPlan, programStep, fluidFieldRef);
        if (!proposal) return false;
        const { nodesAdded, totalEdgeLength, tipAxes } = proposal;
        if (nodesAdded <= 0) {
            this.growthSuppressedByPlacement += 1;
            return false;
        }

        const edgesAdded = this.springs.length - startSpringCount;
        const sizeCostMultiplier = computeGrowthSizeCostMultiplier({
            currentPoints: this.massPoints.length,
            // Raising the safety ceiling must not discount existing tissue.
            maxPoints: config.GROWTH_SIZE_COST_REFERENCE ?? config.GROWTH_MAX_POINTS_PER_CREATURE,
            exponent: config.GROWTH_SIZE_COST_EXPONENT,
            maxMultiplier: config.GROWTH_SIZE_COST_MAX_MULTIPLIER
        });
        const growthCost = config.GROWTH_ENERGY_COST_SCALAR * sizeCostMultiplier * (
            nodesAdded * config.GROWTH_COST_PER_NODE +
            edgesAdded * config.GROWTH_COST_PER_EDGE +
            totalEdgeLength * config.GROWTH_COST_PER_EDGE_LENGTH
        ) + (config.EVOLUTION_RULES >= LINK_RULES ? linksCost(this.springs, startSpringCount) : 0);

        if (this.creatureEnergy < growthCost) {
            // Roll back fully if growth budget was insufficient.
            this.massPoints.length = startPointCount;
            this.springs.length = startSpringCount;
            this.growthSuppressedByEnergy += 1;
            return false;
        }

        if (config.EVOLUTION_RULES >= 19) {
            if (!startMaturation(this, startPointCount, startSpringCount, growthCost, config, fluidFieldRef?.reefs, tipAxes)) {
                this.growthSuppressedByPlacement++;
                return false;
            }
        } else if (config.EVOLUTION_RULES >= 15) {
            buildTissue(this.massPoints, growthCost, startPointCount);
        }
        this.creatureEnergy -= growthCost;
        this.totalGrowthEnergySpent += growthCost;
        if (config.EVOLUTION_RULES >= INVESTMENT_RULES) invest(this, growthCost);
        this.growthCooldownRemaining = Math.max(1, Math.floor(growthProfile.growthCooldownTicks));
        development?.commit();
        // A paid construction with a live first cell completes the visit.
        // Timeout already advanced the cursor if this was the last attempt.
        const state = this.growthProgramState;
        if (programStep.stage) {
            // After a funded stage allow the rest of this program to run.
            // Re-entry addresses the next stage by paid use, even with jumps.
            const program = genome.growthProgram;
            const resume = state.ip === program.length - 1 ? returnIndex(program) : -1;
            state.ip = resume >= 0 ? resume : Math.min(state.ip + 1, program.length - 1);
        } else if (config.EVOLUTION_RULES >= 34 && state?.growRemaining) {
            state.growRemaining = 0;
            state.ip = programStep.resume ?? state.ip + 1;
            if (programStep.resume !== undefined) this.spatialGrid?.observeGrowthReturn?.(this, programStep.resume);
        }
        this.growthEventsCompleted += 1;
        this.spatialGrid?.observeGrowthPurchase?.(this, programStep.site, growthCost);
        this._registerGrowth(startPointCount);
        return true;
    }

    _proposeGrowth(growthProfile, development, growthPlan, programStep, fluidFieldRef) {
        // The growth program stores distances in blueprint units. Existing
        // cells and their supporting rods are already in world units.
        const lengthScale = config.BODY_LENGTH_SCALE ?? 1;
        const skew = config.EVOLUTION_RULES >= 52 ? braceSkew(programStep.site?.braceSkew) : 0;
        const nodesPlan = this._sampleWeightedEntry(growthProfile.nodesPerGrowthWeights, { count: 1 }, development?.roll(0));
        const maxNodesByPlan = Math.max(1, Math.floor(nodesPlan?.count || 1));
        const maxNodesByCapacity = Math.max(0, config.GROWTH_MAX_POINTS_PER_CREATURE - this.massPoints.length);
        const targetNodeAdds = Math.min(maxNodesByPlan, maxNodesByCapacity);
        if (targetNodeAdds <= 0) {
            this.growthSuppressedByNoCapacity += 1;
            return null;
        }

        const preGrowthPoints = this.massPoints.slice();
        let totalEdgeLength = 0;
        let nodesAdded = 0;

        const localGrowth = config.EVOLUTION_RULES >= 17;
        // Anchoring requires physical contact. A new cell cannot pin its
        // body to a coordinate in the water by developing there.
        const movementChoices = localGrowth ? [MovementType.FLOATING, MovementType.NEUTRAL]
            : [MovementType.FIXED, MovementType.FLOATING, MovementType.NEUTRAL];
        const useTriangulatedGrowth = config.GROWTH_TRIANGULATED_PRIMITIVES_ENABLED !== false;
        const edgePairWeightMap = this._buildGrowthEdgePairWeightMap(growthPairs(growthProfile));

        const bodyCenter = this.getAveragePosition();
        const centerX = Number(bodyCenter?.x) || 0;
        const centerY = Number(bodyCenter?.y) || 0;
        const frame = localGrowth && growthFrame(preGrowthPoints, bodyCenter);
        const maxAnchorRadius = localGrowth ? 1 : Math.max(
            0.001,
            ...preGrowthPoints.map((p) => {
                const dx = (Number(p?.pos?.x) || 0) - centerX;
                const dy = (Number(p?.pos?.y) || 0) - centerY;
                return Math.sqrt(dx * dx + dy * dy);
            })
        );

        const appendageBias = Math.max(-1, Math.min(1, Number(growthPlan.appendageBias) || 0));
        const branchDepthCap = Math.max(1, Math.min(8, Math.floor(Number(growthPlan.branchDepthCap) || 2)));
        const branching = localGrowth && useTriangulatedGrowth && (development?.roll(1) ?? Math.random()) < (1 + appendageBias) / 2;
        const branchPlan = branching ? { ...branchGenes(growthPlan), branchDepthCap } : null;
        if (branchPlan && development && config.EVOLUTION_RULES >= 53) {
            branchPlan.site = programStep.site;
            branchPlan.use = development.use;
        }
        let budTip = null;
        let tipAxes;
        const maxAnchorNorm = Math.min(1, 0.15 + 0.12 * branchDepthCap);

        const adjustedDistanceWeights = (growthProfile.distanceRangeWeights || []).map((entry) => {
            const key = String(entry?.key || '').toLowerCase();
            let factor = 1;
            if (key.includes('far')) factor = 1 + (appendageBias * 0.9);
            else if (key.includes('near')) factor = 1 - (appendageBias * 0.9);
            return {
                ...entry,
                min: entry?.min * lengthScale,
                max: entry?.max * lengthScale,
                weight: Math.max(0.0001, (Number(entry?.weight) || 0.0001) * Math.max(0.1, factor))
            };
        });

        const findNearestAnchor = (x, y, pool, exclude = null) => {
            let best = null;
            let bestD2 = Infinity;
            for (const p of pool || []) {
                if (!p || p === exclude) continue;
                const dx = (Number(p?.pos?.x) || 0) - x;
                const dy = (Number(p?.pos?.y) || 0) - y;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestD2) {
                    bestD2 = d2;
                    best = p;
                }
            }
            return best;
        };

        for (let i = 0; i < targetNodeAdds; i++) {
            // A bilateral placement can spend two slots in one iteration.
            if (config.EVOLUTION_RULES >= 7 && nodesAdded >= targetNodeAdds) break;
            let placed = false;

            for (let attempt = 0; attempt < config.GROWTH_PLACEMENT_ATTEMPTS_PER_NODE; attempt++) {
                development?.at(i, attempt, config.GROWTH_PLACEMENT_ATTEMPTS_PER_NODE);
                const anchorType = this._sampleWeightedEntry(growthProfile.anchorNodeTypeWeights, null, development?.roll(2))?.nodeType;
                const typedAnchors = preGrowthPoints.filter((p) => p.nodeType === anchorType);
                const anchorPool = typedAnchors.length > 0 ? typedAnchors : preGrowthPoints;
                let anchor = attempt === 0 && budTip ? budTip : development?.choose(anchorPool) ?? anchorPool[Math.floor(Math.random() * anchorPool.length)];
                if (config.EVOLUTION_RULES >= 67 && development && i === 0 && attempt === 0)
                    anchor = development.revisit(anchor, branching ? branchDepthCap : Infinity);
                if (!anchor) break;
                if (branching && (anchor.branchDepth ?? 0) >= branchDepthCap) continue;

                const anchorDx = (Number(anchor?.pos?.x) || 0) - centerX;
                const anchorDy = (Number(anchor?.pos?.y) || 0) - centerY;
                const anchorNorm = Math.sqrt(anchorDx * anchorDx + anchorDy * anchorDy) / maxAnchorRadius;
                if (!localGrowth && anchorNorm > maxAnchorNorm && Math.random() < 0.85) {
                    continue;
                }

                const distanceBucket = this._sampleWeightedEntry(adjustedDistanceWeights, null, development?.roll(3))
                    || { min: config.GROWTH_DISTANCE_MIN * lengthScale, max: config.GROWTH_DISTANCE_MAX * lengthScale };

                let x = 0;
                let y = 0;
                let bud = null;
                let triangleAnchor = null;
                let triangleEdgeRestLength = null;
                let split = null;

                if (useTriangulatedGrowth) {
                    const edgeNeighbors = [];
                    for (const spring of this.springs) {
                        if (!spring) continue;
                        if (spring.p1 === anchor && (branching || preGrowthPoints.includes(spring.p2))) {
                            edgeNeighbors.push({
                                spring, neighbor: spring.p2,
                                sharedSpringRestLength: Number(spring.restLength)
                            });
                        } else if (spring.p2 === anchor && (branching || preGrowthPoints.includes(spring.p1))) {
                            edgeNeighbors.push({
                                spring, neighbor: spring.p1,
                                sharedSpringRestLength: Number(spring.restLength)
                            });
                        }
                    }

                    const minEdgeLen = Math.max(0.001, Number(distanceBucket.min) || 0.001);
                    const maxEdgeLen = Math.max(minEdgeLen, Number(distanceBucket.max) || minEdgeLen);
                    const candidateNeighbors = [];
                    for (const entry of edgeNeighbors) {
                        const neighbor = entry.neighbor;
                        const dx = neighbor.pos.x - anchor.pos.x;
                        const dy = neighbor.pos.y - anchor.pos.y;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        if (branching ? dist > 1e-6 : dist >= minEdgeLen && dist <= maxEdgeLen) {
                            const pairKey = this._getGrowthEdgePairKey(anchor.nodeType, neighbor.nodeType);
                            const edgePreferenceWeight = pairKey && edgePairWeightMap.has(pairKey)
                                ? Math.max(0, Number(edgePairWeightMap.get(pairKey)) || 0)
                                : Math.max(0, Number(config.GROWTH_MIN_WEIGHT) || 0.05);

                            candidateNeighbors.push({
                                spring: entry.spring,
                                neighbor,
                                dx,
                                dy,
                                dist,
                                edgePreferenceWeight,
                                sharedSpringRestLength: Number.isFinite(Number(entry.sharedSpringRestLength))
                                    ? Number(entry.sharedSpringRestLength)
                                    : dist
                            });
                        }
                    }

                    if (candidateNeighbors.length === 0) continue;

                    const positiveCandidates = candidateNeighbors.filter((c) => c.edgePreferenceWeight > 0);
                    const weightedPool = positiveCandidates.length > 0
                        ? positiveCandidates
                        : candidateNeighbors.map((c) => ({ ...c, edgePreferenceWeight: 1 }));

                    let totalEdgePreference = 0;
                    for (const c of weightedPool) totalEdgePreference += Math.max(0, Number(c.edgePreferenceWeight) || 0);
                    if (!(totalEdgePreference > 0)) continue;

                    let rEdge = Math.random() * totalEdgePreference;
                    let selectedNeighbor = weightedPool[weightedPool.length - 1];
                    for (const c of weightedPool) {
                        rEdge -= Math.max(0, Number(c.edgePreferenceWeight) || 0);
                        if (rEdge <= 0) {
                            selectedNeighbor = c;
                            break;
                        }
                    }
                    selectedNeighbor = development?.choose(weightedPool, true) ?? selectedNeighbor;
                    if (branching) {
                        bud = budSite(anchor, selectedNeighbor.spring, branchPlan, distanceBucket, lengthScale);
                        if (!bud) continue;
                        x = bud.x;
                        y = bud.y;
                    } else {
                        triangleAnchor = selectedNeighbor.neighbor;
                        const baseLen = selectedNeighbor.dist;
                        if (!Number.isFinite(baseLen) || baseLen <= 0.0001) continue;

                        const sharedEdgeRestLength = Math.max(0.0001, Number(selectedNeighbor.sharedSpringRestLength) || baseLen);
                        const requiredSideLength = Math.max(baseLen * 0.5, sharedEdgeRestLength * 0.5);
                        const sideLength = Math.max(baseLen, requiredSideLength);

                        const midX = (anchor.pos.x + triangleAnchor.pos.x) * 0.5;
                        const midY = (anchor.pos.y + triangleAnchor.pos.y) * 0.5;
                        const invLen = 1 / baseLen;
                        const nx = -selectedNeighbor.dy * invLen;
                        const ny = selectedNeighbor.dx * invLen;
                        const heightSq = Math.max(0, (sideLength * sideLength) - ((baseLen * baseLen) * 0.25));
                        const height = Math.sqrt(heightSq);
                        if (!Number.isFinite(height) || height <= 0.0001) continue;
                        let sideSign = (development?.roll(4) ?? Math.random()) < 0.5 ? 1 : -1;
                        if (frame && growthPlan.symmetryMode === 'bilateral') {
                            sideSign = frame.ux * anchorDy - frame.uy * anchorDx >= 0 ? 1 : -1;
                        } else if (frame && growthPlan.symmetryMode === 'radial3') {
                            const angle = Math.atan2(frame.ux * anchorDy - frame.uy * anchorDx, frame.ux * anchorDx + frame.uy * anchorDy);
                            sideSign = Math.round(3 * angle / (2 * Math.PI)) % 2 === 0 ? 1 : -1;
                        } else if (growthPlan.symmetryMode === 'bilateral') {
                            const centerX = Number(this.getAveragePosition()?.x) || 0;
                            sideSign = anchor.pos.x >= centerX ? 1 : -1;
                        } else if (growthPlan.symmetryMode === 'radial3') {
                            const center = this.getAveragePosition();
                            const centerX = Number(center?.x) || 0;
                            const centerY = Number(center?.y) || 0;
                            const anchorAngle = Math.atan2(anchor.pos.y - centerY, anchor.pos.x - centerX);
                            const sector = Math.round((anchorAngle / (Math.PI * 2)) * 3);
                            sideSign = (sector % 2 === 0) ? 1 : -1;
                        }
                        if (skew) {
                            split = splitBrace(baseLen, sideLength, height, skew, sideSign, config);
                            if (!split) continue;
                            x = midX + ny * split.shift + nx * split.rise * sideSign;
                            y = midY - nx * split.shift + ny * split.rise * sideSign;
                        } else {
                            x = midX + nx * height * sideSign;
                            y = midY + ny * height * sideSign;
                        }
                        triangleEdgeRestLength = sideLength;
                    }
                } else {
                    const distance = distanceBucket.min + Math.random() * Math.max(0.001, (distanceBucket.max - distanceBucket.min));
                    const angle = Math.random() * Math.PI * 2;
                    x = anchor.pos.x + Math.cos(angle) * distance;
                    y = anchor.pos.y + Math.sin(angle) * distance;
                }

                // A new limb shares its anchor's image until the whole body moves.
                if (config.IS_WORLD_WRAPPING) {
                    if (!(config.EVOLUTION_RULES >= PERIODIC_RULES)) {
                        x = ((x % config.WORLD_WIDTH) + config.WORLD_WIDTH) % config.WORLD_WIDTH;
                        y = ((y % config.WORLD_HEIGHT) + config.WORLD_HEIGHT) % config.WORLD_HEIGHT;
                    }
                } else if (x < 0 || x > config.WORLD_WIDTH || y < 0 || y > config.WORLD_HEIGHT) continue;

                const nodeType = this._sampleWeightedEntry(growthProfile.newNodeTypeWeights, null, development?.roll(5))?.nodeType;
                if (nodeType === undefined || nodeType === null) continue;

                const radius = bud?.radius ?? Math.max(0.5 * lengthScale, Math.min(anchor.radius * (0.75 + Math.random() * 0.6), anchor.radius * 1.5));
                const mass = bud?.mass ?? Math.max(0.1, Math.min(anchor.mass * (0.75 + Math.random() * 0.6), 1.5));

                const minClearanceFactor = Math.max(1.0, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR);
                let collides = false;
                for (const existing of this.massPoints) {
                    const dx = x - existing.pos.x;
                    const dy = y - existing.pos.y;
                    const minDist = (radius + existing.radius) * minClearanceFactor;
                    if (dx * dx + dy * dy < minDist * minDist) {
                        collides = true;
                        break;
                    }
                }
                if (collides) continue;

                const newPoint = this._createGrowthPoint({
                    x, y, mass, radius, nodeType, anchor, growthProfile, development, movementChoices
                });

                let springAnchors = [];
                let targetRestLength = 0;

                if (bud) {
                    springAnchors = [anchor];
                    targetRestLength = bud.length;
                } else if (useTriangulatedGrowth && triangleAnchor) {
                    const baseDx = anchor.pos.x - triangleAnchor.pos.x;
                    const baseDy = anchor.pos.y - triangleAnchor.pos.y;
                    const baseLen = Number.isFinite(Number(triangleEdgeRestLength))
                        ? Number(triangleEdgeRestLength)
                        : Math.sqrt(baseDx * baseDx + baseDy * baseDy);
                    if (!Number.isFinite(baseLen) || baseLen <= 0.0001) continue;
                    springAnchors = [anchor, triangleAnchor];
                    targetRestLength = baseLen;
                } else {
                    let closest = null;
                    let closestDistSq = Infinity;
                    for (const p of preGrowthPoints) {
                        const dx = newPoint.pos.x - p.pos.x;
                        const dy = newPoint.pos.y - p.pos.y;
                        const dSq = dx * dx + dy * dy;
                        if (dSq < closestDistSq) {
                            closestDistSq = dSq;
                            closest = p;
                        }
                    }
                    if (!closest || !Number.isFinite(closestDistSq) || closestDistSq <= 0) continue;
                    springAnchors = [closest];
                    targetRestLength = Math.sqrt(closestDistSq);
                }

                if (localGrowth) {
                    if (!clearGrowthSite(this, springAnchors, x, y, radius, config, fluidFieldRef?.reefs)) continue;
                    carryBud(newPoint, anchor, bud);
                    if ((development || config.EVOLUTION_RULES >= 41) && (bud || triangleAnchor)) {
                        const axis = bud ? (bud.source.p1 === anchor ? bud.source.p2 : bud.source.p1) : triangleAnchor;
                        if (bud) (tipAxes ??= new Map()).set(newPoint, axis);
                        development?.mark(newPoint, anchor, axis, i, bud ? 'tip' : 'brace');
                    }
                }
                this.massPoints.push(newPoint);

                const material = this._appendGrowthSprings(newPoint, {
                    anchor, springAnchors, targetRestLength, growthProfile, development, bud, split
                });
                const { edgeType, stiffness, damping } = material;
                let edgeLengthThisPlacement = material.length;

                if (edgeLengthThisPlacement <= 0) {
                    this.massPoints.pop();
                    continue;
                }

                // Mirrored execution guarantee (bilateral): attempt paired placement on reflected side.
                const symmetryCoupling = Math.max(0, Math.min(1, Number(growthPlan.symmetryCoupling) || 0));
                const canTryMirror = growthPlan.symmetryMode === 'bilateral'
                    && symmetryCoupling > 0
                    && nodesAdded + 1 < targetNodeAdds;
                if (canTryMirror && (development?.roll(9) ?? Math.random()) < symmetryCoupling) {
                    const { x: mx, y: my } = frame ? reflectSite(frame, newPoint.pos)
                        : { x: centerX - (newPoint.pos.x - centerX), y: newPoint.pos.y };
                    const mirrorPoint = new MassPoint(mx, my, newPoint.mass, newPoint.radius);
                    mirrorPoint.nodeType = newPoint.nodeType;
                    mirrorPoint.movementType = newPoint.movementType;
                    mirrorPoint.dyeColor = Array.isArray(newPoint.dyeColor) ? newPoint.dyeColor.slice() : [200, 50, 50];
                    mirrorPoint.canBeGrabber = Boolean(newPoint.canBeGrabber);
                    mirrorPoint.activationIntervalGene = this._sanitizeActivationIntervalGene(newPoint.activationIntervalGene ?? this._randomActivationIntervalGene());
                    mirrorPoint.predatorRadiusGene = this._sanitizePredatorRadiusGene(newPoint.predatorRadiusGene ?? this._randomPredatorRadiusGene());
                    if (config.EVOLUTION_RULES >= WEAPON_RULES) setWeaponGenes(mirrorPoint, newPoint, true);
                    if (config.EVOLUTION_RULES >= CLASP_RULES) setClaspGenes(mirrorPoint, newPoint);
                    if (config.EVOLUTION_RULES >= RESPONSE_RULES) copyResponse(mirrorPoint, newPoint);
                    if (config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES) mirrorPoint.renewalBias = newPoint.renewalBias;
                    if (config.EVOLUTION_RULES >= TOUCH_RULES) mirrorPoint.touchBias = newPoint.touchBias;
                    if (config.EVOLUTION_RULES >= LOCAL_COAT_RULES) mirrorPoint.coatTarget = newPoint.coatTarget;
                    if (config.EVOLUTION_RULES >= AFFINITY_RULES) mirrorPoint.dyeAffinity = newPoint.dyeAffinity;
                    if (config.EVOLUTION_RULES >= MOTOR_GAIN_RULES) copyMotorGains(mirrorPoint, newPoint);
                    if (config.EVOLUTION_RULES >= KIN_RULES) mirrorPoint.spareKin = newPoint.spareKin;
                    mirrorPoint.actuationCooldownByChannel = { node: 0, grabber: 0, default_pattern: 0 };
                    mirrorPoint.swimmerActuation = { magnitude: 0, angle: 0 };
                    mirrorPoint.eyeTargetType = newPoint.eyeTargetType;
                    mirrorPoint.maxEffectiveJetVelocity = newPoint.maxEffectiveJetVelocity;
                    mirrorPoint.neuronData = newPoint.neuronData ? JSON.parse(JSON.stringify(newPoint.neuronData)) : null;

                    const clearanceFactor = Math.max(1.0, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR);
                    let mirrorCollides = false;
                    for (const existing of this.massPoints) {
                        const dx = mirrorPoint.pos.x - existing.pos.x;
                        const dy = mirrorPoint.pos.y - existing.pos.y;
                        const minDist = (mirrorPoint.radius + existing.radius) * clearanceFactor;
                        if (dx * dx + dy * dy < minDist * minDist) {
                            mirrorCollides = true;
                            break;
                        }
                    }

                    if (!mirrorCollides) {
                        const anchorA = findNearestAnchor(mx, my, preGrowthPoints, null);
                        const anchorB = useTriangulatedGrowth && !bud ? findNearestAnchor(mx, my, preGrowthPoints, anchorA) : null;
                        const mirrorAnchors = [anchorA, anchorB].filter(Boolean);
                        const depth = (anchorA?.branchDepth ?? 0) + 1;
                        const fits = !localGrowth || (anchorA && (!bud || depth <= branchDepthCap)
                            && mirrorAnchors.every(p => Math.hypot(mx - p.pos.x, my - p.pos.y) <= config.GROWTH_DISTANCE_MAX * lengthScale)
                            && clearGrowthSite(this, mirrorAnchors, mx, my, radius, config, fluidFieldRef?.reefs));
                        if (fits) {
                            if (localGrowth) carryBud(mirrorPoint, anchorA, bud && { depth });
                            // Mirrored tips have no chosen incoming spring. Identify the same
                            // local direction used for maturation, not a distant sibling.
                            development?.mark(mirrorPoint, anchorA, anchorB ?? growthReference(this.springs, anchorA),
                                i, bud ? 'tip' : 'brace', true);
                            this.massPoints.push(mirrorPoint);
                            let mirrorEdgeLen = 0;
                            const firstLink = this.springs.length - springAnchors.length;
                            for (const springAnchor of mirrorAnchors) {
                                const length = localGrowth ? Math.hypot(mx - springAnchor.pos.x, my - springAnchor.pos.y) : targetRestLength;
                                const spring = new Spring(springAnchor, mirrorPoint, stiffness, damping, length, edgeType === 'rigid');
                                if (!spring.isRigid && bud?.source.contractility > 0) assignBudMuscle(spring, bud.source.contractility);
                                const parentIntervalA = springAnchor.activationIntervalGene ?? this._randomActivationIntervalGene();
                                const parentIntervalB = mirrorPoint.activationIntervalGene ?? this._randomActivationIntervalGene();
                                const edgeIntervalBase = (parentIntervalA + parentIntervalB) * 0.5;
                                const edgeIntervalJitter = (Math.random() - 0.5) * 2 * (growthProfile.activationIntervalJitter || 0);
                                spring.activationIntervalGene = this._sanitizeActivationIntervalGene(
                                    edgeIntervalBase + (growthProfile.edgeActivationIntervalBias || 0) + edgeIntervalJitter
                                );
                                spring.actuationCooldownByChannel = { edge: 0 };
                                if (config.EVOLUTION_RULES >= LINK_RULES) {
                                    const index = Math.min(mirrorAnchors.indexOf(springAnchor), springAnchors.length - 1);
                                    copyLinkGenes(spring, this.springs[firstLink + index]);
                                }
                                this.springs.push(spring);
                                mirrorEdgeLen += length;
                            }
                            if (mirrorEdgeLen > 0) {
                                edgeLengthThisPlacement += mirrorEdgeLen;
                                nodesAdded++;
                            } else {
                                this.massPoints.pop();
                            }
                        }
                    }
                }

                totalEdgeLength += edgeLengthThisPlacement;
                budTip = bud && bud.depth < branchDepthCap && nodesAdded + 1 < targetNodeAdds
                    && (development?.roll(10) ?? Math.random()) < branchPlan.continuation ? newPoint : null;
                nodesAdded++;
                placed = true;
                break;
            }

            if (!placed) {
                // Continue attempting remaining nodes; partial growth is allowed if at least one node lands.
                continue;
            }
        }
        return { nodesAdded, totalEdgeLength, tipAxes };
    }

    _registerGrowth(startPointCount) {
        if (config.EVOLUTION_RULES >= 17) this.spatialGrid?.growthSpace?.reserve(this, startPointCount);
        this.growthNodesAdded += this.massPoints.length - startPointCount;

        // A successful addition can occupy a former blueprint index,
        // including when this growth event creates the first controller.
        if (config.EVOLUTION_RULES >= 4) {
            for (let i = startPointCount; i < this.massPoints.length; i++) ensurePolicyOrigin(this, i, true);
        }
        this._enforcePhotosyntheticPhenotypeConstraints();
        this.calculateCurrentMaxEnergy();
        this.effectiveReproductionCooldown = reproductionWait(this.reproductionCooldownGene, this.massPoints, config.EVOLUTION_RULES);
        this._recountNodeTypeCaches();
        this.initializeBrain();
        this._updateBlueprintRadiusFromCurrentPhenotype();
    }

    createShape(startX, startY, parentBody = null) {
        this.massPoints = []; // Clear actual points
        this.springs = [];  // Clear actual springs
        this.blueprintPoints = []; // Clear any previous blueprint
        this.blueprintSprings = [];// Clear any previous blueprint

        const baseRadius = 1 + Math.random() * 1; 
        const availableFunctionalNodeTypes = growthNodeTypes(config);
        const dyeColorChoices = [config.DYE_COLORS.RED, config.DYE_COLORS.GREEN, config.DYE_COLORS.BLUE];

        const edgeStiffnessMin = Number.isFinite(Number(config.NEW_EDGE_STIFFNESS_MIN)) ? Number(config.NEW_EDGE_STIFFNESS_MIN) : 500;
        const edgeStiffnessMax = Number.isFinite(Number(config.NEW_EDGE_STIFFNESS_MAX))
            ? Math.max(edgeStiffnessMin, Number(config.NEW_EDGE_STIFFNESS_MAX))
            : 3000;
        const edgeDampingMin = Number.isFinite(Number(config.NEW_EDGE_DAMPING_MIN)) ? Number(config.NEW_EDGE_DAMPING_MIN) : 5;
        const edgeDampingMax = Number.isFinite(Number(config.NEW_EDGE_DAMPING_MAX))
            ? Math.max(edgeDampingMin, Number(config.NEW_EDGE_DAMPING_MAX))
            : 25;
        const edgeRestLengthVariation = Math.max(0, Number(config.NEW_SPRING_REST_LENGTH_VARIATION) || 0);
        const edgeRestLengthBias = Number.isFinite(Number(config.NEW_SPRING_REST_LENGTH_BIAS))
            ? Math.max(0.2, Number(config.NEW_SPRING_REST_LENGTH_BIAS))
            : 1;
        const edgeRestLengthMax = Number.isFinite(Number(config.NEW_SPRING_REST_LENGTH_MAX))
            ? Math.max(1, Number(config.NEW_SPRING_REST_LENGTH_MAX))
            : Infinity;

        const drawRandomEdgeStiffness = (scale = 1) => {
            const s = Math.max(0.1, Number(scale) || 1);
            return (edgeStiffnessMin + Math.random() * (edgeStiffnessMax - edgeStiffnessMin)) * s;
        };
        const drawRandomEdgeDamping = () => edgeDampingMin + Math.random() * (edgeDampingMax - edgeDampingMin);
        const resolveEdgeRestLength = (geometricDistance, jitterScale = 1) => {
            const dist = Number(geometricDistance);
            if (!Number.isFinite(dist) || dist <= 0) return 1;
            const jitter = 1 + (Math.random() - 0.5) * 2 * edgeRestLengthVariation * Math.max(0, Number(jitterScale) || 0);
            const biased = dist * edgeRestLengthBias * jitter;
            return Math.max(1, Math.min(edgeRestLengthMax, biased));
        };

        if (parentBody) {
            // --- Reproduction: Inherit and Mutate Blueprint ---

            const copyParentBlueprint = () => {
                this.blueprintPoints = JSON.parse(JSON.stringify(parentBody.blueprintPoints));
                this.blueprintSprings = JSON.parse(JSON.stringify(parentBody.blueprintSprings));
            };
            copyParentBlueprint();

            const branching = config.EVOLUTION_RULES >= 12;
            if (config.VARY_ANATOMY) {
                if (config.EVOLUTION_RULES >= ORGAN_PATTERN_RULES)
                    varyPattern(this.blueprintPoints, config.GLOBAL_MUTATION_RATE_MODIFIER, Math.random,
                        config.EVOLUTION_RULES, this.blueprintSprings);
                varyAnatomy(this, config.GLOBAL_MUTATION_RATE_MODIFIER, branching);
            }
            if (!branching) this._bumpMutationStat('mutationTriangleSiloApplied');
            const extrusionChance = Math.max(
                0,
                Math.min(
                    1,
                    (Number(this.pointAddChance) || 0)
                    * (Number(config.GLOBAL_MUTATION_RATE_MODIFIER ?? 1))
                    * (Number(config.TRIANGLE_EXTRUSION_MUTATION_CHANCE_MULTIPLIER) || 1)
                )
            );
            const additionDraw = Math.random();
            // A splice or a new row uses an existing addition opportunity.
            // Do not also divide the newborn mesh in the same birth.
            const segmentChanged = config.EVOLUTION_RULES >= SEGMENT_RULES && config.VARY_ANATOMY &&
                additionDraw < extrusionChance && varySegments(this, config, Math.random, additionDraw);
            if (additionDraw < extrusionChance && !segmentChanged) {
                const plan = this.growthGenome?.growthPlan;
                const choice = branching ? Math.random() : 1;
                const branchChance = branching ? (1 + plan.appendageBias) / 2 : 0;
                // Share the existing branch draw. Only a selected duplication
                // consumes additional randomness. Keep old worlds on their stream.
                if (config.EVOLUTION_RULES >= DUPLICATION_RULES && config.VARY_ANATOMY &&
                    choice < branchChance / 2 && plan.branchDepthCap >= 2 &&
                    !this.blueprintPoints.some(p => p.frameSite !== undefined || p.segmentSite !== undefined || p.fork)) {
                    const added = duplicateArm(this, config, Math.random);
                    this._bumpMutationStat(added ? 'armDuplicated' : 'armDuplicationBlocked');
                } else if (choice < branchChance) {
                    const added = duplicateBranch(this, config, Math.random);
                    this._bumpMutationStat(added ? 'branchExtended' : 'branchBlocked');
                } else {
                    this._attemptTriangleBoundaryExtrusionMutation();
                }
            } else if (!segmentChanged && config.EVOLUTION_RULES >= BUD_RULES && config.VARY_ANATOMY) {
                if (!varyFrameBuds(this, config, extrusionChance, additionDraw) && config.EVOLUTION_RULES >= SHAFT_FORK_RULES)
                    varyShaftFork(this, config, extrusionChance, additionDraw, Math.random);
            }

            if (config.EVOLUTION_RULES >= 31 && config.VARY_ANATOMY && !segmentChanged &&
                !this.planChange?.duplication && !this.planChange?.buds &&
                !this.planChange?.ray && !this.planChange?.shaftFork)
                varyJoints(this, config, Math.random);
            if (config.EVOLUTION_RULES >= 2) varyOrganGenes(this, config);
            if (config.CONTRACTILE_SPRINGS) varyMuscles(this.blueprintSprings, config);
            // Structural changes can shift the centroid. Keep the placement
            // radius centered on the actual child. Loci survive translation.
            if (branching && (this.blueprintPoints.length !== parentBody.blueprintPoints.length ||
                this.blueprintPoints.some(p => p.policyLocus == null))) {
                let x = 0, y = 0;
                for (const p of this.blueprintPoints) { x += p.relX; y += p.relY; }
                for (const p of this.blueprintPoints) {
                    p.relX -= x / this.blueprintPoints.length;
                    p.relY -= y / this.blueprintPoints.length;
                }
            }

            // Finalize and validate mutated blueprint before instantiation.
            this._sanitizeBlueprintDataInPlace();
            const viability = this._evaluateBlueprintViability();
            if (!viability.ok) {
                if (viability.reasons.structure) this._bumpMutationStat('offspringViabilityRejectedStructure');
                if (viability.reasons.diversity) this._bumpMutationStat('offspringViabilityRejectedDiversity');
                if (viability.reasons.harvest) this._bumpMutationStat('offspringViabilityRejectedHarvest');
                if (viability.reasons.actuator) this._bumpMutationStat('offspringViabilityRejectedActuator');

                // Construction is synchronous. Only the child's private copy
                // was edited, so the parent still has the original template.
                copyParentBlueprint();
                this._sanitizeBlueprintDataInPlace();
                if (config.EVOLUTION_RULES >= 31) this.planChange = null;
                this._bumpMutationStat('offspringViabilityFallbackToParent');
            }

            // Reshape the inherited mesh itself. Both seed and direct offspring
            // use the same validated rest frame before constructing the body.
            if (config.EVOLUTION_RULES >= 28 && config.VARY_ANATOMY) varyGeometry(this, config, Math.random);

            if (config.EVOLUTION_RULES >= 42 && config.VARY_ANATOMY) varyBrace(this, config, Math.random);

            if (config.EVOLUTION_RULES >= LINK_RULES && config.VARY_ANATOMY) varyLinks(this, config, Math.random);

            // Both seeds and direct births can lose their inherited pattern
            // through a mutation, including a broken spinal link. Keep the
            // parent's template in that case, without rerolling the child.
            if (config.PLAN_KINDS?.length < PLAN_KINDS.length && !config.PLAN_KINDS.includes(classifyPlan(this))) {
                copyParentBlueprint();
                this._sanitizeBlueprintDataInPlace();
                this.planChange = null;
            }

            // Step 5: Instantiate Phenotype from the finalized blueprint
            this._instantiatePhenotypeFromBlueprint(startX, startY, config.VARY_ANATOMY);

        } else { 
            // --- Initial Generation: Create Blueprint from Geometric Primitives ---
            let initialTempMassPoints = []; // Temporary MassPoint objects to get initial geometry
            let initialTempSprings = [];  // Temporary Spring objects

            // Create initial geometric shape using stable triangle-mesh primitives when enabled.
            const pointDistanceMin = Number.isFinite(Number(config.INITIAL_BODY_POINT_DISTANCE_MIN))
                ? Number(config.INITIAL_BODY_POINT_DISTANCE_MIN)
                : 5;
            const pointDistanceMax = Number.isFinite(Number(config.INITIAL_BODY_POINT_DISTANCE_MAX))
                ? Math.max(pointDistanceMin, Number(config.INITIAL_BODY_POINT_DISTANCE_MAX))
                : 8;
            const basePointDist = pointDistanceMin + Math.random() * (pointDistanceMax - pointDistanceMin);
            const useTriangulatedPrimitives = config.INITIAL_TRIANGULATED_PRIMITIVES_ENABLED !== false;
            let initialPrimitiveUsesUniformEdges = false;

            const selectWeightedTemplate = (templates) => {
                let total = 0;
                for (const t of templates) total += Math.max(0, Number(t.weight) || 0);
                if (!(total > 0)) return templates[0];
                let r = Math.random() * total;
                for (const t of templates) {
                    r -= Math.max(0, Number(t.weight) || 0);
                    if (r <= 0) return t;
                }
                return templates[templates.length - 1];
            };

            const buildTriangulatedPrimitive = () => {
                const SQRT3_OVER_2 = Math.sqrt(3) / 2;
                const templates = [
                    {
                        name: 'triangle',
                        weight: Number.isFinite(Number(config.INITIAL_TRI_TEMPLATE_WEIGHT_TRIANGLE))
                            ? Number(config.INITIAL_TRI_TEMPLATE_WEIGHT_TRIANGLE)
                            : 1,
                        points: [
                            { x: 0, y: 0 },
                            { x: 1, y: 0 },
                            { x: 0.5, y: SQRT3_OVER_2 }
                        ],
                        triangles: [[0, 1, 2]]
                    },
                    {
                        name: 'diamond',
                        weight: Number.isFinite(Number(config.INITIAL_TRI_TEMPLATE_WEIGHT_DIAMOND))
                            ? Number(config.INITIAL_TRI_TEMPLATE_WEIGHT_DIAMOND)
                            : 1,
                        points: [
                            { x: 0, y: 0 },
                            { x: 1, y: 0 },
                            { x: 0.5, y: SQRT3_OVER_2 },
                            { x: 1.5, y: SQRT3_OVER_2 }
                        ],
                        triangles: [[0, 1, 2], [1, 3, 2]]
                    },
                    {
                        name: 'hexagon',
                        weight: Number.isFinite(Number(config.INITIAL_TRI_TEMPLATE_WEIGHT_HEXAGON))
                            ? Number(config.INITIAL_TRI_TEMPLATE_WEIGHT_HEXAGON)
                            : 1,
                        points: [
                            { x: 0, y: 0 },
                            { x: 1, y: 0 },
                            { x: 0.5, y: SQRT3_OVER_2 },
                            { x: -0.5, y: SQRT3_OVER_2 },
                            { x: -1, y: 0 },
                            { x: -0.5, y: -SQRT3_OVER_2 },
                            { x: 0.5, y: -SQRT3_OVER_2 }
                        ],
                        triangles: [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 6], [0, 6, 1]]
                    }
                ];

                const selected = selectWeightedTemplate(templates);

                // Add edge-sharing triangle extrusions on startup for broader initial morphology diversity.
                {
                    const pts = selected.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }));
                    const tris = selected.triangles.map((t) => t.slice(0, 3));
                    const maxExtra = selected?.name === 'triangle' ? 4 : 2;
                    const extra = Math.floor(Math.random() * (maxExtra + 1));
                    for (let n = 0; n < extra; n++) {
                        const edgeUse = new Map();
                        for (const tri of tris) {
                            const edges = [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]];
                            for (const [a0, b0] of edges) {
                                const a = Math.min(a0, b0), b = Math.max(a0, b0);
                                const k = `${a}:${b}`;
                                edgeUse.set(k, (edgeUse.get(k) || 0) + 1);
                            }
                        }
                        const boundary = [];
                        for (const [k, c] of edgeUse.entries()) {
                            if (c === 1) {
                                const [a, b] = k.split(':').map((v) => Number(v));
                                boundary.push([a, b]);
                            }
                        }
                        if (boundary.length === 0) break;
                        const [a, b] = boundary[Math.floor(Math.random() * boundary.length)];
                        const pa = pts[a], pb = pts[b];
                        if (!pa || !pb) break;
                        const mx = (pa.x + pb.x) * 0.5;
                        const my = (pa.y + pb.y) * 0.5;
                        const dx = pb.x - pa.x;
                        const dy = pb.y - pa.y;
                        const len = Math.hypot(dx, dy) || 1;
                        const nx = -dy / len;
                        const ny = dx / len;
                        const h = (Math.sqrt(3) / 2) * len;
                        const candidates = [
                            { x: mx + nx * h, y: my + ny * h },
                            { x: mx - nx * h, y: my - ny * h }
                        ];
                        let pick = candidates[Math.random() < 0.5 ? 0 : 1];
                        if (Math.random() < 0.65) {
                            let best = -Infinity;
                            for (const c of candidates) {
                                const score = Math.hypot(c.x, c.y) + (Math.random() * 0.01);
                                if (score > best) {
                                    best = score;
                                    pick = c;
                                }
                            }
                        }
                        const ci = pts.length;
                        pts.push(pick);
                        tris.push([a, b, ci]);
                    }
                    selected.points = pts;
                    selected.triangles = tris;
                }

                const rigidChance = Math.max(0, Math.min(1, Number(config.INITIAL_TRI_MESH_EDGE_RIGID_CHANCE) || 0));
                const sharedEdgeStiffness = drawRandomEdgeStiffness(1.1);
                const sharedEdgeDamping = drawRandomEdgeDamping();

                for (const p of selected.points) {
                    initialTempMassPoints.push(new MassPoint(
                        p.x * basePointDist,
                        p.y * basePointDist,
                        0.3 + Math.random() * 0.4,
                        baseRadius
                    ));
                }

                const edgeSet = new Set();
                const addEdge = (a, b) => {
                    const i = Math.min(a, b);
                    const j = Math.max(a, b);
                    edgeSet.add(`${i}:${j}`);
                };

                for (const tri of selected.triangles) {
                    if (!Array.isArray(tri) || tri.length !== 3) continue;
                    addEdge(tri[0], tri[1]);
                    addEdge(tri[1], tri[2]);
                    addEdge(tri[2], tri[0]);
                }

                for (const key of edgeSet) {
                    const [aRaw, bRaw] = key.split(':');
                    const a = Number(aRaw);
                    const b = Number(bRaw);
                    const p1 = initialTempMassPoints[a];
                    const p2 = initialTempMassPoints[b];
                    if (!p1 || !p2 || p1 === p2) continue;

                    initialTempSprings.push(new Spring(
                        p1,
                        p2,
                        sharedEdgeStiffness,
                        sharedEdgeDamping,
                        basePointDist,
                        Math.random() < rigidChance
                    ));
                }

                this.shapeType = 3;
                initialPrimitiveUsesUniformEdges = true;
            };

            if (useTriangulatedPrimitives) {
                buildTriangulatedPrimitive();
            } else if (this.shapeType === 0) { // Grid
                const numPointsX = 3; const numPointsY = 3; let gridPoints = [];
                for (let i = 0; i < numPointsY; i++) { gridPoints[i] = []; for (let j = 0; j < numPointsX; j++) {
                    // Position points relative to an arbitrary origin (0,0) for now, will adjust with centroid
                    const point = new MassPoint(j * basePointDist, i * basePointDist, 0.3 + Math.random() * 0.4, baseRadius);
                    initialTempMassPoints.push(point); gridPoints[i][j] = point;
                }}
                for (let i=0; i<numPointsY; i++) for (let j=0; j<numPointsX-1; j++) initialTempSprings.push(new Spring(gridPoints[i][j], gridPoints[i][j+1], drawRandomEdgeStiffness(), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
                for (let j=0; j<numPointsX; j++) for (let i=0; i<numPointsY-1; i++) initialTempSprings.push(new Spring(gridPoints[i][j], gridPoints[i+1][j], drawRandomEdgeStiffness(), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
                for (let i=0; i<numPointsY-1; i++) for (let j=0; j<numPointsX-1; j++) {
                    initialTempSprings.push(new Spring(gridPoints[i][j], gridPoints[i+1][j+1], drawRandomEdgeStiffness(0.85), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
                    initialTempSprings.push(new Spring(gridPoints[i+1][j], gridPoints[i][j+1], drawRandomEdgeStiffness(0.85), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
                }
            } else if (this.shapeType === 1) { // Line
                const numLinePoints = Math.floor(3 + Math.random() * 3); const isHorizontal = Math.random() < 0.5; let linePoints = [];
                for (let i=0; i<numLinePoints; i++) {
                    const x = (isHorizontal ? i * basePointDist : 0);
                    const y = (isHorizontal ? 0 : i * basePointDist);
                    const point = new MassPoint(x,y, 0.3+Math.random()*0.4, baseRadius);
                    initialTempMassPoints.push(point); linePoints.push(point);
                }
                for (let i=0; i<numLinePoints-1; i++) initialTempSprings.push(new Spring(linePoints[i], linePoints[i+1], drawRandomEdgeStiffness(), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
                if (numLinePoints > 2) initialTempSprings.push(new Spring(linePoints[0], linePoints[numLinePoints-1], drawRandomEdgeStiffness(0.75), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
            } else { // Star
                const numOuterPoints = Math.floor(4 + Math.random()*3);
                const centralPoint = new MassPoint(0, 0, (0.3+Math.random()*0.4)*1.5, baseRadius*1.2); // Center at (0,0) for now
                initialTempMassPoints.push(centralPoint);
                const circleRadius = basePointDist * 1.5;
                for (let i=0; i<numOuterPoints; i++) {
                    const angle = (i / numOuterPoints) * Math.PI * 2;
                    const x = Math.cos(angle)*circleRadius;
                    const y = Math.sin(angle)*circleRadius;
                    const point = new MassPoint(x,y, 0.3+Math.random()*0.4, baseRadius);
                    initialTempMassPoints.push(point);
                    initialTempSprings.push(new Spring(centralPoint, point, drawRandomEdgeStiffness(), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
                    if (i>0) initialTempSprings.push(new Spring(initialTempMassPoints[initialTempMassPoints.length-2], point, drawRandomEdgeStiffness(0.9), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
                }
                if (numOuterPoints > 1) initialTempSprings.push(new Spring(initialTempMassPoints[1], initialTempMassPoints[initialTempMassPoints.length-1], drawRandomEdgeStiffness(0.9), drawRandomEdgeDamping(), null, Math.random() < config.CHANCE_FOR_RIGID_SPRING));
            }

            // Calculate centroid of these initial temporary points (which were created around a local 0,0)
            let centroidX = 0, centroidY = 0;
            if (initialTempMassPoints.length > 0) {
                initialTempMassPoints.forEach(p => { centroidX += p.pos.x; centroidY += p.pos.y; });
                centroidX /= initialTempMassPoints.length;
                centroidY /= initialTempMassPoints.length;
            } 

            // Populate blueprintPoints from initialTempMassPoints, making coordinates relative to their own centroid
            initialTempMassPoints.forEach(p_temp => {
                let chosenNodeType;
                if (config.SPAWN_NEURONS !== false && Math.random() < config.NEURON_CHANCE) {
                    chosenNodeType = NodeType.NEURON;
                } else {
                    const otherNodeTypes = availableFunctionalNodeTypes.filter(t => t !== NodeType.NEURON);
                    chosenNodeType = otherNodeTypes[Math.floor(Math.random() * otherNodeTypes.length)];
                }

                const availableMovementTypes = [MovementType.FIXED, MovementType.FLOATING, MovementType.NEUTRAL];
                let chosenMovementType = availableMovementTypes[Math.floor(Math.random() * availableMovementTypes.length)];
                if (chosenNodeType === NodeType.SWIMMER || chosenNodeType === NodeType.FOOT) {
                    chosenMovementType = MovementType.NEUTRAL;
                }
                const canBeGrabberInitial = Math.random() < config.GRABBER_GENE_MUTATION_CHANCE;
                const neuronDataBp = chosenNodeType === NodeType.NEURON ? {
                    hiddenLayerSize: config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + Math.floor(Math.random() * (config.DEFAULT_HIDDEN_LAYER_SIZE_MIN - config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + 1))
                } : null;

                this.blueprintPoints.push({
                    relX: p_temp.pos.x - centroidX, // Store relative to calculated centroid of the initial shape
                    relY: p_temp.pos.y - centroidY,
                    radius: p_temp.radius,
                    mass: p_temp.mass,
                    nodeType: chosenNodeType,
                    movementType: chosenMovementType,
                    dyeColor: dyeColorChoices[Math.floor(Math.random() * dyeColorChoices.length)],
                    canBeGrabber: canBeGrabberInitial,
                    neuronDataBlueprint: neuronDataBp,
                    activationIntervalGene: this._randomActivationIntervalGene(),
                    predatorRadiusGene: this._randomPredatorRadiusGene(),
                    eyeTargetType: chosenNodeType === NodeType.EYE ? (Math.random() < 0.5 ? EyeTargetType.PARTICLE : EyeTargetType.FOREIGN_BODY_POINT) : undefined,
                    maxEffectiveJetVelocity: this.jetMaxVelocityGene * (0.8 + Math.random() * 0.4)
                });
            });

            // Populate blueprintSprings from initialTempSprings
            initialTempSprings.forEach(s_temp => {
                const p1Index = initialTempMassPoints.indexOf(s_temp.p1);
                const p2Index = initialTempMassPoints.indexOf(s_temp.p2);
                if (p1Index !== -1 && p2Index !== -1) {
                    this.blueprintSprings.push({
                        p1Index: p1Index,
                        p2Index: p2Index,
                        restLength: initialPrimitiveUsesUniformEdges
                            ? Math.max(1, Number(s_temp.restLength) || basePointDist)
                            : resolveEdgeRestLength(s_temp.restLength, 0.5),
                        isRigid: s_temp.isRigid,
                        stiffness: s_temp.stiffness,
                        damping: s_temp.dampingFactor,
                        activationIntervalGene: this._randomActivationIntervalGene()
                    });
                }
            });

            // Instantiate actual phenotype using the new blueprint.
            // The `startX, startY` provided to createShape becomes the target world position for the *centroid* of this new creature.
            this._instantiatePhenotypeFromBlueprint(startX, startY); 
        }

        // Common post-creation neuron linking (for both initial and reproduced)
        this.massPoints.forEach((p, idx) => {
            if (p.nodeType === NodeType.NEURON && p.neuronData) {
                if (this.massPoints.length > 1) {
                    let newSensorIndex;
                    do { newSensorIndex = Math.floor(Math.random() * this.massPoints.length); } while (newSensorIndex === idx);
                    p.neuronData.sensorPointIndex = newSensorIndex;
                    } else {
                    p.neuronData.sensorPointIndex = -1;
                }
                const effectorCandidates = this.massPoints.map((ep, epIdx) => ep.nodeType === NodeType.EMITTER ? epIdx : -1).filter(epIdx => epIdx !== -1 && epIdx !== idx);
                if (effectorCandidates.length > 0) {
                     p.neuronData.effectorPointIndex = effectorCandidates[Math.floor(Math.random() * effectorCandidates.length)];
                } else {
                    p.neuronData.effectorPointIndex = -1;
                }
            }
        });
        this._enforcePhotosyntheticBlueprintConstraints();
        this._calculateBlueprintRadius(); // Calculate after all blueprint points are finalized
    }

    _calculateBlueprintRadius() {
        if (!this.blueprintPoints || this.blueprintPoints.length === 0) {
            this.blueprintRadius = 5; // Default small radius if no blueprint points
            return;
        }
        let maxDistSq = 0;
        this.blueprintPoints.forEach(bp => {
            // relX, relY are distances from the blueprint's own centroid (0,0)
            const distToPointCenterSq = bp.relX * bp.relX + bp.relY * bp.relY;
            // Add the point's own radius to get distance to its edge
            const effectiveDistToEdge = Math.sqrt(distToPointCenterSq) + (bp.radius || 0);
            if (effectiveDistToEdge * effectiveDistToEdge > maxDistSq) {
                maxDistSq = effectiveDistToEdge * effectiveDistToEdge;
            }
        });
        this.blueprintRadius = Math.sqrt(maxDistSq) * (config.BODY_LENGTH_SCALE ?? 1);
        if (isNaN(this.blueprintRadius) || this.blueprintRadius === 0) {
            // Fallback if calculation results in NaN or 0 (e.g. single point at origin with 0 radius)
            this.blueprintRadius = 5; 
        }
    }

    _instantiatePhenotypeFromBlueprint(spawnX, spawnY, mutateBends = false) {
        if (config.EVOLUTION_RULES >= LINK_RULES && this.blueprintSprings.some(s =>
            s.girth === undefined || (config.EVOLUTION_RULES >= MOUTH_LINK_RULES && s.mouth === undefined)))
            seedLinks(this, config);
        if (config.EVOLUTION_RULES >= WEAPON_RULES) seedWeapons(this, config.EXPLORATION_SEED);
        if (config.EVOLUTION_RULES >= FANG_BIAS_RULES) {
            for (const site of this.blueprintPoints) site.fangBias ??= 0;
        }
        if (config.EVOLUTION_RULES >= MOTOR_GAIN_RULES) {
            for (const site of this.blueprintPoints) copyMotorGains(site, site);
        }
        if (config.EVOLUTION_RULES >= KIN_RULES) {
            for (const site of this.blueprintPoints) site.spareKin ??= false;
        }
        if (config.EVOLUTION_RULES >= JAW_RULES) {
            for (const site of this.blueprintPoints) if (site.fangReach === undefined) copyJawGenes(site);
        }
        if (config.EVOLUTION_RULES >= CLASP_RULES) seedClaspGenes(this, config.EXPLORATION_SEED);
        if (config.EVOLUTION_RULES >= RESPONSE_RULES) seedResponse(this, config.EXPLORATION_SEED);
        if (config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES) {
            for (const site of this.blueprintPoints) site.renewalBias ??= 0;
        }
        if (config.EVOLUTION_RULES >= TOUCH_RULES) {
            for (const site of this.blueprintPoints) site.touchBias ??= 0;
        }
        if (config.EVOLUTION_RULES >= LOCAL_COAT_RULES) {
            seedCoatTargets(this, config.EXPLORATION_SEED, config.EVOLUTION_RULES);
        }
        if (config.EVOLUTION_RULES >= AFFINITY_RULES) {
            if (config.DYES_ENABLED === false) {
                for (const p of this.blueprintPoints) p.dyeAffinity = 0;
            } else seedAffinities(this, config.EXPLORATION_SEED);
        }
        if (config.EVOLUTION_RULES >= 11) setOrganLoci(this);
        this.massPoints = [];
        this.springs = [];

        // Genes stay in developmental units across generations. Only the
        // expressed mesh and its placement bounds are in world units.
        const lengthScale = config.BODY_LENGTH_SCALE ?? 1;
        // 1. Instantiate MassPoints from blueprintPoints
        for (const bp of this.blueprintPoints) {
            // Calculate absolute world position
            const worldX = spawnX + bp.relX * lengthScale;
            const worldY = spawnY + bp.relY * lengthScale;

            const newPoint = new MassPoint(worldX, worldY, bp.mass, bp.radius * lengthScale);
            newPoint.nodeType = bp.nodeType;
            newPoint.movementType = bp.movementType;
            newPoint.dyeColor = [...bp.dyeColor]; // Ensure deep copy for array
            newPoint.canBeGrabber = bp.canBeGrabber;
            newPoint.activationIntervalGene = this._sanitizeActivationIntervalGene(
                bp.activationIntervalGene ?? this._randomActivationIntervalGene()
            );
            newPoint.predatorRadiusGene = this._sanitizePredatorRadiusGene(
                bp.predatorRadiusGene ?? this._randomPredatorRadiusGene()
            );
            if (config.EVOLUTION_RULES >= WEAPON_RULES) setWeaponGenes(newPoint, bp);
            if (config.EVOLUTION_RULES >= CLASP_RULES) setClaspGenes(newPoint, bp);
            if (config.EVOLUTION_RULES >= RESPONSE_RULES) copyResponse(newPoint, bp);
            if (config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES) newPoint.renewalBias = bp.renewalBias;
            if (config.EVOLUTION_RULES >= TOUCH_RULES) newPoint.touchBias = bp.touchBias;
            if (config.EVOLUTION_RULES >= LOCAL_COAT_RULES) newPoint.coatTarget = bp.coatTarget;
            if (config.EVOLUTION_RULES >= AFFINITY_RULES) newPoint.dyeAffinity = bp.dyeAffinity;
            if (config.EVOLUTION_RULES >= MOTOR_GAIN_RULES) copyMotorGains(newPoint, bp);
            if (config.EVOLUTION_RULES >= KIN_RULES) newPoint.spareKin = bp.spareKin;
            newPoint.actuationCooldownByChannel = { node: 0, grabber: 0, default_pattern: 0 };
            newPoint.swimmerActuation = { magnitude: 0, angle: 0 };
            newPoint.eyeTargetType = bp.eyeTargetType === undefined ? EyeTargetType.PARTICLE : bp.eyeTargetType;
            newPoint.maxEffectiveJetVelocity = this.jetMaxVelocityGene * (0.8 + Math.random() * 0.4);

            if (bp.neuronDataBlueprint) {
                newPoint.neuronData = {
                    // Copy properties from neuronDataBlueprint
                    // isBrain will be determined later in initializeBrain
                    isBrain: false, // Default, will be set by initializeBrain if this becomes the brain
                    hiddenLayerSize: bp.neuronDataBlueprint.hiddenLayerSize,
                    // sensorPointIndex and effectorPointIndex will be linked later
                    sensorPointIndex: -1, 
                    effectorPointIndex: -1
                };
            } else {
                newPoint.neuronData = null;
            }
            this.massPoints.push(newPoint);
        }

        // 2. Instantiate Springs from blueprintSprings
        for (const bs of this.blueprintSprings) {
            if (bs.p1Index >= 0 && bs.p1Index < this.massPoints.length &&
                bs.p2Index >= 0 && bs.p2Index < this.massPoints.length) {

                const p1 = this.massPoints[bs.p1Index];
                const p2 = this.massPoints[bs.p2Index];

                const springStiffness = bs.stiffness === undefined ? this.stiffness : bs.stiffness;
                const springDamping = bs.damping === undefined ? this.springDamping : bs.damping;

                // Use the creature's overall stiffness and damping
                // The blueprint spring carries restLength and isRigid
                const rest = bs.restLength == null ? bs.restLength : bs.restLength * lengthScale;
                const spring = new Spring(p1, p2, springStiffness, springDamping, rest, bs.isRigid);
                spring.activationIntervalGene = this._sanitizeActivationIntervalGene(
                    bs.activationIntervalGene ?? this._randomActivationIntervalGene()
                );
                spring.actuationCooldownByChannel = { edge: 0 };
                if (config.CONTRACTILE_SPRINGS && capacity(bs.contractility) > 0 && !spring.isRigid) {
                    spring.contractility = capacity(bs.contractility);
                }
                if (config.EVOLUTION_RULES >= LINK_RULES) copyLinkGenes(spring, bs);
                this.springs.push(spring);
            } else {
                console.warn(`Body ${this.id}: Invalid spring blueprint indices ${bs.p1Index}, ${bs.p2Index} for ${this.massPoints.length} points.`);
            }
        }

        this._enforcePhotosyntheticPhenotypeConstraints();

        if (config.EVOLUTION_RULES >= 24) {
            for (let i = 0; i < this.massPoints.length; i++) ensurePolicyOrigin(this, i, false);
        }

        if (config.EVOLUTION_RULES >= 41) {
            const chance = mutateBends ? config.MUTATION_CHANCE_BOOL * config.GLOBAL_MUTATION_RATE_MODIFIER : 0;
            if (config.EVOLUTION_RULES >= FLEXION_RULES) developFlexors(this, config, mutateBends);
            bindBends(this, chance, Math.random, lengthScale);
        }

        // Recalculate things that depend on the final massPoints
        this.calculateCurrentMaxEnergy(); 

        // Refresh cached counters/eye designation used by brain sizing and UI.
        this._recountNodeTypeCaches();

        // Note: initializeBrain() can still be finalized by constructor flow after createShape().
    }

    // --- Main Update Method ---
    updateSelf(dt, fluidFieldRef, scatter, cells, eyesReady = false) {
        const dyeState = this._prepareMotion(dt, fluidFieldRef, cells, eyesReady);
        if (!this.isUnstable) this._finishMotion(dt, fluidFieldRef, scatter, cells, dyeState);
    }

    _prepareMotion(dt, fluidFieldRef, cells, eyesReady = false) {
        if (this.isUnstable) return;
        this._prepareCommands(dt, fluidFieldRef, cells, eyesReady);
        return this._updateEnergyBudget(dt, fluidFieldRef, this.nutrientField, this.lightField, cells);
    }

    // Controllers and their random draws run once, even if an owner is
    // late and we have to pay for the resulting commands on this thread.
    _prepareCommands(dt, fluidFieldRef, cells, eyesReady) {

        this._enforcePhotosyntheticPhenotypeConstraints();
        let plan;
        if (eyesReady && this.motionGene) {
            plan = motorSchedules.get(this);
            if (!plan) {
                plan = { due: [], count: 0, fresh: false, turning: false, neurons: 0, impaired: false, min: 0, max: 0 };
                motorSchedules.set(this, plan);
            }
            plan.count = plan.neurons = 0;
            plan.fresh = plan.turning = plan.impaired = false;
        }
        const brainNode = this._prepareActuationStateForTick(plan);
        this._updateSensoryInputsAndDefaultActivations(
            fluidFieldRef,
            this.nutrientField,
            this.lightField,
            { applyDefaultActivations: !brainNode && !config.SENSORY_CONTROL, dt, brainNode, eyesReady }
        ); // Removed particles argument

        if (this.motionGene) {
            const commands = applyGeneticMotion(this, dt, fluidFieldRef, plan, cells);
            this.spatialGrid?.observeFood?.genetic?.(this);
            if (commands && this.observation?.experience) this.observation.experience.choices++;
        } else if (brainNode) {
            this._processBrain(brainNode, dt, fluidFieldRef, this.nutrientField, this.lightField); // Removed particles argument
        } else if (config.SENSORY_CONTROL) {
            // Loss of neural tissue removes active propulsion. A mechanical
            // latch keeps its state even without a controller to reopen it.
            for (const point of this.massPoints) {
                point.currentExertionLevel = 0;
                if (!(config.EVOLUTION_RULES >= LATCH_RULES)) point.isGrabbing = false;
                if (point.swimmerActuation) point.swimmerActuation.magnitude = 0;
                if (point.jetData) point.jetData.currentMagnitude = 0;
            }
        } else {
            this._applyFallbackBehaviors(dt, fluidFieldRef);
        }
    }

    _finishMotion(dt, fluidFieldRef, scatter, cells, dyeState, shellPaid = false) {
        if (this.isUnstable) return; // Death from energy budget check
        this._performPhysicalUpdates(dt, fluidFieldRef, dyeState, cells, shellPaid);
        if (this.isUnstable) return; // Instability from physical updates
        if (config.CONTRACTILE_SPRINGS && this.muscles && !cells?.committedGeometry?.musclePaid) {
            debitMuscleWork(this);
            if (this.isUnstable) return;
        }

        const checked = cells?.checked === this;
        this._finalizeUpdateAndCheckStability(dt, scatter, checked, checked && cells.committedGeometry);
        if (this.isUnstable) return;

        // A repair uses the same construction slot as normal growth. Blocked
        // repairs leave the ordinary developmental program free to proceed.
        if (this.regeneration && tryRegeneration(this, config, fluidFieldRef?.reefs)) return;
        this._attemptGrowthStep(dt, fluidFieldRef);
    }

    // --- Refactored Helper Methods (Shells) ---
    _updateSensoryInputsAndDefaultActivations(fluidFieldRef, nutrientField, lightField, { applyDefaultActivations = true, dt, brainNode, eyesReady } = {}) {
        if (applyDefaultActivations) {
            this._applyDefaultActivationPatterns();
        }
        if (!eyesReady) this._updateEyeNodes(fluidFieldRef, lightField, dt, !!(brainNode || this.motionGene));
        if (!this.motionGene) this._updateJetAndSwimmerFluidSensor(fluidFieldRef);
    }

    setNutrientField(field) {
        this.nutrientField = field;
    }

    setLightField(field) {
        this.lightField = field;
    }

    setParticles(particles) {
        this.particles = particles;
    }

    setSpatialGrid(grid) {
        this.spatialGrid = grid;
    }

    _getNodeSenescenceScale(point) {
        const s = Number(point?.senescenceScale);
        if (!Number.isFinite(s)) return 1;
        return Math.max(0.05, Math.min(1, s));
    }

    _applyDefaultActivationPatterns() {
        this.massPoints.forEach(point => {
            // Reflex effectors have their own cooldown channel and hold the
            // previous command between scheduled activations.
            if (config.FORAGING_REFLEX_ENABLED && (point.nodeType === NodeType.EATER ||
                point.nodeType === NodeType.PREDATOR || point.nodeType === NodeType.SWIMMER)) return;
            // If the point is an EATER or PREDATOR, default-pattern fallback keeps exertion at zero.
            if (point.nodeType === NodeType.EATER || point.nodeType === NodeType.PREDATOR) {
                point.currentExertionLevel = 0;
                return;
            }

            // Throttle default-pattern actuation updates with heritable interval genes.
            if (!this._shouldEvaluatePointActuation(point, 'default_pattern')) {
                return;
            }

            let baseActivation = 0;
            const timeFactor = (this.ticksSinceBirth + this.defaultActivationPhaseOffset) / Math.max(1, this.defaultActivationPeriod);

            switch (this.defaultActivationPattern) {
                case config.ActivationPatternType.FLAT:
                    baseActivation = this.defaultActivationLevel;
                    break;
                case config.ActivationPatternType.SINE:
                    baseActivation = this.defaultActivationLevel * (Math.sin(2 * Math.PI * timeFactor) * 0.5 + 0.5); // Ranges 0 to level
                    break;
                case config.ActivationPatternType.PULSE:
                    // Simple pulse: on for 10% of period, uses defaultActivationLevel as max
                    baseActivation = (timeFactor % 1.0 < 0.1) ? this.defaultActivationLevel : 0;
                    break;
            }
            point.currentExertionLevel = Math.max(0, Math.min(1, baseActivation * this._getNodeSenescenceScale(point))); // Clamp to 0-1
        });
    }

    // Retain the last measured bearing in world coordinates. Pigment
    // adapts every tick and a drained eye can immediately lose its signal.
    // New tissue must receive a reading before any signal can be held.
    _retainVision(fluid, light, dt) {
        for (const p of this.massPoints) {
            if (p.nodeType === NodeType.EYE && p.eyeScanX === undefined) return false;
        }
        const gain = receptorGain(this.surfaceGenes.sensitivity);
        for (const p of this.massPoints) {
            if (p.nodeType !== NodeType.EYE) continue;
            adaptEye(p, fluid, light, gain, dt);
            if (!p.seesTarget) continue;
            p.eyeTransmission = Math.min(p.eyeTransmission, p.pigmentReady * localPower(p) * (p.senescenceScale ?? 1));
            if (p.eyeTransmission >= MIN_RESPONSE && config.globalLightMultiplier > 0) continue;
            p.seesTarget = false;
            p.nearestTargetMagnitude = p.nearestTargetDirection = p.eyeTransmission = p.eyeIrradiance = 0;
            p.eyeDyeIndex = p.eyeSeedCoat = -1;
        }
        return true;
    }

    _updateEyeNodes(fluidFieldRef = runtimeState.fluidField, lightField = this.lightField, dt = 1 / 60, observing, batch) {
        const grid = this.spatialGrid, split = grid?.pointCounts;
        const bounds = grid?.contactBounds;
        const radius = config.EYE_DETECTION_RADIUS, optical = config.SENSORY_CONTROL;
        const seeSeeds = optical && config.EVOLUTION_RULES >= SEED_SIGHT_RULES;
        const receptors = optical && config.EVOLUTION_RULES >= RECEPTOR_RULES;
        // Only a real controller sample counts. Optical probes can reuse
        // both search paths without publishing an extra sighting.
        const observer = receptors && observing ? grid?.observeFood : undefined;
        let gain;
        const size = config.GRID_CELL_SIZE, cols = config.GRID_COLS;
        for (let i = 0; i < this.massPoints.length; i++) {
            const point = this.massPoints[i];
            if (point.nodeType !== NodeType.EYE) continue;
            const previous = point.nearestTargetMagnitude;
            point.seesTarget = false;
            point.nearestTargetMagnitude = 0;
            point.nearestTargetDirection = 0;
            if (optical) {
                point.eyeTransmission = 0;
                point.eyeDyeIndex = -1;
                if (seeSeeds) point.eyeSeedCoat = -1;
                if (receptors) {
                    if (gain === undefined) {
                        gain = receptorGain(this.surfaceGenes.sensitivity);
                        if (config.EVOLUTION_RULES >= DIRECTIONAL_RULES)
                            aimEyes(this, this.surfaceGenes.directionality);
                    }
                    exposeEye(point, fluidFieldRef, lightField, gain, dt);
                    // Bleaching is passive. Keep the scan pose and recovery
                    // even when a drained eye cannot transmit a usable ray.
                    if (point.pigmentReady * localPower(point) < MIN_RESPONSE) continue;
                }
                if (config.EVOLUTION_RULES >= 5 && config.globalLightMultiplier <= 0) continue;
            }
            const food = point.eyeTargetType === EyeTargetType.PARTICLE;
            if (!food && point.eyeTargetType !== EyeTargetType.FOREIGN_BODY_POINT) continue;

            const x = point.pos.x, y = point.pos.y;
            if (optical && config.EVOLUTION_RULES >= PERIODIC_RULES &&
                nearJoin(grid, x, y, radius + (food ? 0 : grid.contactExtent || 0), config)) {
                const particle = seamSight(this, point, food, config, fluidFieldRef, lightField, gain, observer);
                if (particle) observer?.sight(this, point, particle);
                continue;
            }
            if (batch?.resolve(this, point, food, fluidFieldRef, lightField, gain, observer, i)) continue;
            const left = Math.max(0, Math.floor((x - radius) / size));
            const right = Math.min(cols - 1, Math.floor((x + radius) / size));
            const top = Math.max(0, Math.floor((y - radius) / size));
            const bottom = Math.min(config.GRID_ROWS - 1, Math.floor((y + radius) / size));
            // Last tick's distance is only a search hint. Expand it by an
            // eighth of a bucket for motion, or start at one bucket for new
            // eyes. A miss or blocked ray retries the full, ordered stencil.
            const reach = previous > 0 ? previous * radius + size / 8 : size;
            // Pad the rectangle beyond the strict distance cutoff, including
            // for rays tangent to a rock or targets on cell boundaries.
            const span = Math.min(radius, reach + 1);
            // Out-of-grid food can alias a neighboring row in the linear
            // index. It cannot lie inside a search wholly within the columns.
            // Moving body points always use the expanded live bounds.
            let limited = radius > size && reach < radius && (food
                ? split && grid.stationaryFoodCellSize === size && x >= span && x + span < cols * size
                : !!bounds);
            // A nearby point can be behind a directional eye. Trace candidates
            // inside the hint first. A winner beats every point outside it,
            // and a miss always retries the full stencil in original order.
            const direct = limited && receptors && config.EVOLUTION_RULES >= DIRECTIONAL_RULES &&
                (point.eyeAxisX || point.eyeAxisY);
            if (direct && !previous) limited = false;
            let trace = !!direct, closestSq, nearest, rocks, seed;
            for (;;) {
                // The contact pass bounds the displacement of every original
                // endpoint, including those pruned during integration. Expand
                // the hint by that drift, retaining the original cell order.
                // A missing bound, aliased column or retry uses the full scan.
                const range = limited && !food ? span + grid.contactExtent : span;
                const local = limited && (food || (config.EVOLUTION_RULES >= 61 &&
                    config.BODY_REPULSION_RADIUS_FACTOR > 0 && grid.contactExtent > 0 && range < radius &&
                    grid.stationaryFoodCellSize === size && x >= range && x + range < cols * size));
                const x0 = local ? Math.max(left, Math.floor((x - range) / size)) : left;
                const x1 = local ? Math.min(right, Math.floor((x + range) / size)) : right;
                const y0 = local ? Math.max(top, Math.floor((y - range) / size)) : top;
                const y1 = local ? Math.min(bottom, Math.floor((y + range) / size)) : bottom;
                closestSq = limited ? reach * reach : radius * radius;
                nearest = null;
                if (direct) {
                    const box = limited ? span : radius;
                    rocks = fluidFieldRef?.reefs?.visible?.(x - box, y - box, x + box, y + box);
                }
                for (let gy = y0; gy <= y1; gy++) {
                    const row = gy * cols;
                    for (let index = row + x0; index <= row + x1; index++) {
                        if (food) {
                            const bucket = grid[index];
                            if (!bucket?.length) continue;
                            for (let k = split ? split[index] : 0; k < bucket.length; k++) {
                                const item = bucket[k];
                                if (!split && item.type !== 'particle') continue;
                                const candidate = item.particleRef;
                                const pos = bounds ? item : candidate.pos;
                                const dx = x - pos.x, dy = y - pos.y;
                                const distSq = dx * dx + dy * dy;
                                if (!(distSq < closestSq) || candidate.life <= 0) continue;
                                if (trace && !sightCandidate(point, candidate, fluidFieldRef, rocks, lightField, gain)) continue;
                                closestSq = distSq;
                                nearest = candidate;
                            }
                        } else {
                            const end = split ? split[index] : grid[index]?.length;
                            if (!end) continue;
                            // The contact pass expands each original bucket after
                            // a body moves, including endpoints pruned from its
                            // mesh. Use those live bounds, never grid coordinates.
                            // Only a strictly closer target can replace the first
                            // match. The optical retry resets closestSq above.
                            if (bounds) {
                                const k = index * 5;
                                const dx = Math.max(0, bounds[k] - x, x - bounds[k + 1]);
                                const dy = Math.max(0, bounds[k + 2] - y, y - bounds[k + 3]);
                                if (dx * dx + dy * dy >= closestSq) continue;
                            }
                            const bucket = grid[index];
                            // A body's points occupy a contiguous run in a split bucket.
                            if (split && bucket[0].bodyRef === this && bucket[end - 1].bodyRef === this) continue;
                            for (let k = 0; k < end; k++) {
                                const item = bucket[k];
                                if (!split && item.type !== 'softbody_point') continue;
                                if (item.bodyRef === this) continue;
                                const candidate = item.pointRef;
                                const pos = bounds ? item : candidate.pos;
                                const dx = x - pos.x, dy = y - pos.y;
                                const distSq = dx * dx + dy * dy;
                                if (!(distSq < closestSq) || item.bodyRef.isUnstable || candidate.detached) continue;
                                if (trace && !sightCandidate(point, candidate, fluidFieldRef, rocks, lightField, gain)) continue;
                                closestSq = distSq;
                                nearest = candidate;
                            }
                        }
                    }
                }
                if (limited && !nearest) {
                    // No visible particle inside this strict cutoff. A seed
                    // inside it beats every remaining loose-food candidate.
                    // Ties on the boundary still need the full ordered scan.
                    if (food && seeSeeds && grid.seedSight?.acceptsEyeHint) {
                        seed = grid.seedSight(point, closestSq, fluidFieldRef, lightField, gain);
                        if (seed) break;
                    }
                    limited = false;
                    continue;
                }
                if (!optical || !nearest || trace) break;
                const box = limited ? span : radius;
                rocks = fluidFieldRef?.reefs?.visible?.(x - box, y - box, x + box, y + box);
                if (sightCandidate(point, nearest, fluidFieldRef, rocks, lightField, gain)) break;
                if (limited) rocks = fluidFieldRef?.reefs?.visible?.(x - radius, y - radius, x + radius, y + radius);
                // The nearest ray was blocked. Search the entire stencil in
                // row and insertion order, including farther visible objects.
                limited = false;
                trace = true;
            }
            // Compete with the nearest visible particle. The second scan
            // can only replace it with a strictly closer, visible seed.
            let pos = nearest?.pos;
            if (food && seeSeeds && grid.seedSight) {
                seed ??= grid.seedSight(point, closestSq, fluidFieldRef, lightField, gain);
                if (seed) {
                    nearest = null;
                    pos = seed;
                    point.eyeSeedCoat = seed.coat;
                    const dx = x - seed.x, dy = y - seed.y;
                    closestSq = dx * dx + dy * dy;
                }
            }
            if (pos) {
                point.seesTarget = true;
                point.nearestTargetMagnitude = Math.sqrt(closestSq) / radius;
                point.nearestTargetDirection = Math.atan2(pos.y - y, pos.x - x);
                if (food && nearest) observer?.sight(this, point, nearest);
                if (!food) observer?.tissue?.(this, point, nearest);
            }
        }
    }

    _processBrain(brainNode, dt, fluidFieldRef, nutrientField, lightField) {
        // Delegate to the Brain class for brain processing
        this.brain.process(dt, fluidFieldRef, nutrientField, lightField);
    }

    _applyFallbackBehaviors(dt, fluidFieldRef) {
        // Optional eye-to-swimmer reflex used by the basin experiments.
        if (config.FORAGING_REFLEX_ENABLED) forage(this);
        // This is called if brainNode is null or has incomplete data.
        // Apply default activation patterns (already done in _updateSensoryInputsAndDefaultActivations)
        // Apply random motor impulses for non-NN controlled movement
        if (this.motorImpulseMagnitudeCap > 0.0001 && (this.ticksSinceBirth % this.motorImpulseInterval === 0)) {
            for (let point of this.massPoints) {
                if (!point.isFixed && point.movementType !== MovementType.FLOATING) { // Swimmers (not floating) can still have motor impulses
                    const randomAngle = Math.random() * Math.PI * 2;
                    const impulseDir = new Vec2(Math.cos(randomAngle), Math.sin(randomAngle));
                    const impulseMag = Math.random() * this.motorImpulseMagnitudeCap * this._getNodeSenescenceScale(point);
                    point.applyForce(impulseDir.mul(impulseMag / dt));
                }
            }
        }
        // Note: Emitter dye emission and Swimmer fluid push in fallback mode are currently handled
        // by the fluid interaction logic in _performPhysicalUpdates, based on point.currentExertionLevel
        // which would have been set by _applyDefaultActivationPatterns.
    }

    _updateEnergyBudget(dt, fluidFieldRef, nutrientField, lightField, cells) {
        // console.log("Body", this.id, "_updateEnergyBudget called. fluidFieldRef type:", fluidFieldRef ? fluidFieldRef.constructor.name : 'undefined');
        let currentFrameEnergyCost = 0;
        let currentFrameEnergyGain = 0;
        let poisonDamageThisFrame = 0; // Initialize here
        this.energyGainedFromPhotosynthesisThisTick = 0; // Reset for the current tick

        const hasFluidField = fluidFieldRef != null;
        const hasNutrientField = this.nutrientField != null;
        const hasLightField = this.lightField != null;
        const groundSamples = fluidFieldRef?.land && cells;
        const rules = config.EVOLUTION_RULES;
        const nutrientScale = config.globalNutrientMultiplier;
        const nutrientFloor = config.MIN_NUTRIENT_VALUE;
        const dyes = config.DYES_ENABLED !== false;
        const redPoison = dyes ? config.RED_DYE_POISON_STRENGTH : 0;

        const dyeState = this._getDyeEcologyStateAtBodyCenter(true);
        let photosynthesisDyeScale = dyes ? undefined : 1;

        const scaleX = hasFluidField ? fluidFieldRef.scaleX : 0;
        const scaleY = hasFluidField ? fluidFieldRef.scaleY : 0;

        const upkeepFraction = Math.max(0, Math.min(1, Number(config.ACTUATION_UPKEEP_COST_FRACTION) || 0));
        const activationMultiplier = Math.max(0, Number(config.ACTUATION_ACTIVATION_COST_MULTIPLIER) || 0);
        const local = config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES;
        if (local) openLocal(this);
        const chemistry = dyes && local && this.chemistry;
        const surface = this.surfaceGenes;
        const edgeProtection = chemistry ? .25 * chemistry.Violet ** 2 : 0;
        let protection = (this.muscles?.length ?? 0) * edgeProtection;
        if (edgeProtection && this.muscles) for (const s of this.muscles) {
            spendLocal(this,s.p1,.5*dt*edgeProtection);
            spendLocal(this,s.p2,.5*dt*edgeProtection);
        }

        const splitActuationCost = (baseCost, evaluated, point, workBudget) => {
            let upkeepCost = baseCost * upkeepFraction;
            let activationCost = evaluated ? (baseCost * activationMultiplier) : 0;
            if (local && point && (upkeepCost + activationCost) * dt > workBudget) {
                // Cost is quadratic in delivered effort. Limit both the
                // physical output and its bill, preserving the held command.
                const fraction = workBudget / ((upkeepCost + activationCost) * dt);
                setLocalPower(point, localPower(point) * Math.sqrt(fraction));
                upkeepCost *= fraction;
                activationCost *= fraction;
            }
            this.energyCostFromActuationUpkeep += upkeepCost * dt;
            this.energyCostFromActuationEvents += activationCost * dt;
            return upkeepCost + activationCost;
        };

        // Read the moving bed at each living cell. Incident light and
        // reproductive site checks are calculated separately.
        const membrane = config.EVOLUTION_RULES >= MEMBRANE_RULES && fluidFieldRef?.depthField && surface;
        const tuned = membrane ? this.tunedDepth : 0;
        const poreCost = membrane ? membraneUpkeep(membrane) : 0;
        // An offline control can change the price of cellular work alone.
        // Sensing, acclimation, digestion and the water keep their own readings.
        const quoteMaintenance = this.spatialGrid?.quoteMaintenance;
        // A private matched replay can restore full fang upkeep for one
        // owner without altering its neighbors, descendants or motor price.
        const tissueRules = config.EVOLUTION_RULES >= FANG_UPKEEP_RULES && this.spatialGrid?.fullFangBillAt === this
            ? FANG_UPKEEP_RULES - 1 : config.EVOLUTION_RULES;
        // A replay can change expression in one individual. Never change
        // its inheritable recipe or expose that choice to other animals.
        const recycling = membrane && hasNutrientField && config.EVOLUTION_RULES >= RECYCLING_RULES;
        const pool = recycling && this.spatialGrid?.nutrientExchange;
        const bill = pool?.active && pool.startBody(this);
        const observeRecycling = recycling && this.spatialGrid?.observeRecycling;
        const trait = recycling ? this.spatialGrid?.expressRecycling?.(this, membrane.recycling) ?? membrane.recycling : 0;
        const collection = collectionRate(trait), overhead = machineryCost(trait);
        const rates = recycling && !quoteMaintenance && !observeRecycling && tissueRules === rules &&
            !this.spatialGrid?.expressRecycling && cells?.maintenance?.(this, dt);
        let row = rates ? cells.rateStart : 0, usedRates = 0;
        const capacity = reclaimCapacity(trait);
        const renewal = recycling && config.EVOLUTION_RULES >= RENEWAL_RULES
            ? this.spatialGrid?.expressRenewal?.(this, membrane.renewal) ?? membrane.renewal : 0;
        // Offline paired replays follow the actual cell through compaction.
        // Never change its gene or cancel maintenance it has already paid for.
        const trial = this.spatialGrid?.renewalTrial;
        // Scratch lasts for one body's synchronous metabolism pass.
        const sugar = config.EVOLUTION_RULES >= NECTAR_RULES && surface?.mucus > 0;
        const light = sugar ? (this.spatialGrid?.harvestScratch ?? {lit:[],gains:[]}) : null;
        if (light && this.spatialGrid) this.spatialGrid.harvestScratch = light;
        let litCount = 0;
        let exposure = 0;
        for (let i = 0; i < this.massPoints.length; i++) {
            const point = this.massPoints[i];
            const openingCost = currentFrameEnergyCost;
            const openingGain = currentFrameEnergyGain;
            const openingPoison = poisonDamageThisFrame;
            let costMultiplier = 1.0;
            let mapIdx = -1;
            let quoted = false;

            if (hasFluidField) {
                if (cells) mapIdx = cells.index(i);
                else {
                    const gx = Math.floor(point.pos.x / scaleX);
                    const gy = Math.floor(point.pos.y / scaleY);
                    mapIdx = fluidFieldRef.IX(gx, gy);
                }

                // --- Red Dye Poison Calculation (using mapIdx) ---
                if (redPoison > 0) {
                    const redDensity = (fluidFieldRef.densityR[mapIdx] || 0) / 255;
                    if (redDensity > 0.01) {
                        poisonDamageThisFrame += redDensity * redPoison * (point.radius / 5);
                    }
                }
                // --- End of Red Dye Poison Calculation ---

                if (hasNutrientField) {
                    const baseNutrientValue = this.nutrientField[mapIdx];
                    if (rates && matchesRate(rates, row, point, rules, fluidFieldRef.depthField[mapIdx],
                            baseNutrientValue, fluidFieldRef.land)) {
                        exposure += rates[row];
                        costMultiplier = rates[row+PRICE];
                        quoted = true;
                        usedRates++;
                    } else {
                        const n = Math.max(nutrientFloor, (baseNutrientValue === undefined ? 1 : baseNutrientValue) * nutrientScale);
                        if (membrane) {
                            const depth = fluidFieldRef.depthField[mapIdx];
                            exposure += depth;
                            costMultiplier = maintenancePrice(membrane, tuned, depth, n, rules);
                            if (quoteMaintenance)
                                costMultiplier = quoteMaintenance(this, point, depth, n, costMultiplier) ?? costMultiplier;
                        } else costMultiplier = 1.0 / n;
                    }
                }
            }


            // Open water has no ground sample. A foot on land reuses the
            // same opening contact for desiccation and its stroke.
            const ground = groundSamples ? groundSamples.ground(i) : undefined;
            const baseRate = quoted ? 0 : tissueBasalRate(exposedRate(config.BASE_NODE_EXISTENCE_COST, fluidFieldRef, point,
                ground), point, tissueRules);
            let baseNodeCostThisFrame;
            if (recycling) {
                const before = point.reclaim ?? 0;
                const reused = quoted ? rates[row+REUSED] : reuseFraction(before, costMultiplier, dt);
                baseNodeCostThisFrame = quoted ? rates[row+UPKEEP] : basalRate(baseRate,
                    materialPrice(costMultiplier, reused, overhead), poreCost);
                const raw = observeRecycling && basalRate(baseRate, costMultiplier, poreCost);
                let work = 0;
                if (point.renewalStep) point.renewalStep = 0;
                if (renewal && point.ageTicks * 5 > 3 * point.maxAgeTicks && point !== trial?.omit) {
                    // A private trial can shift the expression budget of two living cells.
                    // Actual work still requires local power and uncommitted material.
                    const allocation = trial?.allocation?.get(point) ?? (config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES
                        ? expressedRenewal(renewal, point.renewalBias) : renewal);
                    work = renewCell(point, allocation * localPower(point), dt, reused, baseNodeCostThisFrame);
                    if (work > 0) {
                        // A subtotal of base upkeep, charged exactly once.
                        this.energyCostFromRenewal = (this.energyCostFromRenewal ?? 0) + work * dt;
                        baseNodeCostThisFrame += work;
                    }
                }
                if (bill) {
                    // Collection waits for every neighbor drawing from this
                    // tile. The cost of the attempt is already committed.
                    pool.request(this, bill, point, mapIdx, dt, reused, trait, costMultiplier, baseNodeCostThisFrame,
                        raw, before, work, quoted ? rates[row+NEXT_STOCK] : undefined);
                } else {
                    const available = point.reclaim ?? 0;
                    point.reclaim = quoted && available === before ? rates[row+NEXT_STOCK] :
                        retained(available, reused, dt, collection, capacity);
                    if (observeRecycling) observeRecycling(this, point, trait, before, point.reclaim, dt,
                        reused, costMultiplier, baseNodeCostThisFrame, raw, 1, mapIdx, before - available, work);
                }
            } else baseNodeCostThisFrame = basalRate(baseRate, costMultiplier, poreCost);
            currentFrameEnergyCost += baseNodeCostThisFrame;
            this.energyCostFromBaseNodes += baseNodeCostThisFrame * dt;
            let pointCost = 0;
            if (isSurfaceThorn(point, rules)) {
                pointCost = surfaceThornCost(baseNodeCostThisFrame, point.predatorRadiusGene / config.PREDATOR_RADIUS_GENE_MAX);
                currentFrameEnergyCost += pointCost;
                this.energyCostFromPredatorNodes += pointCost * dt;
                const audit = this.spatialGrid?.weaponAudit;
                audit?.upkeep(this,point,0,0);
                audit?.spend(this,point,'point',pointCost * dt);
            }
            // Eye receptor expression can depend on the current organ layout.
            const resistance = !dyes ? 0 : quoted && point.nodeType !== NodeType.EYE ? rates[row+RESISTANCE] :
                local ? .25 * chemicalUnits(this, point, chemistry) +
                    (point.dyeAffinity && rules >= AFFINITY_RULES ? affinityUpkeep(point.dyeAffinity) : 0) : 0;
            row += RATE_STRIDE;
            if (local) protection += resistance;
            const wasActuationEvaluated = (point.__actuationEvaluatedThisTick & NODE_EVALUATED) !== 0;
            // A fang may pay to retract even if the new command is zero.
            const command = point.currentExertionLevel;
            const fang = point.nodeType === NodeType.PREDATOR;
            const spine = fang && rules >= WEAPON_RULES && isThorn(point);
            const actuateFang = fang && !spine && rules >= FANG_CONTROL_RULES &&
                (wasActuationEvaluated || rules >= JAW_RULES);
            let workBudget = 0;
            if (local && (fang ? actuateFang : command)) {
                const latch = point.__actuationEvaluatedThisTick & GRIP_SWITCHED
                    ? config.GRABBING_NODE_ENERGY_COST * costMultiplier * activationMultiplier : 0;
                workBudget = Math.max(0, availableLocal(this,point) -
                    (baseNodeCostThisFrame + pointCost + resistance + latch) * dt);
            }
            // An idle cell still pays for maintenance, but has no effort to scale.
            let exertionSq = 0;
            // A feeding fang pays for its actual motion in articulate().
            // Only older worlds charge it for a held command too.
            if (command && point.nodeType !== NodeType.FOOT && !(fang && rules >= 61)) {
                const capacityNow = point.nodeType === NodeType.SWIMMER || point.nodeType === NodeType.JET
                    ? motorCapacity(this, point) : this._getNodeSenescenceScale(point) * localPower(point);
                const exertion = command * capacityNow;
                exertionSq = exertion * exertion;
            }
            // NodeType specific costs
            switch (point.nodeType) {
                case NodeType.EMITTER: {
                    if (!dyes) break;
                    const emitterCostThisFrame = splitActuationCost(config.EMITTER_NODE_ENERGY_COST * exertionSq * costMultiplier, wasActuationEvaluated, point, workBudget);
                    currentFrameEnergyCost += emitterCostThisFrame;
                    this.energyCostFromEmitterNodes += emitterCostThisFrame * dt;
                    break;
                }
                case NodeType.FOOT: {
                    const cost = footStroke(point, fluidFieldRef, ground, motorCapacity(this, point),
                        dt, workBudget, costMultiplier);
                    if (cost) {
                        currentFrameEnergyCost += cost;
                        this.energyCostFromFootNodes = (this.energyCostFromFootNodes ?? 0) + cost * dt;
                        this.energyCostFromActuationUpkeep += cost * dt;
                    }
                    break;
                }
                case NodeType.SWIMMER: {
                    const swimmerCostThisFrame = splitActuationCost(config.SWIMMER_NODE_ENERGY_COST * exertionSq * costMultiplier, wasActuationEvaluated, point, workBudget);
                    currentFrameEnergyCost += swimmerCostThisFrame;
                    this.energyCostFromSwimmerNodes += swimmerCostThisFrame * dt;
                    break;
                }
                case NodeType.JET: {
                    const jetCostThisFrame = splitActuationCost(config.JET_NODE_ENERGY_COST * exertionSq * costMultiplier, wasActuationEvaluated, point, workBudget);
                    currentFrameEnergyCost += jetCostThisFrame;
                    this.energyCostFromJetNodes += jetCostThisFrame * dt;
                    break;
                }
                case NodeType.EATER: {
                    if (config.EVOLUTION_RULES >= FRINGE_RULES && surface?.fringe !== undefined) {
                        // Only a living mouth maintains this extra sensory surface.
                        const cost = config.BASE_NODE_EXISTENCE_COST * costMultiplier * fringeUpkeep(surface.fringe);
                        currentFrameEnergyCost += cost;
                        this.energyCostFromEaterNodes += cost * dt;
                    }
                    if (config.EVOLUTION_RULES >= 61) break;
                    const eaterCostThisFrame = splitActuationCost(config.EATER_NODE_ENERGY_COST * exertionSq * costMultiplier, wasActuationEvaluated);
                    currentFrameEnergyCost += eaterCostThisFrame;
                    this.energyCostFromEaterNodes += eaterCostThisFrame * dt;
                    break;
                }
                case NodeType.PREDATOR: {
                    const audit = this.spatialGrid?.weaponAudit;
                    audit?.upkeep(this, point, baseNodeCostThisFrame * dt, resistance * dt);
                    // A rigid spine pays its tissue rate and point premium,
                    // with no socket motor. R202 discounts the tissue rate above.
                    if (spine) {
                        const cost = baseNodeCostThisFrame * .12 * point.predatorRadiusGene / config.PREDATOR_RADIUS_GENE_MAX;
                        currentFrameEnergyCost += cost;
                        this.energyCostFromPredatorNodes += cost * dt;
                        audit?.spend(this, point, 'point', cost * dt);
                        break;
                    }
                    if (actuateFang) {
                        const price = config.PREDATOR_NODE_ENERGY_COST * activationMultiplier * costMultiplier * dt;
                        const power = this._getNodeSenescenceScale(point) * tissueActivity(point);
                        const paid = config.EVOLUTION_RULES >= JAW_RULES
                            ? articulate(this, point, wasActuationEvaluated, power, dt, price, workBudget)
                            : moveFang(point, power, price, workBudget);
                        currentFrameEnergyCost += paid / dt;
                        this.energyCostFromPredatorNodes += paid;
                        audit?.spend(this, point, 'motor', paid);
                        this.energyCostFromActuationEvents += paid;
                    }
                    if (config.EVOLUTION_RULES >= 61) break;
                    const predatorCostThisFrame = splitActuationCost(config.PREDATOR_NODE_ENERGY_COST * exertionSq * costMultiplier, wasActuationEvaluated);
                    currentFrameEnergyCost += predatorCostThisFrame;
                    this.energyCostFromPredatorNodes += predatorCostThisFrame * dt;
                    break;
                }
                case NodeType.PHOTOSYNTHETIC: {
                    const photosyntheticCostThisFrame = config.PHOTOSYNTHETIC_NODE_ENERGY_COST * costMultiplier;
                    currentFrameEnergyCost += photosyntheticCostThisFrame;
                    this.energyCostFromPhotosyntheticNodes += photosyntheticCostThisFrame * dt;

                    if (hasLightField && hasFluidField && mapIdx !== -1) { // mapIdx would have been calculated if hasFluidField
                        const baseLightValue = this.lightField[mapIdx] ?? 0;
                        const usable = harvestLight(rules, fluidFieldRef.depthField?.[mapIdx], baseLightValue);
                        const effectiveLightValue = incidentLight(fluidFieldRef, usable,
                            point.pos.x, point.pos.y, point) * config.globalLightMultiplier;
                        photosynthesisDyeScale ??= this._resolveDyeEffectScale(dyeState, {
                            affinityKey: 'PHOTOSYNTHETIC',
                            weight: Math.max(0, Number(config.DYE_PHOTOSYNTHESIS_EFFECT_WEIGHT) || 0.55)
                        });
                        const capture = fluidFieldRef.canopy?.solar?.collect(point) ?? (point.radius / 5);
                        let energyGainThisPoint = effectiveLightValue * config.PHOTOSYNTHESIS_EFFICIENCY * capture * dt * photosynthesisDyeScale;
                        energyGainThisPoint *= feedingActivity(point);
                        if (config.EVOLUTION_RULES >= SURFACE_RULES && point.shell) energyGainThisPoint *= 1 - .28 * point.shell;
                        currentFrameEnergyGain += energyGainThisPoint;
                        this.energyGainedFromPhotosynthesis += energyGainThisPoint; // Lifetime total
                        this.energyGainedFromPhotosynthesisThisTick += energyGainThisPoint; // Current tick total
                        if (light && energyGainThisPoint > 0) {
                            light.lit[litCount] = point;
                            light.gains[litCount++] = energyGainThisPoint;
                        }
                        trial?.light?.(this, point, energyGainThisPoint);
                    }
                    break;
                }
                case NodeType.ATTRACTOR: {
                    if (config.FIELD_ORGANS_ENABLED === false) break;
                    const attractorCostThisFrame = splitActuationCost(config.ATTRACTOR_NODE_ENERGY_COST * exertionSq * costMultiplier, wasActuationEvaluated, point, workBudget);
                    currentFrameEnergyCost += attractorCostThisFrame;
                    this.energyCostFromAttractorNodes += attractorCostThisFrame * dt;
                    break;
                }
                case NodeType.REPULSOR: {
                    if (config.FIELD_ORGANS_ENABLED === false) break;
                    const repulsorCostThisFrame = splitActuationCost(config.REPULSOR_NODE_ENERGY_COST * exertionSq * costMultiplier, wasActuationEvaluated, point, workBudget);
                    currentFrameEnergyCost += repulsorCostThisFrame;
                    this.energyCostFromRepulsorNodes += repulsorCostThisFrame * dt;
                    break;
                }
                // Note: Neuron, Grabbing, Eye costs are handled by separate 'if' statements below
                // as they can co-exist or have different conditions than the primary functional type.
            }

            // Neuron cost (can be any type of point, but has neuronData)
            if (point.nodeType === NodeType.NEURON) { // This check is okay, as NodeType is exclusive.
                let neuronCostThisFrame = 0;
                if (point.neuronData && point.neuronData.isBrain) {
                    neuronCostThisFrame = config.NEURON_NODE_ENERGY_COST * 5 * costMultiplier;
                    neuronCostThisFrame += (point.neuronData.hiddenLayerSize || 0) * config.NEURON_NODE_ENERGY_COST * 0.1 * costMultiplier;
                    if (point.neuronData.temporal) {
                        neuronCostThisFrame += temporalUnits(point.neuronData) * config.NEURON_NODE_ENERGY_COST * 0.1 * costMultiplier;
                    }
                } else {
                    neuronCostThisFrame = config.NEURON_NODE_ENERGY_COST * costMultiplier;
                    // An expressed adaptive circuit uses neural tissue for
                    // processing as well as the ordinary cost of maintaining it.
                    const gene = this.modulation?.gene;
                    if (gene?.enabled && gene.reliance > 0)
                        neuronCostThisFrame += config.NEURON_NODE_ENERGY_COST * costMultiplier * gene.reliance;
                    if (this.brain?.brainNode?.neuronData?.localMemory) {
                        neuronCostThisFrame += localUnits(point.neuronData) * config.NEURON_NODE_ENERGY_COST * 0.1 * costMultiplier;
                    }
                }
                currentFrameEnergyCost += neuronCostThisFrame;
                this.energyCostFromNeuronNodes += neuronCostThisFrame * dt;
            }

            // Charge one motor event on a mechanical transition, in either
            // direction. Contact, slipping and waiting do not move the latch.
            if (config.EVOLUTION_RULES >= LATCH_RULES) {
                if (point.__actuationEvaluatedThisTick & GRIP_SWITCHED) {
                    const cost = config.GRABBING_NODE_ENERGY_COST * costMultiplier * activationMultiplier;
                    currentFrameEnergyCost += cost;
                    this.energyCostFromGrabbingNodes += cost * dt;
                    this.energyCostFromActuationEvents += cost * dt;
                }
            } else if (point.isGrabbing) {
                const gripEvaluated = config.EVOLUTION_RULES >= 59
                    ? (point.__actuationEvaluatedThisTick & GRIP_EVALUATED) !== 0 : wasActuationEvaluated;
                const grabbingCostThisFrame = splitActuationCost(config.GRABBING_NODE_ENERGY_COST * costMultiplier, gripEvaluated);
                currentFrameEnergyCost += grabbingCostThisFrame;
                this.energyCostFromGrabbingNodes += grabbingCostThisFrame * dt;
            }

            // Every eye has its own receptor. The legacy "primary" marker
            // follows array order and used to leave every other eye free.
            if (config.EVOLUTION_RULES >= EYE_UPKEEP_RULES ? point.nodeType === NodeType.EYE : point.isDesignatedEye) {
                 const eyeCostThisFrame = config.EYE_NODE_ENERGY_COST * costMultiplier;
                 currentFrameEnergyCost += eyeCostThisFrame;
                 this.energyCostFromEyeNodes += eyeCostThisFrame * dt;
            }
            if (local) {
                if (currentFrameEnergyGain > openingGain)
                    creditLocal(this,point,currentFrameEnergyGain-openingGain);
                spendLocal(this,point,(currentFrameEnergyCost-openingCost+resistance)*dt +
                    (poisonDamageThisFrame-openingPoison)*dt*60);
            }
        }

        if (rates) {
            cells.stats.priced = (cells.stats.priced ?? 0) + usedRates;
            cells.stats.repriced = (cells.stats.repriced ?? 0) + this.massPoints.length - usedRates;
        }
        if (config.EVOLUTION_RULES >= LINK_RULES && this.springs.length && dt > 0) {
            const { gain, cost } = maintainLinks(this,fluidFieldRef,config,dt,dyeState,photosynthesisDyeScale,trial);
            currentFrameEnergyCost += cost/dt;
            this.energyCostFromBaseNodes += cost;
            currentFrameEnergyGain += gain;
            this.energyGainedFromPhotosynthesis += gain;
            this.energyGainedFromPhotosynthesisThisTick += gain;
        }
        const protectionCost = !dyes ? 0 : local ? protection : chemistryMaintenance(this);
        currentFrameEnergyCost += protectionCost;
        this.energyCostFromBaseNodes += protectionCost * dt;
        if (config.CONTRACTILE_SPRINGS && this.muscles) currentFrameEnergyCost += activateMuscles(this, dt);

        if (config.EVOLUTION_RULES >= FLEXION_RULES && this.bends)
            currentFrameEnergyCost += activateFlexion(this, dt, fluidFieldRef, cells);

        // Apply poison damage after the loop, before other adjustments
        if (poisonDamageThisFrame > 0) {
            this.creatureEnergy -= poisonDamageThisFrame * dt * 60; // dt is in seconds, scale strength to be per-second
        }

        if (dyes && config.DYE_ECOLOGY_ENABLED) {
            const overexposureDrain = (Number(config.DYE_OVEREXPOSURE_ENERGY_DRAIN) || 0)
                * (Number(dyeState.overexposure) || 0)
                * Math.max(0, Number(this.dyeResponseGain) || 0);
            if (overexposureDrain > 0) {
                this.creatureEnergy -= overexposureDrain * dt * 60;
            }
        }

        if (membrane && hasNutrientField && this.massPoints.length)
            this.tunedDepth = acclimate(membrane, tuned, exposure / this.massPoints.length, dt);
        this.creatureEnergy += currentFrameEnergyGain; // Gains are already dt-scaled
        // Keep the historical instruction-count subsidy only for old saves.
        if (!(config.EVOLUTION_RULES >= 7)) {
            this.creatureEnergy += Math.max(0, Math.min(1, Number(this.growthProgramNoveltyScore) || 0)) * 0.6 * dt;
        }
        this.creatureEnergy -= currentFrameEnergyCost * dt; // Costs are per-frame, so scale by dt here
        // Only the marginal solar gain can be wasted light. A smaller
        // body could already exceed capacity even with no harvest.
        if (currentFrameEnergyGain > 0 && this.creatureEnergy > this.currentMaxEnergy) {
            const lost = Math.min(currentFrameEnergyGain, this.creatureEnergy - this.currentMaxEnergy);
            if (litCount) retainNectar(this, light.lit, light.gains, litCount,
                this.energyGainedFromPhotosynthesisThisTick, lost, this.spatialGrid);
            this.spatialGrid?.observeLightLoss?.(this, lost);
        }
        this.creatureEnergy = Math.min(this.currentMaxEnergy, Math.max(0, this.creatureEnergy));

        if (this.creatureEnergy <= 0) {
            this._markUnstable('energy_depleted');
        }
        return dyeState;
    }

    _swimmerDyeScale(dyeState) {
        return this._resolveDyeEffectScale(dyeState, {
            affinityKey: 'SWIMMER',
            weight: Math.max(0, Number(config.DYE_SWIMMER_EFFECT_WEIGHT) || 0.35)
        });
    }

    // Charge the live reservoir only when the motion is committed. A
    // fixed or dry emitter can still release dye into its grid cell.
    _emitDye(point, fluidFieldRef, gx, gy, dyeState, emitterDyeScale) {
        if (config.DYES_ENABLED === false) return 1;
        const power = localPower(point);
        if (!(power > 0)) return emitterDyeScale;
        emitterDyeScale ??= this._resolveDyeEffectScale(dyeState, {
            affinityKey: 'EMITTER',
            weight: Math.max(0, Number(config.DYE_EMITTER_EFFECT_WEIGHT) || 0.4),
            includeEmitterInhibition: true
        });
        let strength = 50 * (point.currentExertionLevel || 0) * this._getNodeSenescenceScale(point) * emitterDyeScale * power;
        if (config.EVOLUTION_RULES >= RESERVOIR_RULES) strength = reserveDye(this, point, strength);
        fluidFieldRef.addDensity(gx, gy, point.dyeColor[0], point.dyeColor[1], point.dyeColor[2], strength);
        return emitterDyeScale;
    }

    _performPhysicalUpdates(dt, fluidFieldRef, dyeState = this._getDyeEcologyStateAtBodyCenter(), cells, shellPaid = false) {
        // A completed worker solve already includes the elastic substeps.
        // Enter the local integrator only after a miss or an invalidated pose.
        if (fluidFieldRef && cells?.integrate?.(this, fluidFieldRef, dt, dyeState)) return;
        return this._integrateLocally(dt, fluidFieldRef, dyeState, cells, shellPaid);
    }

    _integrateLocally(dt, fluidFieldRef, dyeState, cells, shellPaid) {
        const adaptive = config.EVOLUTION_RULES >= ELASTIC_RULES;
        const terrain = fluidFieldRef?.land ? fluidFieldRef : null;
        let maxWeight = fluidFieldRef ? 0 : Infinity;
        let maxDegreePerMass = maxWeight;
        let swimmerDyeScale;
        let jetDyeScale;
        let emitterDyeScale;

        if (fluidFieldRef) {
            const settings = cells?.settings ?? waterSettings(config, fluidFieldRef, dt);
            const { sx: safeScaleX, sy: safeScaleY, cap: baseImpulseCap, epsilon: minImpulseEpsilon, swimmerFeedback } = settings;
            const hasIX = typeof fluidFieldRef.IX === 'function';
            const topology = this[residentTopology];
            const measureDegree = adaptive && !topology;
            if (topology) {
                maxWeight = topology.maxWeight;
                maxDegreePerMass = topology.maxDegreePerMass;
            } else {
                // Scratch counts live on the points. Rebuild after every topology
                // change without allocating two Maps per body per simulation step.
                for (const point of this.massPoints) {
                    point.linkCount = 0;
                    point.rigidLinkCount = 0;
                }
                for (const spring of this.springs) {
                    if (!spring?.p1 || !spring.p2) continue;
                    if (adaptive) maxWeight = Math.max(maxWeight, spring.stiffness + 2 * spring.dampingFactor);
                    spring.p1.linkCount++;
                    spring.p2.linkCount++;
                    if (spring.isRigid) {
                        spring.p1.rigidLinkCount++;
                        spring.p2.rigidLinkCount++;
                    }
                }
            }

            if (!shellPaid && config.EVOLUTION_RULES >= SURFACE_RULES)
                depositShell(this, dt, this.spatialGrid?.surfaceTick, config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES, config.EVOLUTION_RULES);
            const coupling = config.EVOLUTION_RULES >= 62 ? this.waterCoupling ?? 1 : 1;
            if (config.EVOLUTION_RULES >= STROKE_GATE_RULES && this.numSwimmerNodes)
                swimmerDyeScale = this._swimmerDyeScale(dyeState);
            const passive = cells?.matches?.(this);
            if (config.EVOLUTION_RULES >= FLEXION_RULES) applyLinkDrag(this,fluidFieldRef,settings,coupling,!!cells);
            // The worker has already included coasting and rotation. Without
            // outlets there is no recoil frame to prepare or actuator to run.
            // Rows for fixed and dry cells contain no usable contact result.
            if (passive && !this.numJetNodes && !this.numSwimmerNodes && !this.numEmitterNodes) {
                for (let i = 0; i < this.massPoints.length; i++) {
                    const point = this.massPoints[i];
                    if (measureDegree) maxDegreePerMass = Math.max(maxDegreePerMass, point.linkCount * point.invMass);
                    if (point.isFixed) continue;
                    const gx = cells.gridX(i), gy = cells.gridY(i), idx = cells.index(i);
                    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
                    if (terrain && !submerged(terrain, point, idx, cells.ground(i))) continue;
                    passive.apply(i, point, fluidFieldRef, gx, gy, idx);
                }
                passive.publish(this);
                this.fluidCouplingSwimToFluidImpulse = 0;
                return this._integrateSprings(dt, terrain, cells, adaptive, maxWeight, maxDegreePerMass);
            }
            const swimmerImpulseCap = Number.isFinite(Number(config.SWIMMER_TO_FLUID_IMPULSE_COMPONENT_CAP))
                ? Math.max(0.05, Number(config.SWIMMER_TO_FLUID_IMPULSE_COMPONENT_CAP))
                : baseImpulseCap;
            const jetImpulseCap = Number.isFinite(Number(config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP))
                ? Math.max(0.05, Number(config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP))
                : baseImpulseCap;
            const wake = {};
            const addFluidVelocitySafe = (idx, gx, gy, amountX, amountY, cap = baseImpulseCap, outflow = null) => {
                if (!Number.isFinite(Number(gx)) || !Number.isFinite(Number(gy))) return 0;
                const magnitude = clipWake(wake, amountX, amountY, cap, settings);
                if (!magnitude) return 0;
                const safeX = wake.wx, safeY = wake.wy;
                if (cells) fluidFieldRef.addVelocity(gx, gy, safeX, safeY, idx);
                else fluidFieldRef.addVelocity(gx, gy, safeX, safeY);
                if (outflow) {
                    outflow.x = safeX;
                    outflow.y = safeY;
                    if (magnitude > 0) noteFeeding(this, WAKE);
                }
                return magnitude;
            };
            const safeDt = Math.max(dt, 1e-6);
            const stroke = config.EVOLUTION_RULES >= 62 && swimmerFeedback > 0 &&
                config.MAX_SWIMMER_OUTPUT_MAGNITUDE > 0 && config.MAX_JET_OUTPUT_MAGNITUDE > 0 &&
                (coupling < 1 || this.numSwimmerNodes || this.numJetNodes)
                ? new Propulsion(this, safeScaleX, safeScaleY, swimmerFeedback, config, swimmerDyeScale, minImpulseEpsilon, terrain, cells, passive) : null;

            const contact = passive ? null : new WaterContact();
            if (contact) contact.reset(settings, this.fluidEntrainment, this.fluidCurrentStrength, coupling, stroke);
            let swimToFluidImpulseAccum = 0;
            for (let i = 0; i < this.massPoints.length; i++) {
                const point = this.massPoints[i];
                if (measureDegree) maxDegreePerMass = Math.max(maxDegreePerMass, point.linkCount * point.invMass);
                // Clear the previous observation even when this motor is idle,
                // fixed, or unable to discharge into a fast current.
                const outflow = point.nodeType === NodeType.JET || point.nodeType === NodeType.SWIMMER
                    ? setMotorFlow(point) : null;
                const fluidGridX = cells ? cells.gridX(i) : Math.floor(point.pos.x / safeScaleX);
                const fluidGridY = cells ? cells.gridY(i) : Math.floor(point.pos.y / safeScaleY);
                if (!isFinite(fluidGridX) || !isFinite(fluidGridY)) continue;

                const idx = cells ? cells.index(i) : hasIX ? fluidFieldRef.IX(fluidGridX, fluidGridY) : null;
                // The command has already been paid for. Only the submerged
                // part of the organ can push water and receive recoil.
                const wet = terrain ? submerged(terrain, point, idx, cells?.ground(i)) : 1;
                let fluidVx = 0, fluidVy = 0;
                if (!passive || point.nodeType === NodeType.JET) {
                    if (Number.isInteger(idx) && fluidFieldRef.Vx && fluidFieldRef.Vy && idx >= 0 && idx < fluidFieldRef.Vx.length) {
                        fluidVx = Number(fluidFieldRef.Vx[idx]);
                        fluidVy = Number(fluidFieldRef.Vy[idx]);
                    } else if (typeof fluidFieldRef.getVelocityAtWorld === 'function') {
                        const sampled = fluidFieldRef.getVelocityAtWorld(point.pos.x, point.pos.y);
                        fluidVx = Number(sampled?.vx);
                        fluidVy = Number(sampled?.vy);
                    }
                    if (!Number.isFinite(fluidVx)) fluidVx = 0;
                    if (!Number.isFinite(fluidVy)) fluidVy = 0;
                }

                // --- Fluid Interactions (should occur even if fixed) ---
                if (point.nodeType === NodeType.EMITTER) {
                    emitterDyeScale = this._emitDye(point, fluidFieldRef, fluidGridX, fluidGridY, dyeState, emitterDyeScale);
                }
                if (!wet) continue;

                if (point.nodeType === NodeType.JET) {
                    const capacityNow = motorCapacity(this, point);
                    const exertion = (point.currentExertionLevel || 0) * capacityNow;
                    if (exertion > JET_MIN_EFFORT) {
                        const currentFluidSpeedSq = fluidVx ** 2 + fluidVy ** 2;
                        if (currentFluidSpeedSq < point.maxEffectiveJetVelocity ** 2) {
                            jetDyeScale ??= this._resolveDyeEffectScale(dyeState, {
                                affinityKey: 'JET',
                                weight: Math.max(0, Number(config.DYE_JET_EFFECT_WEIGHT) || 0.35)
                            });
                            // The energy bill already uses tissue-adjusted effort. Scale before
                            // clipping so the mesh recoils from the actual exhaust.
                            const finalMagnitude = config.EVOLUTION_RULES >= AGING_JET_RULES
                                ? point.jetData.currentMagnitude * capacityNow * jetDyeScale
                                : point.jetData.currentMagnitude * jetDyeScale;
                            const angle = point.jetData.currentAngle;
                            if (stroke) {
                                stroke.prepare(point, finalMagnitude * wet, angle, true);
                                if (addFluidVelocitySafe(idx, fluidGridX, fluidGridY, stroke.wx, stroke.wy, jetImpulseCap, outflow))
                                    stroke.recoil(point, outflow, safeDt);
                            } else {
                                const appliedForceX = finalMagnitude * wet * Math.cos(angle);
                                const appliedForceY = finalMagnitude * wet * Math.sin(angle);
                                addFluidVelocitySafe(idx, fluidGridX, fluidGridY, appliedForceX, appliedForceY, jetImpulseCap, outflow);
                            }
                        }
                    }
                }

                if (point.nodeType === NodeType.SWIMMER && !point.isFixed) {
                    swimmerDyeScale ??= this._swimmerDyeScale(dyeState);
                    const magnitude = swimStrength(point, motorCapacity(this, point), swimmerDyeScale) * wet;
                    const angle = Number(point.swimmerActuation?.angle) || 0;
                    if (magnitude > SWIMMER_MIN_STRENGTH) {
                        if (stroke) {
                            stroke.prepare(point, magnitude, angle, false);
                            const wake = addFluidVelocitySafe(idx, fluidGridX, fluidGridY, stroke.wx, stroke.wy, swimmerImpulseCap, outflow);
                            if (wake) stroke.recoil(point, outflow, safeDt);
                            swimToFluidImpulseAccum += wake;
                        } else {
                            const swimForceX = Math.cos(angle) * (magnitude / Math.max(dt, 1e-6));
                            const swimForceY = Math.sin(angle) * (magnitude / Math.max(dt, 1e-6));
                            point.applyForce(new Vec2(swimForceX, swimForceY));
                            const swimImpulseX = -Math.cos(angle) * magnitude * swimmerFeedback;
                            const swimImpulseY = -Math.sin(angle) * magnitude * swimmerFeedback;
                            // Active swimmer impulse pushes fluid in the opposite direction.
                            const swimImpulse = addFluidVelocitySafe(idx, fluidGridX, fluidGridY, swimImpulseX, swimImpulseY, swimmerImpulseCap, outflow);
                            swimToFluidImpulseAccum += swimImpulse;
                        }
                    }
                }

                // --- Physics Updates for Mobile Points Only ---
                if (point.isFixed) continue;

                if (passive) {
                    passive.apply(i, point, fluidFieldRef, fluidGridX, fluidGridY, idx);
                    continue;
                }
                contact.sample(point.pos.x, point.pos.y, point.prevPos.x, point.prevPos.y,
                    rigidShare(point), point.movementType, wet, fluidVx, fluidVy);
                point.prevPos.x = contact.px;
                point.prevPos.y = contact.py;
                point.force.x += contact.fx;
                point.force.y += contact.fy;
                if (contact.wx || contact.wy) {
                    if (cells) fluidFieldRef.addVelocity(fluidGridX, fluidGridY, contact.wx, contact.wy, idx);
                    else fluidFieldRef.addVelocity(fluidGridX, fluidGridY, contact.wx, contact.wy);
                }
            }

            if (stroke) stroke.apply(safeDt);
            if (passive) passive.publish(this);
            else publishContact(this, contact.totals);
            this.fluidCouplingSwimToFluidImpulse = swimToFluidImpulseAccum;
        } else {
            this.fluidCouplingCarryDisplacement = 0;
            this.fluidCouplingSoftCarryDisplacement = 0;
            this.fluidCouplingRigidCarryDisplacement = 0;
            this.fluidCouplingDragForce = 0;
            this.fluidCouplingSoftDragForce = 0;
            this.fluidCouplingRigidDragForce = 0;
            this.fluidCouplingBodyToFluidImpulse = 0;
            this.fluidCouplingSwimToFluidImpulse = 0;
            this.fluidCouplingSoftFeedbackImpulse = 0;
            this.fluidCouplingRigidFeedbackImpulse = 0;
            this.fluidCouplingSamples = 0;
        }

        return this._integrateSprings(dt, terrain, cells, adaptive, maxWeight, maxDegreePerMass);
    }

    _integrateSprings(dt, terrain, cells, adaptive, maxWeight, maxDegreePerMass) {
        if (config.FORCE_ALL_SPRINGS_RIGID === true) {
            // The laboratory override can invalidate the fluid pass bound.
            for (const spring of this.springs) {
                if (spring.isRigid === true) continue;
                spring.isRigid = true;
                spring.stiffness = Number(config.RIGID_SPRING_STIFFNESS);
                spring.dampingFactor = Number(config.RIGID_SPRING_DAMPING);
                maxWeight = Infinity;
            }
        }
        if (adaptive) {
            // The stability bound depends on mass, degree, stiffness,
            // damping and dt. Forces and pose still change every substep.
            const topology = this[residentTopology];
            let steps;
            if (topology && topology.dt === dt) steps = topology.steps;
            else {
                steps = elasticSteps(this, dt, maxWeight, maxDegreePerMass);
                if (topology) {
                    topology.dt = dt;
                    topology.steps = steps;
                }
            }
            if (steps > 1) return advanceElastic(this, dt, steps, terrain);
        }
        this._advanceMesh(dt, 1, true, terrain, cells);
    }

    _advanceMesh(dt, steps, first, terrain, cells) {
        const restitution = 0.4;
        for (const spring of this.springs) spring.applyForce(steps, first);
        if (this.bends) applyBends(this, dt);

        let faces;
        if (config.INTRA_BODY_REPULSION_ENABLED !== false && this.massPoints.length > 1) {
            const repulsionStrength = Math.max(0, Number(config.INTRA_BODY_REPULSION_STRENGTH) || 0);
            const repulsionRadiusFactor = Math.max(0, Number(config.INTRA_BODY_REPULSION_RADIUS_FACTOR) || 0);
            const skipConnected = config.INTRA_BODY_REPULSION_SKIP_CONNECTED !== false;

            if (repulsionStrength > 0 && repulsionRadiusFactor > 0) {
                let connectedPairs;
                if (skipConnected) {
                    connectedPairs = new Set();
                    const pointToIndex = new Map();
                    for (let i = 0; i < this.massPoints.length; i++) {
                        pointToIndex.set(this.massPoints[i], i);
                    }
                    for (const spring of this.springs) {
                        const a = pointToIndex.get(spring?.p1);
                        const b = pointToIndex.get(spring?.p2);
                        if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue;
                        connectedPairs.add(`${Math.min(a, b)}:${Math.max(a, b)}`);
                    }
                }

                for (let i = 0; i < this.massPoints.length; i++) {
                    const p1 = this.massPoints[i];
                    for (let j = i + 1; j < this.massPoints.length; j++) {
                        if (skipConnected && connectedPairs.has(`${i}:${j}`)) continue;

                        const p2 = this.massPoints[j];
                        if (!p1 || !p2 || (p1.isFixed && p2.isFixed)) continue;

                        const dx = p1.pos.x - p2.pos.x;
                        const dy = p1.pos.y - p2.pos.y;
                        const distSq = dx * dx + dy * dy;
                        const interactionRadius = (p1.radius + p2.radius) * repulsionRadiusFactor;
                        const interactionRadiusSq = interactionRadius * interactionRadius;

                        if (distSq >= interactionRadiusSq || distSq <= 1e-8) continue;

                        const dist = Math.sqrt(distSq);
                        const overlap = interactionRadius - dist;
                        const forceMag = repulsionStrength * overlap * 0.5;
                        const invDist = 1 / dist;
                        const fx = dx * invDist * forceMag;
                        const fy = dy * invDist * forceMag;

                        if (!p1.isFixed) p1.applyForce(new Vec2(fx, fy));
                        if (!p2.isFixed) p2.applyForce(new Vec2(-fx, -fy));
                    }
                }
                if (config.EVOLUTION_RULES >= 44) faces = [];
            }
        }
        if (steps === 1) {
            if (terrain) footing(this.massPoints, terrain, dt, cells);
            if (faces) selfContact(this, dt, config.INTRA_BODY_REPULSION_STRENGTH * 0.5, faces);
        }

        const motionGuardEnabled = config.PHYSICS_MOTION_GUARD_ENABLED !== false;
        const sanitizeNonFiniteForce = config.PHYSICS_NONFINITE_FORCE_ZERO !== false;
        const maxAcceleration = Math.max(0, Number(config.PHYSICS_MAX_ACCELERATION_MAGNITUDE) || 0);
        const maxAccelerationSq = maxAcceleration * maxAcceleration;
        const maxImplicitVelocity = Math.max(0, Number(config.PHYSICS_MAX_IMPLICIT_VELOCITY_PER_STEP) || 0) / steps;
        const maxImplicitVelocitySq = maxImplicitVelocity * maxImplicitVelocity;

        for (let i = 0; i < this.massPoints.length; i++) {
            const point = this.massPoints[i];

            if (motionGuardEnabled) {
                const posFinite = Number.isFinite(point.pos.x) && Number.isFinite(point.pos.y);
                const prevPosFinite = Number.isFinite(point.prevPos.x) && Number.isFinite(point.prevPos.y);

                if (!posFinite || !prevPosFinite) {
                    if (posFinite && !prevPosFinite) {
                        point.prevPos.x = point.pos.x;
                        point.prevPos.y = point.pos.y;
                        this.motionGuardPositionResets += 1;
                    } else if (!posFinite && prevPosFinite) {
                        point.pos.x = point.prevPos.x;
                        point.pos.y = point.prevPos.y;
                        this.motionGuardPositionResets += 1;
                    } else {
                        this._markUnstable('physics_non_finite_position', {
                            phase: 'pre_update',
                            pointIndex: i,
                            pos: { x: point.pos.x, y: point.pos.y },
                            prevPos: { x: point.prevPos.x, y: point.prevPos.y },
                            nodeType: point.nodeType,
                            movementType: point.movementType,
                            ticksSinceBirth: this.ticksSinceBirth
                        });
                        return;
                    }
                }

                if (sanitizeNonFiniteForce) {
                    const forceFinite = Number.isFinite(point.force.x) && Number.isFinite(point.force.y);
                    if (!forceFinite) {
                        point.force.x = 0;
                        point.force.y = 0;
                        this.motionGuardNonFiniteForceResets += 1;
                    }
                }

                if (!point.isFixed && maxAccelerationSq > 0) {
                    const invMass = Number(point.invMass) || 0;
                    if (invMass > 0) {
                        const accelX = point.force.x * invMass;
                        const accelY = point.force.y * invMass;
                        const accelSq = accelX * accelX + accelY * accelY;

                        if (Number.isFinite(accelSq) && accelSq > maxAccelerationSq) {
                            const accelMag = Math.sqrt(accelSq);
                            this.motionGuardMaxAccelerationBefore = Math.max(this.motionGuardMaxAccelerationBefore, accelMag);
                            const scale = maxAcceleration / Math.max(1e-9, accelMag);
                            point.force.x *= scale;
                            point.force.y *= scale;
                            this.motionGuardAccelerationClampEvents += 1;
                        }
                    }
                }
            }
        }

        // Predict face contacts using the loads that will actually be
        // integrated. A later per-cell force clamp can undo the exchange.
        if (steps > 1) {
            if (terrain) footing(this.massPoints, terrain, dt);
            if (faces) selfContact(this, dt, config.INTRA_BODY_REPULSION_STRENGTH * 0.5, faces);
        }
        for (let i = 0; i < this.massPoints.length; i++) {
            const point = this.massPoints[i];
            point.update(dt);

            if (motionGuardEnabled && !point.isFixed && maxImplicitVelocitySq > 0) {
                const dx = point.pos.x - point.prevPos.x;
                const dy = point.pos.y - point.prevPos.y;
                const velSq = dx * dx + dy * dy;

                if (Number.isFinite(velSq) && velSq > maxImplicitVelocitySq) {
                    const velMag = Math.sqrt(velSq);
                    this.motionGuardMaxVelocityBefore = Math.max(this.motionGuardMaxVelocityBefore, velMag);
                    const scale = maxImplicitVelocity / Math.max(1e-9, velMag);
                    point.pos.x = point.prevPos.x + dx * scale;
                    point.pos.y = point.prevPos.y + dy * scale;
                    this.motionGuardVelocityClampEvents += 1;
                }
            }
        }

        const rigidProjection = this._projectRigidSpringConstraints(faces);
        if (rigidProjection.corrections > 0) {
            this.rigidConstraintProjectionCorrections += rigidProjection.corrections;
            this.rigidConstraintProjectionMaxRelativeError = Math.max(
                this.rigidConstraintProjectionMaxRelativeError,
                Number(rigidProjection.maxRelativeErrorBefore) || 0
            );
        }

        const MAX_PIXELS_PER_FRAME_DISPLACEMENT_SQ = (config.MAX_PIXELS_PER_FRAME_DISPLACEMENT) ** 2;
        for (let i = 0; i < this.massPoints.length; i++) {
            const point = this.massPoints[i];
            if (point.isFixed) continue;

            const displacementX = point.pos.x - point.prevPos.x;
            const displacementY = point.pos.y - point.prevPos.y;
            const displacementSq = displacementX ** 2 + displacementY ** 2;

            const posXNaN = Number.isNaN(point.pos.x);
            const posYNaN = Number.isNaN(point.pos.y);
            const posXFinite = Number.isFinite(point.pos.x);
            const posYFinite = Number.isFinite(point.pos.y);

            if (displacementSq > MAX_PIXELS_PER_FRAME_DISPLACEMENT_SQ) {
                this._markUnstable('physics_invalid_motion', {
                    pointIndex: i,
                    displacementX,
                    displacementY,
                    displacementSq,
                    displacementLimitSq: MAX_PIXELS_PER_FRAME_DISPLACEMENT_SQ,
                    pos: { x: point.pos.x, y: point.pos.y },
                    prevPos: { x: point.prevPos.x, y: point.prevPos.y },
                    nodeType: point.nodeType,
                    movementType: point.movementType,
                    ticksSinceBirth: this.ticksSinceBirth
                });
                return;
            }

            if (posXNaN || posYNaN) {
                this._markUnstable('physics_nan_position', {
                    pointIndex: i,
                    pos: { x: point.pos.x, y: point.pos.y },
                    prevPos: { x: point.prevPos.x, y: point.prevPos.y },
                    nodeType: point.nodeType,
                    movementType: point.movementType,
                    ticksSinceBirth: this.ticksSinceBirth
                });
                return;
            }

            if (!posXFinite || !posYFinite) {
                this._markUnstable('physics_non_finite_position', {
                    pointIndex: i,
                    pos: { x: point.pos.x, y: point.pos.y },
                    prevPos: { x: point.prevPos.x, y: point.prevPos.y },
                    nodeType: point.nodeType,
                    movementType: point.movementType,
                    ticksSinceBirth: this.ticksSinceBirth
                });
                return;
            }

            // Keep all endpoints in the same image until the last contact
            // and reef correction. The basin then recenters the whole body.
            if (config.EVOLUTION_RULES >= PERIODIC_RULES && config.IS_WORLD_WRAPPING) continue;
            if (config.EVOLUTION_RULES >= 20 && !config.IS_WORLD_WRAPPING && !config.KILL_ON_OUT_OF_BOUNDS) {
                reflectAtWalls(point, config.WORLD_WIDTH, config.WORLD_HEIGHT, restitution);
                continue;
            }

            const implicitVelX = point.pos.x - point.prevPos.x;
            const implicitVelY = point.pos.y - point.prevPos.y;

            const outOfBounds = (
                point.pos.x < 0 ||
                point.pos.x > config.WORLD_WIDTH ||
                point.pos.y < 0 ||
                point.pos.y > config.WORLD_HEIGHT
            );

            if (outOfBounds) {
                if (config.IS_WORLD_WRAPPING) {
                    if (point.pos.x < 0) { point.pos.x += config.WORLD_WIDTH; point.prevPos.x += config.WORLD_WIDTH; }
                    else if (point.pos.x > config.WORLD_WIDTH) { point.pos.x -= config.WORLD_WIDTH; point.prevPos.x -= config.WORLD_WIDTH; }
                    if (point.pos.y < 0) { point.pos.y += config.WORLD_HEIGHT; point.prevPos.y += config.WORLD_HEIGHT; }
                    else if (point.pos.y > config.WORLD_HEIGHT) { point.pos.y -= config.WORLD_HEIGHT; point.prevPos.y -= config.WORLD_HEIGHT; }
                } else {
                    if (point.pos.x - point.radius < 0) {
                        point.pos.x = point.radius;
                        point.prevPos.x = point.pos.x - implicitVelX * restitution;
                    } else if (point.pos.x + point.radius > config.WORLD_WIDTH) {
                        point.pos.x = config.WORLD_WIDTH - point.radius;
                        point.prevPos.x = point.pos.x - implicitVelX * restitution;
                    }
                    if (point.pos.y - point.radius < 0) {
                        point.pos.y = point.radius;
                        point.prevPos.y = point.pos.y - implicitVelY * restitution;
                    } else if (point.pos.y + point.radius > config.WORLD_HEIGHT) {
                        point.pos.y = config.WORLD_HEIGHT - point.radius;
                        point.prevPos.y = point.pos.y - implicitVelY * restitution;
                    }
                }

                if (config.KILL_ON_OUT_OF_BOUNDS) {
                    this._markUnstable('physics_out_of_bounds');
                    return;
                }
            }
        }
    }

    _projectRigidSpringConstraints(faces) {
        if (config.RIGID_CONSTRAINT_PROJECTION_ENABLED === false) {
            return { corrections: 0, maxRelativeErrorBefore: 0, iterationsUsed: 0 };
        }

        const iterations = Math.max(1, Math.floor(Number(config.RIGID_CONSTRAINT_PROJECTION_ITERATIONS) || 1));
        const maxRelativeError = Math.max(0, Number(config.RIGID_CONSTRAINT_MAX_RELATIVE_ERROR) || 0);

        let totalCorrections = 0;
        let maxRelativeErrorBefore = 0;
        let iterationsUsed = 0;

        const springs = this[residentTopology]?.rigid ?? this.springs;
        for (let iter = 0; iter < iterations; iter++) {
            let correctionsThisIter = 0;
            iterationsUsed = iter + 1;

            for (const spring of springs) {
                if (!spring || spring.isRigid !== true || !spring.p1 || !spring.p2) continue;

                const p1 = spring.p1;
                const p2 = spring.p2;

                this._tempVec1.copyFrom(p1.pos).subInPlace(p2.pos);
                const currentLength = this._tempVec1.mag();
                if (!Number.isFinite(currentLength) || currentLength <= 1e-9) continue;

                const restLength = Math.max(1e-9, Number(spring.restLength) || currentLength);
                const lengthError = currentLength - restLength;
                const relativeError = Math.abs(lengthError) / restLength;

                if (relativeError > maxRelativeErrorBefore) {
                    maxRelativeErrorBefore = relativeError;
                }

                if (relativeError <= maxRelativeError) continue;

                const nx = this._tempVec1.x / currentLength;
                const ny = this._tempVec1.y / currentLength;

                const p1Fixed = p1.isFixed === true;
                const p2Fixed = p2.isFixed === true;

                let moveP1 = 0;
                let moveP2 = 0;

                if (p1Fixed && p2Fixed) continue;
                if (p1Fixed) {
                    moveP2 = lengthError;
                } else if (p2Fixed) {
                    moveP1 = lengthError;
                } else {
                    const invMass1 = Math.max(0, Number(p1.invMass) || 0);
                    const invMass2 = Math.max(0, Number(p2.invMass) || 0);
                    const denom = Math.max(1e-9, invMass1 + invMass2);
                    moveP1 = lengthError * (invMass1 / denom);
                    moveP2 = lengthError * (invMass2 / denom);
                }

                if (faces?.length) supportLoad(faces, p1, p2, nx, ny, moveP1, moveP2);
                if (moveP1 !== 0) {
                    const dx = nx * moveP1;
                    const dy = ny * moveP1;
                    p1.pos.x -= dx;
                    p1.pos.y -= dy;
                    p1.prevPos.x -= dx;
                    p1.prevPos.y -= dy;
                }

                if (moveP2 !== 0) {
                    const dx = nx * moveP2;
                    const dy = ny * moveP2;
                    p2.pos.x += dx;
                    p2.pos.y += dy;
                    p2.prevPos.x += dx;
                    p2.prevPos.y += dy;
                }

                correctionsThisIter += 1;
            }

            totalCorrections += correctionsThisIter;
            if (correctionsThisIter === 0) break;
        }

        return { corrections: totalCorrections, maxRelativeErrorBefore, iterationsUsed };
    }

    _applyEdgeLengthHardCap() {
        if (config.EDGE_LENGTH_HARD_CAP_ENABLED === false) {
            return { clamped: 0, totalCorrection: 0, maxRatioBefore: 0 };
        }

        const capFactor = Math.max(1.01, Number(config.EDGE_LENGTH_HARD_CAP_FACTOR) || 1.01);
        let clamped = 0;
        let totalCorrection = 0;
        let maxRatioBefore = 0;

        for (const spring of this.springs) {
            if (!spring || !spring.p1 || !spring.p2) continue;

            this._tempVec1.copyFrom(spring.p1.pos).subInPlace(spring.p2.pos);
            const currentLength = this._tempVec1.mag();
            if (!Number.isFinite(currentLength) || currentLength <= 1e-9) continue;

            const restLength = Math.max(1e-9, Number(spring.restLength) || 1e-9);
            const ratioBefore = currentLength / restLength;
            if (ratioBefore > maxRatioBefore) maxRatioBefore = ratioBefore;

            const maxLength = restLength * capFactor;
            if (currentLength <= maxLength) continue;

            const excess = currentLength - maxLength;
            if (!Number.isFinite(excess) || excess <= 0) continue;

            const nx = this._tempVec1.x / currentLength;
            const ny = this._tempVec1.y / currentLength;

            const p1 = spring.p1;
            const p2 = spring.p2;
            const p1Fixed = p1.movementType === MovementType.FIXED;
            const p2Fixed = p2.movementType === MovementType.FIXED;

            let moveP1 = 0;
            let moveP2 = 0;

            if (p1Fixed && p2Fixed) continue;
            if (p1Fixed) {
                moveP2 = excess;
            } else if (p2Fixed) {
                moveP1 = excess;
            } else {
                const invMass1 = 1 / Math.max(1e-6, Number(p1.mass) || 1);
                const invMass2 = 1 / Math.max(1e-6, Number(p2.mass) || 1);
                const denom = Math.max(1e-6, invMass1 + invMass2);
                moveP1 = excess * (invMass1 / denom);
                moveP2 = excess * (invMass2 / denom);
            }

            if (moveP1 > 0) {
                const dx = nx * moveP1;
                const dy = ny * moveP1;
                p1.pos.x -= dx;
                p1.pos.y -= dy;
                // Preserve implicit velocity; avoid injecting additional displacement spikes.
                p1.prevPos.x -= dx;
                p1.prevPos.y -= dy;
            }

            if (moveP2 > 0) {
                const dx = nx * moveP2;
                const dy = ny * moveP2;
                p2.pos.x += dx;
                p2.pos.y += dy;
                p2.prevPos.x += dx;
                p2.prevPos.y += dy;
            }

            clamped += 1;
            totalCorrection += excess;
        }

        return { clamped, totalCorrection, maxRatioBefore };
    }

    _fangSelfDamage(p1, i_p1, contactFang, predationRadius, p1ExertionClamped) {
        // Retractable teeth injure their own tissue in the resolved strike
        // pass using the same projected surface as an outside target.
        if (config.EVOLUTION_RULES >= FANG_CONTROL_RULES) return;
        const tempDiffVec = this._tempVec1;
        let selfOverlaps = 0;
        for (let selfIdx = 0; selfIdx < this.massPoints.length; selfIdx++) {
            if (selfIdx === i_p1) continue;
            const selfPoint = this.massPoints[selfIdx];
            if (!selfPoint) continue;

            tempDiffVec.copyFrom(p1.pos).subInPlace(selfPoint.pos);
            // Self injury requires actual tissue overlap, using
            // the same inner surface as intra-body repulsion.
            const selfReach = contactFang ? (p1.radius + selfPoint.radius) *
                config.INTRA_BODY_REPULSION_RADIUS_FACTOR : predationRadius;
            if (tempDiffVec.magSq() < selfReach * selfReach) {
                selfOverlaps += 1;
            }
        }

        if (selfOverlaps > 0) {
            const exertion = contactFang
                ? this._sanitizePredatorRadiusGene(p1.predatorRadiusGene) / config.PREDATOR_RADIUS_GENE_MAX
                : p1ExertionClamped;
            const maxOverlaps = Math.max(1, Math.floor(Number(config.PREDATOR_SELF_DAMAGE_MAX_OVERLAPS_PER_TICK) || 1));
            const overlapFactor = Math.min(selfOverlaps, maxOverlaps);
            const damagePerOverlap = (Number(config.PREDATOR_SELF_DAMAGE_BASE) || 0)
                + ((Number(config.PREDATOR_SELF_DAMAGE_MAX_BONUS) || 0) * exertion);
            const totalSelfDamage = Math.min(this.creatureEnergy, damagePerOverlap * overlapFactor * tissueActivity(p1));
            if (totalSelfDamage > 0) {
                this.creatureEnergy -= totalSelfDamage;
                if (config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES) spendLocal(this,p1,totalSelfDamage);
            }
        }
    }

    _checkMeshStability() {
        const edgeClamp = this._applyEdgeLengthHardCap();
        if (edgeClamp.clamped > 0) {
            this.edgeLengthClampEvents += edgeClamp.clamped;
            this.edgeLengthClampTotalCorrection += edgeClamp.totalCorrection;
            this.edgeLengthClampMaxRatioBefore = Math.max(this.edgeLengthClampMaxRatioBefore, edgeClamp.maxRatioBefore || 0);
        }

        // Final Instability Checks: Springs and Span
        const localMaxSpringStretchFactor = config.MAX_SPRING_STRETCH_FACTOR;
        const localMaxSpanPerPointFactor = config.MAX_SPAN_PER_POINT_FACTOR;
        const killOnSpringOverstretch = config.SPRING_OVERSTRETCH_KILL_ENABLED === true;

        if (killOnSpringOverstretch) {
            for (const spring of this.springs) {
                // const currentLength = spring.p1.pos.sub(spring.p2.pos).mag();
                this._tempVec1.copyFrom(spring.p1.pos).subInPlace(spring.p2.pos);
                const currentLength = this._tempVec1.mag();
                if (currentLength > spring.restLength * localMaxSpringStretchFactor) {
                    this._markUnstable('physics_spring_overstretch');
                    // console.warn(...)
                    return false;
                }
            }
        }

        if (this.massPoints.length > 2) {
            const bbox = this.getBoundingBox();
            if (bbox.width > this.massPoints.length * localMaxSpanPerPointFactor ||
                bbox.height > this.massPoints.length * localMaxSpanPerPointFactor) {
                this._markUnstable('physics_span_exceeded');
                // console.warn(...)
                return false;
            }
        }

        return true;
    }

    _eatParticle(point, particle, activity, dyeState, eaterDyeScale, limited, passive, grid) {
        if (limited) {
            point.feedingContact = true;
            // A full animal still touches the disk. Observe it before
            // rejecting the transfer or shrinking the remaining food.
            noteFeeding(this, TOUCH);
            grid.observeFood?.contact?.(this, point, particle);
            // A replay can isolate one mouth's contribution. Contact
            // still occurred. Leave the unconsumed particle intact.
            if (grid.blockLooseUptake?.(this, point, particle)) return eaterDyeScale;
            if (this.creatureEnergy >= this.currentMaxEnergy) return eaterDyeScale;
        } else {
            particle.isEaten = true;
            particle.life = 0;
        }

        let energyGain = config.ENERGY_PER_PARTICLE;
        if (config.EVOLUTION_RULES >= PLANKTON_RULES) {
            const field = runtimeState.fluidField;
            const i = field.IX(Math.floor(point.pos.x / field.scaleX), Math.floor(point.pos.y / field.scaleY));
            // A dedicated mouth separates a clump before digestion. Link
            // pores process it intact. Scraps carry their original value.
            const mass = particle.planktonEnergy !== undefined ? grainMass(config.EVOLUTION_RULES, field.land) : 1;
            energyGain *= mass * transport(this.surfaceGenes, this.tunedDepth, field.depthField[i], foodConcentration(particle) / mass);
        } else if (this.nutrientField && runtimeState.fluidField) {
            const particleGx = Math.floor(particle.pos.x / runtimeState.fluidField.scaleX);
            const particleGy = Math.floor(particle.pos.y / runtimeState.fluidField.scaleY);
            const nutrientIdxAtParticle = runtimeState.fluidField.IX(particleGx, particleGy);
            const baseNutrientValueAtParticle = this.nutrientField[nutrientIdxAtParticle] !== undefined ? this.nutrientField[nutrientIdxAtParticle] : 1.0;
            const effectiveNutrientAtParticle = baseNutrientValueAtParticle * config.globalNutrientMultiplier;
            const n = Math.max(config.MIN_NUTRIENT_VALUE, effectiveNutrientAtParticle);
            const field = runtimeState.fluidField;
            if (config.EVOLUTION_RULES >= MEMBRANE_RULES && field.depthField && this.surfaceGenes) {
                // The particle supplies material. The mouth's own location sets pressure.
                const i = field.IX(Math.floor(point.pos.x / field.scaleX), Math.floor(point.pos.y / field.scaleY));
                energyGain *= transport(this.surfaceGenes, this.tunedDepth, field.depthField[i], n);
            } else energyGain *= n;
        }
        eaterDyeScale ??= this._resolveDyeEffectScale(dyeState, {
            affinityKey: 'EATER',
            weight: Math.max(0, Number(config.DYE_EATER_EFFECT_WEIGHT) || 0.65)
        });
        energyGain *= eaterDyeScale;
        if (config.EVOLUTION_RULES >= SURFACE_RULES && point.shell) energyGain *= 1 - .3 * point.shell;
        if (limited) {
            energyGain = takeFood(particle, energyGain, this.creatureEnergy, this.currentMaxEnergy, activity);
            if (!(energyGain > 0)) return eaterDyeScale;
        } else if (config.EVOLUTION_RULES >= 9 && particle.detritusEnergy !== undefined) {
            energyGain = Math.min(energyGain, Math.max(0, particle.detritusEnergy));
        }
        const beforeMeal = this.creatureEnergy;
        this.creatureEnergy = Math.min(this.currentMaxEnergy, beforeMeal + energyGain);
        this.energyGainedFromEating += energyGain;
        if (config.EVOLUTION_RULES >= PROVISION_RULES) packMeal(this, 'particles', energyGain);
        // Packed material counts as food acquired, but cannot power the mouth.
        if (config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES)
            creditLocal(this, point, this.creatureEnergy - beforeMeal);
        // A particle can pay out in small bites over many ticks.
        // Offline observers need the exact object before removal.
        if (energyGain > 0) {
            noteFeeding(this, ATE);
            this.onParticleBite?.(point, particle, energyGain);
            if (config.EVOLUTION_RULES >= RECEPTOR_RULES)
                this.spatialGrid.observeFood?.bite(this, point, particle, energyGain);
            if (passive) receiveMeal(point, energyGain, grid.surfaceTick,
                particle.detritusEnergy !== undefined ? 'remains' : 'plankton');
        }
        return eaterDyeScale;
    }

    _applyFieldForce(p1, grid) {
        if (config.FIELD_ORGANS_ENABLED === false) return;
        // Apply the same available effort as the energy budget, even
        // between decisions. Preserve the stored command and older saves.
        const p1Exertion = (p1.currentExertionLevel || 0) * (config.EVOLUTION_RULES >= AGING_FIELD_RULES
            ? this._getNodeSenescenceScale(p1) * localPower(p1) : localPower(p1));
        if (!(p1Exertion > 0.01)) return;
        const split = grid.pointCounts, bounds = grid.contactBounds;
        const cols = config.GRID_COLS, rows = config.GRID_ROWS, size = config.GRID_CELL_SIZE;
        const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
        const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
        const x = p1.pos.x, y = p1.pos.y;
        const p1Gx = Math.max(0, Math.min(cols - 1, Math.floor(x / size)));
        const p1Gy = Math.max(0, Math.min(rows - 1, Math.floor(y / size)));
        let nearestForeignPoint = null, nearestForeignBody = null;
        const isAttractor = p1.nodeType === NodeType.ATTRACTOR;

        const radiusMultiplier = isAttractor
            ? config.ATTRACTION_RADIUS_MULTIPLIER_BASE + config.ATTRACTION_RADIUS_MULTIPLIER_MAX_BONUS * p1Exertion
            : config.REPULSION_RADIUS_MULTIPLIER_BASE + config.REPULSION_RADIUS_MULTIPLIER_MAX_BONUS * p1Exertion;
        const interactionRadius = p1.radius * radiusMultiplier;
        let min_dist_sq = interactionRadius * interactionRadius;
        const reach = Math.ceil(interactionRadius / size);
        const left = Math.max(0, p1Gx - reach), right = Math.min(cols - 1, p1Gx + reach);
        const top = Math.max(0, p1Gy - reach), bottom = Math.min(rows - 1, p1Gy + reach);
        const scan = interactionRadius + (grid.contactExtent || 0);
        const count = periodic && nearJoin(grid,x,y,scan,config)
            ? binRuns(contactRuns,x-scan,y-scan,x+scan,y+scan,width,height,size) : 0;
        for (let gy = count ? 0 : top; count ? gy < count : gy <= bottom; gy += count ? 2 : 1) {
            const row = gy * cols;
            const stop = count ? contactRuns[gy+1] : row + right;
            for (let cell = count ? contactRuns[gy] : row + left; cell <= stop; cell++) {
                const end = split ? split[cell] : grid[cell]?.length;
                if (!end) continue;
                // Only strictly nearer points can replace the first
                // match. The old bucket follows already moved points.
                if (bounds && !count) {
                    const k = cell * 5;
                    const dx = Math.max(0, bounds[k] - x, x - bounds[k + 1]);
                    const dy = Math.max(0, bounds[k + 2] - y, y - bounds[k + 3]);
                    if (dx * dx + dy * dy >= min_dist_sq) continue;
                }
                const bucket = grid[cell];
                // Entries from a single body are contiguous in the opening grid.
                if (split && bucket[0].bodyRef === this && bucket[end-1].bodyRef === this) continue;
                for (let k = 0; k < end; k++) {
                    const item = bucket[k];
                    if (!split && item.type !== 'softbody_point') continue;
                    if (item.bodyRef === this) continue;
                    const candidate = item.pointRef;
                    const pos = bounds ? item : candidate.pos;
                    const dx = count ? wrapDelta(x - pos.x,width) : x - pos.x;
                    const dy = count ? wrapDelta(y - pos.y,height) : y - pos.y;
                    const distSq = dx * dx + dy * dy;
                    // An opening charge may have killed this neighbor.
                    // Resolve it before choosing the nearest living target.
                    if (distSq < min_dist_sq) grid.pendingBodies?.beforeContact(item.bodyRef);
                    if (distSq < min_dist_sq && !item.bodyRef.isUnstable && !candidate.detached) {
                        min_dist_sq = distSq;
                        nearestForeignPoint = candidate;
                        nearestForeignBody = item.bodyRef;
                    }
                }
            }
        }

        if (nearestForeignPoint) {
            const maxForce = isAttractor ? config.ATTRACTOR_MAX_FORCE : config.REPULSOR_MAX_FORCE;
            const forceMagnitude = p1Exertion * maxForce * (1.0 - (Math.sqrt(min_dist_sq) / interactionRadius));
            const finalForceMagnitude = isAttractor ? -forceMagnitude : forceMagnitude;

            const forceDir = this._tempVec2.copyFrom(p1.pos).subInPlace(nearestForeignPoint.pos);
            if (count) {
                forceDir.x = wrapDelta(forceDir.x, width);
                forceDir.y = wrapDelta(forceDir.y, height);
            }
            forceDir.normalizeInPlace();
            const forceOnP1 = forceDir.mulInPlace(finalForceMagnitude);

            // A replay can withhold just this force after paying
            // for the field. Observe only actual nonzero writes.
            const activeForce = (!p1.isFixed || !nearestForeignPoint.isFixed) && (forceOnP1.x || forceOnP1.y);
            if (!activeForce || !grid.omitFieldForce?.(this,p1,nearestForeignBody,nearestForeignPoint,
                    forceOnP1.x,forceOnP1.y,p1Exertion,interactionRadius)) {
                if (!p1.isFixed) p1.applyForce(forceOnP1);
                if (!nearestForeignPoint.isFixed) nearestForeignPoint.applyForce(forceOnP1.clone().mulInPlace(-1));
                if (grid.observeFieldForce && activeForce) {
                    grid.observeFieldForce(this,p1,nearestForeignBody,nearestForeignPoint,
                        forceOnP1.x,forceOnP1.y,p1Exertion,interactionRadius);
                }
            }
        }
    }

    // Before retractable teeth, a fang could bite or damage its own cells
    // on its owner's turn. Later worlds handle strikes after all turns.
    _settleEarlyContacts(dyeState) {
        let predatorDyeScale;

        // Inter-body repulsion & Predation
        // Use this._tempVec1 for diff, and this._tempVec2 for forceDir/repulsionForce
        const tempDiffVec = this._tempVec1; 
        const tempForceVec = this._tempVec2;
        const grid = this.spatialGrid, split = grid?.pointCounts;
        const bounds = grid?.contactBounds;
        const cols = config.GRID_COLS, rows = config.GRID_ROWS, size = config.GRID_CELL_SIZE;

        const passive = config.EVOLUTION_RULES >= 61;
        const limited = config.EVOLUTION_RULES >= 66;
        // Under rules 68 all body impacts are solved together at the end
        // of integration. Keep the ordered prey search for passive fangs.
        const coupled = config.EVOLUTION_RULES >= 68;
        const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
        const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
        const candidates = coupled ? null : contactCandidates(this, grid, bounds, split, size, cols, rows);
        for (let i_p1 = 0; i_p1 < this.massPoints.length; i_p1++) {
            const p1 = this.massPoints[i_p1];
            // Coupled contact is resolved for the entire mesh later. Only
            // field organs and feeders have work here in those worlds.
            if (coupled && p1.nodeType !== NodeType.ATTRACTOR && p1.nodeType !== NodeType.REPULSOR &&
                p1.nodeType !== NodeType.PREDATOR && p1.nodeType !== NodeType.EATER) continue;
            const x = p1.pos.x, y = p1.pos.y;
            const p1Gx = Math.max(0, Math.min(cols - 1, Math.floor(x / size)));
            const p1Gy = Math.max(0, Math.min(rows - 1, Math.floor(y / size)));

            if (p1.nodeType === NodeType.ATTRACTOR || p1.nodeType === NodeType.REPULSOR)
                this._applyFieldForce(p1, grid);

            const contactFang = passive && p1.nodeType === NodeType.PREDATOR;
            const directional = contactFang && config.EVOLUTION_RULES >= SURFACE_RULES;
            let tooth;
            if (passive && (contactFang || p1.nodeType === NodeType.EATER)) {
                p1.fedLastTick = false;
                if (config.EVOLUTION_RULES >= UPTAKE_RULES) p1.intakeLastTick = 0;
                if (limited) p1.feedingContact = false;
            }
            if ((coupled || p1.isFixed) && !contactFang) continue;
            if (contactFang && config.EVOLUTION_RULES >= FANG_PASS_RULES) {
                // Earlier rules resolve only foreign strikes at the end pose.
                this._fangSelfDamage(p1, i_p1, true, 0, 0);
                continue;
            }

            const p1ExertionClamped = Math.max(0, Math.min(1, Number(p1.currentExertionLevel) || 0));
            const eaterPenaltyArmed = !passive && p1.nodeType === NodeType.EATER && p1ExertionClamped > 0.01;
            let foreignTouches = 0, eaterTouchedForeignPoints = null;
            const predationRadius = !passive && p1.nodeType === NodeType.PREDATOR ? this._computePredatorRadius(p1) : 0;
            const predationRadiusSq = predationRadius * predationRadius;
            // A viewer may compare a fresh bite against the same indexed
            // targets before this fang draws energy. No observer in batch runs.
            const finishBite = !passive && p1.nodeType === NodeType.PREDATOR && (p1.__actuationEvaluatedThisTick & NODE_EVALUATED) &&
                grid?.observeBite?.(this, p1, i_p1, predationRadius, p1Gx, p1Gy, cols, rows);

            // The pooled three-by-three list is exact for ordinary-sized
            // contacts. Widen only when a large or already moved endpoint
            // can reach farther. Hand-built grids lack the extent bound.
            const reachFactor = directional ? TOOTH_REACH : config.BODY_REPULSION_RADIUS_FACTOR;
            const span = passive ? Math.max(1, Math.ceil(((grid.contactExtent ?? Infinity) +
                p1.radius * reachFactor) / size)) : 1;
            const list = span === 1 && candidates && predationRadius <= candidates.limit ? candidates : null;
            let cursor = 0;
            const left = Math.max(0, p1Gx - span), right = Math.min(cols - 1, p1Gx + span);
            const top = Math.max(0, p1Gy - span), bottom = Math.min(rows - 1, p1Gy + span);
            const scan = Math.min(span * size, Math.max(width,height));
            const count = periodic && nearJoin(grid,x,y,scan,config)
                ? binRuns(contactRuns,x-scan,y-scan,x+scan,y+scan,width,height,size) : 0;
            for (let gy = count ? 0 : top; count ? gy < count : gy <= bottom; gy += count ? 2 : 1) {
                const row = gy * cols;
                const first = count ? contactRuns[gy] : list ? list.cells[cursor] : row + left;
                const stop = count ? contactRuns[gy+1] : row + right;
                if (first >= grid.length) break;
                for (let cell = first; cell <= stop; cell = list ? list.cells[++cursor] : cell + 1) {
                    if (!count && cell < row + left) continue;
                    const begin = list ? list.slots[cursor] : 0;
                    const end = list ? begin + 1 : split ? split[cell] : grid[cell]?.length;
                    if (!end) continue;
                    // These bounds include every live endpoint in the original
                    // bucket, even if an earlier body crossed a cell boundary.
                    if (!count && !list && bounds) {
                        const k = cell * 5;
                        const radius = directional ? p1.radius * TOOTH_REACH + bounds[k + 4]
                            : Math.max(predationRadius, (p1.radius + bounds[k + 4]) * config.BODY_REPULSION_RADIUS_FACTOR);
                        if (bounds[k] - x > radius || x - bounds[k + 1] > radius ||
                            bounds[k + 2] - y > radius || y - bounds[k + 3] > radius) continue;
                    }
                    const bucket = grid[cell];
                    // A body's entries are contiguous in a freshly built bucket.
                    if (!list && split && bucket[0].bodyRef === this && bucket[end - 1].bodyRef === this) continue;
                    for (let k = begin; k < end; k++) {
                        const item = bucket[k];
                        if (!split && item.type !== 'softbody_point') continue;
                        if (item.bodyRef === this) continue;
                        const p2 = item.pointRef;
                        const pos = bounds ? item : p2.pos;
                        const dx = count ? wrapDelta(x - pos.x,width) : x - pos.x;
                        const dy = count ? wrapDelta(y - pos.y,height) : y - pos.y;
                        const distSq = dx * dx + dy * dy;
                        if (directional) {
                            const radius = bounds ? item.radius : p2.radius;
                            const envelope = p1.radius * TOOTH_REACH + radius;
                            if (distSq <= envelope * envelope && !p2.detached && !item.bodyRef.isUnstable) {
                                tooth ??= toothAxis(this, p1, this._sanitizePredatorRadiusGene(p1.predatorRadiusGene) /
                                    config.PREDATOR_RADIUS_GENE_MAX);
                                considerSurface(tooth, item, -dx, -dy, distSq, radius);
                            }
                            continue;
                        }
                        const reach = (p1.radius + (bounds ? item.radius : p2.radius)) * config.BODY_REPULSION_RADIUS_FACTOR;
                        const touching = distSq < reach * reach;
                        // A fang keeps its existing capture envelope even
                        // when the mechanical response uses the solid core.
                        const feeding = contactFang ? touching : distSq < predationRadiusSq;
                        if ((!touching && !feeding) || (p2.isFixed && !contactFang) || p2.detached) continue;

                        if (!coupled && touching && distSq > 0.0001 && (!contactFang || (!p1.isFixed && !p2.isFixed))) {
                            const dist = Math.sqrt(distSq);
                            const magnitude = config.BODY_REPULSION_STRENGTH * (reach - dist) * 0.5;
                            tempForceVec.x = dx / dist * magnitude;
                            tempForceVec.y = dy / dist * magnitude;
                            p1.applyForce(tempForceVec);
                        }
                        if (touching && eaterPenaltyArmed) {
                            // Each indexed point occurs once. Hand-built grids
                            // retain the original deduplication for repeated refs.
                            if (split) foreignTouches++;
                            else (eaterTouchedForeignPoints ??= new Set()).add(p2);
                        }
                        if (feeding) {
                            if (limited) {
                                p1.feedingContact = true;
                                if (this.creatureEnergy >= this.currentMaxEnergy) continue;
                            }
                            // Each predator organ may draw from each prey once per tick.
                            const prey = item.bodyRef;
                            const key = `${i_p1}:${prey.id}`;
                            if (this.preyPredatedThisTick.has(key)) continue;
                            predatorDyeScale ??= this._resolveDyeEffectScale(dyeState, {
                                affinityKey: 'PREDATOR',
                                weight: Math.max(0, Number(config.DYE_PREDATOR_EFFECT_WEIGHT) || 0.65)
                            });
                            // The inherited tooth dimension now scales the
                            // transfer at contact, never a remote capture radius.
                            const strength = contactFang
                                ? this._sanitizePredatorRadiusGene(p1.predatorRadiusGene) / config.PREDATOR_RADIUS_GENE_MAX
                                : p1ExertionClamped;
                            const sap = (config.ENERGY_SAPPED_PER_PREDATION_BASE +
                                config.ENERGY_SAPPED_PER_PREDATION_MAX_BONUS * strength) * predatorDyeScale;
                            const energy = limited
                                ? Math.min(prey.creatureEnergy, sap, this.currentMaxEnergy - this.creatureEnergy)
                                : Math.min(prey.creatureEnergy, sap);
                            if (energy > 0 && (!limited || this.creatureEnergy + energy > this.creatureEnergy)) {
                                prey.creatureEnergy -= energy;
                                this.creatureEnergy = Math.min(this.currentMaxEnergy, this.creatureEnergy + energy);
                                this.energyGainedFromPredation += energy;
                                // Give observers the exact pair selected by this scan. Later
                                // positions may have moved, especially across a periodic seam.
                                if (limited) grid.observeExchange?.(this, prey, energy, p1, p2,
                                    distSq, p1.radius + (bounds ? item.radius : p2.radius));
                                this.preyPredatedThisTick.add(key);
                                if (contactFang) p1.fedLastTick = true;
                            }
                        }
                    }
                }
            }

            if (tooth?.item && exposed(tooth, this, p1, runtimeState.fluidField?.reefs)) {
                predatorDyeScale ??= this._resolveDyeEffectScale(dyeState, {
                    affinityKey: 'PREDATOR',
                    weight: Math.max(0, Number(config.DYE_PREDATOR_EFFECT_WEIGHT) || 0.65)
                });
                const sap = (config.ENERGY_SAPPED_PER_PREDATION_BASE +
                    config.ENERGY_SAPPED_PER_PREDATION_MAX_BONUS * tooth.strength) * predatorDyeScale;
                strike(tooth, this, p1, grid, sap);
            }

            if (p1.nodeType === NodeType.PREDATOR) {
                if (finishBite) finishBite();
                if (contactFang || predationRadius > 0) {
                    this._fangSelfDamage(p1, i_p1, contactFang, predationRadius, p1ExertionClamped);
                }
            }

            if (eaterPenaltyArmed) {
                let eaterSelfTouches = 0;
                for (let selfIdx = 0; selfIdx < this.massPoints.length; selfIdx++) {
                    if (selfIdx === i_p1) continue;
                    const selfPoint = this.massPoints[selfIdx];
                    if (!selfPoint) continue;

                    tempDiffVec.copyFrom(p1.pos).subInPlace(selfPoint.pos);
                    const selfDistSq = tempDiffVec.magSq();
                    const selfInteractionRadius = (p1.radius + selfPoint.radius) * config.BODY_REPULSION_RADIUS_FACTOR;
                    if (selfDistSq < selfInteractionRadius * selfInteractionRadius) {
                        eaterSelfTouches += 1;
                    }
                }

                if (eaterTouchedForeignPoints) foreignTouches = eaterTouchedForeignPoints.size;
                const totalTouches = eaterSelfTouches + foreignTouches;
                if (totalTouches > 0) {
                    const maxOverlaps = Math.max(1, Math.floor(Number(config.PREDATOR_SELF_DAMAGE_MAX_OVERLAPS_PER_TICK) || 1));
                    const overlapFactor = Math.min(totalTouches, maxOverlaps);
                    const damagePerOverlap = (Number(config.PREDATOR_SELF_DAMAGE_BASE) || 0)
                        + ((Number(config.PREDATOR_SELF_DAMAGE_MAX_BONUS) || 0) * p1ExertionClamped);
                    const totalContactPenalty = Math.min(this.creatureEnergy, damagePerOverlap * overlapFactor);
                    if (totalContactPenalty > 0) {
                        this.creatureEnergy -= totalContactPenalty;
                    }
                }
            }
        }
    }

    _searchParticleMeals(dyeState, limited, passive, grid) {
        let eaterDyeScale;
        const split = grid?.pointCounts;
        const cols = config.GRID_COLS, size = config.GRID_CELL_SIZE;
        const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
        const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
        for (let point of this.massPoints) {
            if (!passive && point.isFixed) continue;
            if (point.nodeType === NodeType.EATER) {
                const activity = feedingActivity(point);
                if (!activity) continue;
                const pointExertion = point.currentExertionLevel || 0;
                const effectiveEatingRadiusMultiplier = config.EATING_RADIUS_MULTIPLIER_BASE + (config.EATING_RADIUS_MULTIPLIER_MAX_BONUS * pointExertion);
                // Search with the largest possible food disk, then test the
                // actual particle radius. Include particles across bucket edges.
                const radius = feedingRadius(point.radius, this.surfaceGenes?.fringe, config.EVOLUTION_RULES);
                const eatingRadius = passive ? radius + MAX_PARTICLE_RADIUS
                    : point.radius * effectiveEatingRadiusMultiplier;
                const eatingRadiusSq = eatingRadius * eatingRadius;

                // Determine the grid cell range to check based on eatingRadius
                const eaterGxMin = Math.max(0, Math.floor((point.pos.x - eatingRadius) / config.GRID_CELL_SIZE));
                const eaterGxMax = Math.min(config.GRID_COLS - 1, Math.floor((point.pos.x + eatingRadius) / config.GRID_CELL_SIZE));
                const eaterGyMin = Math.max(0, Math.floor((point.pos.y - eatingRadius) / config.GRID_CELL_SIZE));
                const eaterGyMax = Math.min(config.GRID_ROWS - 1, Math.floor((point.pos.y + eatingRadius) / config.GRID_CELL_SIZE));

                const x = point.pos.x, y = point.pos.y;
                const count = periodic && (x < eatingRadius || x + eatingRadius >= width ||
                    y < eatingRadius || y + eatingRadius >= height)
                    ? binRuns(contactRuns,x-eatingRadius,y-eatingRadius,x+eatingRadius,y+eatingRadius,width,height,size) : 0;
                for (let gy = count ? 0 : eaterGyMin; count ? gy < count : gy <= eaterGyMax; gy += count ? 2 : 1) {
                    const first = count ? contactRuns[gy] : eaterGxMin + gy * cols;
                    const last = count ? contactRuns[gy+1] : eaterGxMax + gy * cols;
                    for (let cellIndex = first; cellIndex <= last; cellIndex++) {
                        const cellBucket = grid[cellIndex];
                        if (cellBucket?.length) {
                            const start = split ? split[cellIndex] : 0;
                            for (let k = cellBucket.length - 1; k >= start; k--) {
                                const item = cellBucket[k];
                                if (split || item.type === 'particle') {
                                    const particle = item.particleRef;
                                    if (particle.life > 0 && !particle.isEaten) {
                                        // Squared distance avoids a square root in the particle loop.
                                        this._tempVec1.copyFrom(point.pos).subInPlace(particle.pos);
                                        if (count) {
                                            this._tempVec1.x = wrapDelta(this._tempVec1.x, width);
                                            this._tempVec1.y = wrapDelta(this._tempVec1.y, height);
                                        }
                                        const distSq = this._tempVec1.magSq();
                                        const reach = passive ? radius + (particle.radius ?? 0) : eatingRadius;
                                        if (passive ? distSq <= reach * reach : distSq < eatingRadiusSq) {
                                            eaterDyeScale = this._eatParticle(point,particle,activity,
                                                dyeState,eaterDyeScale,limited,passive,grid);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        return eaterDyeScale;
    }

    _finalizeUpdateAndCheckStability(dt, scatter, checkedMesh = false, geometry) {
        if (!(this.preyPredatedThisTick instanceof Set)) this.preyPredatedThisTick = new Set();
        if (this.preyPredatedThisTick.size) this.preyPredatedThisTick.clear(); // Keyed by "predatorPointIndex:preyBodyId" for this body's current tick
        if (this.isUnstable) return;

        const dyeState = this._getDyeEcologyStateAtBodyCenter(true, geometry?.center);
        const grid = this.spatialGrid;
        const passive = config.EVOLUTION_RULES >= 61;
        const limited = config.EVOLUTION_RULES >= 66;
        // Inspect the actual post-integration pose before a meal can shrink a particle.
        if (this.numEaterNodes) grid?.observeFood?.feeding?.(this);
        if (config.EVOLUTION_RULES >= FANG_CONTROL_RULES) {
            // A verified mesh supplies just the active organ references in
            // their original order. Unstaged or edited bodies scan live cells.
            for (const point of geometry?.interactionPoints ?? this.massPoints) {
                const type = point.nodeType;
                if (type === NodeType.ATTRACTOR || type === NodeType.REPULSOR) {
                    if (!grid.pairedFields) this._applyFieldForce(point, grid);
                } else if (type === NodeType.PREDATOR || type === NodeType.EATER) {
                    point.fedLastTick = false;
                    point.intakeLastTick = 0;
                    point.feedingContact = false;
                }
            }
        } else this._settleEarlyContacts(dyeState);

        let eaterDyeScale;
        // Activity is sampled once per mouth, before its first candidate.
        // A preceding node or creature can still shrink or consume a grain.
        const meals = geometry?.meals;
        if (meals) {
            const { data, particles, first, start } = meals;
            let point, activity;
            for (let j=first; j<start; j+=4) {
                const mouth = this.massPoints[data[j]];
                if (point !== mouth) {
                    point = mouth;
                    activity = feedingActivity(point);
                }
                if (!activity) continue;
                const particle = particles[data[j+1]];
                if (!(particle.life>0) || particle.isEaten) continue;
                const reach = feedingRadius(point.radius, this.surfaceGenes?.fringe, config.EVOLUTION_RULES) + (particle.radius ?? 0);
                if (data[j+3] <= reach*reach)
                    eaterDyeScale = this._eatParticle(point,particle,activity,dyeState,eaterDyeScale,limited,passive,grid);
            }
        } else eaterDyeScale = this._searchParticleMeals(dyeState, limited, passive, grid);
        if (this.isUnstable) return; 

        if (config.EVOLUTION_RULES >= MOUTH_LINK_RULES)
            feedLinks(this, runtimeState.fluidField, config, dyeState, eaterDyeScale, meals);

        if (!checkedMesh) {
            if (!this._checkMeshStability()) return;
        } else if (config.EDGE_LENGTH_HARD_CAP_ENABLED !== false || config.SPRING_OVERSTRETCH_KILL_ENABLED === true) {
            // Preserve the last scratch vector left by the ordinary scan.
            const last = this.springs[this.springs.length-1];
            this._tempVec1.copyFrom(last.p1.pos).subInPlace(last.p2.pos);
        }

        this.ticksSinceBirth++;
        this.absoluteAgeTicks = Math.max(0, Math.floor(Number(this.absoluteAgeTicks) || 0) + 1);
        if (this.ticksSinceLastReproduction != null && Number.isFinite(Number(this.ticksSinceLastReproduction))) {
            this.ticksSinceLastReproduction = Math.max(0, Math.floor(Number(this.ticksSinceLastReproduction) + 1));
        }

        const agedOutNodes = this._applyNodeAgingAndSenescence(scatter);
        if (agedOutNodes > 0) {
            this._recountNodeTypeCaches();
            if (config.SENSORY_CONTROL) this.initializeBrain();
            this.calculateCurrentMaxEnergy();
            if (this.massPoints.length <= 0) {
                this._markUnstable('node_old_age_exhaustion');
                return;
            }
        }

        if (this.ticksSinceBirth > this.effectiveReproductionCooldown) { // Use effective cooldown
            this.canReproduce = true;
        }
    }

    getAverageStiffness() {
        if (this.springs.length === 0) return 0;
        const nonRigidSprings = this.springs.filter(s => !s.isRigid);
        if (nonRigidSprings.length === 0) return config.RIGID_SPRING_STIFFNESS;
        const totalStiffness = nonRigidSprings.reduce((sum, spring) => sum + spring.stiffness, 0);
        return totalStiffness / nonRigidSprings.length;
    }

    getAverageDamping() {
        if (this.springs.length === 0) return 0;
        const nonRigidSprings = this.springs.filter(s => !s.isRigid);
        if (nonRigidSprings.length === 0) return config.RIGID_SPRING_DAMPING;
        const totalDamping = nonRigidSprings.reduce((sum, spring) => sum + spring.dampingFactor, 0);
        return totalDamping / nonRigidSprings.length;
    }

    _updateJetAndSwimmerFluidSensor(fluidFieldRef) {
        if (!fluidFieldRef) return;

        const safeScaleX = Math.max(1e-6, Number(fluidFieldRef.scaleX) || 1);
        const safeScaleY = Math.max(1e-6, Number(fluidFieldRef.scaleY) || 1);
        const hasIX = typeof fluidFieldRef.IX === 'function';

        this.massPoints.forEach(point => {
            if (point.nodeType !== NodeType.JET && point.nodeType !== NodeType.SWIMMER) return;

            let fluidVelX = 0;
            let fluidVelY = 0;

            const fluidGridX = Math.floor(point.pos.x / safeScaleX);
            const fluidGridY = Math.floor(point.pos.y / safeScaleY);
            const idx = hasIX ? fluidFieldRef.IX(fluidGridX, fluidGridY) : -1;

            if (idx >= 0 && fluidFieldRef.Vx && fluidFieldRef.Vy && idx < fluidFieldRef.Vx.length) {
                fluidVelX = Number(fluidFieldRef.Vx[idx]) || 0;
                fluidVelY = Number(fluidFieldRef.Vy[idx]) || 0;
            } else if (typeof fluidFieldRef.getVelocityAtWorld === 'function') {
                const sampled = fluidFieldRef.getVelocityAtWorld(point.pos.x, point.pos.y);
                fluidVelX = Number(sampled?.vx) || 0;
                fluidVelY = Number(sampled?.vy) || 0;
            }

            const wet = submerged(fluidFieldRef, point, idx);
            point.sensedFluidVelocity.x = fluidVelX * wet;
            point.sensedFluidVelocity.y = fluidVelY * wet;
        });
    }

    translateBody(dx, dy) {
        this.massPoints.forEach(p => {
            p.pos.x += dx;
            p.pos.y += dy;
            p.prevPos.x += dx;
            p.prevPos.y += dy;
        });
    }
    getMinX() { return Math.min(...this.massPoints.map(p => p.pos.x - p.radius)); }
    getMaxX() { return Math.max(...this.massPoints.map(p => p.pos.x + p.radius)); }
    getMinY() { return Math.min(...this.massPoints.map(p => p.pos.y - p.radius)); }
    getMaxY() { return Math.max(...this.massPoints.map(p => p.pos.y + p.radius)); }

    /**
     * Count nearby living creatures around a point for local density pressure.
     */
    _countNearbyCreatures(center, radius, reproductionIndex = null) {
        const crowd = Array.isArray(runtimeState.softBodyPopulation) ? runtimeState.softBodyPopulation : [];
        const r = Math.max(1, Number(radius) || 1);
        if (reproductionIndex) return reproductionIndex.countNearby(this, center, r);
        const rSq = r * r;
        let count = 0;

        for (const other of crowd) {
            if (!other || other === this || other.isUnstable) continue;
            const otherCenter = other.getAveragePosition ? other.getAveragePosition() : null;
            if (!otherCenter) continue;
            let dx = otherCenter.x - center.x;
            let dy = otherCenter.y - center.y;
            if (config.EVOLUTION_RULES >= PERIODIC_RULES) {
                dx = wrapDelta(dx, config.WORLD_WIDTH);
                dy = wrapDelta(dy, config.WORLD_HEIGHT);
            }
            if (dx * dx + dy * dy <= rSq) count++;
        }
        return count;
    }

    /**
     * Sample local nutrient/light values at a world position.
     */
    _sampleReproductionResourcesAt(worldX, worldY) {
        if (!runtimeState.fluidField) return null;
        const fluid = runtimeState.fluidField;
        const idx = reproductionTile(fluid, worldX, worldY);

        const nutrient = this.nutrientField && idx >= 0 && idx < this.nutrientField.length
            ? (this.nutrientField[idx] * config.globalNutrientMultiplier)
            : null;
        const light = this.lightField && idx >= 0 && idx < this.lightField.length
            ? (incidentLight(fluid, this.lightField[idx], worldX, worldY) * config.globalLightMultiplier)
            : null;

        return { idx, nutrient, light };
    }

    // A read-only check also used when recording a blocked opportunity.
    _reproductionResourceScale(center, sample = this._sampleReproductionResourcesAt(center.x, center.y)) {
        if (sample && inDeepWater(config.EVOLUTION_RULES, runtimeState.fluidField?.depthField?.[sample.idx])) return 0;
        if (!sample || sample.nutrient === null || sample.light === null) return 1;
        const stored = config.EVOLUTION_RULES >= PROVISION_RULES && this.provisions?.held > 0 &&
            this.provisions.held >= needed(sample.nutrient, config.REPRO_RESOURCE_MIN_NUTRIENT);
        const coupling = evaluateResourceCoupling({
            nutrientValue: stored ? Math.max(sample.nutrient, config.REPRO_RESOURCE_MIN_NUTRIENT) : sample.nutrient,
            lightValue: sample.light,
            minNutrient: config.REPRO_RESOURCE_MIN_NUTRIENT,
            minLight: config.REPRO_RESOURCE_MIN_LIGHT
        });
        return coupling.allow ? coupling.fertilityScale : 0;
    }

    /**
     * Debit local nutrient/light resources when offspring are produced.
     */
    _applyReproductionResourceDebitAt(worldX, worldY, carried = 0) {
        const sample = this._sampleReproductionResourcesAt(worldX, worldY);
        if (!sample) return;

        this.spatialGrid?.pendingBodies?.beforeBirth();
        applyReproductionResourceDebit({
            nutrientField: this.nutrientField,
            lightField: this.lightField,
            index: sample.idx,
            nutrientDebit: config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING - carried / FOOD_YIELD,
            lightDebit: config.REPRO_RESOURCE_LIGHT_DEBIT_PER_OFFSPRING,
            nutrientMin: config.REPRO_RESOURCE_FIELD_MIN_CLAMP,
            lightMin: config.REPRO_RESOURCE_FIELD_MIN_CLAMP
        });

        this.reproductionResourceDebitApplied += 1;
    }

    /**
     * Attempt reproduction with density-dependent fertility and local resource coupling.
     */
    reproduce({ maxOffspring = null, reproductionIndex = null, birthSpace = null, newbornGrantTrial = null } = {}) {
        if (this.failedReproductionCooldown > 0) {
            this.failedReproductionCooldown--;
            return []; // On cooldown from a previous failed attempt
        }

        if (this.isUnstable || !this.canReproduce || !config.canCreaturesReproduceGlobally) return []; // Check global flag

        // Direct calls and mismatched runtime contexts retain the reference scan.
        if (reproductionIndex?.population !== runtimeState.softBodyPopulation) reproductionIndex = null;
        const parentAvgPos = this.getAveragePosition();
        const nearbyCreatures = this._countNearbyCreatures(parentAvgPos, config.REPRO_LOCAL_DENSITY_RADIUS, reproductionIndex);
        const densityScale = computeDensityFertilityScale({
            population: Array.isArray(runtimeState.softBodyPopulation) ? runtimeState.softBodyPopulation.length : 0,
            floor: config.CREATURE_POPULATION_FLOOR,
            ceiling: config.CREATURE_POPULATION_CEILING,
            globalSoftMultiplier: config.REPRO_FERTILITY_GLOBAL_SOFT_MULTIPLIER,
            globalHardMultiplier: config.REPRO_FERTILITY_GLOBAL_HARD_MULTIPLIER,
            globalMinScale: config.REPRO_FERTILITY_GLOBAL_MIN_SCALE,
            localNeighbors: nearbyCreatures,
            localSoftNeighbors: config.REPRO_FERTILITY_LOCAL_SOFT_NEIGHBORS,
            localHardNeighbors: config.REPRO_FERTILITY_LOCAL_HARD_NEIGHBORS,
            localMinScale: config.REPRO_FERTILITY_LOCAL_MIN_SCALE
        });

        // As before, the parent samples its own location once per brood.
        // Each sibling needs a separate payment and an actual open site.
        const supply = config.EVOLUTION_RULES >= PROVISION_RULES
            ? this._sampleReproductionResourcesAt(parentAvgPos.x, parentAvgPos.y) : undefined;
        const resourceFertilityScale = this._reproductionResourceScale(parentAvgPos, supply);
        if (resourceFertilityScale === 0) {
            this.reproductionSuppressedByResources += 1;
            return [];
        }

        const dyeState = this._computeDyeEcologyStateAt(parentAvgPos.x, parentAvgPos.y);
        this.lastDyeEcologyState = dyeState;
        const dyeFertilityScale = this._resolveDyeEffectScale(dyeState, {
            weight: Math.max(0, Number(config.DYE_REPRO_EFFECT_WEIGHT) || 0.7)
        });

        const fertilityScale = Math.max(
            config.REPRO_MIN_FERTILITY_SCALE,
            Math.max(0, Math.min(1, densityScale.scale * resourceFertilityScale * dyeFertilityScale))
        );

        if (Math.random() > fertilityScale) {
            if (densityScale.scale < 1) this.reproductionSuppressedByDensity += 1;
            if (dyeFertilityScale < 1) this.reproductionSuppressedByDye += 1;
            this.reproductionSuppressedByFertilityRoll += 1;
            return [];
        }

        const energyForOneOffspring = this.currentMaxEnergy * config.OFFSPRING_INITIAL_ENERGY_SHARE; // Use currentMaxEnergy for cost basis
        const hadEnoughEnergyForAttempt = this.creatureEnergy >= energyForOneOffspring;

        let successfullyPlacedOffspring = 0;
        const offspring = [];

        // In the reference path, snapshot other centers once per parent.
        const diskPlacement = config.EVOLUTION_RULES >= 29;
        if (diskPlacement) birthSpace ??= createBirthSpace(config, runtimeState.fluidField?.reefs);
        const existingBodiesSpatialInfo = reproductionIndex || diskPlacement ? null : [];
        if (existingBodiesSpatialInfo) {
            for (const body of runtimeState.softBodyPopulation) {
                if (body !== this && !body.isUnstable) {
                    existingBodiesSpatialInfo.push({
                        center: body.getAveragePosition(),
                        radius: body.blueprintRadius
                    });
                }
            }
        }

        const carried = supply && supply.light !== null
            ? needed(supply.nutrient, config.REPRO_RESOURCE_MIN_NUTRIENT) : 0;
        // Quote only physically clear sites. A failed quote behaves like
        // a blocked site, preserving the same embryo for the remaining tries.
        let payment = carried;
        const canFund = config.EVOLUTION_RULES >= SITE_PAYMENT_RULES ? (x, y) => {
            if (!runtimeState.fluidField || !this.nutrientField) return false;
            const tile = reproductionTile(runtimeState.fluidField, x, y);
            // Check every actual nursery, including nearby placement retries.
            // Packed food can fund a dark shelf but cannot replace the shelf.
            if (inDeepWater(config.EVOLUTION_RULES, runtimeState.fluidField.depthField?.[tile])) return false;
            payment = sitePayment(carried, this.nutrientField[tile], this.provisions.held);
            return payment !== null;
        } : null;
        const maxOffspringInt = maxOffspring != null && Number.isFinite(Number(maxOffspring)) ? Math.max(0, Math.floor(Number(maxOffspring))) : null;
        const targetOffspring = (maxOffspringInt === null) ? this.numOffspring : Math.min(this.numOffspring, maxOffspringInt);

        for (let i = 0; i < targetOffspring; i++) {
            if (this.creatureEnergy < energyForOneOffspring) break; // Not enough energy for this one
            if (carried > 0 && !(this.provisions?.held >= carried)) break;

            let placedThisOffspring = false, closedSites;
            let potentialChild = null, lastX = 0, lastY = 0;
            for (let attempt = 0; attempt < config.OFFSPRING_PLACEMENT_ATTEMPTS; attempt++) {
                const angle = Math.random() * Math.PI * 2;
                const radiusOffset = this.offspringSpawnRadius * (0.5 + Math.random() * 0.5); // offspringSpawnRadius is a gene
                const offsetX = Math.cos(angle) * radiusOffset;
                const offsetY = Math.sin(angle) * radiusOffset;

                let spawnX = parentAvgPos.x + offsetX;
                let spawnY = parentAvgPos.y + offsetY;

                // One embryo per intended sibling. Trying a second site only
                // translates its current and previous positions. Earlier worlds
                // drew a new genotype and initialized a brain on every retry.
                if (potentialChild && config.EVOLUTION_RULES >= 10) {
                    potentialChild.translateBody(spawnX - lastX, spawnY - lastY);
                } else {
                    potentialChild = new SoftBody(-1, spawnX, spawnY, this);
                    potentialChild.setNutrientField(this.nutrientField);
                    potentialChild.setLightField(this.lightField);
                    potentialChild.setParticles(this.particles);
                    potentialChild.setSpatialGrid(this.spatialGrid);

                    if (potentialChild.massPoints.length === 0 || potentialChild.blueprintRadius === 0) {
                        if (config.EVOLUTION_RULES >= 10) break;
                        continue;
                    }

                    const childViability = potentialChild._evaluateBlueprintViability();
                    if (!childViability.ok) {
                        if (childViability.reasons.structure) this._bumpMutationStat('offspringViabilityRejectedStructure');
                        if (childViability.reasons.diversity) this._bumpMutationStat('offspringViabilityRejectedDiversity');
                        if (childViability.reasons.harvest) this._bumpMutationStat('offspringViabilityRejectedHarvest');
                        if (childViability.reasons.actuator) this._bumpMutationStat('offspringViabilityRejectedActuator');
                        if (config.EVOLUTION_RULES >= 10) break;
                        continue;
                    }
                }
                lastX = spawnX;
                lastY = spawnY;

                let isSpotClear = true;
                if (diskPlacement) {
                    isSpotClear = birthSpace.canPlace(potentialChild, this, runtimeState.softBodyPopulation, reproductionIndex);
                } else if (reproductionIndex) {
                    isSpotClear = reproductionIndex.isSpotClear(this, spawnX, spawnY,
                        potentialChild.blueprintRadius, config.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS);
                } else {
                    for (const otherBodyInfo of existingBodiesSpatialInfo) {
                        const distSq = (spawnX - otherBodyInfo.center.x)**2 + (spawnY - otherBodyInfo.center.y)**2;
                        const combinedRadii = potentialChild.blueprintRadius + otherBodyInfo.radius + config.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS;
                        if (distSq < combinedRadii * combinedRadii) {
                            isSpotClear = false;
                            break;
                        }
                    }
                }
                // The adult center index omits this parent and all pending
                // offspring. Allow close fits while excluding occupied tissue.
                if (!diskPlacement && isSpotClear && birthSpace) isSpotClear = birthSpace.clear(potentialChild, this);
                // Check against already spawned new offspring in this cycle
                if (!diskPlacement && isSpotClear) {
                    for (const newBorn of offspring) { // offspring contains fully created children
                        const newBornCenter = newBorn.getAveragePosition();
                        const distSq = (spawnX - newBornCenter.x)**2 + (spawnY - newBornCenter.y)**2;
                        const combinedRadii = potentialChild.blueprintRadius + newBorn.blueprintRadius + config.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS;
                        if (distSq < combinedRadii * combinedRadii) {
                            isSpotClear = false;
                            break;
                        }
                    }
                }

                if (isSpotClear && canFund) isSpotClear = canFund(spawnX, spawnY);
                // Let every ordinary sibling attempt run first. Only a completely
                // unplaced brood can use its last embryo for one nearby birth.
                if (!isSpotClear && config.EVOLUTION_RULES >= 72 && !offspring.length && i === targetOffspring - 1) {
                    const remaining = config.OFFSPRING_PLACEMENT_ATTEMPTS - attempt;
                    if (remaining <= 3) (closedSites ??= []).push({ x: spawnX, y: spawnY, angle });
                    if (remaining === 1) {
                        const site = nearbyBirth(potentialChild.massPoints, parentAvgPos, this.offspringSpawnRadius,
                            closedSites, (dx, dy, x, y) => birthSpace.canPlace(potentialChild, this,
                                runtimeState.softBodyPopulation, reproductionIndex, dx, dy) && (!canFund || canFund(x, y)));
                        if (site) {
                            potentialChild.translateBody(site.x - spawnX, site.y - spawnY);
                            spawnX = site.x;
                            spawnY = site.y;
                            isSpotClear = true;
                        }
                    }
                }

                if (isSpotClear) {
                    // Private replay experiment only. Keep the sibling gate and
                    // site search identical. An unaffordable quote spends nothing.
                    const grant = newbornGrantTrial
                        ? newbornGrantTrial(this, potentialChild, energyForOneOffspring) : energyForOneOffspring;
                    if (newbornGrantTrial && !(Number.isFinite(grant) && grant > 0 && grant <= this.creatureEnergy)) break;
                    const material = config.EVOLUTION_RULES >= LINK_RULES ? linksCost(potentialChild.springs) : 0;
                    if (material > 0) {
                        if (grant + material > this.creatureEnergy) break;
                        invest(this, material);
                    }
                    this.creatureEnergy -= grant + material;
                    if (config.RECURRENT_LEARNING) this.energyTransferredToOffspring =
                        (this.energyTransferredToOffspring || 0) + grant;
                    if (payment > 0) spendProvisions(this, potentialChild, payment);
                    this._applyReproductionResourceDebitAt(spawnX, spawnY, payment);

                    // Optimization: tempChild becomes the finalChild
                    // The world allocates a unique ID when admitting this offspring.
                    potentialChild.birthOrigin = 'reproduction_offspring';
                    potentialChild.parentBodyId = Number.isFinite(Number(this.id)) ? Number(this.id) : null;
                    potentialChild.lineageRootId = Number.isFinite(Number(this.lineageRootId))
                        ? Number(this.lineageRootId)
                        : (Number.isFinite(Number(this.id)) ? Number(this.id) : null);
                    potentialChild.generation = Math.max(0, Math.floor(Number(this.generation) || 0) + 1);
                    potentialChild.absoluteAgeTicks = 0;
                    potentialChild.reproductionEventsCompleted = 0;
                    potentialChild.ticksSinceLastReproduction = null;
                    potentialChild.creatureEnergy = grant;
                    if (config.EVOLUTION_RULES >= LATE_POLICY_RULES && config.TRANSMIT_LEARNING)
                        retainLatePolicy(potentialChild, this.id, this.brain?.brainNode?.neuronData);
                    offspring.push(potentialChild);
                    if (birthSpace) birthSpace.reserve(potentialChild);

                    successfullyPlacedOffspring++;
                    placedThisOffspring = true;
                    break; // Break from placement attempts for this offspring
                }
            }
            if (!placedThisOffspring && this.creatureEnergy < energyForOneOffspring) {
                break; // Not enough energy for further attempts for other offspring either
            }
        }

        if (successfullyPlacedOffspring > 0) {
            const beforeCost = this.creatureEnergy;
            this.creatureEnergy *= (1 - config.REPRODUCTION_ADDITIONAL_COST_FACTOR);
            if (this.creatureEnergy < 0) this.creatureEnergy = 0;
            if (config.EVOLUTION_RULES >= 15) {
                if (config.EVOLUTION_RULES >= INVESTMENT_RULES) {
                    invest(this, beforeCost - this.creatureEnergy);
                }
                const overhead = (beforeCost - this.creatureEnergy) / offspring.length;
                for (const child of offspring) buildTissue(child.massPoints, overhead +
                    (config.EVOLUTION_RULES >= LINK_RULES ? linksCost(child.springs) : 0));
            }
            this.ticksSinceBirth = 0;
            this.reproductionEventsCompleted = Math.max(0, Math.floor(Number(this.reproductionEventsCompleted) || 0) + 1);
            this.ticksSinceLastReproduction = 0;
            this.canReproduce = false;
            this.justReproduced = true; // Set the flag here
        } else if (hadEnoughEnergyForAttempt && successfullyPlacedOffspring === 0) {
            // If had enough energy but couldn't place any offspring (e.g., due to space)
            this.failedReproductionCooldown = config.FAILED_REPRODUCTION_COOLDOWN_TICKS;
        }
        return offspring;
    }

    /**
     * Compute axis-aligned bounds over all mass points (including radius).
     */
    getBoundingBox() {
        if (this.massPoints.length === 0) {
            return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
        }
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        this.massPoints.forEach(p => {
            minX = Math.min(minX, p.pos.x - p.radius);
            minY = Math.min(minY, p.pos.y - p.radius);
            maxX = Math.max(maxX, p.pos.x + p.radius);
            maxY = Math.max(maxY, p.pos.y + p.radius);
        });
        return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }

    /**
     * Return center-of-mass position approximation from current point locations.
     */
    getAveragePosition() {
        if (this.massPoints.length === 0) return new Vec2(config.WORLD_WIDTH/2, config.WORLD_HEIGHT/2);
        let sumX = 0, sumY = 0;
        for (let i = 0; i < this.massPoints.length; i++) {
            const pos = this.massPoints[i].pos;
            sumX += pos.x;
            sumY += pos.y;
        }
        return new Vec2(sumX / this.massPoints.length, sumY / this.massPoints.length);
    }

    /**
     * Return center-of-mass velocity approximation from Verlet positions.
     */
    getAverageVelocity() {
        if (this.massPoints.length === 0) return new Vec2(0,0);
        let sumVelX = 0, sumVelY = 0;
        this.massPoints.forEach(p => {
            const velX = p.pos.x - p.prevPos.x;
            const velY = p.pos.y - p.prevPos.y;
            sumVelX += velX;
            sumVelY += velY;
        });
        return new Vec2(sumVelX / this.massPoints.length, sumVelY / this.massPoints.length);
    }

    /**
     * Re-initialize/resize the creature brain after topology changes.
     *
     * This delegates to the dedicated Brain class implementation, which can
     * preserve existing weights where possible and only initialize new slices.
     */
    initializeBrain() {
        if (!this.brain) {
            this.brain = new Brain(this);
            return;
        }
        this.brain.initialize();
    }

    _findOrCreateBrainNode() {
        let brainNode = null;
        // First, try to find an already designated brain
        for (const point of this.massPoints) {
            if (point.neuronData && point.neuronData.isBrain) {
                brainNode = point;
                break;
            }
        }

        // If no brain was pre-designated, find the first NEURON type node
        if (!brainNode) {
            for (const point of this.massPoints) {
                if (point.nodeType === NodeType.NEURON) {
                    if (!point.neuronData) { // Ensure neuronData exists
                        point.neuronData = { 
                            hiddenLayerSize: config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + Math.floor(Math.random() * (config.DEFAULT_HIDDEN_LAYER_SIZE_MIN - config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + 1))
                        };
                    }
                    point.neuronData.isBrain = true;
                    brainNode = point; 
                    // Ensure other neurons are not brains
                    this.massPoints.forEach(otherP => {
                        if (otherP !== point && otherP.nodeType === NodeType.NEURON && otherP.neuronData) {
                            otherP.neuronData.isBrain = false;
                        }
                    });
                    break; 
                }
            }
        }
        return brainNode;
    }

    _calculateBrainVectorSizes(brainNode) {
        const nd = brainNode.neuronData;
        const numEmitterPoints = this.numEmitterNodes;
        const numSwimmerPoints = this.numSwimmerNodes;
        const numEaterPoints = config.EVOLUTION_RULES >= 61 ? 0 : this.numEaterNodes;
        const numPredatorPoints = hasFangOutput(config.EVOLUTION_RULES) ? this.numPredatorNodes : 0;
        const numEyeNodes = this.numEyeNodes;
        const numJetNodes = this.numJetNodes;
        const numPotentialGrabberPoints = this.numPotentialGrabberNodes;
        const numAttractorPoints = this.numAttractorNodes;
        const numRepulsorPoints = this.numRepulsorNodes;

        // console.log(`Body ${this.id} _calculateBrainVectorSizes: Using Stored Counts: E:${numEmitterPoints}, S:${numSwimmerPoints}, Ea:${numEaterPoints}, P:${numPredatorPoints}, G:${numPotentialGrabberPoints}, Ey:${numEyeNodes}`);
        nd.inputVectorSize = config.NEURAL_INPUT_SIZE_BASE +
                             (numEyeNodes * config.NEURAL_INPUTS_PER_EYE) +
                             (numSwimmerPoints * config.NEURAL_INPUTS_PER_FLUID_SENSOR) +
                             (numJetNodes * config.NEURAL_INPUTS_PER_FLUID_SENSOR) +
                             (this.springs.length * config.NEURAL_INPUTS_PER_SPRING_SENSOR);
        // console.log(`Body ${this.id} _calculateBrainVectorSizes: Counts (from stored) directly before sum: E:${numEmitterPoints}, S:${numSwimmerPoints}, Ea:${numEaterPoints}, P:${predatorPoints}, G:${numPotentialGrabberPoints}`);
        nd.outputVectorSize = (numEmitterPoints * config.NEURAL_OUTPUTS_PER_EMITTER) +
                              (numSwimmerPoints * config.NEURAL_OUTPUTS_PER_SWIMMER) +
                              (numEaterPoints * config.NEURAL_OUTPUTS_PER_EATER) +
                              (numPredatorPoints * config.NEURAL_OUTPUTS_PER_PREDATOR) +
                              (numJetNodes * config.NEURAL_OUTPUTS_PER_JET) +
                              (numPotentialGrabberPoints * config.NEURAL_OUTPUTS_PER_GRABBER_TOGGLE) +
                              (numAttractorPoints * config.NEURAL_OUTPUTS_PER_ATTRACTOR) +
                              (numRepulsorPoints * config.NEURAL_OUTPUTS_PER_REPULSOR) +
                              ((this.numFootNodes || 0) * config.NEURAL_OUTPUTS_PER_FOOT);
        // console.log(`Body ${this.id} _calculateBrainVectorSizes: Calculated nd.outputVectorSize = ${nd.outputVectorSize}`);
    }

    _initializeBrainWeightsAndBiases(brainNode) {
        const nd = brainNode.neuronData;
        if (typeof nd.hiddenLayerSize !== 'number' || nd.hiddenLayerSize < config.DEFAULT_HIDDEN_LAYER_SIZE_MIN || nd.hiddenLayerSize > config.DEFAULT_HIDDEN_LAYER_SIZE_MIN) {
            nd.hiddenLayerSize = config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + Math.floor(Math.random() * (config.DEFAULT_HIDDEN_LAYER_SIZE_MIN - config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + 1));
        }

        if (!nd.weightsIH || nd.weightsIH.length !== nd.hiddenLayerSize || (nd.weightsIH.length > 0 && nd.weightsIH[0].length !== nd.inputVectorSize) ) {
            nd.weightsIH = initializeMatrix(nd.hiddenLayerSize, nd.inputVectorSize);
            nd.biasesH = initializeVector(nd.hiddenLayerSize);
            // console.log(`Body ${this.id} brain: Initialized weightsIH/biasesH. Inputs: ${nd.inputVectorSize}, Hidden: ${nd.hiddenLayerSize}`);
        }

        if (!nd.weightsHO || nd.weightsHO.length !== nd.outputVectorSize || (nd.weightsHO.length > 0 && nd.weightsHO[0].length !== nd.hiddenLayerSize) ) {
            nd.weightsHO = initializeMatrix(nd.outputVectorSize, nd.hiddenLayerSize);
            nd.biasesO = initializeVector(nd.outputVectorSize);
            // console.log(`Body ${this.id} brain: Initialized weightsHO/biasesO. Outputs: ${nd.outputVectorSize}, Hidden: ${nd.hiddenLayerSize}`);
        }
    }

    _initializeBrainRLComponents(brainNode) {
        const nd = brainNode.neuronData;
        if (!nd.experienceBuffer) nd.experienceBuffer = [];
        if (typeof nd.framesSinceLastTrain !== 'number') nd.framesSinceLastTrain = 0; 
        if (typeof nd.previousEnergyForReward !== 'number') nd.previousEnergyForReward = this.creatureEnergy;
        if (typeof nd.previousEnergyChangeForNN !== 'number') nd.previousEnergyChangeForNN = 0; // New: For 2nd derivative input
        if (typeof nd.lastAvgNormalizedReward !== 'number') nd.lastAvgNormalizedReward = 0;
        if (typeof nd.maxExperienceBufferSize !== 'number') nd.maxExperienceBufferSize = 10;
        nd.currentFrameInputVectorWithLabels = []; // New: For UI display
        nd.currentFrameActionDetails = []; // Already exists, just ensure it's initialized
    }

    /**
     * Compute trajectory reward-to-go for legacy in-class RL updater.
     */
    calculateDiscountedRewards(rewards, gamma) {
        const discountedRewards = new Array(rewards.length);
        let runningAdd = 0;
        for (let i = rewards.length - 1; i >= 0; i--) {
            runningAdd = rewards[i] + gamma * runningAdd;
            discountedRewards[i] = runningAdd;
        }
        return discountedRewards;
    }

    /**
     * Legacy policy-gradient updater retained for compatibility with older flows.
     */
    updateBrainPolicy() {
        let brainNode = null;
        for (const point of this.massPoints) {
            if (point.neuronData && point.neuronData.isBrain) {
                brainNode = point;
                break;
            }
        }

        if (!brainNode || !brainNode.neuronData) return;
        const nd = brainNode.neuronData;

        if (!nd.experienceBuffer || nd.experienceBuffer.length < nd.maxExperienceBufferSize) {
            return; // Not enough experiences to train yet
        }

        const states = nd.experienceBuffer.map(exp => exp.state);
        const actionDetailsBatch = nd.experienceBuffer.map(exp => exp.actionDetails); // Array of arrays of actionDetail objects
        const rewards = nd.experienceBuffer.map(exp => exp.reward);

        const discountedRewards = this.calculateDiscountedRewards(rewards, config.DISCOUNT_FACTOR_GAMMA);

        // Normalize discounted rewards (optional but good practice)
        let meanDiscountedReward = 0;
        for (const r of discountedRewards) meanDiscountedReward += r;
        meanDiscountedReward /= discountedRewards.length;

        let stdDevDiscountedReward = 0;
        for (const r of discountedRewards) stdDevDiscountedReward += (r - meanDiscountedReward) ** 2;
        stdDevDiscountedReward = Math.sqrt(stdDevDiscountedReward / discountedRewards.length);

        const normalizedDiscountedRewards = discountedRewards.map(
            r => (r - meanDiscountedReward) / (stdDevDiscountedReward + 1e-6) // Add epsilon for stability
        );

        // Store the average normalized reward for diagnostics
        nd.lastAvgNormalizedReward = meanDiscountedReward; // Using mean before normalization for a more direct sense of reward scale
        // If you prefer the normalized mean: nd.lastAvgNormalizedReward = normalizedDiscountedRewards.reduce((a, b) => a + b, 0) / normalizedDiscountedRewards.length;

        // Initialize gradients for weights and biases (accumulate over the batch)
        const gradWeightsHO_acc = initializeMatrix(nd.outputVectorSize, nd.hiddenLayerSize, 0); // Initialize with zeros
        const gradBiasesO_acc = initializeVector(nd.outputVectorSize, 0);
        const gradWeightsIH_acc = initializeMatrix(nd.hiddenLayerSize, nd.inputVectorSize, 0);
        const gradBiasesH_acc = initializeVector(nd.hiddenLayerSize, 0);


        // Iterate through each trajectory/experience in the batch
        for (let t = 0; t < nd.experienceBuffer.length; t++) {
            const state_t = states[t];
            const actionDetails_t = actionDetailsBatch[t]; // This is an array of actionDetail objects for this timestep
            const G_t_normalized = normalizedDiscountedRewards[t];

            // Re-run forward pass to get hidden activations for this state_t
            // (assuming weights haven't changed *during* this batch processing)
            const hiddenLayerInputs_t = multiplyMatrixVector(nd.weightsIH, state_t);
            const hiddenLayerBiasedInputs_t = addVectors(hiddenLayerInputs_t, nd.biasesH);
            const hiddenActivations_t = hiddenLayerBiasedInputs_t.map(val => Math.tanh(val));

            // Gradients for Output Layer (weightsHO, biasesO)
            let currentActionDetailIdx = 0;
            for (let i = 0; i < nd.outputVectorSize / 2; i++) { // Iterate through 6 logical actions
                const meanOutputIdx = i * 2;
                const stdDevOutputIdx = i * 2 + 1;

                const ad = actionDetails_t[currentActionDetailIdx]; // Access detail for the current logical action

                if (!ad) { 
                    // This implies that actionDetails_t (from experience buffer) is shorter 
                    // than what outputVectorSize/2 expects. This could happen if not all 
                    // controllable points could take actions in that specific past frame 
                    // (e.g., rawOutputs array was too short for them). 
                    // We can't calculate a gradient for a missing action detail.
                    // console.warn(`Body ${this.id} updateBrainPolicy: Missing action detail at index ${currentActionDetailIdx} for timestep ${t}. Skipping this action component's gradient.`);
                    currentActionDetailIdx++; // Still need to advance to the next logical action slot
                    continue; 
                }
                currentActionDetailIdx++; // Increment after successful access and use.

                const { sampledAction, mean, stdDev } = ad;
                const grad_logProb_d_mean = (sampledAction - mean) / (stdDev * stdDev + 1e-9); 
                const grad_logProb_d_stdDev_output = (((sampledAction - mean) ** 2) - (stdDev * stdDev)) / (stdDev * stdDev * stdDev + 1e-9);

                // Error for the mean output neuron
                const error_mean = G_t_normalized * grad_logProb_d_mean;
                // Error for the stdDev output neuron (raw output from NN, before exp())
                // actualStdDev = exp(rawStdDev) + eps --> d(actualStdDev)/d(rawStdDev) approx actualStdDev
                const error_stdDev = G_t_normalized * grad_logProb_d_stdDev_output * (stdDev - 1e-6); // (stdDev-eps) is approx exp(rawStdDev)

                for (let k = 0; k < nd.hiddenLayerSize; k++) {
                    gradWeightsHO_acc[meanOutputIdx][k] += error_mean * hiddenActivations_t[k];
                    gradWeightsHO_acc[stdDevOutputIdx][k] += error_stdDev * hiddenActivations_t[k];
                }
                gradBiasesO_acc[meanOutputIdx] += error_mean;
                gradBiasesO_acc[stdDevOutputIdx] += error_stdDev;
            }

            // Gradients for Hidden Layer (weightsIH, biasesH)
            const d_tanh = (x) => 1 - x * x; // Derivative of tanh(y) is 1 - tanh(y)^2 where x = tanh(y)
            for (let h = 0; h < nd.hiddenLayerSize; h++) {
                let sum_error_weighted_HO = 0;
                for (let j = 0; j < nd.outputVectorSize; j++) {
                    // Determine if j is a mean or stdDev output to get the correct error term
                    const actionDetailIndex = Math.floor(j/2);
                    if (actionDetailIndex >= actionDetails_t.length) {
                        // This experience was recorded with a different number of actions
                        // than the current network configuration. Skip this gradient component.
                        console.warn(`Skipping gradient for output ${j} in experience ${t}: actionDetailIndex ${actionDetailIndex} out of bounds for actionDetails_t length ${actionDetails_t.length}`);
                        continue; 
                    }

                    const currentActionDetail = actionDetails_t[actionDetailIndex];
                    if (!currentActionDetail) { // Should ideally not happen if the length check passes
                        console.warn(`Skipping gradient for output ${j} in experience ${t}: currentActionDetail is undefined at index ${actionDetailIndex}`);
                        continue;
                    }

                    const error_from_output_j = (j % 2 === 0) ? 
                        G_t_normalized * (currentActionDetail.sampledAction - currentActionDetail.mean) / (currentActionDetail.stdDev**2 + 1e-9) :
                        G_t_normalized * (((currentActionDetail.sampledAction - currentActionDetail.mean)**2 - currentActionDetail.stdDev**2) / (currentActionDetail.stdDev**3 + 1e-9)) * (currentActionDetail.stdDev - 1e-6);
                    sum_error_weighted_HO += error_from_output_j * nd.weightsHO[j][h];
                }
                const error_h = sum_error_weighted_HO * d_tanh(hiddenActivations_t[h]);

                for (let i_input = 0; i_input < nd.inputVectorSize; i_input++) {
                    gradWeightsIH_acc[h][i_input] += error_h * state_t[i_input];
                }
                gradBiasesH_acc[h] += error_h;
            }
        }

        // Apply accumulated gradients (averaged over batch size implicitly by not dividing here, or explicitly divide)
        const batchSize = nd.experienceBuffer.length;
        for (let j = 0; j < nd.outputVectorSize; j++) {
            for (let k = 0; k < nd.hiddenLayerSize; k++) {
                nd.weightsHO[j][k] += config.LEARNING_RATE * gradWeightsHO_acc[j][k] / batchSize;
            }
            nd.biasesO[j] += config.LEARNING_RATE * gradBiasesO_acc[j] / batchSize;
        }
        for (let h = 0; h < nd.hiddenLayerSize; h++) {
            for (let i = 0; i < nd.inputVectorSize; i++) {
                nd.weightsIH[h][i] += config.LEARNING_RATE * gradWeightsIH_acc[h][i] / batchSize;
            }
            nd.biasesH[h] += config.LEARNING_RATE * gradBiasesH_acc[h] / batchSize;
        }

        nd.experienceBuffer = []; // Clear buffer after training
        nd.framesSinceLastTrain = 0;
        // console.log(`Body ${this.id} brain updated. Normalized G_t example: ${normalizedDiscountedRewards[0]}`);
    }

    drawSelf(ctx) {
        if (this.isUnstable) return;
        for (let spring of this.springs) spring.draw(ctx);
        for (let point of this.massPoints) point.draw(ctx);
    }

    // Helper function to find linear segments of points
    findLinearSegments(minLength, maxLength) {
        const segments = [];
        if (this.massPoints.length < minLength) return segments;

        const adjacency = new Map(); // point_index -> [neighbor_indices]
        this.massPoints.forEach((_, i) => adjacency.set(i, []));

        this.springs.forEach(spring => {
            const p1Index = this.massPoints.indexOf(spring.p1);
            const p2Index = this.massPoints.indexOf(spring.p2);
            if (p1Index !== -1 && p2Index !== -1) {
                adjacency.get(p1Index).push(p2Index);
                adjacency.get(p2Index).push(p2Index);
            }
        });

        for (let i = 0; i < this.massPoints.length; i++) {
            // Try to start a segment from each point
            // Explore paths using DFS/BFS to find linear chains
            const stack = [[i, [i]]]; // [current_point_index, path_so_far_indices]
            const visitedInPath = new Set(); // To avoid cycles in the current path being built

            while (stack.length > 0) {
                const [currentIndex, currentPathIndices] = stack.pop();
                visitedInPath.add(currentIndex);

                if (currentPathIndices.length >= minLength) {
                    segments.push(currentPathIndices.map(idx => this.massPoints[idx]));
                }

                if (currentPathIndices.length < maxLength) {
                    const neighbors = adjacency.get(currentIndex) || [];
                    for (const neighborIndex of neighbors) {
                        if (!currentPathIndices.includes(neighborIndex)) { // Avoid immediate backtracking and simple cycles
                             // Check if adding this neighbor would still constitute a "linear-enough" extension.
                             // For this version, we are more permissive: any sequence of connected points.
                            stack.push([neighborIndex, [...currentPathIndices, neighborIndex]]);
                        }
                    }
                }
            }
        }

        // Post-process to remove duplicate or fully contained sub-segments if desired, but for now, allow overlaps.
        // Ensure segments are unique point sequences if multiple paths lead to same point sequence.
        const uniqueSegments = [];
        const segmentSignatures = new Set();
        for (const seg of segments) {
            const signature = seg.map(p => this.massPoints.indexOf(p)).sort((a,b)=>a-b).join('-'); // Create a unique signature
            if(!segmentSignatures.has(signature)){
                segmentSignatures.add(signature);
                uniqueSegments.push(seg);
            }
        }
        return uniqueSegments;
    }

    exportBlueprint() {
        const blueprint = {
            version: 2,
            stiffness: this.stiffness,
            springDamping: this.springDamping,
            motorImpulseInterval: this.motorImpulseInterval,
            motorImpulseMagnitudeCap: this.motorImpulseMagnitudeCap,
            ...(this.waterCoupling !== undefined && { waterCoupling: this.waterCoupling }),
            ...(this.surfaceGenes && { surfaceGenes: { ...this.surfaceGenes } }),
            ...(this.restAxis !== undefined && { restAxis: this.restAxis }),
            emitterStrength: this.emitterStrength,
            emitterDirection: { x: this.emitterDirection.x, y: this.emitterDirection.y },
            numOffspring: this.numOffspring,
            offspringSpawnRadius: this.offspringSpawnRadius,
            pointAddChance: this.pointAddChance,
            springConnectionRadius: this.springConnectionRadius,
            reproductionEnergyThreshold: this.reproductionEnergyThreshold,
            jetMaxVelocityGene: this.jetMaxVelocityGene,
            reproductionCooldownGene: this.reproductionCooldownGene,
            defaultActivationPattern: this.defaultActivationPattern,
            defaultActivationLevel: this.defaultActivationLevel,
            defaultActivationPeriod: this.defaultActivationPeriod,
            defaultActivationPhaseOffset: this.defaultActivationPhaseOffset,
            rlAlgorithmType: this.rlAlgorithmType,
            rewardStrategy: this.rewardStrategy,
            growthGenome: this.growthGenome,
            ...(this.temporalGene && { temporalGene: { ...this.temporalGene } }),
            dyePreferredHue: this.dyePreferredHue,
            dyeHueTolerance: this.dyeHueTolerance,
            dyeResponseGain: this.dyeResponseGain,
            dyeResponseSign: this.dyeResponseSign,
            dyeNodeTypeAffinity: this.dyeNodeTypeAffinity,
            blueprintPoints: this.blueprintPoints,
            blueprintSprings: this.blueprintSprings
        };
        return blueprint;
    }
} 
