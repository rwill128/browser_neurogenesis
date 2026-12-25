import { APPETITE_RULES, PREY_SENSE_RULES } from '../classes/motionGene.mjs';
import { addStripLight, LINK_RULES } from './linkTissue.mjs';
import { SHARED_SIGHT_RULES, visualTick } from './visionTick.mjs';
import { SOLAR_RULES } from './solarBudget.mjs';
import { PAIRED_FIELD_RULES, settleFields } from './pairedFields.mjs';
import { PERIODIC_RULES, wrap } from './topology.mjs';
/**
 * Shared world-step pipeline used by both browser and node harnesses.
 *
 * This module centralizes population maintenance, reproduction, fluid stepping,
 * and spatial-grid rebuilds so both runtimes execute the same simulation path.
 */

import { NodeType } from '../classes/constants.js';
import { spawnParticle } from './initWorld.mjs';
import { POWER_RULES, prepareTissuePower } from '../classes/tissuePower.mjs';
import { LOCAL_ENERGY_RULES, openLocal } from './localEnergy.mjs';
import { circulate } from './circulation.mjs';
import { DYE_CHEMISTRY_RULES, sampleChemistry } from '../classes/dyeChemistry.mjs';
import { FANG_PASS_RULES, FangPass } from './fangPass.mjs';
import { FANG_REACH_RULES } from './fangMechanics.mjs';
import { usesFilterWeb } from '../classes/filterGenes.mjs';
import { FilterPass, reindexFilter } from './filterPass.mjs';
import { CollisionPass } from './collisions.mjs';
import { prepareCanopy, updateCanopy } from './canopy.mjs';
import { FRACTURE_RULES, advanceWounds } from './fracture.mjs';
import { severSpring } from './sever.mjs';
import { rememberCut } from './regeneration.mjs';
import { shedWound } from './woundDebris.mjs';
import { CLASP_RULES } from '../classes/claspGenes.mjs';
import { SURFACE_RULES } from '../classes/surfaceGenes.mjs';
import { withRandomSource } from './randomScope.mjs';
import { setOrganLoci } from '../classes/neuralInheritance.mjs';
import { resolveConfigViews } from './configViews.mjs';
import { stabilizeNewbornBody } from './newbornStability.mjs';
import { buildReproductionIndex, prepareReproductionIndex } from './reproductionIndex.mjs';
import { createBirthSpace } from './birthSpace.mjs';
import { budClear } from './meshClearance.mjs';
import {
  buildCreatureInteractionIslands,
  computeIslandNeighborRadiusCells
} from './creatureIslands.mjs';

/**
 * Draw a deterministic random value from [min, max) using the provided RNG.
 */
function randomInRange(rng, min, max) {
  return min + rng() * (max - min);
}

