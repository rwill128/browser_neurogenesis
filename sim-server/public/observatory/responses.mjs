import { ORGAN_INPUTS, ORGAN_LABELS } from '../full-sim/js/classes/organSenses.mjs';
import { sigmoid } from '../full-sim/js/utils.js';
import { LOCAL_DYE, RAY_DYE, FLOW, LIGHT, CONTACT, SIGHT } from '../full-sim/js/classes/temporal.mjs';

// A paired decision, never a second simulation. Subtract the learned
// projection from the sampled command, holding the recurrent state and
// Gaussian residual fixed. Two consecutive draws form one vector command.
function muted(nd, action) {
  const i = action.outputIndex,
    row = nd.weightsHO[i];
  let dot = 0;
  for (let j = 0; j < row.length; j++) dot += row[j] * nd.hiddenState[j];
  return action.sampledAction + (dot + nd.biasesO[i] - action.mean);
}

function kind(key) {
  if (key.startsWith('muscle/')) return 'spring';
  if (key.endsWith('/GRABBER_TOGGLE/0')) return 'grip';
  if (key.endsWith('/JET/0') || key.endsWith('/SWIMMER/0')) return 'vector';
  return 'level';
}

function decode(k, sample) {
  if (k === 'spring') return Math.max(0, Math.tanh(sample));
  if (k === 'grip') return Number(sigmoid(sample) > 0.5);
  return sigmoid(sample);
}

function distance(x, y, angle) {
  return angle ? Math.hypot(x - y * Math.cos(angle), y * Math.sin(angle)) : Math.abs(x - y);
}

// At population scale, stop at the first visible contrast. No receptor
// matrices or action histories cross the display bridge. A remapped
// controller has no valid sampled outputs until its next neural turn.
function decisions(nd, visit) {
  if (!nd?.temporal?.weights.length || !nd.rawOutputs || !nd.pendingState) return false;
  if (!(nd.temporalUpdates || nd.inheritedTemporalChanges || nd.deferredTemporalChanges)) return false;
  const actions = nd.currentFrameActionDetails;
  for (let j = 0; j < actions.length; j++) {
    const a = actions[j],
      i = a.outputIndex,
      name = nd.policyLayout.outputs[i];
    const k = kind(name);
    const second = k === 'vector' ? actions[++j] : null;
    if (k === 'vector' && second?.outputIndex !== i + 2) continue;
    const actual = decode(k, a.sampledAction),
      without = decode(k, muted(nd, a));
    const turn = second ? second.sampledAction - muted(nd, second) : 0;
    const change = distance(actual, without, turn);
    if (!visit && change >= 0.05) return true;
    if (visit) visit(i, k, a, second, actual, without, turn, change);
  }
  return false;
}

export function changedCommand(b) {
  return decisions(b.brain?.brainNode?.neuronData);
}

const families = [
  [LOCAL_DYE, 'Local pigment'],
  [RAY_DYE, 'Target color'],
  [CONTACT, 'Touch'],
  [FLOW, 'Flow'],
  [LIGHT, 'Light'],
  [SIGHT, 'Sight'],
];
const names = {
  JET: 'Jet',
  SWIMMER: 'Swimmer',
  GRABBER_TOGGLE: 'Grip',
  EATER: 'Feeding',
  PREDATOR: 'Bite',
  ATTRACTOR: 'Attraction',
  REPULSOR: 'Repulsion',
  EMITTER: 'Emission',
};
const colors = ['Red', 'Green', 'Blue', 'Emission'];

// One actuator can be driven by several receptors. Remove one receptor's
// contribution at a time to find the largest individual effect on the
// physical command. These nonlinear changes need not add up.
function strongest(nd, i, k, a, second, actual, points) {
  const s = nd.temporal,
    n = s.slots.length,
    first = nd.inputVectorSize - points * ORGAN_INPUTS;
  const row = (i / 2) * n;
  let peak = 0,
    best = null;
  for (let j = 0; j < n; j++) {
    const response = s.senses[2 * n + j],
      drive = response * s.weights[row + j];
    const radians = second ? response * s.weights[row + n + j] : 0;
    if (!drive && !radians) continue;
    const level = decode(k, a.sampledAction - drive);
    const effect = distance(actual, level, radians);
    const slot = s.slots[j] - first;
    if (effect <= peak || slot < 0 || slot >= points * ORGAN_INPUTS) continue;
    peak = effect;
    best = {
      cell: Math.floor(slot / ORGAN_INPUTS),
      sense: ORGAN_LABELS[slot % ORGAN_INPUTS],
      effect,
      response,
    };
  }
  return best;
}

export function inspectResponses(body) {
  const nd = body.brain?.brainNode?.neuronData,
    s = nd?.temporal;
  if (!s) return null;
  const gene = s.gene;
  const info = {
    families: families.filter(([bit]) => gene.mask & bit).map(([, name]) => name),
    halfLife: gene.halfLife,
    links: s.weights.length,
    updates: nd.temporalUpdates,
    inherited: nd.inheritedTemporalChanges,
    grown: nd.deferredTemporalChanges ?? 0,
    rows: [],
  };
  if (!s.weights.length) return info;
  const ids = new Map(body.massPoints.map((p, j) => [p.policyOrigin + '/' + p.nodeType, j]));
  const slot = new Map();
  const outputs = nd.policyLayout.outputs;
  for (let i = 0; i < outputs.length; i += 2) {
    const key = outputs[i];
    let label, cells;
    if (key.startsWith('muscle/')) {
      const spring = body.muscles?.[body.muscles.length - (outputs.length - i) / 2];
      if (!spring) continue;
      cells = [body.massPoints.indexOf(spring.p1), body.massPoints.indexOf(spring.p2)];
      if (cells.some((j) => j < 0)) continue;
      label = 'Muscle ' + (cells[0] + 1) + '–' + (cells[1] + 1);
    } else {
      const end = key.lastIndexOf('/'),
        mid = key.lastIndexOf('/', end - 1);
      const role = key.slice(mid + 1, end),
        channel = Number(key.slice(end + 1));
      if (!Object.hasOwn(names, role) || (channel && role !== 'EMITTER')) continue;
      const cell = ids.get(key.slice(0, mid));
      if (cell == null) continue;
      cells = [cell];
      label = (role === 'EMITTER' ? colors[channel / 2] : names[role]) + ' ' + (cell + 1);
    }
    const row = { key: 'response-' + encodeURIComponent(key), label, cells, sample: null };
    slot.set(i, row);
    info.rows.push(row);
  }
  decisions(nd, (i, k, a, second, actual, without, turn, change) => {
    const row = slot.get(i);
    if (!row) return;
    const angle = second ? second.sampledAction + body.brain.heading : null;
    row.sample = {
      actual,
      without,
      angle,
      turn,
      change,
      source: strongest(nd, i, k, a, second, actual, body.massPoints.length),
    };
  });
  return info;
}
