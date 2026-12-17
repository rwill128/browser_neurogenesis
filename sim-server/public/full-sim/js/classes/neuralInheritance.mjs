import { NodeType as N } from './constants.js';
import config from '../config.js';
import { initializeMatrix, initializeVector } from '../utils.js';

export const LEARNING_TRANSFER = 0.25;

// Order must follow Brain._gatherBrainInputs and _applyBrainActionsToPoints.
// Blueprint coordinates survive translation, motion, and renumbering after tip
// loss. Developmental additions have no matching blueprint in the next body.
function layout(body) {
  const inputs = Array.from({ length: config.NEURAL_INPUT_SIZE_BASE }, (_, i) => 'body/' + i);
  const outputs = [];
  const points = body.massPoints;
  const ids = new Map(points.map((p, i) => {
    const bp = body.blueprintPoints?.[i];
    const origin = bp ? `born/${bp.relX}/${bp.relY}` : 'grown/' + i;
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
  for (const role of ['EMITTER', 'SWIMMER', 'EATER', 'PREDATOR', 'JET', 'ATTRACTOR', 'REPULSOR', 'GRABBER_TOGGLE']) {
    for (const p of points) {
      if (role === 'GRABBER_TOGGLE' ? !p.canBeGrabber : p.nodeType !== N[role]) continue;
      for (let j = 0; j < config['NEURAL_OUTPUTS_PER_' + role]; j++) {
        outputs.push(`${ids.get(p)}/${role}/${j}`);
      }
    }
  }
  return { inputs, outputs };
}

/**
 * A growing body retains its policy. A newborn gets matching innate weights
 * plus a fraction of the parent's deviation from them. The deviation decays
 * across untrained generations. Histories, rewards and actions never transfer.
 */
export function initializeAdaptivePolicy(body, nd, parent) {
  const next = layout(body);
  const growing = Boolean(nd.policyLayout);
  const source = growing ? nd : parent;
  const hidden = nd.hiddenLayerSize;
  const weightsIH = initializeMatrix(hidden, nd.inputVectorSize);
  const biasesH = initializeVector(hidden);
  const weightsHO = initializeMatrix(nd.outputVectorSize, hidden);
  const biasesO = initializeVector(nd.outputVectorSize);
  const innate = {
    weightsIH: weightsIH.map(row => row.slice()), biasesH: biasesH.slice(),
    weightsHO: weightsHO.map(row => row.slice()), biasesO: biasesO.slice(),
  };

  let count = 0, squareSum = 0, changed = false;
  function transfer(dst, base, i, value, initial) {
    if (!Number.isFinite(value) || !Number.isFinite(initial)) return;
    base[i] = initial;
    dst[i] = growing ? value : initial + LEARNING_TRANSFER * (value - initial);
    squareSum += (dst[i] - initial) ** 2;
    count++;
  }

  if (source?.policyLayout && source.innatePolicy) {
    const old = source.policyLayout, baseline = source.innatePolicy;
    const common = Math.min(hidden, source.biasesH.length);
    const match = (from, to) => {
      const indices = new Map(from.map((key, i) => [key, i]));
      const remap = to.map(key => indices.get(key));
      if (from.length !== to.length || remap.some((j, i) => j !== i)) changed = true;
      return remap;
    };
    changed = hidden !== source.biasesH.length;
    const inputs = match(old.inputs, next.inputs);
    for (let h = 0; h < common; h++) {
      transfer(biasesH, innate.biasesH, h, source.biasesH[h], baseline.biasesH[h]);
      inputs.forEach((j, i) => {
        if (j != null) transfer(weightsIH[h], innate.weightsIH[h], i, source.weightsIH[h][j], baseline.weightsIH[h][j]);
      });
    }
    match(old.outputs, next.outputs).forEach((j, i) => {
      if (j == null) return;
      transfer(biasesO, innate.biasesO, i, source.biasesO[j], baseline.biasesO[j]);
      for (let h = 0; h < common; h++) {
        transfer(weightsHO[i], innate.weightsHO[i], h, source.weightsHO[j][h], baseline.weightsHO[j][h]);
      }
    });
  }
  Object.assign(nd, { weightsIH, biasesH, weightsHO, biasesO, policyLayout: next, innatePolicy: innate });
  if (!growing) {
    nd.learningUpdates = 0;
    nd.lastReward = 0;
    nd.inheritedParameters = count;
    nd.inheritedLearning = count ? Math.sqrt(squareSum / count) : 0;
    nd.pendingState = null;
  }
  return growing && changed;
}