function round(value, digits = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

function deepClone(value) {
  if (value === null || value === undefined) return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

function countNodeTypes(points) {
  const out = {};
  for (const p of points || []) {
    const key = String(Number.isFinite(Number(p?.nodeType)) ? Number(p.nodeType) : -1);
    out[key] = (out[key] || 0) + 1;
  }
  return out;
}

function normalizeBirthOrigin(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return 'unknown';
  if (raw === 'floor' || raw === 'floorfill' || raw === 'floor_fill' || raw === 'floor_spawn') return 'floor_spawn';
  if (raw === 'reproduction' || raw === 'offspring' || raw === 'reproduction_offspring') return 'reproduction_offspring';
  if (raw === 'initial' || raw === 'initial_population' || raw === 'seed_population') return 'initial_population';
  if (raw === 'restored' || raw === 'restore' || raw === 'restored_checkpoint' || raw === 'imported_blueprint') return 'restored_checkpoint';
  return raw;
}

function summarizeLifecycleForRemoval(body) {
  const birthOrigin = normalizeBirthOrigin(body?.birthOrigin);
  const reproductionEventsCompleted = Math.max(0, Math.floor(Number(body?.reproductionEventsCompleted) || 0));
  const ticksSinceLastReproduction = body?.ticksSinceLastReproduction != null && Number.isFinite(Number(body.ticksSinceLastReproduction))
    ? Math.max(0, Math.floor(Number(body.ticksSinceLastReproduction)))
    : null;
  const absoluteAgeTicks = Number.isFinite(Number(body?.absoluteAgeTicks))
    ? Math.max(0, Math.floor(Number(body.absoluteAgeTicks)))
    : null;
  // Founder 0 is a valid ancestor. An absent parent must stay absent.
  const parentBodyId = body?.parentBodyId != null && Number.isFinite(Number(body.parentBodyId)) ? Number(body.parentBodyId) : null;
  const lineageRootId = body?.lineageRootId != null && Number.isFinite(Number(body.lineageRootId)) ? Number(body.lineageRootId) : null;
  const generation = Number.isFinite(Number(body?.generation)) ? Math.max(0, Math.floor(Number(body.generation))) : null;

  const isPostReproductionParent = reproductionEventsCompleted > 0;
  let lifecycleStage = 'unknown';
  if (isPostReproductionParent) lifecycleStage = 'post_reproduction_parent';
  else if (birthOrigin === 'floor_spawn') lifecycleStage = 'floor_spawn';
  else if (birthOrigin === 'reproduction_offspring') lifecycleStage = 'reproduction_offspring';
  else if (birthOrigin === 'initial_population') lifecycleStage = 'initial_population';
  else if (birthOrigin === 'restored_checkpoint') lifecycleStage = 'restored_checkpoint';

  return {
    birthOrigin,
    lifecycleStage,
    isPostReproductionParent,
    reproductionEventsCompleted,
    ticksSinceLastReproduction,
    absoluteAgeTicks,
    parentBodyId,
    lineageRootId,
    generation
  };
}

function ensureInstabilityTelemetryState(state, maxRecentDeaths = 1000) {
  if (!state.instabilityTelemetry || typeof state.instabilityTelemetry !== 'object') {
    state.instabilityTelemetry = {
      totalRemoved: 0,
      totalPhysicsRemoved: 0,
      totalNonPhysicsRemoved: 0,
      totalUnknownRemoved: 0,
      removedByReason: {},
      removedByPhysicsKind: {},
      removedByBirthOrigin: {},
      removedByLifecycleStage: {},
      recentDeaths: [],
      maxRecentDeaths,
      lastDeathSeq: 0,
      sampledDiagnostics: [],
      maxSampledDiagnostics: 50
    };
  }

  const t = state.instabilityTelemetry;
  t.totalRemoved = Number(t.totalRemoved) || 0;
  t.totalPhysicsRemoved = Number(t.totalPhysicsRemoved) || 0;
  t.totalNonPhysicsRemoved = Number(t.totalNonPhysicsRemoved) || 0;
  t.totalUnknownRemoved = Number(t.totalUnknownRemoved) || 0;
  t.removedByReason = t.removedByReason && typeof t.removedByReason === 'object' ? t.removedByReason : {};
  t.removedByPhysicsKind = t.removedByPhysicsKind && typeof t.removedByPhysicsKind === 'object' ? t.removedByPhysicsKind : {};
  t.removedByBirthOrigin = t.removedByBirthOrigin && typeof t.removedByBirthOrigin === 'object' ? t.removedByBirthOrigin : {};
  t.removedByLifecycleStage = t.removedByLifecycleStage && typeof t.removedByLifecycleStage === 'object' ? t.removedByLifecycleStage : {};
  t.recentDeaths = Array.isArray(t.recentDeaths) ? t.recentDeaths : [];
  t.sampledDiagnostics = Array.isArray(t.sampledDiagnostics) ? t.sampledDiagnostics : [];
  t.lastDeathSeq = Number(t.lastDeathSeq) || 0;
  t.maxRecentDeaths = Math.max(1, Math.floor(Number(maxRecentDeaths) || 1000));
  t.maxSampledDiagnostics = Math.max(5, Math.floor(Number(t.maxSampledDiagnostics) || 50));
  return t;
}

function percentileSorted(sorted, p) {
  if (!Array.isArray(sorted) || sorted.length === 0) return 0;
  const clampedP = Math.max(0, Math.min(100, Number(p) || 0));
  if (clampedP <= 0) return sorted[0];
  if (clampedP >= 100) return sorted[sorted.length - 1];

  const idx = (sorted.length - 1) * (clampedP / 100);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const w = idx - lo;
  return sorted[lo] * (1 - w) + sorted[hi] * w;
}

function ensureEdgeLengthTelemetryState(state, runtimeConfig) {
  if (!state.edgeLengthTelemetry || typeof state.edgeLengthTelemetry !== 'object') {
    state.edgeLengthTelemetry = {
      samplesCollected: 0,
      totalSpringSamples: 0,
      totalHugeOutliers: 0,
      latest: null,
      recentSamples: []
    };
  }

  const t = state.edgeLengthTelemetry;
  t.samplesCollected = Number(t.samplesCollected) || 0;
  t.totalSpringSamples = Number(t.totalSpringSamples) || 0;
  t.totalHugeOutliers = Number(t.totalHugeOutliers) || 0;
  t.latest = t.latest && typeof t.latest === 'object' ? t.latest : null;
  t.recentSamples = Array.isArray(t.recentSamples) ? t.recentSamples : [];

  t.enabled = runtimeConfig.EDGE_LENGTH_TELEMETRY_ENABLED !== false;
  t.sampleEveryNSteps = Math.max(1, Math.floor(Number(runtimeConfig.EDGE_LENGTH_TELEMETRY_SAMPLE_EVERY_N_STEPS) || 10));
  t.modeBinSize = Math.max(0.0001, Number(runtimeConfig.EDGE_LENGTH_TELEMETRY_MODE_BIN_SIZE) || 0.01);
  t.hugeOutlierIqrMultiplier = Math.max(1, Number(runtimeConfig.EDGE_LENGTH_TELEMETRY_HUGE_OUTLIER_IQR_MULTIPLIER) || 3);
  t.historyMaxSamples = Math.max(1, Math.floor(Number(runtimeConfig.EDGE_LENGTH_TELEMETRY_HISTORY_MAX_SAMPLES) || 120));
  t.maxRecordedOutliers = Math.max(0, Math.floor(Number(runtimeConfig.EDGE_LENGTH_TELEMETRY_MAX_RECORDED_OUTLIERS) || 24));
  return t;
}

function updateEdgeLengthTelemetry(state, runtimeConfig) {
  const telemetry = ensureEdgeLengthTelemetryState(state, runtimeConfig);
  if (!telemetry.enabled) return;

  const step = Number(state.simulationStep) || 0;
  if (step <= 0 || (step % telemetry.sampleEveryNSteps) !== 0) return;

  const lengths = [];
  const ratios = [];
  const records = [];

  for (const body of state.softBodyPopulation || []) {
    if (!body || !Array.isArray(body.springs)) continue;
    for (let i = 0; i < body.springs.length; i++) {
      const spring = body.springs[i];
      if (!spring?.p1?.pos || !spring?.p2?.pos) continue;

      const dx = (Number(spring.p1.pos.x) || 0) - (Number(spring.p2.pos.x) || 0);
      const dy = (Number(spring.p1.pos.y) || 0) - (Number(spring.p2.pos.y) || 0);
      const currentLength = Math.hypot(dx, dy);
      if (!Number.isFinite(currentLength) || currentLength <= 0) continue;

      const restLength = Math.max(1e-9, Number(spring.restLength) || 1e-9);
      const ratio = currentLength / restLength;

      lengths.push(currentLength);
      ratios.push(ratio);
      records.push({
        bodyId: Number.isFinite(Number(body.id)) ? Number(body.id) : null,
        springIndex: i,
        currentLength,
        restLength,
        ratio
      });
    }
  }

  if (lengths.length === 0) {
    telemetry.latest = {
      sampledAtStep: step,
      sampledAtIso: new Date().toISOString(),
      springCount: 0
    };
    return;
  }

  lengths.sort((a, b) => a - b);
  ratios.sort((a, b) => a - b);

  const count = lengths.length;
  const sum = lengths.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;
  const median = percentileSorted(lengths, 50);
  const q1 = percentileSorted(lengths, 25);
  const q3 = percentileSorted(lengths, 75);
  const iqr = Math.max(0, q3 - q1);
  const hugeThreshold = q3 + (telemetry.hugeOutlierIqrMultiplier * iqr);
  const hugeOutliers = records.filter((r) => r.currentLength > hugeThreshold).sort((a, b) => b.currentLength - a.currentLength);

  const modeBinCounts = new Map();
  for (const value of lengths) {
    const bin = Math.round(value / telemetry.modeBinSize) * telemetry.modeBinSize;
    modeBinCounts.set(bin, (modeBinCounts.get(bin) || 0) + 1);
  }
  let modeValue = lengths[0];
  let modeCount = 0;
  for (const [bin, cnt] of modeBinCounts.entries()) {
    if (cnt > modeCount) {
      modeCount = cnt;
      modeValue = bin;
    }
  }

  const stretchLimit = Math.max(1, Number(runtimeConfig.MAX_SPRING_STRETCH_FACTOR) || 1);
  const ratioAboveStretchLimit = ratios.filter((r) => r > stretchLimit).length;

  const summary = {
    sampledAtStep: step,
    sampledAtIso: new Date().toISOString(),
    springCount: count,
    meanCurrentLength: round(mean, 6),
    medianCurrentLength: round(median, 6),
    modeCurrentLength: round(modeValue, 6),
    modeCount,
    p95CurrentLength: round(percentileSorted(lengths, 95), 6),
    p99CurrentLength: round(percentileSorted(lengths, 99), 6),
    maxCurrentLength: round(lengths[lengths.length - 1], 6),
    q1CurrentLength: round(q1, 6),
    q3CurrentLength: round(q3, 6),
    iqrCurrentLength: round(iqr, 6),
    hugeOutlierThreshold: round(hugeThreshold, 6),
    hugeOutlierCount: hugeOutliers.length,
    hugeOutlierPct: round((hugeOutliers.length / count) * 100, 6),
    meanStretchRatio: round(ratios.reduce((acc, v) => acc + v, 0) / ratios.length, 6),
    medianStretchRatio: round(percentileSorted(ratios, 50), 6),
    p95StretchRatio: round(percentileSorted(ratios, 95), 6),
    p99StretchRatio: round(percentileSorted(ratios, 99), 6),
    maxStretchRatio: round(ratios[ratios.length - 1], 6),
    stretchLimit,
    aboveStretchLimitCount: ratioAboveStretchLimit,
    aboveStretchLimitPct: round((ratioAboveStretchLimit / ratios.length) * 100, 6),
    hugeOutliersTop: hugeOutliers.slice(0, telemetry.maxRecordedOutliers).map((r) => ({
      bodyId: r.bodyId,
      springIndex: r.springIndex,
      currentLength: round(r.currentLength, 6),
      restLength: round(r.restLength, 6),
      ratio: round(r.ratio, 6)
    }))
  };

  telemetry.samplesCollected += 1;
  telemetry.totalSpringSamples += count;
  telemetry.totalHugeOutliers += hugeOutliers.length;
  telemetry.latest = summary;
  telemetry.recentSamples.push(summary);
  if (telemetry.recentSamples.length > telemetry.historyMaxSamples) {
    telemetry.recentSamples.splice(0, telemetry.recentSamples.length - telemetry.historyMaxSamples);
  }
}

function classifyInstabilityReason(reason) {
  const r = String(reason || 'unknown');
  if (r === 'physics_out_of_bounds') {
    return { unstableClass: 'physics', unstablePhysicsKind: 'boundary_exit' };
  }
  // Backward-compat legacy bucket.
  if (r === 'physics_invalid_motion_or_nan') {
    return { unstableClass: 'physics', unstablePhysicsKind: 'numeric_or_nan' };
  }
  if (r === 'physics_invalid_motion') {
    return { unstableClass: 'physics', unstablePhysicsKind: 'invalid_motion' };
  }
  if (r === 'physics_nan_position' || r === 'physics_non_finite_position') {
    return { unstableClass: 'physics', unstablePhysicsKind: 'non_finite_numeric' };
  }
  if (r === 'physics_spring_overstretch' || r === 'physics_span_exceeded') {
    return { unstableClass: 'physics', unstablePhysicsKind: 'geometric_explosion' };
  }
  if (r.startsWith('physics_')) {
    return { unstableClass: 'physics', unstablePhysicsKind: 'other_physics' };
  }
  if (r === 'unknown') {
    return { unstableClass: 'unknown', unstablePhysicsKind: null };
  }
  return { unstableClass: 'non_physics', unstablePhysicsKind: null };
}

function summarizePhenotype(body) {
  const massPoints = Array.isArray(body?.massPoints) ? body.massPoints : [];
  const springs = Array.isArray(body?.springs) ? body.springs : [];
  const pointIndex = new Map();
  for (let i = 0; i < massPoints.length; i++) pointIndex.set(massPoints[i], i);

  let center = { x: 0, y: 0 };
  if (typeof body?.getAveragePosition === 'function') {
    const c = body.getAveragePosition();
    center = { x: Number(c?.x) || 0, y: Number(c?.y) || 0 };
  } else if (massPoints.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const p of massPoints) {
      sx += Number(p?.pos?.x) || 0;
      sy += Number(p?.pos?.y) || 0;
    }
    center = { x: sx / massPoints.length, y: sy / massPoints.length };
  }

  let bbox = null;
  if (typeof body?.getBoundingBox === 'function') {
    const b = body.getBoundingBox();
    if (b && Number.isFinite(b.minX) && Number.isFinite(b.maxX) && Number.isFinite(b.minY) && Number.isFinite(b.maxY)) {
      bbox = {
        minX: round(b.minX, 3),
        minY: round(b.minY, 3),
        maxX: round(b.maxX, 3),
        maxY: round(b.maxY, 3),
        width: round(b.maxX - b.minX, 3),
        height: round(b.maxY - b.minY, 3)
      };
    }
  }

  return {
    pointCount: massPoints.length,
    springCount: springs.length,
    nodeTypeCounts: countNodeTypes(massPoints),
    avgStiffness: round(typeof body?.getAverageStiffness === 'function' ? body.getAverageStiffness() : 0, 5),
    avgDamping: round(typeof body?.getAverageDamping === 'function' ? body.getAverageDamping() : 0, 5),
    bbox,
    points: massPoints.map((p) => ({
      relX: round((Number(p?.pos?.x) || 0) - center.x, 3),
      relY: round((Number(p?.pos?.y) || 0) - center.y, 3),
      radius: round(p?.radius, 4),
      mass: round(p?.mass, 5),
      nodeType: Number.isFinite(Number(p?.nodeType)) ? Number(p.nodeType) : null,
      movementType: Number.isFinite(Number(p?.movementType)) ? Number(p.movementType) : null,
      canBeGrabber: Boolean(p?.canBeGrabber),
      eyeTargetType: Number.isFinite(Number(p?.eyeTargetType)) ? Number(p.eyeTargetType) : null,
      isDesignatedEye: Boolean(p?.isDesignatedEye)
    })),
    springs: springs
      .map((s) => ({
        p1Index: pointIndex.get(s?.p1),
        p2Index: pointIndex.get(s?.p2),
        restLength: round(s?.restLength, 5),
        isRigid: Boolean(s?.isRigid),
        stiffness: round(s?.stiffness, 5),
        damping: round(s?.dampingFactor, 5)
      }))
      .filter((s) => Number.isInteger(s.p1Index) && Number.isInteger(s.p2Index) && s.p1Index !== s.p2Index)
  };
}

function summarizeHereditaryBlueprint(body) {
  const points = Array.isArray(body?.blueprintPoints) ? body.blueprintPoints : [];
  const springs = Array.isArray(body?.blueprintSprings) ? body.blueprintSprings : [];

  return {
    pointCount: points.length,
    springCount: springs.length,
    nodeTypeCounts: countNodeTypes(points),
    points: points.map((p) => ({
      relX: round(p?.relX, 3),
      relY: round(p?.relY, 3),
      radius: round(p?.radius, 4),
      mass: round(p?.mass, 5),
      nodeType: Number.isFinite(Number(p?.nodeType)) ? Number(p.nodeType) : null,
      movementType: Number.isFinite(Number(p?.movementType)) ? Number(p.movementType) : null,
      canBeGrabber: Boolean(p?.canBeGrabber),
      eyeTargetType: Number.isFinite(Number(p?.eyeTargetType)) ? Number(p.eyeTargetType) : null
    })),
    springs: springs
      .map((s) => ({
        p1Index: Number.isFinite(Number(s?.p1Index)) ? Number(s.p1Index) : null,
        p2Index: Number.isFinite(Number(s?.p2Index)) ? Number(s.p2Index) : null,
        restLength: round(s?.restLength, 5),
        isRigid: Boolean(s?.isRigid),
        stiffness: round(s?.stiffness, 5),
        damping: round(s?.damping, 5)
      }))
      .filter((s) => Number.isInteger(s.p1Index) && Number.isInteger(s.p2Index) && s.p1Index !== s.p2Index)
  };
}

function summarizeHeritableParameters(body) {
  return {
    stiffness: round(body?.stiffness, 5),
    springDamping: round(body?.springDamping, 5),
    motorImpulseInterval: round(body?.motorImpulseInterval, 5),
    motorImpulseMagnitudeCap: round(body?.motorImpulseMagnitudeCap, 5),
    emitterStrength: round(body?.emitterStrength, 5),
    emitterDirection: {
      x: round(body?.emitterDirection?.x, 5),
      y: round(body?.emitterDirection?.y, 5)
    },
    numOffspring: Number.isFinite(Number(body?.numOffspring)) ? Number(body.numOffspring) : null,
    offspringSpawnRadius: round(body?.offspringSpawnRadius, 5),
    pointAddChance: round(body?.pointAddChance, 6),
    springConnectionRadius: round(body?.springConnectionRadius, 5),
    jetMaxVelocityGene: round(body?.jetMaxVelocityGene, 5),
    reproductionEnergyThreshold: round(body?.reproductionEnergyThreshold, 5),
    reproductionCooldownGene: round(body?.reproductionCooldownGene, 5),
    growthGenome: deepClone(body?.growthGenome || null)
  };
}

function summarizeDecisionState(body) {
  const brainNode = body?.brain?.brainNode || null;
  const nd = brainNode?.neuronData || null;

  const inputLabeled = Array.isArray(nd?.currentFrameInputVectorWithLabels)
    ? nd.currentFrameInputVectorWithLabels.slice(0, 24).map((e) => ({
        label: String(e?.label || ''),
        value: round(e?.value, 6)
      }))
    : [];

  const rawOutputs = Array.isArray(nd?.rawOutputs)
    ? nd.rawOutputs.slice(0, 24).map((v) => round(v, 6))
    : [];

  return {
    hasBrainNode: Boolean(brainNode),
    brainPointIndex: Array.isArray(body?.massPoints) ? body.massPoints.indexOf(brainNode) : -1,
    rewardStrategy: Number.isFinite(Number(body?.rewardStrategy)) ? Number(body.rewardStrategy) : null,
    rlAlgorithmType: Number.isFinite(Number(body?.rlAlgorithmType)) ? Number(body.rlAlgorithmType) : null,
    inputVectorSize: Number.isFinite(Number(nd?.inputVectorSize)) ? Number(nd.inputVectorSize) : null,
    outputVectorSize: Number.isFinite(Number(nd?.outputVectorSize)) ? Number(nd.outputVectorSize) : null,
    hiddenLayerSize: Number.isFinite(Number(nd?.hiddenLayerSize)) ? Number(nd.hiddenLayerSize) : null,
    sampledInputs: inputLabeled,
    sampledRawOutputs: rawOutputs,
    ticksSinceBirth: Number.isFinite(Number(body?.ticksSinceBirth)) ? Number(body.ticksSinceBirth) : null,
    canReproduce: Boolean(body?.canReproduce),
    creatureEnergy: round(body?.creatureEnergy, 6),
    currentMaxEnergy: round(body?.currentMaxEnergy, 6)
  };
}

/** Keep cheap lifecycle events in the viewer without cloning full neural data. */
function buildInstabilityRemovalEvent(state, body, telemetry, captureRemovalDetails) {
  const reason = String(body?.unstableReason || 'unknown');
  const classification = classifyInstabilityReason(reason);
  const lifecycle = summarizeLifecycleForRemoval(body);
  const deathSeq = (telemetry.lastDeathSeq || 0) + 1;
  telemetry.lastDeathSeq = deathSeq;

  return {
    deathSeq,
    simulationStep: Number(state.simulationStep) || 0,
    bodyId: Number.isFinite(Number(body?.id)) ? Number(body.id) : null,
    unstableReason: reason,
    unstableReasonDetails: captureRemovalDetails ? deepClone(body?.unstableReasonDetails || null) : null,
    unstableClass: classification.unstableClass,
    unstablePhysicsKind: classification.unstablePhysicsKind,
    physicsStabilityDeath: classification.unstableClass === 'physics',
    ticksSinceBirth: Number.isFinite(Number(body?.ticksSinceBirth)) ? Number(body.ticksSinceBirth) : null,
    birthOrigin: lifecycle.birthOrigin,
    lifecycleStage: lifecycle.lifecycleStage,
    isPostReproductionParent: lifecycle.isPostReproductionParent,
    reproductionEventsCompleted: lifecycle.reproductionEventsCompleted,
    ticksSinceLastReproduction: lifecycle.ticksSinceLastReproduction,
    absoluteAgeTicks: lifecycle.absoluteAgeTicks,
    parentBodyId: lifecycle.parentBodyId,
    lineageRootId: lifecycle.lineageRootId,
    generation: lifecycle.generation,
    creatureEnergy: round(body?.creatureEnergy, 6),
    currentMaxEnergy: round(body?.currentMaxEnergy, 6),
    hereditaryBlueprint: captureRemovalDetails ? summarizeHereditaryBlueprint(body) : null,
    physiology: captureRemovalDetails ? summarizePhenotype(body) : null,
    heritableParameters: captureRemovalDetails ? summarizeHeritableParameters(body) : null,
    decisionSnapshot: captureRemovalDetails ? summarizeDecisionState(body) : null
  };
}

// The public bucket order remains body points followed by food. A private
// split offset avoids testing every particle for contact and vice versa.
// References still point at the live objects as each creature integrates.
const gridScratch = new WeakMap();

// Keep exact coordinates next to the grid references. A candidate search
// can reject distant points without visiting each animal's mesh. The
// references still supply live state such as energy and mortality.
function includeContactPoint(bounds, k, entry, x, y, radius, first = false) {
  entry.x = x;
  entry.y = y;
  entry.radius = radius;
  if (first) {
    bounds[k] = bounds[k + 1] = x;
    bounds[k + 2] = bounds[k + 3] = y;
    bounds[k + 4] = radius;
    return;
  }
  if (x < bounds[k]) bounds[k] = x;
  if (x > bounds[k + 1]) bounds[k + 1] = x;
  if (y < bounds[k + 2]) bounds[k + 2] = y;
  if (y > bounds[k + 3]) bounds[k + 3] = y;
  if (radius > bounds[k + 4]) bounds[k + 4] = radius;
}

// A bucket retains its original members for an entire creature pass. After
// each body integrates, expand the old buckets to include its new positions.
// Reading the indexed references also covers cells pruned during this update.
function expandContactBounds(scratch, slot, body, meals, sweeps) {
  const { points, starts, cells, contactGrid, contactFactor } = scratch;
  const bounds = contactGrid.contactBounds;
  const solved = sweeps && sweeps.bounds(slot, body, scratch);
  let extent = contactGrid.contactExtent;
  const impacts = scratch.impacts;
  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity, kept = 0;
  for (let i = starts[slot], end = starts[slot + 1]; i < end; i++) {
    const entry = points[i], p = entry.pointRef;
    // The index stays in the original bucket through this pass. A large
    // cell or a fast crossing can reach beyond the neighboring bucket.
    if (contactFactor || impacts) {
      // The true start and integrated endpoint are both available here.
      // Ordinary food has already resolved. Preserve the resulting contact
      // flag and add any seed intake before the next sensory observation.
      if (meals && (p.nodeType === NodeType.EATER || (meals.jaws && p.nodeType === NodeType.PREDATOR)) &&
          !p.detached && !body.isUnstable)
        meals.touch(body, p, entry.x, entry.y);
      if (!solved) {
        const drift = Math.max(Math.abs(p.pos.x - entry.x), Math.abs(p.pos.y - entry.y));
        extent = Math.max(extent, drift + p.radius * contactFactor);
      }
      if (impacts) {
        // This body has read the previous impact. Only new contacts may
        // supply a reading on the next tick, even if this cell is at rest.
        if (p.impactLoad !== undefined) {
          p.impactLoad = undefined;
          if (p.pressureX !== undefined) p.pressureX = p.pressureY = undefined;
        }
        // prevPos may have been edited by drag, a local impulse or a
        // rigid projection. The original bucket still has the true start.
        const x = entry.x0 = entry.x, y = entry.y0 = entry.y;
        if (!solved && !p.detached) {
          xMin = Math.min(xMin, Math.min(x, p.pos.x) - p.radius);
          xMax = Math.max(xMax, Math.max(x, p.pos.x) + p.radius);
          yMin = Math.min(yMin, Math.min(y, p.pos.y) - p.radius);
          yMax = Math.max(yMax, Math.max(y, p.pos.y) + p.radius);
          kept++;
        }
      }
    }
    if (bounds) includeContactPoint(bounds, cells[i], entry, p.pos.x, p.pos.y, p.radius);
  }
  if (!solved && impacts && !body.isUnstable) {
    // Development appends cells after integration. A new cell has no incoming
    // path but still occupies space at its first completed pose.
    if (kept !== body.massPoints.length) for (const p of body.massPoints) {
      xMin = Math.min(xMin, p.pos.x - p.radius);
      xMax = Math.max(xMax, p.pos.x + p.radius);
      yMin = Math.min(yMin, p.pos.y - p.radius);
      yMax = Math.max(yMax, p.pos.y + p.radius);
    }
    const k = 4 * slot, box = impacts.boxes;
    box[k] = xMin;
    box[k + 1] = xMax;
    box[k + 2] = yMin;
    box[k + 3] = yMax;
  }
  contactGrid.contactExtent = extent;
}

// The contact grid exposes live entries, in body order then particle
// order. Drift already refreshed the entries' starting positions. Leave
// the food suffix in place unless its links or the prefix length changed.
function shareFood(scratch, grid, sight) {
  const { split, used: previousSplit, prior } = scratch;
  const { foodGrid, driftEntries, driftGeneration } = sight;
  const { heads, revisions, next, epoch, ranks } = foodGrid;
  const consecutive = scratch.foodGrid === foodGrid && scratch.driftGeneration + 1 === driftGeneration;
  for (let k = 0; k < grid.length; k++) {
    let slot = split[k];
    if (consecutive && slot === previousSplit[k] && revisions[k] !== epoch) continue;
    const bucket = grid[k];
    for (let i = heads[k] - 1; i >= 0; i = next[i] - 1) bucket[slot++] = driftEntries[ranks[i]];
    if (prior[k] > slot) bucket.length = slot;
    prior[k] = slot;
  }
  sight.stats.residentFood += sight.count;
  scratch.foodGrid = foodGrid;
  scratch.driftGeneration = driftGeneration;
}

function updateSpatialGrid(state, config, constants, beforeIntegration = false, trackContacts = false, centers = null, indexReceiver = null, canopy = null, sight = null) {
  const { spatialGrid, softBodyPopulation, particles } = state;
  const gridCellSize = constants.GRID_CELL_SIZE ?? config.GRID_CELL_SIZE;
  if (!spatialGrid) return;

  let scratch = gridScratch.get(spatialGrid);
  if (!scratch || scratch.split.length !== spatialGrid.length) {
    scratch = {
      prior: new Uint32Array(spatialGrid.length), points: [], food: [], starts: [], cells: [],
      split: new Uint32Array(spatialGrid.length), used: new Uint32Array(spatialGrid.length)
    };
    gridScratch.set(spatialGrid, scratch);
    Object.defineProperty(spatialGrid, 'pointCounts', { value: scratch.split, configurable: true });
    Object.defineProperty(spatialGrid, 'openingRadius', { value: 0, writable: true, configurable: true });
    Object.defineProperty(spatialGrid, 'contactExtent', { value: 0, writable: true, configurable: true });
    Object.defineProperty(spatialGrid, 'growthSpace', { value: null, writable: true, configurable: true });
    Object.defineProperty(spatialGrid, 'contactBounds', { value: null, writable: true, configurable: true });
    Object.defineProperty(spatialGrid, 'surfaceTick', { value: 0, writable: true, configurable: true });
    Object.defineProperty(spatialGrid, 'stationaryFoodCellSize', { value: 0, writable: true, configurable: true });
    for (let i = 0; i < spatialGrid.length; i++) {
      if (!spatialGrid[i] || spatialGrid[i].length) spatialGrid[i] = [];
    }
  }
  const { prior, split, used, points, food } = scratch;
  if (config.EVOLUTION_RULES >= SURFACE_RULES) spatialGrid.surfaceTick = state.simulationStep;
  const bounds = trackContacts ? (scratch.bounds ??= new Float64Array(spatialGrid.length * 5)) : null;
  spatialGrid.contactBounds = bounds;
  scratch.contactGrid = spatialGrid;
  const factor = scratch.contactFactor = config.EVOLUTION_RULES >= 61 ? config.BODY_REPULSION_RADIUS_FACTOR : 0;
  const impacts = scratch.impacts = beforeIntegration && config.EVOLUTION_RULES >= 68
    ? (scratch.collisions ??= new CollisionPass()) : null;
  // With live bounds, expandContactBounds refreshes every indexed
  // coordinate and radius. They hold until impact resolution begins.
  if (impacts) impacts.begin(softBodyPopulation, scratch, !!bounds);
  const preySnapshot = beforeIntegration && config.EVOLUTION_RULES >= PREY_SENSE_RULES;
  const mealSnapshot = preySnapshot && config.EVOLUTION_RULES >= APPETITE_RULES;
  const trackSockets = impacts && config.EVOLUTION_RULES >= FANG_REACH_RULES;
  const refresh = bounds || impacts || (beforeIntegration && factor);
  // Owners need light prices by the time they integrate the bodies.
  // Start the worker before indexing points. Serial collectors still
  // share the grid loop below.
  if (canopy?.launch) {
    updateCanopy(state.fluidField, softBodyPopulation, config, canopy);
    canopy.launch();
    canopy = null;
  }
  // The contact grid and motor searches use exactly the same opening
  // geometry. Stage while each point is hot, never while a worker is
  // reading the previous batch.
  const simultaneous=beforeIntegration && config.FIELD_ORGANS_ENABLED!==false && config.EVOLUTION_RULES>=PAIRED_FIELD_RULES;
  const sites=simultaneous ? (scratch.fieldSites ??= []) : null;
  if (sites) sites.length=0;
  scratch.fieldSearch=null;
  const courses = trackContacts && state.drift?.cells?.courses;
  const staged = courses && courses.prepare(softBodyPopulation, config, spatialGrid);
  let maxRadius = 0;
  if (scratch.foodGrid) used.set(split);
  split.fill(0);
  let nPoints = 0, nFood = 0;
  const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
  const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
  let seamDepth = 0;
  const cols = config.GRID_COLS;

  for (let b = 0; b < softBodyPopulation.length; b++) {
    const body = softBodyPopulation[b];
    if (refresh) scratch.starts[b] = nPoints;
    if (impacts) {
      impacts.boxes[b * 4] = Infinity;
      impacts.boxes[b * 4 + 1] = -Infinity;
    }
    if (body.isUnstable) continue;
    if (canopy && config.EVOLUTION_RULES >= LINK_RULES) addStripLight(canopy,body);
    const massPoints = body.massPoints;
    for (let i = 0; i < massPoints.length; i++) {
      const point = massPoints[i];
      const x = point.pos.x, y = point.pos.y, radius = point.radius;
      // The canopy wraps its own projection. Feed the unwrapped pose
      // before any grid bounds check, in the same body and cell order.
      if (canopy && point.nodeType === NodeType.PHOTOSYNTHETIC && !point.detached)
        canopy.add(point, x, y, radius);
      let gx = x, gy = y;
      if (periodic && (x < 0 || x >= width || y < 0 || y >= height)) {
        seamDepth = Math.max(seamDepth, -x, x - width, -y, y - height);
        gx = wrap(x, width);
        gy = wrap(y, height);
      }
      const index = Math.floor(gx / gridCellSize) + Math.floor(gy / gridCellSize) * cols;
      if (index >= 0 && index < spatialGrid.length) {
        const bucket = spatialGrid[index];
        const slot = split[index]++;
        const entry = points[nPoints] ??= {
          type: 'softbody_point', pointRef: null, bodyRef: null, originalIndex: 0, x: 0, y: 0, radius: 0, x0: 0, y0: 0, radius0: 0,
          extension0: undefined, bend0: undefined, preyVX: undefined, preyVY: undefined,
          reserve0: 0, shell0: 0,
        };
        if (entry.pointRef !== point) entry.pointRef = point;
        if (entry.bodyRef !== body) entry.bodyRef = body;
        entry.originalIndex = i;
        if (preySnapshot) {
          // Reuse the collision origin. Motor samples run on both sides of
          // other bodies' integration, which overwrites pos and prevPos.
          entry.x0 = x;
          entry.y0 = y;
          entry.radius0 = radius;
          entry.preyVX = point.detached ? undefined : x - point.prevPos.x;
          entry.preyVY = y - point.prevPos.y;
          if (mealSnapshot) {
            // Later turns see the same cell as the first motor sampler,
            // before repair, circulation, feeding or severance.
            entry.shell0 = point.shell ?? 0;
            entry.reserve0 = point.localReserve ?? body.creatureEnergy / massPoints.length;
          }
        }
        // Record only this tick's starting actuator pose. Both the staged
        // and ordinary energy updates move the socket after grid indexing.
        if (trackSockets && point.nodeType === NodeType.PREDATOR && !point.thorn) {
          entry.extension0 = point.fangExtension ?? 1;
          entry.bend0 = point.fangBend ?? 0;
        }
        if (factor || impacts) {
          maxRadius = Math.max(maxRadius, radius);
          if (!bounds) {
            entry.x = x;
            entry.y = y;
          }
        }
        if (bounds) {
          const k = index * 5;
          scratch.cells[nPoints] = k;
          includeContactPoint(bounds, k, entry, x, y, radius, slot === 0);
        }
        if (simultaneous && (point.nodeType===NodeType.ATTRACTOR || point.nodeType===NodeType.REPULSOR))
          sites.push(nPoints);
        if (staged) courses.write(nPoints, point, x, y, radius, index);
        nPoints++;
        if (bucket[slot] !== entry) bucket[slot] = entry;
      }
    }
    if (centers) centers.refresh(b);
    if (indexReceiver) indexReceiver(body);
  }

  // Both searches use the complete point prefix. Launch before the
  // food pass and retain the frozen point ordering until settlement.
  if (staged) {
    scratch.starts[softBodyPopulation.length]=nPoints;
    points.length=nPoints;
    spatialGrid.openingRadius=maxRadius;
    courses.launch(scratch, softBodyPopulation, config, staged);
    if (simultaneous && courses.active) scratch.fieldSearch=courses;
  }

  // Food may be eaten but is stationary during the creature pass. The
  // eye search checks its own span for possible aliased edge columns.
  // Use the contiguous sight inputs only if this very launch filled
  // the food range. Unlike cell poses, these need no other live reads.
  const xy = sight?.xy;
  let offset = xy ? sight.n * 2 : 0;
  const bins = sight?.foodCells?.(gridCellSize, cols, particles.length);
  // A failed sunlight dispatch can close the pool after the search
  // published its bins. The frozen poses survive, the entry list may not.
  if (bins && sight.driftEntries?.length === particles.length && sight.foodGrid.heads.length === spatialGrid.length) {
    shareFood(scratch, spatialGrid, sight);
  } else {
    // A late job or a serial refill invalidates the materialized suffix.
    // Reconcile every bucket on the next successful publication.
    scratch.foodGrid = null;
    used.set(split);
    for (let i = 0; i < particles.length; i++) {
      const particle = particles[i];
      let x, y;
      if (xy) {
        // Sight marks dead food with NaN in x, which fails the index check.
        x = xy[offset++];
        y = xy[offset++];
      } else {
        if (particle.life <= 0) continue;
        x = particle.pos.x;
        y = particle.pos.y;
      }
      const index = bins ? bins[i] : Math.floor(x / gridCellSize) + Math.floor(y / gridCellSize) * cols;
      if (index >= 0 && index < spatialGrid.length) {
        const bucket = spatialGrid[index];
        const slot = used[index]++;
        const entry = food[nFood++] ??= { type: 'particle', particleRef: null, x: 0, y: 0 };
        entry.particleRef = particle;
        if (bounds) {
          entry.x = x;
          entry.y = y;
        }
        bucket[slot] = entry;
      }
    }
    // Only buckets that shrank need truncation. Compare contiguous counts
    // without following references into empty or unchanged buckets.
    for (let i = 0; i < prior.length; i++) {
      if (prior[i] > used[i]) spatialGrid[i].length = used[i];
    }
    scratch.prior = used;
    scratch.used = prior;
  }
  if (periodic) spatialGrid.seamDepth = seamDepth;
  spatialGrid.stationaryFoodCellSize = beforeIntegration ? gridCellSize : 0;
  // Do not keep departed organisms alive through a pool's unused tail.
  points.length = nPoints;
  food.length = nFood;
  spatialGrid.openingRadius = maxRadius;
  spatialGrid.contactExtent = maxRadius * factor;
  if (refresh) scratch.starts[softBodyPopulation.length] = nPoints;
  return refresh ? scratch : null;
}

/**
 * Inject user-driven velocity emitters into the fluid field.
 */
function applyVelocityEmitters(state, config) {
  if (!state.fluidField || config.EMITTER_STRENGTH <= 0) return;
  for (const emitter of config.velocityEmitters) {
    state.fluidField.addVelocity(
      emitter.gridX,
      emitter.gridY,
      emitter.forceX * config.EMITTER_STRENGTH,
      emitter.forceY * config.EMITTER_STRENGTH
    );
  }
}

function hueToRgb255(h) {
  const hue = ((Number(h) % 1) + 1) % 1;
  const i = Math.floor(hue * 6);
  const f = hue * 6 - i;
  const q = 1 - f;

  let r = 0;
  let g = 0;
  let b = 0;

  switch (i % 6) {
    case 0: r = 1; g = f; b = 0; break;
    case 1: r = q; g = 1; b = 0; break;
    case 2: r = 0; g = 1; b = f; break;
    case 3: r = 0; g = q; b = 1; break;
    case 4: r = f; g = 0; b = 1; break;
    case 5: r = 1; g = 0; b = q; break;
    default: r = 1; g = 1; b = 1; break;
  }

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function ensureLandscapeDyeEmitters(state, config, rng) {
  if (!state.fluidField) {
    state.landscapeDyeEmitters = [];
    return state.landscapeDyeEmitters;
  }

  const enabled = config.LANDSCAPE_DYE_EMITTERS_ENABLED === true;
  const count = Math.max(0, Math.floor(Number(config.LANDSCAPE_DYE_EMITTER_COUNT) || 0));
  if (!enabled || count <= 0) {
    state.landscapeDyeEmitters = [];
    return state.landscapeDyeEmitters;
  }

  if (Array.isArray(state.landscapeDyeEmitters) && state.landscapeDyeEmitters.length === count) {
    return state.landscapeDyeEmitters;
  }

  const strengthMin = Math.max(0, Number(config.LANDSCAPE_DYE_EMITTER_STRENGTH_MIN) || 0);
  const strengthMax = Math.max(strengthMin, Number(config.LANDSCAPE_DYE_EMITTER_STRENGTH_MAX) || strengthMin);
  const pulseMin = Math.max(0, Number(config.LANDSCAPE_DYE_EMITTER_PULSE_HZ_MIN) || 0);
  const pulseMax = Math.max(pulseMin, Number(config.LANDSCAPE_DYE_EMITTER_PULSE_HZ_MAX) || pulseMin);

  state.landscapeDyeEmitters = Array.from({ length: count }, () => {
    const hue = rng();
    const [r, g, b] = hueToRgb255(hue);
    return {
      x: randomInRange(rng, 0, config.WORLD_WIDTH),
      y: randomInRange(rng, 0, config.WORLD_HEIGHT),
      r,
      g,
      b,
      baseStrength: randomInRange(rng, strengthMin, strengthMax),
      pulseHz: randomInRange(rng, pulseMin, pulseMax),
      phase: randomInRange(rng, 0, Math.PI * 2)
    };
  });

  return state.landscapeDyeEmitters;
}

function applyLandscapeDyeEmitters(state, config, dt, rng) {
  if (!state.fluidField) return;

  const emitters = ensureLandscapeDyeEmitters(state, config, rng);
  if (!emitters.length) return;

  const radiusCells = Math.max(0, Math.floor(Number(config.LANDSCAPE_DYE_EMITTER_RADIUS_CELLS) || 0));
  const t = (Number(state.simulationStep) || 0) * Math.max(0, Number(dt) || 0.01);

  for (const emitter of emitters) {
    if (!emitter) continue;
    const gx = Math.floor(Number(emitter.x) / state.fluidField.scaleX);
    const gy = Math.floor(Number(emitter.y) / state.fluidField.scaleY);

    const pulseHz = Math.max(0, Number(emitter.pulseHz) || 0);
    const phase = Number(emitter.phase) || 0;
    const pulse = 0.5 + 0.5 * Math.sin((Math.PI * 2 * pulseHz * t) + phase);
    const strength = Math.max(0, Number(emitter.baseStrength) || 0) * (0.45 + 0.55 * pulse);

    if (radiusCells <= 0) {
      state.fluidField.addDensity(gx, gy, emitter.r, emitter.g, emitter.b, strength);
      continue;
    }

    for (let dy = -radiusCells; dy <= radiusCells; dy++) {
      for (let dx = -radiusCells; dx <= radiusCells; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > radiusCells) continue;

        const falloff = Math.max(0.2, 1 - (dist / (radiusCells + 1e-9)));
        state.fluidField.addDensity(gx + dx, gy + dy, emitter.r, emitter.g, emitter.b, strength * falloff);
      }
    }
  }
}

function ensureLandscapeVelocityEmitters(state, config, rng) {
  if (!state.fluidField) {
    state.landscapeVelocityEmitters = [];
    return state.landscapeVelocityEmitters;
  }

  const enabled = config.LANDSCAPE_VELOCITY_EMITTERS_ENABLED === true;
  const count = Math.max(0, Math.floor(Number(config.LANDSCAPE_VELOCITY_EMITTER_COUNT) || 0));
  if (!enabled || count <= 0) {
    state.landscapeVelocityEmitters = [];
    return state.landscapeVelocityEmitters;
  }

  if (Array.isArray(state.landscapeVelocityEmitters) && state.landscapeVelocityEmitters.length === count) {
    return state.landscapeVelocityEmitters;
  }

  const strengthMin = Math.max(0, Number(config.LANDSCAPE_VELOCITY_EMITTER_STRENGTH_MIN) || 0);
  const strengthMax = Math.max(strengthMin, Number(config.LANDSCAPE_VELOCITY_EMITTER_STRENGTH_MAX) || strengthMin);
  const pulseMin = Math.max(0, Number(config.LANDSCAPE_VELOCITY_EMITTER_PULSE_HZ_MIN) || 0);
  const pulseMax = Math.max(pulseMin, Number(config.LANDSCAPE_VELOCITY_EMITTER_PULSE_HZ_MAX) || pulseMin);

  state.landscapeVelocityEmitters = Array.from({ length: count }, () => {
    const angle = randomInRange(rng, 0, Math.PI * 2);
    return {
      x: randomInRange(rng, 0, config.WORLD_WIDTH),
      y: randomInRange(rng, 0, config.WORLD_HEIGHT),
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      baseStrength: randomInRange(rng, strengthMin, strengthMax),
      pulseHz: randomInRange(rng, pulseMin, pulseMax),
      phase: randomInRange(rng, 0, Math.PI * 2),
      swirl: rng() < 0.5 ? -1 : 1,
      budget: 1
    };
  });

  return state.landscapeVelocityEmitters;
}

function applyLandscapeVelocityEmitters(state, config, dt, rng) {
  if (!state.fluidField) return;

  const emitters = ensureLandscapeVelocityEmitters(state, config, rng);
  if (!emitters.length) return;

  const radiusCells = Math.max(0, Math.floor(Number(config.LANDSCAPE_VELOCITY_EMITTER_RADIUS_CELLS) || 0));
  const t = (Number(state.simulationStep) || 0) * Math.max(0, Number(dt) || 0.01);
  const localSpeedCap = Math.max(1e-6, Number(config.LANDSCAPE_VELOCITY_EMITTER_LOCAL_SPEED_CAP) || 0.8);
  const budgetMax = Math.max(0, Number(config.LANDSCAPE_VELOCITY_EMITTER_BUDGET_MAX) || 2.4);
  const budgetRefillPerSec = Math.max(0, Number(config.LANDSCAPE_VELOCITY_EMITTER_BUDGET_REFILL_PER_SEC) || 0.45);

  for (const emitter of emitters) {
    if (!emitter) continue;
    const gx = Math.floor(Number(emitter.x) / state.fluidField.scaleX);
    const gy = Math.floor(Number(emitter.y) / state.fluidField.scaleY);

    const pulseHz = Math.max(0, Number(emitter.pulseHz) || 0);
    const phase = Number(emitter.phase) || 0;
    const pulse = 0.5 + 0.5 * Math.sin((Math.PI * 2 * pulseHz * t) + phase);
    const strength = Math.max(0, Number(emitter.baseStrength) || 0) * (0.45 + 0.55 * pulse);

    // Neighborhood feedback: if local flow is already strong, back off injection.
    const centerRadius = Math.max(1, radiusCells);
    let sumSpeed = 0;
    let count = 0;
    for (let oy = -centerRadius; oy <= centerRadius; oy++) {
      for (let ox = -centerRadius; ox <= centerRadius; ox++) {
        const idx = state.fluidField.IX(gx + ox, gy + oy);
        const vx0 = state.fluidField.Vx[idx] || 0;
        const vy0 = state.fluidField.Vy[idx] || 0;
        sumSpeed += Math.hypot(vx0, vy0);
        count++;
      }
    }
    const avgLocalSpeed = count > 0 ? (sumSpeed / count) : 0;
    const localFeedback = Math.max(0, 1 - (avgLocalSpeed / localSpeedCap));

    // Budget system: per-emitter impulse budget refills slowly and depletes with use.
    const prevBudget = Number.isFinite(Number(emitter.budget)) ? Number(emitter.budget) : budgetMax;
    const replenishedBudget = Math.min(budgetMax, prevBudget + budgetRefillPerSec * Math.max(0, Number(dt) || 0));
    const budgetFactor = budgetMax > 1e-9 ? Math.max(0, Math.min(1, replenishedBudget / budgetMax)) : 0;

    const effectiveStrength = strength * localFeedback * budgetFactor;
    if (effectiveStrength <= 1e-6) {
      emitter.budget = replenishedBudget;
      continue;
    }

    let appliedImpulse = 0;
    for (let dy = -radiusCells; dy <= radiusCells; dy++) {
      for (let dx = -radiusCells; dx <= radiusCells; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > Math.max(0, radiusCells)) continue;
        const falloff = radiusCells <= 0 ? 1 : Math.max(0.15, 1 - (dist / (radiusCells + 1e-9)));

        // Tangential component creates a local swirl, plus a directional drift component.
        const tx = dist > 1e-9 ? (-dy / dist) * emitter.swirl : 0;
        const ty = dist > 1e-9 ? (dx / dist) * emitter.swirl : 0;
        const vx = (emitter.dirX * 0.55 + tx * 0.45) * effectiveStrength * falloff;
        const vy = (emitter.dirY * 0.55 + ty * 0.45) * effectiveStrength * falloff;
        state.fluidField.addVelocity(gx + dx, gy + dy, vx, vy);
        appliedImpulse += Math.hypot(vx, vy);
      }
    }

    const budgetSpend = appliedImpulse * 0.08;
    emitter.budget = Math.max(0, replenishedBudget - budgetSpend);
  }
}

