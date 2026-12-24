import { TRACE_RULES, TRACE_SLOT } from './foodScent.mjs';
import { inheritDormant, validControllerOrigin } from './dormantCore.mjs';
import { varyCoreInputs } from './coreInheritance.mjs';
import { varyMotorReadouts } from './motorInheritance.mjs';
import { initialGene, createTemporal } from './temporal.mjs';
import { remapCredit } from './eligibility.mjs';
import { configureTissue, finalizeLocalOrigins } from './tissuePolicy.mjs';
import { pruneDeferred } from './pruneDeferred.mjs';
import { collectProofs, sameInheritedChannel } from '../engine/materialIdentity.mjs';
import { markSites } from '../engine/developmentLoci.mjs';
import { inheritedSites, storeGrowthPolicy, applyGrowthPolicy } from './deferredPolicy.mjs';
import { remapExperience, REMAPPED } from './remodelMemory.mjs';
import { assignOrigin } from './MassPoint.js';
import { NodeType as N } from './constants.js';
import config from '../config.js';
import { initializeMatrix, initializeVector } from '../utils.js';
import { ORGAN_LABELS, organLabels } from './organSenses.mjs';
import { UPTAKE_RULES, UPTAKE_SLOT, feeder } from './uptake.mjs';
import { MEMBRANE_SLOT, MEMBRANE_SENSE_RULES } from './membraneSense.mjs';
import { BEARING_RULES, PRESSURE_FORWARD, PRESSURE_LATERAL } from './pressureBearing.mjs';
import { MOTION_INPUTS } from './selfMotion.mjs';
import { RETINAL_RULES } from './retinalMotion.mjs';
import { mapColumns, BODY_MAP_RULES } from './bodyMap.mjs';
import { hasMotionFeedback, hasCommandFeedback, remapCommands, motorOutputs } from './commandFeedback.mjs';
import { FANG_CONTROL_RULES } from './fangControl.mjs';
import { mulberry32 } from '../engine/random.mjs';

import { LEARNING_TRANSFER } from './retention.mjs';
export { LEARNING_TRANSFER };
export { EFFECTOR_ROLES } from './commandFeedback.mjs';

// The widest matrix is input → hidden. Keep both copies in one private
// allocation, with disjoint row views and the same row-major RNG sequence.
// The classic JSON exporter still sees an ordinary numeric list.
export class PolicyRow extends Float64Array {
  toJSON() { return Array.from(this); }
}

export function packedPolicyEnabled() {
  return config.TRANSMIT_LEARNING && config.RECURRENT_LEARNING && config.NUMERIC_POLICY_INPUTS;
}

function inputMatrices(rows, cols, range, start, silent) {
  const count = rows * cols;
  const values = new Float64Array(2 * count);
  if (silent) {
    for (let h = 0; h < count; h += cols) {
      for (let i = h; i < h + start; i++) values[i] = (Math.random() * 2 - 1) * range;
      for (let i = h + start + silent; i < h + cols; i++) values[i] = (Math.random() * 2 - 1) * range;
    }
  } else {
    for (let i = 0; i < count; i++) values[i] = (Math.random() * 2 - 1) * range;
  }
  values.copyWithin(count, 0, count);
  const live = new Array(rows), innate = new Array(rows);
  const stride = cols * Float64Array.BYTES_PER_ELEMENT;
  for (let h = 0; h < rows; h++) {
    live[h] = new PolicyRow(values.buffer, h * stride, cols);
    innate[h] = new PolicyRow(values.buffer, (rows + h) * stride, cols);
  }
  return { live, innate };
}

// Call on the private blueprint copy of a duplicated or grafted organ.
// Keep this field on a surviving organ even if its blueprint coordinates move.
export function newOrganLocus(point) {
  delete point.policyLocus;
  delete point.frameSite;
  delete point.fork;
  delete point.segmentSite;
  delete point.flexGene;
  delete point.segmentGroup;
  delete point.organRepeat;
  delete point.frameBud;
  delete point.frameRay;
  return point;
}

