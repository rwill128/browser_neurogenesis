// A single counterfactual forward pass. All memory, including receptor
// adaptation and local recurrent state, starts just before the live pass.
// Nothing from this calculation is applied to a motor or fed back to a brain.
import { Brain } from '../full-sim/js/classes/Brain.js';
import { NodeType as N, EyeTargetType } from '../full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';
import { writeRetinalChange } from '../full-sim/js/classes/retinalMotion.mjs';
import { writeImage } from '../full-sim/js/classes/bodyMap.mjs';
import { thrustEffort } from '../full-sim/js/classes/commandFeedback.mjs';
import { motorKeys, motorNoise } from '../full-sim/js/engine/motorNoise.mjs';
import { localPower } from '../full-sim/js/classes/tissuePower.mjs';
import { motorSuffix } from './mealWindow.mjs';
import config from '../full-sim/js/config.js';

const tau = 2 * Math.PI;
const wrap = a => a >= Math.PI ? a - tau : a < -Math.PI ? a + tau : a;

// Use the same two angular conventions as the core eye inputs and the
// continuous organ channels. Alter only eyes that reported this particle.
export function reversedInput(brain, input, eyes) {
  const points = brain.softBody.massPoints;
  const columns = brain.brainNode.neuronData.policyLayout.inputs;
  const copy = input.slice();
  for (const eye of eyes) {
    const i = points.indexOf(eye);
    if (i < 0 || !eye.seesTarget || eye.nodeType !== N.EYE ||
        eye.eyeTargetType !== EyeTargetType.PARTICLE || eye.eyeSeedCoat !== -1) return;
    const key = eye.policyOrigin + '/' + eye.nodeType + '/' + eye.eyeTargetType;
    const j = columns.indexOf('angle/' + key);
    const organ = input.length - (points.length - i) * ORGAN_INPUTS;
    if (j < 0 || columns[organ + 11] !== 'organ/' + key + '/Eye forward' ||
        columns[organ + 12] !== 'organ/' + key + '/Eye lateral') return;
    const signal = eye.eyeTransmission;
    const direction = wrap(eye.nearestTargetDirection + Math.PI);
    const bearing = direction - brain.heading;
    copy[j] = signal * (wrap(bearing) / Math.PI);
    copy[organ + 11] = signal * Math.cos(bearing);
    copy[organ + 12] = signal * Math.sin(bearing);
    const nd = brain.brainNode.neuronData;
    if (nd.retinalWidth) {
      const slot = columns.indexOf('slip/' + key + '/approach');
      if (slot < 0 || columns[slot+1] !== 'slip/' + key + '/clockwise') return;
      writeRetinalChange(copy,slot,nd.pendingState,copy,j-2,config.EYE_DETECTION_RADIUS);
    }
    if (nd.bodyMapWidth) {
      const slot = columns.indexOf('image/' + key + '/forward');
      if (slot < 0 || columns[slot + 1] !== 'image/' + key + '/lateral') return;
      writeImage(copy, slot, eye, brain.softBody.getAveragePosition(), Math.cos(brain.heading),
        Math.sin(brain.heading), direction, config.EYE_DETECTION_RADIUS);
    }
  }
  return copy;
}

export function previewState(nd, input) {
  // The pass replaces hidden vectors and local prior/now. The sensory
  // trace, in contrast, is advanced in place. Share the read-only weights.
  const shadow = {
    weightsIH: nd.weightsIH, weightsHH: nd.weightsHH, weightsHO: nd.weightsHO,
    biasesH: nd.biasesH, biasesO: nd.biasesO,
    hiddenState: nd.hiddenState, hiddenLayerSize: nd.hiddenLayerSize, restingThrust: nd.restingThrust,
    localMemory: nd.localMemory && { ...nd.localMemory },
    // products is a non-enumerable plan rebuilt for each neural layout.
    temporal: nd.temporal && { ...nd.temporal, products: nd.temporal.products, senses: nd.temporal.senses.slice() },
  };
  Brain.prototype._propagateBrainOutputs.call({ brainNode: { neuronData: shadow } }, input);
  return shadow;
}

export function previewOutputs(nd, input) {
  return previewState(nd, input).rawOutputs;
}

