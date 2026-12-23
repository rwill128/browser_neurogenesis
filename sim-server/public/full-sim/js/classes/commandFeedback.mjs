import { FOOT_RULES } from '../engine/land.mjs';
import { FRINGE_LABEL, FRINGE_RULES, FRINGE_SLOT } from './mouthFringe.mjs';
import { CHANGE_LABEL, CHANGE_RULES, CHANGE_SLOT } from './traceAdaptation.mjs';
import { TRACE_RULES, TRACE_SLOT, TRACE_LABEL } from './foodScent.mjs';
import { RETINAL_RULES } from './retinalMotion.mjs';
import { MOTION_INPUTS } from './selfMotion.mjs';
import { BODY_MAP_RULES, mapColumns } from './bodyMap.mjs';
import { sigmoid } from '../utils.js';
import { NodeType as N } from './constants.js';
import { ORGAN_INPUTS, ORGAN_LABELS, organLabels, MOTOR_DEPTH_LABEL } from './organSenses.mjs';
import { DEPTH_DRIVE_RULES } from './motionGene.mjs';
import { MEMBRANE_SLOT, MEMBRANE_LABEL, MEMBRANE_SENSE_RULES } from './membraneSense.mjs';
import { BEARING_RULES, PRESSURE_FORWARD, PRESSURE_LATERAL } from './pressureBearing.mjs';
import { feeder, UPTAKE_RULES, UPTAKE_SLOT } from './uptake.mjs';
import { FANG_CONTROL_RULES, hasFangOutput } from './fangControl.mjs';
import config from '../config.js';

// A detached sample can outlive the active world. A resting motor clips
// every nonpositive draw to the same command, including for feedback.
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
  'FOOT',
  'GRABBER_TOGGLE',
]);