// A germline locus identifies the body and slot where this organ first arose.
// Organ roles, array positions and coordinates can subsequently change. A
// dormant embryo has no world ID yet, so its new organs have provisional keys.
// They cannot match an admitted parent's inputs or outputs.
export function setOrganLoci(body, admitted = false) {
  if (config.EVOLUTION_RULES >= 24) markSites(body);
  const points = body.blueprintPoints;
  if (!points?.length) return;
  const seen = admitted ? null : new Set();
  let renamed = false;
  for (let i = 0; i < points.length; i++) {
    const bp = points[i];
    const locus = bp.policyLocus;
    // For accidental duplicate copies keep the first occurrence only.
    if (typeof locus === 'string' && locus.startsWith('locus/') && !seen?.has(locus)) {
      seen?.add(locus);
      continue;
    }
    bp.policyLocus = body.id < 0 ? null : 'locus/' + body.id + '/' + i;
    if (admitted) {
      const point = body.massPoints[i];
      if (body.eyeResponses && point.nodeType === N.EYE) {
        const row = body.eyeResponses.find(r => r.policyOrigin === point.policyOrigin);
        if (row) row.policyOrigin = bp.policyLocus;
        const receptor = body.dyeReceptors?.find(r => r.policyOrigin === point.policyOrigin);
        if (receptor) receptor.policyOrigin = bp.policyLocus;
      }
      assignOrigin(point, bp.policyLocus);
      renamed = true;
    }
  }
  // Finalize names only. Channel order and initialized parameters are fixed
  // at conception. No second inheritance, experience reset or random draws.
  const nd = renamed && body.brain?.brainNode?.neuronData;
  if (nd?.policyLayout) {
    const previous = nd.policyLayout;
    nd.policyLayout = layout(body, false);
    const origin = body.brain.brainNode.policyOrigin;
    if (config.EVOLUTION_RULES >= 58 && validControllerOrigin(origin)) nd.controllerOrigin = origin;
    // Only now can new organs take their final place in the wiring rank.
    // Keep a candidate only for the identical set and order of signals.
    if (nd.temporal?.products) {
      const { admission } = nd.temporal;
      nd.temporal = createTemporal(nd.policyLayout, nd.temporal.gene, {
        source: nd.temporal, previous, living: true, keepWindow: true,
        onRetain(pairs) { nd.inheritedParameters += pairs; },
      });
      // Finish the birth receipt in the same column order as a transfer
      // directly to the final layout. A displaced candidate never counts.
      if (admission) {
        const { slots, products, weights } = nd.temporal;
        const motors = nd.policyLayout.outputs.length / 2;
        let sum = admission.squareSum;
        for (let j = 0; j < products.length; j++) {
          for (let m = 0; m < motors; m++) {
            const weight = weights[slots.length * motors + m * products.length + j];
            if (weight !== 0) nd.inheritedTemporalChanges++;
            sum += weight * weight;
          }
        }
        nd.inheritedLearning = nd.inheritedParameters ? Math.sqrt(sum / nd.inheritedParameters) : 0;
      }
    }
    if (nd.localMemory) finalizeLocalOrigins(body, nd);
  }
}

// Save the physical origin separately from the current role and eye target.
// A body may lose cells before it ever grows a neuron. Capture origins
// while the original point order is still available, even without a policy.
export function ensurePolicyOrigin(body, i, grown) {
  const p = body.massPoints[i];
  if (p.policyOrigin != null) return p.policyOrigin;
  const bp = grown ? null : body.blueprintPoints?.[i];
  if (bp && config.EVOLUTION_RULES >= 11) assignOrigin(p, bp.policyLocus ?? 'embryo/' + i);
  else assignOrigin(p, bp ? `born/${bp.relX}/${bp.relY}` : `grown/${body.absoluteAgeTicks}/${i}`);
  return p.policyOrigin;
}