/**
 * If a fixed point is being dragged, transfer displacement impulse into fluid.
 */
function maybeApplySelectedPointFluidPush(state, config) {
  if (!state.fluidField || !config.selectedSoftBodyPoint || !config.selectedSoftBodyPoint.point?.isFixed) return;

  const point = config.selectedSoftBodyPoint.point;
  const displacementX = point.pos.x - point.prevPos.x;
  const displacementY = point.pos.y - point.prevPos.y;
  const movementMagnitudeSq = displacementX * displacementX + displacementY * displacementY;
  const movementThresholdSq = 0.01 * 0.01;

  if (movementMagnitudeSq > movementThresholdSq) {
    const fluidGridX = Math.floor(point.pos.x / state.fluidField.scaleX);
    const fluidGridY = Math.floor(point.pos.y / state.fluidField.scaleY);

    state.fluidField.addVelocity(
      fluidGridX,
      fluidGridY,
      displacementX * config.SOFT_BODY_PUSH_STRENGTH / state.fluidField.scaleX,
      displacementY * config.SOFT_BODY_PUSH_STRENGTH / state.fluidField.scaleY
    );
    state.fluidField.addDensity(fluidGridX, fluidGridY, 60, 60, 80, 15);
  }
}

/**
 * Spawn one creature while wiring world references needed by runtime systems.
 */
