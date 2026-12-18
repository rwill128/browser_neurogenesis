import { MOTION_INPUTS } from './selfMotion.mjs';
import { sigmoid } from '../utils.js';
import { NodeType as N } from './constants.js';
import { ORGAN_INPUTS } from './organSenses.mjs';
import config from '../config.js';

// The Gaussian draw is still the action used to learn. Only its physical
// interpretation changes. A detached sample can outlive the active world.
export function thrustEffort(nd, draw) {
  return nd.restingThrust ? Math.max(0, Math.tanh(draw)) : sigmoid(draw);
}

// Output row pairs and the sampler must traverse exactly the same effectors.
export const EFFECTOR_ROLES = Object.freeze([
  'EMITTER',
  'SWIMMER',
  'EATER',
  'PREDATOR',
  'JET',
  'ATTRACTOR',
  'REPULSOR',
  'GRABBER_TOGGLE',
]);

// This also lets the save reader validate addresses against the actual
// anatomy independently of the names supplied in the policy.
export function motorOutputs(body, ids, muscles = config.CONTRACTILE_SPRINGS, rules = config.EVOLUTION_RULES) {
  const points = body.massPoints,
    outputs = [];
  for (const role of EFFECTOR_ROLES) {
    if (rules >= 61 && (role === 'EATER' || role === 'PREDATOR')) continue;
    for (const p of points) {
      if (role === 'GRABBER_TOGGLE' ? !p.canBeGrabber : p.nodeType !== N[role]) continue;
      const prefix = ids.get(p) + '/' + role + '/';
      for (let j = 0; j < config['NEURAL_OUTPUTS_PER_' + role]; j++) outputs.push(prefix + j);
    }
  }
  if (body.muscles && muscles) {
    for (const s of body.muscles) {
      const key = 'muscle/' + [ids.get(s.p1), ids.get(s.p2)].sort().join(':');
      outputs.push(key + '/mean', key + '/scale');
    }
  }
  return outputs;
}

// An efference copy contains the commands issued by this controller.
// Contact, force, displacement and energy changes arrive through other senses.
export const hasCommandFeedback = () =>
  config.EVOLUTION_RULES >= 60 &&
  config.TRANSMIT_LEARNING &&
  config.RECURRENT_LEARNING &&
  config.SENSORY_CONTROL;

export const hasMotionFeedback = () => config.EVOLUTION_RULES >= 65 && hasCommandFeedback();

// The output pair names address a physical actuator and a component.
// Preserve a held command only across an unambiguous living remap. A
// newborn, new controller or newly added actuator has issued nothing yet.
export function remapCommands(previous, outputs, matches) {
  const held = Array(outputs.length / 2).fill(0);
  if (!previous || !matches) return held;
  const seen = new Map();
  for (let j = 0; j < outputs.length; j += 2) {
    const i = matches[j];
    if (i == null || i % 2 || matches[j + 1] !== i + 1 || i / 2 >= previous.length) continue;
    if (seen.has(i)) {
      held[seen.get(i)] = 0;
      continue;
    }
    seen.set(i, j / 2);
    held[j / 2] = previous[i / 2];
  }
  return held;
}

// Pollen has a layout but carries no current commands. The command block
// is contiguous and has exactly one entry per Gaussian pair.
const feedingOutput = (s) => typeof s === 'string' && /\/(EATER|PREDATOR)\//.test(s);
export function validCommandColumns(layout, required, start, rules) {
  if (rules >= 61 && layout.outputs.some(feedingOutput)) return false;
  let count = 0, motion = 0;
  for (let i = 0; i < layout.inputs.length; i++) {
    const name = layout.inputs[i];
    if (typeof name !== 'string') return false;
    if (name.startsWith('motion/')) {
      start ??= i + MOTION_INPUTS.length;
      if (!required || rules < 65 || i !== start - MOTION_INPUTS.length + motion ||
          name !== MOTION_INPUTS[motion]) return false;
      motion++;
      continue;
    }
    if (!name.startsWith('cmd/')) continue;
    start ??= i;
    if (!required || i !== start + count || name !== 'cmd/' + layout.outputs[2 * count]) return false;
    count++;
  }
  if (motion || rules >= 65) {
    if (motion !== MOTION_INPUTS.length || !layout.inputs[start + count]?.startsWith('organ/')) return false;
  }
  return !required || count * 2 === layout.outputs.length;
}

export function validCommands(body, rules) {
  const nd = body.brain.brainNode?.neuronData;
  if (nd?.restingThrust !== undefined && nd.restingThrust !== true) return false;
  if (nd && rules !== undefined && Boolean(nd.restingThrust) !== (rules >= 63)) return false;
  const values = nd?.commandFeedback;
  const layout = nd?.policyLayout;
  if (values === undefined) {
    if (!nd) return true;
    if (rules >= 65 || nd.motionStart !== undefined) return false;
    return !layout || validCommandColumns(layout, false);
  }
  if (
    !Array.isArray(values) ||
    !Array.isArray(layout?.inputs) ||
    !Array.isArray(layout.outputs) ||
    2 * values.length !== nd.outputVectorSize ||
    layout.outputs.length !== nd.outputVectorSize ||
    layout.inputs.length !== nd.inputVectorSize
  )
    return false;
  const start = nd.inputVectorSize - body.massPoints.length * ORGAN_INPUTS - values.length;
  if (start < 0 || !validCommandColumns(layout, true, start, rules)) return false;
  const offset = start - MOTION_INPUTS.length;
  const motion = layout.inputs[offset] === MOTION_INPUTS[0];
  if (nd.motionStart !== (motion ? offset : undefined) || (motion && !nd.restingThrust)) return false;
  for (const matrix of [nd.weightsIH, nd.innatePolicy?.weightsIH]) {
    if (matrix?.length !== nd.hiddenLayerSize || !matrix.every((row) => row?.length === nd.inputVectorSize))
      return false;
  }
  const ids = new Map(body.massPoints.map((p) => [p, p.policyOrigin + '/' + p.nodeType]));
  // A detached frame has no world header. Accept either complete layout,
  // independently of whichever world happens to be bound to the runtime.
  const version = rules ?? (nd.restingThrust ? 63 : layout.outputs.some(feedingOutput) ? 60 : 61);
  const names = motorOutputs(body, ids, true, version);
  if (names.length !== layout.outputs.length || names.some((name, i) => name !== layout.outputs[i]))
    return false;
  for (let i = 0; i < values.length; i++) {
    const key = names[2 * i],
      value = values[i];
    if (!Number.isFinite(value) || Math.abs(value) > 1) return false;
    if (key.endsWith('/GRABBER_TOGGLE/0')) {
      if (!Number.isInteger(value)) return false;
    } else if (value < 0 && !key.includes('/JET/') && !key.includes('/SWIMMER/')) return false;
  }
  return true;
}