// Order must follow Brain._gatherBrainInputs and _applyBrainActionsToPoints.
function layout(body, growing) {
  const inputs = Array.from({ length: config.NEURAL_INPUT_SIZE_BASE }, (_, i) => 'body/' + i);
  const points = body.massPoints;
  const ids = new Map(points.map((p, i) => {
    const origin = ensurePolicyOrigin(body, i, growing);
    return [p, `${origin}/${p.nodeType}`];
  }));
  for (const { p1, p2 } of body.springs) {
    inputs.push('strain/' + [ids.get(p1), ids.get(p2)].sort().join(':'));
  }
  for (const p of points) {
    if (p.nodeType === N.SWIMMER || p.nodeType === N.JET) {
      inputs.push('vx/' + ids.get(p), 'vy/' + ids.get(p));
    }
  }
  for (const p of points) {
    if (p.nodeType === N.EYE) {
      const eye = ids.get(p) + '/' + p.eyeTargetType;
      inputs.push('seen/' + eye, 'distance/' + eye, 'angle/' + eye);
    }
  }
  if (config.EVOLUTION_RULES >= RETINAL_RULES && hasMotionFeedback()) {
    for (const p of points) if (p.nodeType === N.EYE) {
      const eye = 'slip/' + ids.get(p) + '/' + p.eyeTargetType;
      inputs.push(eye + '/approach', eye + '/clockwise');
    }
  }
  const outputs = motorOutputs(body, ids);
  if (config.EVOLUTION_RULES >= BODY_MAP_RULES && hasMotionFeedback())
    inputs.push(...mapColumns(points));
  if (hasMotionFeedback()) inputs.push(...MOTION_INPUTS);
  if (hasCommandFeedback()) {
    for (let j = 0; j < outputs.length; j += 2) inputs.push('cmd/' + outputs[j]);
  }
  // Per-cell sensors always occupy the last block, including after growth.
  if (config.SENSORY_CONTROL) {
    for (const p of points) {
      const id = p.nodeType === N.EYE ? ids.get(p) + '/' + p.eyeTargetType : ids.get(p);
      const prefix = 'organ/' + id + '/';
      for (const name of organLabels(p, config.EVOLUTION_RULES)) inputs.push(prefix + name);
    }
  }
  const proofs = config.EVOLUTION_RULES >= 38 && collectProofs(points);
  return proofs ? { inputs, outputs, proofs } : { inputs, outputs };
}

/**
 * A growing body retains its policy. A newborn gets matching innate weights
 * plus a fraction of the parent's deviation from them. The deviation decays
 * across untrained generations. Histories, rewards and actions never transfer.
 */