function spawnCreature(state, config, SoftBodyClass, rng, dt, margin = 50) {
  const x = randomInRange(rng, margin, config.WORLD_WIDTH - margin);
  const y = randomInRange(rng, margin, config.WORLD_HEIGHT - margin);
  const body = withRandomSource(rng, () => new SoftBodyClass(state.nextSoftBodyId++, x, y, null));
  body.birthOrigin = 'floor_spawn';
  body.parentBodyId = null;
  body.generation = Number.isFinite(Number(body.generation)) ? Math.max(0, Math.floor(Number(body.generation))) : 0;
  body.lineageRootId = body.id;
  body.absoluteAgeTicks = 0;
  body.reproductionEventsCompleted = Number.isFinite(Number(body.reproductionEventsCompleted))
    ? Math.max(0, Math.floor(Number(body.reproductionEventsCompleted)))
    : 0;
  body.ticksSinceLastReproduction = null;
  body.setNutrientField(state.nutrientField);
  body.setLightField(state.lightField);
  body.setParticles(state.particles);
  body.setSpatialGrid(state.spatialGrid);

  // Spawn-time correction: keep newborn geometry inside world bounds and damp tiny-world rigidity.
  stabilizeNewbornBody(body, {
    config,
    dt
  });
  body.__newbornStabilityApplied = true;

  state.softBodyPopulation.push(body);
  return body;
}