function draw(output, i, z) {
  return z * (Math.exp(Math.max(-3, Math.min(1, output[i + 1]))) + 1e-6) + output[i];
}

// Capture the real pre-decision state, then wait until the sampler tells
// us which motors took a fresh command. Never advance a cooldown twice.
export function compareBearing(brain, input, eyes, publish) {
  const b = brain.softBody, nd = brain.brainNode.neuronData;
  if (!nd?.weightsHH || !nd.policyLayout || !Number.isFinite(brain.heading) ||
      !b.massPoints.some(p => p.nodeType === N.JET || p.nodeType === N.SWIMMER || p.nodeType === N.FOOT)) return;
  const alternate = reversedInput(brain, input, eyes);
  if (!alternate) return;
  return compareMealThrust(brain, alternate, result => publish({ ...result,
    eye:b.massPoints.indexOf(eyes[0])+1, eyes:eyes.length,
    direction:eyes[0].nearestTargetDirection, signal:eyes[0].eyeTransmission }));
}

// Meal observations compare all three requested commands after scaling
// by the active neuron's power, before traction and motor work limits.
// Dedicated water experiments retain their original motor set and scale.
export function compareMealThrust(brain, alternate, publish, policy) {
  return compareThrust(brain, alternate, publish, policy, true);
}

// Offline observations can withhold other channels at the same decision
// boundary. A caller supplies the alternative, never a replacement action.
export function compareThrust(brain, alternate, publish, policy, meal = false) {
  const drive = meal ? localPower(brain.brainNode) : 1;
  const b = brain.softBody, nd = brain.brainNode.neuronData;
  const shadow = previewState(policy ?? nd, alternate);
  const reversed = shadow.rawOutputs;
  const ports = nd.policyLayout.outputs, keys = motorKeys(ports);
  return () => {
    const actions = nd.currentFrameActionDetails;
    let best, bestIndex, bestEffortDraw, bestYawDraw, motors = 0;
    for (let j = 0; j < actions.length; j++) {
      const effort = actions[j], i = effort.outputIndex, port = ports[i];
      const suffix = motorSuffix(port);
      if (!suffix || (!meal && suffix === '/FOOT/0')) continue;
      const jet = suffix === '/JET/0', foot = suffix === '/FOOT/0';
      const type = jet ? N.JET : foot ? N.FOOT : N.SWIMMER;
      const yaw = actions[++j];
      if (yaw?.outputIndex !== i + 2 || ports[i + 2] !== port.slice(0, -1) + '2') continue;
      const cell = b.massPoints.findIndex(p => p.nodeType === type &&
        port === p.policyOrigin + '/' + type + suffix);
      if (cell < 0) continue;
      const ze = motorNoise(config.EXPLORATION_SEED, b.id, b.absoluteAgeTicks, keys[i >>> 1]);
      const za = motorNoise(config.EXPLORATION_SEED, b.id, b.absoluteAgeTicks, keys[(i + 2) >>> 1]);
      // Decline a comparison if an external experiment used another key.
      if (draw(nd.rawOutputs, i, ze) !== effort.sampledAction ||
          draw(nd.rawOutputs, i + 2, za) !== yaw.sampledAction) continue;
      const actual = drive * thrustEffort(nd, effort.sampledAction);
      const other = drive * thrustEffort(nd, draw(reversed, i, ze));
      const angle = yaw.sampledAction + brain.heading;
      const reversedAngle = draw(reversed, i + 2, za) + brain.heading;
      const shift = Math.hypot(actual * Math.cos(angle) - other * Math.cos(reversedAngle),
        actual * Math.sin(angle) - other * Math.sin(reversedAngle));
      motors++;
      if (!best || shift > best.shift) {
        bestIndex = i;
        bestEffortDraw = ze;
        bestYawDraw = za;
        best = { cell: cell + 1, jet, ...(foot && {foot:true}), actual, reversed: other, angle, reversedAngle, shift };
      }
    }
    // Optional extra arguments are transient. No model or read-only
    // weight reference belongs in a recording or a retained event.
    if (best) publish({ ...best, motors }, shadow, bestIndex, bestEffortDraw, bestYawDraw);
  };
}