// This also lets the save reader validate addresses against the actual
// anatomy independently of the names supplied in the policy.
export function motorOutputs(body, ids, muscles = config.CONTRACTILE_SPRINGS, rules = config.EVOLUTION_RULES) {
  const points = body.massPoints,
    outputs = [];
  for (const role of EFFECTOR_ROLES) {
    if (role === 'FOOT' && rules < FOOT_RULES) continue;
    if ((role === 'EATER' && rules >= 61) || (role === 'PREDATOR' && !hasFangOutput(rules))) continue;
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
const tissueRoles = new Set(Object.values(N).map(String));
// Gametes have a policy template without a body. Recover site names from
// the independent per-organ block and require one complete, ordered map.
function checkMap(inputs, first, end, organs, rules, slips, bearings, membranes, traces, changes, fringes, depths) {
  if ((inputs.length - organs) % ORGAN_INPUTS) return false;
  const targets = new Set(), sites = new Set();
  // Check even a gamete with no live mesh against the independently
  // ordered eye triplets and tissue records. Detached views can lack rules.
  const depthAware = rules >= DEPTH_DRIVE_RULES || depths > 0;
  const fringed = depthAware || rules >= FRINGE_RULES || fringes > 0;
  const adapting = fringed || rules >= CHANGE_RULES || changes > 0;
  const scent = adapting || rules >= TRACE_RULES || traces > 0;
  const sensing = scent || rules >= MEMBRANE_SENSE_RULES || membranes > 0;
  const directional = sensing || rules >= BEARING_RULES || bearings > 0;
  const retinal = directional || rules >= RETINAL_RULES || slips > 0;
  for (const key of inputs) if (key.startsWith('seen/')) {
    const id = key.slice(5);
    if (retinal && targets.has(id)) return false;
    targets.add(id);
  }
  if (retinal && slips !== 2 * targets.size) return false;
  let sample = first - slips - 3 * targets.size, slip = first - slips;
  let i = first;
  let uptake = rules === undefined ? undefined : rules >= UPTAKE_RULES;
  for (let j = organs; j < inputs.length; j += ORGAN_INPUTS) {
    const name = inputs[j], suffix = '/' + ORGAN_LABELS[0];
    if (!name.startsWith('organ/') || !name.endsWith(suffix)) return false;
    const tissue = name.slice(6, -suffix.length);
    const eye = targets.has(tissue);
    if (eye && retinal) {
      if (inputs[sample++] !== 'seen/'+tissue || inputs[sample++] !== 'distance/'+tissue ||
          inputs[sample++] !== 'angle/'+tissue || inputs[slip++] !== 'slip/'+tissue+'/approach' ||
          inputs[slip++] !== 'slip/'+tissue+'/clockwise') return false;
    }
    const site = eye ? tissue.slice(0, tissue.lastIndexOf('/')) : tissue;
    const role = site.slice(site.lastIndexOf('/') + 1), nodeType = Number(role);
    if (directional) {
      // Check the entire tissue block even for pollen without a live mesh.
      // A consistent pair on one non-eye implies that all must have it.
      if (!tissueRoles.has(role) || (nodeType === N.FOOT && rules < FOOT_RULES) || eye !== (nodeType === N.EYE)) return false;
      const labels = organLabels({ nodeType }, depthAware ? DEPTH_DRIVE_RULES : fringed ? FRINGE_RULES :
        adapting ? CHANGE_RULES : scent ? TRACE_RULES : sensing ? MEMBRANE_SENSE_RULES : BEARING_RULES);
      const prefix = 'organ/' + tissue + '/';
      for (let k = 0; k < ORGAN_INPUTS; k++) if (inputs[j + k] !== prefix + labels[k]) return false;
      if (!eye) {
        bearings -= 2;
        if (sensing) membranes--;
        if (scent) traces--;
        if (adapting) changes--;
        if (fringed && nodeType === N.EATER) fringes--;
        if (labels[UPTAKE_SLOT] === MOTOR_DEPTH_LABEL) depths--;
      }
    } else {
      const feeding = !eye && feeder(nodeType);
      const signal = inputs[j + UPTAKE_SLOT];
      if (feeding) uptake ??= signal.endsWith('/Uptake');
      const expected = feeding && uptake ? 'Uptake' : ORGAN_LABELS[UPTAKE_SLOT];
      if (signal !== 'organ/' + tissue + '/' + expected) return false;
    }
    const pose = 'pose/' + site;
    if (sites.has(pose)) return false;
    sites.add(pose);
    if (inputs[i++] !== pose+'/forward' || inputs[i++] !== pose+'/lateral') return false;
    if (eye && (inputs[i++] !== 'image/'+tissue+'/forward' || inputs[i++] !== 'image/'+tissue+'/lateral'))
      return false;
  }
  return i === end && (!retinal || slip === first) && bearings === 0 && membranes === 0 &&
    traces === 0 && changes === 0 && fringes === 0 && depths === 0;
}

export function validCommandColumns(layout, required, start, rules) {
  if (rules < FOOT_RULES && layout.outputs.some(name => typeof name !== 'string' || name.includes('/FOOT/'))) return false;
  if (rules >= FANG_CONTROL_RULES) {
    if (layout.outputs.some(s => typeof s === 'string' && s.includes('/EATER/'))) return false;
  } else if (rules >= 61 && layout.outputs.some(feedingOutput)) return false;
  let count = 0, motion = 0, slips = 0, bearings = 0, membranes = 0, traces = 0, changes = 0, fringes = 0, depths = 0, map;
  for (let i = 0; i < layout.inputs.length; i++) {
    const name = layout.inputs[i];
    if (typeof name !== 'string') return false;
    if (name.endsWith('/' + MOTOR_DEPTH_LABEL)) {
      if (rules < DEPTH_DRIVE_RULES) return false;
      depths++;
    }
    if (name.endsWith('/' + FRINGE_LABEL)) {
      if (rules < FRINGE_RULES) return false;
      fringes++;
    }
    if (name.endsWith('/' + CHANGE_LABEL)) {
      if (rules < CHANGE_RULES) return false;
      changes++;
    }
    if (name.endsWith('/' + TRACE_LABEL)) {
      if (rules < TRACE_RULES) return false;
      traces++;
    }
    if (name.endsWith('/' + MEMBRANE_LABEL)) {
      if (rules < MEMBRANE_SENSE_RULES) return false;
      membranes++;
    }
    if (name.endsWith('/Pressure forward') || name.endsWith('/Pressure lateral')) {
      if (rules < BEARING_RULES) return false;
      bearings++;
    }
    if (name.endsWith('/Uptake') && (rules < UPTAKE_RULES || !name.startsWith('organ/') ||
        (layout.inputs.length - i - 1) % ORGAN_INPUTS !== ORGAN_INPUTS - UPTAKE_SLOT - 1)) return false;
    if (name.startsWith('slip/')) {
      if (rules < RETINAL_RULES || map !== undefined || motion) return false;
      slips++;
    }
    if (name.startsWith('pose/') || name.startsWith('image/')) {
      if (rules < BODY_MAP_RULES || motion) return false;
      map ??= i;
    }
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
  if (rules >= BODY_MAP_RULES || slips || bearings || membranes || traces || changes || fringes || depths || map !== undefined) {
    if (map === undefined || !motion || !checkMap(layout.inputs,map,start-motion,start+count,rules,slips,bearings,membranes,traces,changes,fringes,depths)) return false;
  }
  return !required || count * 2 === layout.outputs.length;
}

// The previous ray is now an input to the next step. It must belong to
// this layout, with both distance and bearing scaled by its own signal.
function validRetina(nd, inputs, slips) {
  const row = nd.pendingState;
  if (row === null) return true;
  if (!Array.isArray(row) || row.length !== inputs.length) return false;
  if (!slips) return true;
  const start = nd.motionStart - nd.bodyMapWidth - slips;
  let sample = start - 3 * (slips / 2);
  for (let i=start; i<start+slips; i+=2, sample+=3) {
    const signal = row[sample], range = row[sample+1], angle = row[sample+2];
    if (![signal,range,angle,row[i],row[i+1]].every(Number.isFinite) ||
        signal < 0 || signal > 1 || range < 0 || range > signal ||
        Math.abs(angle) > signal * (1 + 4 * Number.EPSILON) ||
        Math.hypot(row[i],row[i+1]) > signal) return false;
  }
  return true;
}

export function validCommands(body, rules) {
  if (rules === undefined && body.numFootNodes !== undefined) rules = FOOT_RULES;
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
  // Detached specimens have no rule header. A complete membrane recipe
  // and the corresponding non-eye columns must still describe one body.
  if (rules === undefined && body.surfaceGenes?.recycling !== undefined) {
    const chemical = body.surfaceGenes.chemoreception !== undefined;
    const adapting = body.surfaceGenes.traceMemory !== undefined;
    for (let j = start + values.length; j < layout.inputs.length; j += ORGAN_INPUTS) {
      if (body.massPoints[(j-start-values.length)/ORGAN_INPUTS].nodeType === N.EATER &&
          layout.inputs[j + FRINGE_SLOT].endsWith('/' + FRINGE_LABEL) !== (body.surfaceGenes.fringe !== undefined)) return false;
      if (layout.inputs[j + MEMBRANE_SLOT].endsWith('/' + MEMBRANE_LABEL) &&
          (layout.inputs[j + TRACE_SLOT].endsWith('/' + TRACE_LABEL) !== chemical ||
           layout.inputs[j + CHANGE_SLOT].endsWith('/' + CHANGE_LABEL) !== adapting)) return false;
    }
  }
  const slips = layout.inputs.reduce((n,key) => n + key.startsWith('slip/'),0);
  if (nd.retinalWidth !== (slips || undefined)) return false;
  const offset = start - MOTION_INPUTS.length;
  const motion = layout.inputs[offset] === MOTION_INPUTS[0];
  if (nd.motionStart !== (motion ? offset : undefined) || (motion && !nd.restingThrust)) return false;
  if (nd.bodyMapWidth !== undefined || rules >= BODY_MAP_RULES || layout.inputs[offset-1]?.startsWith('pose/') ||
      layout.inputs[offset-1]?.startsWith('image/')) {
    const names = mapColumns(body.massPoints);
    if (!motion || nd.bodyMapWidth !== names.length || names.some((k,i) => layout.inputs[offset-names.length+i] !== k))
      return false;
  }
  if ((rules >= RETINAL_RULES || slips) && !validRetina(nd,layout.inputs,slips)) return false;
  if (!(rules < BEARING_RULES) && nd.pendingState !== null) {
    const row = nd.pendingState;
    for (let j = start + values.length; j < layout.inputs.length; j += ORGAN_INPUTS) {
      if (!layout.inputs[j + PRESSURE_FORWARD].endsWith('/Pressure forward')) continue;
      // Opposing normal impulses can cancel. Their resultant cannot
      // exceed the scalar contact pressure in that same observation.
      if (!Array.isArray(row) || row.length !== layout.inputs.length) return false;
      if (layout.inputs[j + MEMBRANE_SLOT].endsWith('/' + MEMBRANE_LABEL)) {
        const sample = row[j + MEMBRANE_SLOT];
        if (!Number.isFinite(sample) || sample < 0 || sample >= 1) return false;
      }
      if (layout.inputs[j + TRACE_SLOT].endsWith('/' + TRACE_LABEL)) {
        const scent = row[j + TRACE_SLOT];
        if (!Number.isFinite(scent) || scent < 0 || scent >= 1) return false;
      }
      if (layout.inputs[j + CHANGE_SLOT].endsWith('/' + CHANGE_LABEL)) {
        const change = row[j + CHANGE_SLOT];
        if (!Number.isFinite(change) || Math.abs(change) >= 1) return false;
      }
      if (layout.inputs[j + FRINGE_SLOT].endsWith('/' + FRINGE_LABEL)) {
        const signal = row[j + FRINGE_SLOT];
        if (!Number.isFinite(signal) || signal < 0 || signal > 1) return false;
      }
      if (layout.inputs[j + UPTAKE_SLOT].endsWith('/' + MOTOR_DEPTH_LABEL)) {
        const depth = row[j + UPTAKE_SLOT];
        if (!Number.isFinite(depth) || depth < 0 || depth > 1) return false;
      }
      const x = row[j + PRESSURE_FORWARD], y = row[j + PRESSURE_LATERAL], pressure = row[j + 9];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(pressure) || pressure < 0 || pressure > 1 ||
          Math.hypot(x, y) > pressure + 1e-10) return false;
    }
  }
  for (const matrix of [nd.weightsIH, nd.innatePolicy?.weightsIH]) {
    if (matrix?.length !== nd.hiddenLayerSize || !matrix.every((row) => row?.length === nd.inputVectorSize))
      return false;
  }
  const ids = new Map(body.massPoints.map((p) => [p, p.policyOrigin + '/' + p.nodeType]));
  // A detached embryo can be inspected before receiving its surface
  // recipe. Resting thrust and a feeding motor coexist only from R153.
  let version = rules;
  if (version === undefined) {
    const feeding = layout.outputs.some(feedingOutput);
    if (body.surfaceGenes?.retraction !== undefined || (!body.surfaceGenes && nd.restingThrust && feeding))
      version = FANG_CONTROL_RULES;
    else version = nd.restingThrust ? 63 : feeding ? 60 : 61;
  }
  const names = motorOutputs(body, ids, true, version);
  if (names.length !== layout.outputs.length || names.some((name, i) => name !== layout.outputs[i]))
    return false;
  for (let i = 0; i < values.length; i++) {
    const key = names[2 * i],
      value = values[i];
    if (!Number.isFinite(value) || Math.abs(value) > 1) return false;
    if (key.endsWith('/GRABBER_TOGGLE/0')) {
      if (!Number.isInteger(value)) return false;
    } else if (value < 0 && !key.includes('/JET/') && !key.includes('/SWIMMER/') && !key.includes('/FOOT/')) return false;
  }
  return true;
}