/**
 * Fold per-creature energy accounting into global aggregates before removal.
 */
function accumulateRemovedBodyEnergy(state, body) {
  if (!state.globalEnergyGains || !state.globalEnergyCosts) return;

  state.globalEnergyGains.photosynthesis += body.energyGainedFromPhotosynthesis || 0;
  state.globalEnergyGains.eating += body.energyGainedFromEating || 0;
  state.globalEnergyGains.predation += body.energyGainedFromPredation || 0;

  state.globalEnergyCosts.baseNodes += body.energyCostFromBaseNodes || 0;
  state.globalEnergyCosts.emitterNodes += body.energyCostFromEmitterNodes || 0;
  state.globalEnergyCosts.eaterNodes += body.energyCostFromEaterNodes || 0;
  state.globalEnergyCosts.predatorNodes += body.energyCostFromPredatorNodes || 0;
  state.globalEnergyCosts.neuronNodes += body.energyCostFromNeuronNodes || 0;
  if (body.energyCostFromFootNodes) state.globalEnergyCosts.footNodes =
    (state.globalEnergyCosts.footNodes || 0) + body.energyCostFromFootNodes;
  state.globalEnergyCosts.swimmerNodes += body.energyCostFromSwimmerNodes || 0;
  state.globalEnergyCosts.photosyntheticNodes += body.energyCostFromPhotosyntheticNodes || 0;
  state.globalEnergyCosts.grabbingNodes += body.energyCostFromGrabbingNodes || 0;
  state.globalEnergyCosts.eyeNodes += body.energyCostFromEyeNodes || 0;
  state.globalEnergyCosts.jetNodes += body.energyCostFromJetNodes || 0;
  state.globalEnergyCosts.attractorNodes += body.energyCostFromAttractorNodes || 0;
  state.globalEnergyCosts.repulsorNodes += body.energyCostFromRepulsorNodes || 0;
  if (body.energyCostFromMuscleTension || body.energyCostFromMuscleWork) {
    state.globalEnergyCosts.muscleTension = (state.globalEnergyCosts.muscleTension || 0) + (body.energyCostFromMuscleTension || 0);
    state.globalEnergyCosts.muscleWork = (state.globalEnergyCosts.muscleWork || 0) + (body.energyCostFromMuscleWork || 0);
  }
  if (body.energyLostToShedding) {
    state.globalEnergyCosts.tissueShedding = (state.globalEnergyCosts.tissueShedding || 0) + body.energyLostToShedding;
  }
}

// Mark removals during the reverse pass. Slide the survivors down once,
// preserving reference identity, order and any untouched prefix. Repeated
// splices otherwise move the same live suffix for every concurrent death.
function closeGaps(items, first) {
  if (first === items.length) return;
  let write = first;
  for (let read = first + 1; read < items.length; read++) {
    const item = items[read];
    if (item !== null) items[write++] = item;
  }
  items.length = write;
}