export function initializeAdaptivePolicy(body, nd, parent) {
  const growing = Boolean(nd.policyLayout);
  const late = !growing && !!body.latePolicy;
  const priorLayout = nd.policyLayout;
  const oldRows = nd.localMemory?.rows;
  let fromInputs, fromOutputs;
  const next = layout(body, growing);
  const source = growing ? nd : parent;
  const oldTemporal = source?.temporal;
  const oldLayout = source?.policyLayout;
  const hidden = nd.hiddenLayerSize;
  const recurrent = Boolean(config.RECURRENT_LEARNING);
  // Fan-aware initialization prevents a wide sensory array saturating tanh.
  // New feedback weights start at zero. Preserve the initial range and
  // random draws for every other input. Inheritance can fill them below.
  const feedback = hasCommandFeedback();
  const motion = hasMotionFeedback();
  const map = motion && config.EVOLUTION_RULES >= BODY_MAP_RULES ?
    2 * (body.massPoints.length + body.massPoints.reduce((n,p) => n + (p.nodeType === N.EYE),0)) : 0;
  if (map) nd.bodyMapWidth = map;
  const retinal = motion && config.EVOLUTION_RULES >= RETINAL_RULES ? map - 2 * body.massPoints.length : 0;
  if (retinal) nd.retinalWidth = retinal;
  else if (nd.retinalWidth !== undefined) delete nd.retinalWidth;
  const silent = retinal + map + (feedback ? next.outputs.length / 2 : 0) + (motion ? MOTION_INPUTS.length : 0);
  if (feedback) nd.inputVectorSize = next.inputs.length;
  const original = nd.inputVectorSize - silent;
  const start = original - body.massPoints.length * ORGAN_LABELS.length;
  if (motion) nd.motionStart = start + retinal + map;
  const range = recurrent ? Math.sqrt(6 / (hidden + original)) : 1;
  const packed = packedPolicyEnabled() ? inputMatrices(hidden, nd.inputVectorSize, range, start, silent) : null;
  const weightsIH = packed?.live ?? initializeMatrix(hidden, original, range);
  if (!packed && silent) for (const row of weightsIH) row.splice(start, 0, ...Array(silent).fill(0));
  const biasesH = initializeVector(hidden, recurrent ? 0.1 : 1);
  // Founders are stocked on a common stream, even when the world later
  // discards these networks for inherited rhythms. Keep every old row
  // and the next founder unchanged when adding the new motor pairs.
  const extra = config.EVOLUTION_RULES >= FANG_CONTROL_RULES && body.generation === 0 && !growing
    ? 2 * body.numPredatorNodes : 0;
  const rows = nd.outputVectorSize - extra;
  const weightsHO = initializeMatrix(rows, hidden, recurrent ? Math.sqrt(6 / (hidden + rows)) : 1);
  const biasesO = initializeVector(rows, recurrent ? 0.1 : 1);
  if (extra) {
    const at = next.outputs.findIndex(name => name.endsWith('/PREDATOR/0'));
    const draw = mulberry32(config.EXPLORATION_SEED ^ 0x46414e47 ^ Math.imul(body.id, 0x9e3779b9));
    const scale = recurrent ? Math.sqrt(6 / (hidden + nd.outputVectorSize)) : 1;
    const row = () => Array.from({ length: hidden }, () => (2 * draw() - 1) * scale);
    weightsHO.splice(at, 0, ...Array.from({ length: extra }, row));
    biasesO.splice(at, 0, ...Array.from({ length: extra }, () => (2 * draw() - 1) * (recurrent ? .1 : 1)));
  }
  const weightsHH = recurrent ? initializeMatrix(hidden, hidden, 0.35 / hidden) : null;
  if (recurrent) for (let i = 0; i < hidden; i++) weightsHH[i][i] += 0.45;
  const innate = {
    weightsIH: packed?.innate ?? weightsIH.map(row => row.slice()), biasesH: biasesH.slice(),
    weightsHO: weightsHO.map(row => row.slice()), biasesO: biasesO.slice(),
  };
  if (recurrent) innate.weightsHH = weightsHH.map(row => row.slice());

  // These readings replace silent eye slots on other tissues. Consume
  // the original draws, then start neutral before inheritance and mutation.
  if (config.SENSORY_CONTROL && config.EVOLUTION_RULES >= UPTAKE_RULES) {
    function neutral(j) {
      for (let h = 0; h < hidden; h++) weightsIH[h][j] = innate.weightsIH[h][j] = 0;
    }
    for (const [i,p] of body.massPoints.entries()) {
      const j = start + silent + i * ORGAN_LABELS.length;
      if (feeder(p.nodeType)) neutral(j + UPTAKE_SLOT);
      if (config.EVOLUTION_RULES >= BEARING_RULES && p.nodeType !== N.EYE) {
        if (config.EVOLUTION_RULES >= MEMBRANE_SENSE_RULES) neutral(j + MEMBRANE_SLOT);
        if (config.EVOLUTION_RULES >= TRACE_RULES) neutral(j + TRACE_SLOT);
        // Trace change starts at zero on first exposure. Keep the existing
        // random recurrent input column for it. Direct links from sensory
        // history start at zero, like the other temporal connections.
        neutral(j + PRESSURE_FORWARD);
        neutral(j + PRESSURE_LATERAL);
      }
    }
  }

  let count = 0, squareSum = 0, changed = false, remapped = false, commandMatches;
  const rates = config.EVOLUTION_RULES >= 43 ? body.temporalGene : null;
  const coreRate = rates?.keepCore ?? LEARNING_TRANSFER;
  const localRate = rates?.keepLocal ?? LEARNING_TRANSFER;
  function transfer(dst, base, i, value, initial, rate = coreRate) {
    if (!Number.isFinite(value) || !Number.isFinite(initial)) return;
    base[i] = initial;
    dst[i] = growing ? value : initial + rate * (value - initial);
    squareSum += (dst[i] - initial) ** 2;
    count++;
  }

  if (source?.policyLayout && source.innatePolicy) {
    const old = source.policyLayout, baseline = source.innatePolicy;
    const common = Math.min(hidden, source.biasesH.length);
    const match = (from, to) => {
      const indices = new Map();
      for (let j = 0; j < from.length; j++) indices.set(from[j], j);
      // Ambiguous sources cannot identify a particular organ. Normal layouts
      // are unique. A malformed or external imprint must not redirect siblings.
      if (config.EVOLUTION_RULES >= 11 && indices.size !== from.length) {
        for (let j = 0; j < from.length; j++) if (indices.get(from[j]) !== j) indices.delete(from[j]);
      }
      const remap = new Array(to.length);
      if (from.length !== to.length) changed = true;
      for (let i = 0; i < to.length; i++) {
        let j = indices.get(to[i]);
        if (late && j !== undefined && !sameInheritedChannel(to[i], old, next)) j = undefined;
        remap[i] = j;
        if (j !== i) changed = true;
        // Strings are immutable. The layout arrays and weights stay private.
        if (j !== undefined) to[i] = from[j];
      }
      return remap;
    };
    changed = hidden !== source.biasesH.length || recurrent !== Boolean(source.weightsHH);
    const inputs = match(old.inputs, next.inputs);
    for (let h = 0; h < common; h++) {
      transfer(biasesH, innate.biasesH, h, source.biasesH[h], baseline.biasesH[h]);
      if (recurrent && source.weightsHH && baseline.weightsHH) {
        for (let j = 0; j < common; j++) {
          transfer(weightsHH[h], innate.weightsHH[h], j, source.weightsHH[h][j], baseline.weightsHH[h][j]);
        }
      }
      inputs.forEach((j, i) => {
        if (j != null) transfer(weightsIH[h], innate.weightsIH[h], i, source.weightsIH[h][j], baseline.weightsIH[h][j]);
      });
    }
    const outputs = match(old.outputs, next.outputs);
    if (feedback && growing) commandMatches = outputs;
    if (!growing) {
      fromInputs = inputs;
      fromOutputs = outputs;
    }
    // Only a living, unchanged recurrent core can retain its own experience.
    // A parent donates weights but never observations, actions or memory.
    if (config.EVOLUTION_RULES >= 21 && growing && changed && recurrent &&
        source.weightsHH && common === hidden && source.biasesH.length === hidden) {
      remapped = remapExperience(nd, old, inputs, outputs);
      if (remapped) {
        fromInputs = inputs;
        fromOutputs = outputs;
      }
    }
    outputs.forEach((j, i) => {
      if (j == null) return;
      transfer(biasesO, innate.biasesO, i, source.biasesO[j], baseline.biasesO[j]);
      for (let h = 0; h < common; h++) {
        transfer(weightsHO[i], innate.weightsHO[i], h, source.weightsHO[j][h], baseline.weightsHO[j][h]);
      }
    });
  }
  Object.assign(nd, { weightsIH, biasesH, weightsHO, biasesO, policyLayout: next, innatePolicy: innate });
  if (feedback) nd.commandFeedback = remapCommands(nd.commandFeedback, next.outputs, commandMatches);
  if (recurrent) {
    nd.weightsHH = weightsHH;
    if (!growing || (changed && !remapped)) {
      nd.hiddenState = Array(hidden).fill(0);
      nd.previousHiddenState = null;
      nd.memoryStrength = 0;
      nd.rewardBaseline = 0;
    }
  } else if (nd.weightsHH) {
    delete nd.weightsHH;
    delete nd.hiddenState;
    delete nd.previousHiddenState;
  }
  if (config.EVOLUTION_RULES >= 25 && recurrent && config.SENSORY_CONTROL) {
    const copyLocal = (dst, base, i, value, initial) => transfer(dst, base, i, value, initial, localRate);
    configureTissue(body, nd, parent, growing, growing && (!changed || remapped), copyLocal, localRate);
  }
  if (config.EVOLUTION_RULES >= 33 && recurrent && config.SENSORY_CONTROL) {
    // The first core in a founder samples its allele once. A replacement
    // core draws no new mutation and starts with an empty sensory history.
    const gene = body.temporalGene ??= initialGene(Math.random, config.EVOLUTION_RULES);
    if (!growing) {
      nd.inheritedTemporalChanges = 0;
      nd.temporalUpdates = 0;
    }
    nd.temporal = createTemporal(next, gene, {
      source: oldTemporal, previous: oldLayout, living: growing, late,
      keepWindow: growing && nd.outputVectorSize > 0 && (!changed || remapped),
      transfer: LEARNING_TRANSFER,
      recordReceipt: config.EVOLUTION_RULES >= 45,
      awaitLoci: config.EVOLUTION_RULES >= 91 && body.id < 0,
      onInherit(weight) {
        count++;
        squareSum += weight * weight;
        if (weight !== 0) nd.inheritedTemporalChanges++;
      },
    });
    if (nd.temporal.admission) nd.temporal.admission.squareSum = squareSum;
  }
  if (!growing || !recurrent || !nd.outputVectorSize || (changed && !remapped)) {
    if (nd.eligibility) delete nd.eligibility;
    if (nd.returnPower !== undefined) delete nd.returnPower;
  } else if (nd.eligibility) {
    remapCredit(nd, priorLayout, oldRows ?? [], fromInputs, fromOutputs);
  }
  if (!growing) {
    nd.learningUpdates = 0;
    nd.lastReward = 0;
    nd.inheritedParameters = count;
    nd.inheritedLearning = count ? Math.sqrt(squareSum / count) : 0;
    nd.pendingState = null;
  }
  if (config.EVOLUTION_RULES >= 24) {
    // At conception copy values only. At expression fill new, exact columns
    // on the same hidden core, leaving the child's own updates intact.
    if (growing) {
      applyGrowthPolicy(nd, priorLayout);
    } else if (parent?.policyLayout && parent.innatePolicy && parent.weightsHH && recurrent) {
      const eligible = parent.policyLayout.inputs.some(s => s.includes('dev/')) && inheritedSites(body, parent.policyLayout);
      if (eligible) {
        const matched = late ? { inputs: fromInputs, outputs: fromOutputs } : null;
        const p = storeGrowthPolicy(parent, nd, eligible, coreRate, matched);
        if (!p.inputs.size && !p.outputs.size) delete nd.pendingGrowth;
      }
    }
  }
  if (!growing && parent?.policyLayout?.proofs && (nd.pendingGrowth || nd.pendingLocal))
    nd.pendingProofs = parent.policyLayout.proofs.slice();
  if (nd.pendingProofs && !nd.pendingGrowth && !nd.pendingLocal) delete nd.pendingProofs;
  if (config.EVOLUTION_RULES >= 40) pruneDeferred(body, nd);
  if (config.EVOLUTION_RULES >= 55 && !growing && recurrent && fromOutputs) {
    const count = varyMotorReadouts(nd, parent, fromOutputs, config, Math.random.motorReadouts ?? Math.random);
    if (count) body._bumpMutationStat?.('motorReadout', count);
  }
  if (config.EVOLUTION_RULES >= 56 && !growing && recurrent && fromInputs) {
    varyCoreInputs(nd, parent, fromInputs, config, Math.random.coreInputs ?? Math.random, (key) =>
      body._bumpMutationStat?.(key));
  }
  if (config.EVOLUTION_RULES >= 58 && !growing && recurrent) inheritDormant(body, nd, parent);
  return remapped ? REMAPPED : growing && changed;
}