function removeDeadParticles(state, dt, rng) {
  const items = state.particles;
  const pending = state.drift?.collect();
  if (!items.length) return;
  withRandomSource(rng, () => {
    let first = items.length;
    for (let i = items.length - 1; i >= 0; i--) {
      const particle = items[i];
      if (pending && i < pending.count && !particle.isEaten) pending.commit(i, particle);
      else particle.update(dt);
      if (particle.life <= 0) {
        items[i] = null;
        first = i;
      }
    }
    closeGaps(items, first);
  });
}

function shuffleArrayInPlace(items, rng = Math.random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, Number(rng()) || 0)) * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

function normalizeCreatureExecutionMode(mode) {
  const value = String(mode || '').trim().toLowerCase();
  if (!value) return 'legacy_reverse';

  if (value === 'legacy' || value === 'legacy_reverse' || value === 'reverse') {
    return 'legacy_reverse';
  }
  if (value === 'islands' || value === 'islands_deterministic' || value === 'islands_serial') {
    return 'islands_deterministic';
  }
  if (value === 'islands_shuffled' || value === 'shuffled' || value === 'islands_randomized') {
    return 'islands_shuffled';
  }
  return 'legacy_reverse';
}

function resolveCreatureExecutionPlan(state, runtimeConfig, constants, rng, {
  creatureExecutionMode = null,
  creatureIslandNeighborRadiusCells = null,
  creatureShuffleWithinIsland = false
} = {}) {
  const mode = normalizeCreatureExecutionMode(
    creatureExecutionMode ?? runtimeConfig.CREATURE_EXECUTION_MODE ?? 'legacy_reverse'
  );

  if (mode === 'legacy_reverse') {
    // Children are admitted after this pass, so a reversed copy is unnecessary.
    const order = state.softBodyPopulation;
    return {
      order,
      reverse: true,
      telemetry: {
        mode,
        islandCount: 0,
        largestIslandSize: 0,
        avgIslandSize: 0,
        neighborRadiusCells: null,
        shuffled: false,
        shuffledWithinIsland: false,
        bodyCount: order.length
      }
    };
  }

  const gridCellSize = constants.GRID_CELL_SIZE ?? runtimeConfig.GRID_CELL_SIZE;
  const autoNeighborRadius = computeIslandNeighborRadiusCells(runtimeConfig, gridCellSize);
  const neighborRadiusCells = Number.isFinite(Number(creatureIslandNeighborRadiusCells))
    ? Math.max(0, Math.floor(Number(creatureIslandNeighborRadiusCells)))
    : autoNeighborRadius;

  const islandBuild = buildCreatureInteractionIslands({
    softBodyPopulation: state.softBodyPopulation,
    spatialGrid: state.spatialGrid,
    gridCols: runtimeConfig.GRID_COLS,
    gridRows: runtimeConfig.GRID_ROWS,
    neighborRadiusCells
  });

  const islands = islandBuild.islands.map((group) => group.slice());
  const shuffled = mode === 'islands_shuffled';
  if (shuffled) {
    shuffleArrayInPlace(islands, rng);
    if (creatureShuffleWithinIsland) {
      for (const group of islands) {
        shuffleArrayInPlace(group, rng);
      }
    }
  }

  const order = islands.flat();
  const islandSizes = islands.map((g) => g.length);
  const largestIslandSize = islandSizes.length > 0 ? Math.max(...islandSizes) : 0;
  const avgIslandSize = islandSizes.length > 0
    ? islandSizes.reduce((sum, n) => sum + n, 0) / islandSizes.length
    : 0;

  return {
    order,
    telemetry: {
      mode,
      islandCount: islands.length,
      largestIslandSize,
      avgIslandSize: round(avgIslandSize, 4),
      neighborRadiusCells,
      autoNeighborRadius,
      shuffled,
      shuffledWithinIsland: Boolean(creatureShuffleWithinIsland),
      bodyCount: order.length,
      occupiedCells: islandBuild.occupiedCells,
      graphEdgeCount: islandBuild.edgeCount
    }
  };
}

function maybeLogInstabilityDiagnostic(telemetry, removalEvent, {
  diagnosticEveryN = 100,
  diagnosticReasons = null
} = {}) {
  const everyN = Math.max(1, Math.floor(Number(diagnosticEveryN) || 100));
  const reason = String(removalEvent?.unstableReason || 'unknown');

  const watched = Array.isArray(diagnosticReasons) && diagnosticReasons.length > 0
    ? new Set(diagnosticReasons.map((r) => String(r)))
    : new Set(['physics_invalid_motion', 'physics_nan_position', 'physics_non_finite_position', 'physics_invalid_motion_or_nan']);

  if (!watched.has(reason)) return;

  const reasonCount = Number(telemetry?.removedByReason?.[reason]) || 0;
  if (reasonCount <= 0 || (reasonCount % everyN) !== 0) return;

  const sample = {
    sampledAt: new Date().toISOString(),
    reasonCountForReason: reasonCount,
    event: removalEvent
  };

  telemetry.sampledDiagnostics.push(sample);
  if (telemetry.sampledDiagnostics.length > telemetry.maxSampledDiagnostics) {
    telemetry.sampledDiagnostics.splice(0, telemetry.sampledDiagnostics.length - telemetry.maxSampledDiagnostics);
  }

  try {
    console.warn(`[instability-diagnostic] ${JSON.stringify(sample)}`);
  } catch {
    console.warn('[instability-diagnostic] (json serialization failed)');
  }
}

/**
 * Remove unstable bodies and capture rich removal telemetry for diagnostics.
 */
function removeUnstableBodies(state, {
  captureInstabilityTelemetry = true,
  captureRemovalDetails = true,
  maxRecentDeaths = 1000,
  diagnosticEveryN = 100,
  diagnosticReasons = null
} = {}) {
  let removedCount = 0;
  const removedBodies = [];
  const telemetry = ensureInstabilityTelemetryState(state, maxRecentDeaths);

  let first = state.softBodyPopulation.length;
  for (let i = first - 1; i >= 0; i--) {
    const body = state.softBodyPopulation[i];
    if (!body.isUnstable) continue;

    const removalEvent = buildInstabilityRemovalEvent(state, body, telemetry, captureRemovalDetails);

    if (captureInstabilityTelemetry) {
      telemetry.totalRemoved += 1;
      if (removalEvent.unstableClass === 'physics') telemetry.totalPhysicsRemoved += 1;
      else if (removalEvent.unstableClass === 'non_physics') telemetry.totalNonPhysicsRemoved += 1;
      else telemetry.totalUnknownRemoved += 1;

      telemetry.removedByReason[removalEvent.unstableReason] = (telemetry.removedByReason[removalEvent.unstableReason] || 0) + 1;
      if (removalEvent.unstablePhysicsKind) {
        telemetry.removedByPhysicsKind[removalEvent.unstablePhysicsKind] = (telemetry.removedByPhysicsKind[removalEvent.unstablePhysicsKind] || 0) + 1;
      }
      telemetry.removedByBirthOrigin[removalEvent.birthOrigin] = (telemetry.removedByBirthOrigin[removalEvent.birthOrigin] || 0) + 1;
      telemetry.removedByLifecycleStage[removalEvent.lifecycleStage] = (telemetry.removedByLifecycleStage[removalEvent.lifecycleStage] || 0) + 1;
      telemetry.recentDeaths.push(removalEvent);
      if (telemetry.recentDeaths.length > telemetry.maxRecentDeaths) {
        telemetry.recentDeaths.splice(0, telemetry.recentDeaths.length - telemetry.maxRecentDeaths);
      }

      maybeLogInstabilityDiagnostic(telemetry, removalEvent, {
        diagnosticEveryN,
        diagnosticReasons
      });
    }

    removedBodies.push(removalEvent);
    accumulateRemovedBodyEnergy(state, body);
    state.softBodyPopulation[i] = null;
    first = i;
    removedCount++;
  }

  closeGaps(state.softBodyPopulation, first);
  return { removedCount, removedBodies };
}

/** Match the timing result shape without consulting the wall clock. */
function disabledClock() { return 0; }

/**
 * Execute one simulation tick using the shared real-engine update path.
 *
 * @param {object} state - Mutable world state (bodies, particles, fields, grid).
 * @param {number} dt - Delta time in seconds.
 * @param {object} options - Runtime controls and injectable classes.
 * @param {boolean} [options.captureStepTiming=true] - Set false to skip phase and per-creature clock reads.
 * @param {boolean} [options.captureRemovalDetails=true] - Set false to omit deep diagnostic snapshots on death.
 * @param {object} [options.admissions] - Count ready parent and seed turns deferred by the storage limit.
 * @param {boolean} [options.useReproductionIndex] - Force center indexing or linear reference scans. Automatic for large worlds.
 * @returns {{removedCount:number,removedBodies:object[],currentAnyUnstable:boolean,spawnTelemetry:object,reproductionTelemetry:object,computeTelemetry:object,populations:{creatures:number,particles:number}}}
 */
export function stepWorld(state, dt, options = {}) {
  const now = options.captureStepTiming === false ? disabledClock : Date.now;
  const tStep0 = now();
  const {
    config,
    configViews = null,
    rng = Math.random,
    organismDraws = null,
    SoftBodyClass = null,
    ParticleClass = null,
    allowReproduction = true,
    dispersal = null,
    admissions = null,
    maintainCreatureFloor = true,
    maintainParticleFloor = true,
    applyEmitters = true,
    applySelectedPointPush = true,
    creatureSpawnMargin = 50,
    creatureExecutionMode = null,
    creatureIslandNeighborRadiusCells = null,
    creatureShuffleWithinIsland = false,
    captureInstabilityTelemetry = true,
    captureRemovalDetails = true,
    maxRecentInstabilityDeaths = state.instabilityTelemetry?.maxRecentDeaths ?? 1000,
    instabilityDiagnosticEveryN = null,
    instabilityDiagnosticReasons = null
  } = options;

  const { runtime: runtimeConfig, constants } = resolveConfigViews(configViews || config);
  if (!runtimeConfig) {
    throw new Error('stepWorld requires options.config or options.configViews');
  }

  const stepTiming = {
    totalMs: 0,
    newbornStabilizeMs: 0,
    spatialGridMs: 0,
    emittersMs: 0,
    particlesMs: 0,
    fluidMs: 0,
    creatureUpdateMs: 0,
    reproductionMs: 0,
    telemetryMs: 0,
    cleanupMs: 0,
    floorMs: 0
  };

  state.simulationStep = (Number(state.simulationStep) || 0) + 1;

  // One-time newborn stabilization pass for already-present creatures (initial population,
  // freshly loaded worlds, or externally inserted bodies).
  let t0 = now();
  // External scenarios can inject bodies without updating the allocator.
  // Fold the high-water mark into the existing scan, including dying parents.
  let nextId = Number.isSafeInteger(state.nextSoftBodyId) ? Math.max(0, state.nextSoftBodyId) : 0;
  for (const body of state.softBodyPopulation) {
    if (body && body.id >= nextId && Number.isSafeInteger(body.id)) nextId = body.id + 1;
    if (!body || body.isUnstable || body.__newbornStabilityApplied) continue;
    if (Number.isFinite(Number(body.ticksSinceBirth)) && Number(body.ticksSinceBirth) > 1) {
      body.__newbornStabilityApplied = true;
      continue;
    }

    stabilizeNewbornBody(body, {
      config: runtimeConfig,
      dt
    });
    body.__newbornStabilityApplied = true;
  }

  state.nextSoftBodyId = nextId;
  stepTiming.newbornStabilizeMs += (now() - t0);

  t0 = now();
  // The default reverse order uses the population's own slots. Island modes
  // reorder animals and retain the original unpruned scan.
  const trackContacts = (options.useContactBounds ?? state.softBodyPopulation.length >= 128) &&
    normalizeCreatureExecutionMode(creatureExecutionMode ?? runtimeConfig.CREATURE_EXECUTION_MODE) === 'legacy_reverse';
  // A seed can need the living centers before any creature integrates. Fill
  // the same index while each body's points are hot. Only the default order
  // shares these slots. Otherwise direct births still build lazily below.
  const population = state.softBodyPopulation;
  const cellPool = state.drift?.cells;
  const sharedSight = runtimeConfig.EVOLUTION_RULES >= SHARED_SIGHT_RULES && runtimeConfig.SENSORY_CONTROL;
  cellPool?.launch(population, dt, runtimeConfig, !!(trackContacts && sharedSight && organismDraws));
  const sightPool = sharedSight && state.drift?.sight;
  const sightInputs = sightPool && sightPool.launch(population, state.particles, runtimeConfig, state.simulationStep);
  const shareCenters = trackContacts && state.spatialGrid && allowReproduction &&
    (options.useReproductionIndex ?? population.length >= 128) &&
    population.length < runtimeConfig.CREATURE_POPULATION_CEILING && dispersal?.hasReadySeed?.(dt);
  let reproductionIndex = shareCenters ? prepareReproductionIndex(population, population, runtimeConfig) : null;
  // Body positions and reproductive reserves stay fixed until dispersal.
  // Index receptive tissue while the same body is in the grid pass.
  const indexReceiver = allowReproduction && state.spatialGrid ? dispersal?.prepareReceivers?.() : null;
  const canopy = state.spatialGrid ? prepareCanopy(state.fluidField, runtimeConfig, state.drift?.sun, population.length) : null;
  const contacts = updateSpatialGrid(state, runtimeConfig, constants, true, trackContacts, reproductionIndex, indexReceiver, canopy, sightInputs);
  if (!state.spatialGrid) updateCanopy(state.fluidField, population, runtimeConfig);
  stepTiming.spatialGridMs += (now() - t0);

  t0 = now();
  if (applyEmitters) {
    applyVelocityEmitters(state, runtimeConfig);
  }
  stepTiming.emittersMs += (now() - t0);

  t0 = now();
  if (ParticleClass && state.fluidField) {
    if (maintainParticleFloor && state.particles.length < runtimeConfig.PARTICLE_POPULATION_FLOOR) {
      let particlesToSpawnToFloor = runtimeConfig.PARTICLE_POPULATION_FLOOR - state.particles.length;
      for (let i = 0; i < particlesToSpawnToFloor; i++) {
        if (state.particles.length >= runtimeConfig.PARTICLE_POPULATION_CEILING) break;
        spawnParticle(state, runtimeConfig, ParticleClass, rng);
      }
      runtimeConfig.particleEmissionDebt = 0;
    } else if (
      state.particles.length < runtimeConfig.PARTICLE_POPULATION_CEILING &&
      runtimeConfig.PARTICLES_PER_SECOND > 0
    ) {
      runtimeConfig.particleEmissionDebt += runtimeConfig.PARTICLES_PER_SECOND * dt;
      while (runtimeConfig.particleEmissionDebt >= 1 && state.particles.length < runtimeConfig.PARTICLE_POPULATION_CEILING) {
        spawnParticle(state, runtimeConfig, ParticleClass, rng);
        runtimeConfig.particleEmissionDebt -= 1;
      }
      // A full pool spills any missed arrivals. Clearing space later must
      // not release a backlog of food during a shortage.
      if (runtimeConfig.EVOLUTION_RULES >= SOLAR_RULES && runtimeConfig.particleEmissionDebt >= 1)
        runtimeConfig.particleEmissionDebt %= 1;
    }
  }
  stepTiming.particlesMs += (now() - t0);

  t0 = now();
  if (applySelectedPointPush) {
    maybeApplySelectedPointFluidPush(state, runtimeConfig);
  }

  if (runtimeConfig.DYES_ENABLED !== false) applyLandscapeDyeEmitters(state, runtimeConfig, dt, rng);
  applyLandscapeVelocityEmitters(state, runtimeConfig, dt, rng);

  if (state.fluidField) {
    if (typeof state.fluidField.seedCarrierTilesFromBodies === 'function') {
      state.fluidField.seedCarrierTilesFromBodies(state.softBodyPopulation, reproductionIndex);
    }
    const fluidStepEvery = Math.max(1, Math.floor(Number(runtimeConfig.FLUID_STEP_EVERY_N_TICKS) || 1));
    // The shared world stores a one-based simulationStep. Without this fallback
    // the browser and Node both ran every fluid pass as if it were tick zero.
    const worldTick = Math.max(0, Math.floor(Number(state.tick ?? (state.simulationStep - 1)) || 0));
    if ((worldTick % fluidStepEvery) === 0) {
      state.fluidField.dt = dt * fluidStepEvery;
      state.fluidField.step(worldTick);
    }
  }
  stepTiming.fluidMs += (now() - t0);
  state.drift?.launch(state.particles, dt, runtimeConfig, sightInputs);

  const creatureCeiling = runtimeConfig.CREATURE_POPULATION_CEILING;
  const canCreaturesReproduceGlobally = allowReproduction && state.softBodyPopulation.length < creatureCeiling;
  // Dormant offspring enter the same admission queue as direct births.
  const newOffspring = allowReproduction && dispersal
    ? dispersal.step(dt, Math.max(0, creatureCeiling - state.softBodyPopulation.length), reproductionIndex, admissions, indexReceiver) : [];
  const birthSpace = runtimeConfig.EVOLUTION_RULES >= 8 && canCreaturesReproduceGlobally
    ? createBirthSpace(runtimeConfig, state.fluidField?.reefs) : null;
  if (birthSpace) for (const seedling of newOffspring) birthSpace.reserve(seedling);
  if (runtimeConfig.EVOLUTION_RULES >= 17 && state.spatialGrid) {
    state.spatialGrid.growthSpace = birthSpace ?? createBirthSpace(runtimeConfig);
  }
  let reproductionBirths = newOffspring.length;
  let floorSpawns = 0;
  let currentAnyUnstable = false;
  const reproductionTelemetry = {
    consideredBodies: 0,
    attemptedParents: 0,
    successfulParents: 0,
    successfulBirths: newOffspring.length,
    attemptsWithoutBirths: 0,
    suppressedByGlobalDisabled: 0,
    suppressedByGlobalCeiling: 0,
    suppressedByCanReproduce: 0,
    suppressedByEnergy: 0,
    suppressedByCooldown: 0,
    suppressedByResources: 0,
    suppressedByDensity: 0,
    suppressedByFertilityRoll: 0,
    suppressedByDye: 0,
    suppressedByPlacementOrOther: 0
  };

  const creatureExecutionPlan = resolveCreatureExecutionPlan(state, runtimeConfig, constants, rng, {
    creatureExecutionMode,
    creatureIslandNeighborRadiusCells,
    creatureShuffleWithinIsland
  });
  state.lastComputeTelemetry = creatureExecutionPlan.telemetry;

  // Called within the body's seeded RNG scope. The food grid was already
  // built, so newly shed tissue first becomes edible on the following tick.
  const scatter = runtimeConfig.EVOLUTION_RULES >= 9 && ParticleClass && state.fluidField
    ? (point, energy, severedFrom) => {
        if (state.particles.length >= runtimeConfig.PARTICLE_POPULATION_CEILING) return;
        const particle = new ParticleClass(point.pos.x, point.pos.y, state.fluidField);
        particle.detritusEnergy = energy;
        if (severedFrom && options.remnantColor) particle.remnant = options.remnantColor(severedFrom);
        // Particle.update converts velocity to displacement using dt * 100.
        particle.vel.x = dt > 0 ? (point.pos.x - point.prevPos.x) / (dt * 100) : 0;
        particle.vel.y = dt > 0 ? (point.pos.y - point.prevPos.y) / (dt * 100) : 0;
        state.particles.push(particle);
      }
    : null;
  const meals = allowReproduction && contacts ? dispersal?.meals : null;
  if (meals?.sight) {
    state.spatialGrid.seedSight = meals.sight;
    state.spatialGrid.seedCourse = meals.course;
  }
  const creatureLoopStart = now();
  let samples = cellPool?.collect(true);
  // All organs sample the settled water before any emitter deposits dye.
  // A CPU deposit can otherwise affect only later animals in loop order.
  if (runtimeConfig.EVOLUTION_RULES >= DYE_CHEMISTRY_RULES) {
    // Reserve distribution and venom still matter in clear water.
    const dyes = runtimeConfig.DYES_ENABLED !== false;
    for (let slot = 0; slot < population.length; slot++) {
      const body = population[slot];
      if (runtimeConfig.EVOLUTION_RULES >= LOCAL_ENERGY_RULES) openLocal(body);
      if (runtimeConfig.EVOLUTION_RULES >= POWER_RULES) prepareTissuePower(body,runtimeConfig.EVOLUTION_RULES);
      if (dyes) sampleChemistry(body, state.fluidField, dt, samples?.at(slot, body.massPoints));
    }
  }
  // All visible targets are still in their indexed positions. Even when
  // the helpers are late the ordinary search sees this same scene. Leave
  // the outcome of a race for food to the mouths during integration.
  if (sharedSight) {
    const batch = sightPool ? sightPool.collect() : undefined;
    for (let slot = 0; slot < population.length; slot++) {
      const body = population[slot];
      if (body.isUnstable || body.numEyeNodes === 0) continue;
      const due = visualTick(body, state.simulationStep);
      if (!due && body._retainVision?.(state.fluidField, body.lightField, dt)) continue;
      body._updateEyeNodes?.(state.fluidField, body.lightField, dt,
        !!(body.motionGene || body.brain?.brainNode), due ? batch?.at(slot, body.massPoints) : undefined);
    }
  }
  // Sensing has not moved the bodies. A late water batch can still
  // supply motion even if chemistry sampled the field directly.
  samples ??= cellPool?.collect();
  const impacts = contacts?.impacts;
  const filters = usesFilterWeb(runtimeConfig.EVOLUTION_RULES) && state.spatialGrid
    ? new FilterPass(state,runtimeConfig,dt,scatter) : null;
  const { order, reverse } = creatureExecutionPlan;
  const prepared = reverse && samples?.prepareMotion?.(
    population, state.fluidField, dt, organismDraws, state.simulationStep, sightInputs);
  stepTiming.creatureUpdateMs += now() - creatureLoopStart;
  const billing = prepared && samples.fluid && state.spatialGrid;
  if (billing) billing.pendingBodies = samples;
  const paired=contacts && runtimeConfig.FIELD_ORGANS_ENABLED!==false && runtimeConfig.EVOLUTION_RULES>=PAIRED_FIELD_RULES;
  if (paired) state.spatialGrid.pairedFields=true;
  const originalSlots = contacts && !reverse ? new Map() : null;
  if (originalSlots) {
    for (let i = 0; i < population.length; i++) originalSlots.set(population[i], i);
  }
  const indexBirths = options.useReproductionIndex ?? (order.length >= 128);
  if (runtimeConfig.EVOLUTION_RULES >= 69 && state.spatialGrid?.growthSpace) {
    const space = state.spatialGrid.growthSpace;
    space.clearLiveLinks = (parent, anchors, x, y, r) => {
      if (indexBirths && !reproductionIndex)
        reproductionIndex = buildReproductionIndex(population, order, runtimeConfig);
      if (reproductionIndex) return reproductionIndex.isBudClear(parent, anchors, x, y, r);
      const spacing = Math.max(1, runtimeConfig.BODY_REPULSION_RADIUS_FACTOR || 1);
      for (const other of population)
        if (other !== parent && !other.isUnstable && !budClear(other, anchors, x, y, r, spacing, runtimeConfig)) return false;
      return true;
    };
  }
  for (let i = 0, count = order.length; i < count; i++) {
    const slot = reverse ? count - 1 - i : i;
    const body = order[slot];
    if (!body || body.isUnstable) {
      if (prepared?.[slot]) currentAnyUnstable = true;
      continue;
    }

    const tUpdate = now();
    const updateRng = organismDraws ? organismDraws.update(body.id, state.simulationStep) : rng;
    const oldCells = filters && body.filterWeb ? body.massPoints : null;
    withRandomSource(updateRng, () => {
      // Last tick's contacts all saw one common mesh. Resolve tears before
      // this body's next sensory and motor pass, never inside the hit loop.
      // A staged animal was checked for every wound before paying for motion.
      const start = prepared?.[slot];
      if (!start && runtimeConfig.EVOLUTION_RULES >= FRACTURE_RULES) {
        const edge = advanceWounds(body, dt);
        if (edge) {
          const cut = severSpring(body, edge, state, runtimeConfig, scatter);
          if (cut) rememberCut(body, edge, cut.removed, cut.lostSprings, runtimeConfig);
        }
      }
      const cells = start && samples.turn ? samples.turn(slot,body.massPoints,start)
        : samples?.at(originalSlots ? originalSlots.get(body) : slot, body.massPoints);
      if (start?.due) samples.settle(slot,start,state.fluidField,dt,cells);
      if (start) body._finishMotion(dt, state.fluidField, scatter, cells, start.dye, !!start.flexors || start.accepted);
      else body.updateSelf(dt, state.fluidField, scatter, cells, sharedSight);
    });
    if (oldCells) reindexFilter(body,oldCells,filters);
    if (contacts) expandContactBounds(contacts, originalSlots ? originalSlots.get(body) : slot, body, meals,
      prepared && samples.sweeps);
    stepTiming.creatureUpdateMs += (now() - tUpdate);
    // Only this body has integrated. Other bodies may receive forces or
    // energy during contact, but their positions change on their own turn.
    if (reproductionIndex) reproductionIndex.refresh(slot);
    if (body.isUnstable) {
      currentAnyUnstable = true;
      continue;
    }

    reproductionTelemetry.consideredBodies += 1;

    if (!allowReproduction) {
      reproductionTelemetry.suppressedByGlobalDisabled += 1;
      continue;
    }

    const remainingCreatureSlots = creatureCeiling - (state.softBodyPopulation.length + newOffspring.length);
    if (!canCreaturesReproduceGlobally || remainingCreatureSlots <= 0) {
      // Count time waiting to try. Conditions at the landing site, the
      // fertility roll and the eventual outcome are still unknown.
      if (admissions && runtimeConfig.canCreaturesReproduceGlobally && body.canReproduce &&
          body.creatureEnergy >= body.reproductionEnergyThreshold && !(body.failedReproductionCooldown > 0) &&
          (!body._reproductionResourceScale || body._reproductionResourceScale(body.getAveragePosition()) > 0)) {
        admissions.parentTicks++;
      }
      reproductionTelemetry.suppressedByGlobalCeiling += 1;
      continue;
    }

    if (!body.canReproduce) {
      reproductionTelemetry.suppressedByCanReproduce += 1;
      continue;
    }

    if (body.creatureEnergy < body.reproductionEnergyThreshold) {
      reproductionTelemetry.suppressedByEnergy += 1;
      continue;
    }

    const cooldownBefore = Number(body.failedReproductionCooldown) || 0;
    const densityBefore = Number(body.reproductionSuppressedByDensity) || 0;
    const resourcesBefore = Number(body.reproductionSuppressedByResources) || 0;
    const fertilityBefore = Number(body.reproductionSuppressedByFertilityRoll) || 0;
    const dyeBefore = Number(body.reproductionSuppressedByDye) || 0;

    reproductionTelemetry.attemptedParents += 1;
    // Count only living adults and juveniles for fertility. The separate
    // placement check also accounts for children awaiting admission.
    if (indexBirths && !reproductionIndex && cooldownBefore <= 0 && body._countNearbyCreatures) {
      reproductionIndex = buildReproductionIndex(state.softBodyPopulation, order, runtimeConfig);
    }
    // Each parent tries once per tick. Keep all siblings, including their
    // dispersal traits, on the same sequence in their original order.
    const birthRng = organismDraws ? organismDraws.reproduce(body.id, state.simulationStep) : rng;
    const offspring = withRandomSource(birthRng, () => body.reproduce({
      maxOffspring: remainingCreatureSlots,
      reproductionIndex,
      birthSpace
    }));

    const densityDelta = Math.max(0, (Number(body.reproductionSuppressedByDensity) || 0) - densityBefore);
    const resourcesDelta = Math.max(0, (Number(body.reproductionSuppressedByResources) || 0) - resourcesBefore);
    const fertilityDelta = Math.max(0, (Number(body.reproductionSuppressedByFertilityRoll) || 0) - fertilityBefore);
    const dyeDelta = Math.max(0, (Number(body.reproductionSuppressedByDye) || 0) - dyeBefore);

    reproductionTelemetry.suppressedByDensity += densityDelta;
    reproductionTelemetry.suppressedByResources += resourcesDelta;
    reproductionTelemetry.suppressedByFertilityRoll += fertilityDelta;
    reproductionTelemetry.suppressedByDye += dyeDelta;

    if (cooldownBefore > 0) {
      reproductionTelemetry.suppressedByCooldown += 1;
    }

    if (offspring && offspring.length) {
      reproductionBirths += offspring.length;
      reproductionTelemetry.successfulParents += 1;
      reproductionTelemetry.successfulBirths += offspring.length;
      if (dispersal) for (const child of offspring) {
        if (organismDraws) dispersal.inherit(child, body, null, birthRng);
        else dispersal.inherit(child, body);
      }
      newOffspring.push(...offspring);
      continue;
    }

    reproductionTelemetry.attemptsWithoutBirths += 1;

    if (
      cooldownBefore <= 0 &&
      densityDelta === 0 &&
      resourcesDelta === 0 &&
      fertilityDelta === 0 &&
      dyeDelta === 0
    ) {
      reproductionTelemetry.suppressedByPlacementOrOther += 1;
    }
  }
  if (billing) billing.pendingBodies = undefined;
  // Birth charges are complete. The contact passes do not spend tile
  // nutrients or recycled stock, so settlement can overlap them.
  if (billing) billing.nutrientExchange?.lane?.launch();
  if (paired) {
    state.spatialGrid.pairedFields=false;
    settleFields(contacts,runtimeConfig);
  }
  if (impacts) {
    const start = now();
    // All surviving bodies have now moved. Dispersed and direct offspring
    // enter the population below and take their first physical step next tick.
    impacts.finish(population, runtimeConfig, state.fluidField?.reefs?.recordPair, state.claspPass,
      prepared && impacts.refreshed ? samples.sweeps?.collect() : undefined);
    // All ordinary mouths have had their turn. Only the stock still in the
    // water can be trapped, using the actual endpoints after contact.
    if (filters) for (const body of population) filters.update(body);
    if (runtimeConfig.EVOLUTION_RULES >= FANG_PASS_RULES) {
      const wound = runtimeConfig.EVOLUTION_RULES >= CLASP_RULES && scatter
        ? (a,p,b,q,load,lost) => shedWound(state,scatter,a,p,b,q,load,lost) : null;
      (contacts.fangs ??= new FangPass()).finish(population, runtimeConfig, state.spatialGrid,
        state.fluidField?.reefs, contacts, filters?.onTear, wound, state.fluidField, billing ? samples.transportFor : undefined);
    }
    state.claspPass?.finish(state,runtimeConfig,dt);
    stepTiming.creatureUpdateMs += now() - start;
  }
  if (runtimeConfig.EVOLUTION_RULES >= 17 && state.spatialGrid) state.spatialGrid.growthSpace = null;
  if (meals?.sight) {
    state.spatialGrid.seedSight = null;
    state.spatialGrid.seedCourse = null;
  }
  meals?.finish();
  if (!impacts && runtimeConfig.EVOLUTION_RULES >= LOCAL_ENERGY_RULES) {
    const scratch = {};
    for (const body of population) {
      filters?.update(body);
      if (!body.isUnstable) circulate(body,scratch,true);
    }
  }
  if (contacts) state.spatialGrid.contactBounds = null;
  const creatureLoopMs = now() - creatureLoopStart;
  stepTiming.reproductionMs += Math.max(0, creatureLoopMs - stepTiming.creatureUpdateMs);

  t0 = now();
  if (newOffspring.length) {
    for (const child of newOffspring) {
      // SoftBody supplies only a placement-time ID, which can equal the parent's.
      // Reproduction and immigration must draw from the same world sequence.
      child.id = state.nextSoftBodyId++;
      if (runtimeConfig.EVOLUTION_RULES >= 11) setOrganLoci(child, true);
      stabilizeNewbornBody(child, {
        config: runtimeConfig,
        dt
      });
      child.__newbornStabilityApplied = true;
    }
    // A simultaneous germination wave can exceed the engine's function
    // argument limit. Commit in the same order after all stabilization.
    for (const child of newOffspring) state.softBodyPopulation.push(child);
  }

  updateEdgeLengthTelemetry(state, runtimeConfig);
  stepTiming.telemetryMs += (now() - t0);

  t0 = now();
  if (state.spatialGrid) state.spatialGrid.stationaryFoodCellSize = 0;
  removeDeadParticles(state, dt, rng);

  if (currentAnyUnstable && !runtimeConfig.isAnySoftBodyUnstable) {
    runtimeConfig.isAnySoftBodyUnstable = true;
  } else if (!currentAnyUnstable && runtimeConfig.isAnySoftBodyUnstable && !state.softBodyPopulation.some((b) => b.isUnstable)) {
    runtimeConfig.isAnySoftBodyUnstable = false;
  }

  const removal = removeUnstableBodies(state, {
    captureInstabilityTelemetry,
    captureRemovalDetails,
    maxRecentDeaths: maxRecentInstabilityDeaths,
    diagnosticEveryN: instabilityDiagnosticEveryN ?? runtimeConfig.INSTABILITY_DIAGNOSTIC_EVERY_N ?? 100,
    diagnosticReasons: instabilityDiagnosticReasons ?? runtimeConfig.INSTABILITY_DIAGNOSTIC_REASONS ?? null
  });
  stepTiming.cleanupMs += (now() - t0);
  const removedCount = removal.removedCount;
  const removedBodies = removal.removedBodies;

  t0 = now();
  if (maintainCreatureFloor && SoftBodyClass) {
    const neededToMaintainFloor = runtimeConfig.CREATURE_POPULATION_FLOOR - state.softBodyPopulation.length;
    if (neededToMaintainFloor > 0) {
      for (let i = 0; i < neededToMaintainFloor; i++) {
        if (state.softBodyPopulation.length >= runtimeConfig.CREATURE_POPULATION_CEILING) break;
        const spawned = spawnCreature(state, runtimeConfig, SoftBodyClass, rng, dt, creatureSpawnMargin);
        if (spawned) floorSpawns += 1;
      }
    }
  }
  stepTiming.floorMs += (now() - t0);
  stepTiming.totalMs = now() - tStep0;

  return {
    removedCount,
    removedBodies,
    currentAnyUnstable,
    spawnTelemetry: {
      reproductionBirths,
      floorSpawns,
      totalSpawns: reproductionBirths + floorSpawns
    },
    reproductionTelemetry,
    computeTelemetry: creatureExecutionPlan.telemetry,
    stepTiming,
    populations: {
      creatures: state.softBodyPopulation.length,
      particles: state.particles.length
    }
  };
}

/**
 * Public helper to rebuild spatial occupancy after bulk state changes (e.g. load).
 */
export function rebuildSpatialGrid(state, configOrViews) {
  const { runtime, constants } = resolveConfigViews(configOrViews);
  updateSpatialGrid(state, runtime, constants);
}
