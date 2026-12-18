import { thrustEffort } from '../full-sim/js/classes/commandFeedback.mjs';
import { ORGAN_INPUTS, ORGAN_LABELS } from '../full-sim/js/classes/organSenses.mjs';
import { sigmoid } from '../full-sim/js/utils.js';
import { LOCAL_DYE, RAY_DYE, FLOW, LIGHT, CONTACT, SIGHT } from '../full-sim/js/classes/temporal.mjs';
import { projectProducts } from '../full-sim/js/classes/sensoryProducts.mjs';

// A paired decision, never a second simulation. Subtract the learned
// projection from the sampled command, holding the recurrent state and
// Gaussian residual fixed. Two consecutive draws form one vector command.
export function coreMean(nd, action) {
  const i = action.outputIndex,
    row = nd.weightsHO[i];
  let dot = 0;
  for (let j = 0; j < row.length; j++) dot += row[j] * nd.hiddenState[j];
  return dot + nd.biasesO[i];
}

function sameDraw(action, mean) {
  return action.sampledAction + (mean - action.mean);
}

function kind(key) {
  if (key.startsWith('muscle/')) return 'spring';
  if (key.endsWith('/GRABBER_TOGGLE/0')) return 'grip';
  if (key.endsWith('/JET/0') || key.endsWith('/SWIMMER/0')) return 'vector';
  return 'level';
}

function decode(nd, k, sample) {
  if (k === 'vector') return thrustEffort(nd, sample);
  if (k === 'spring') return Math.max(0, Math.tanh(sample));
  if (k === 'grip') return Number(sigmoid(sample) > 0.5);
  return sigmoid(sample);
}

function distance(x, y, angle) {
  return angle ? Math.hypot(x - y * Math.cos(angle), y * Math.sin(angle)) : Math.abs(x - y);
}

// Replay the two additions in driveTemporal, preserving row order and
// rounding. Use the actual, already normalized direct and product signals.
// The controller's ongoing activations and Gaussian residual stay fixed.
export function projectedMean(s, action, base, weights) {
  if (!weights?.length) return base;
  const n = s.slots.length, extra = s.products?.length ?? 0;
  const motor = action.outputIndex / 2;
  let direct = 0;
  for (let j = 0; j < n; j++) direct += weights[motor * n + j] * s.senses[2 * n + j];
  let mean = base + direct;
  if (extra) {
    const first = weights.length / (n + extra) * n + motor * extra;
    let mixed = 0;
    for (let j = 0; j < extra; j++) mixed += weights[first + j] * s.senses[3 * n + j];
    mean += mixed;
  }
  return mean;
}

export function receivedMean(s, action, base) {
  return projectedMean(s, action, base, s.received);
}

function receivedDraw(s, action, base) {
  return sameDraw(action, receivedMean(s, action, base));
}

// Output names are immutable within one policy layout. Admission and
// remodeling replace that array. Cache only its display classification.
const byLayout = new WeakMap();
function actionKinds(outputs) {
  let kinds = byLayout.get(outputs);
  if (!kinds) {
    kinds = new Array(outputs.length >>> 1);
    for (let i = 0; i < outputs.length; i += 2) kinds[i >>> 1] = kind(outputs[i]);
    byLayout.set(outputs, kinds);
  }
  return kinds;
}

// At population scale, stop at the first visible contrast. No receptor
// matrices or action histories cross the display bridge. A remapped
// controller has no valid sampled outputs until its next neural turn.
function decisions(nd, visit, inherited = false) {
  if (!nd?.temporal?.weights.length || !nd.rawOutputs || !nd.pendingState) return false;
  if (!(nd.temporalUpdates || nd.inheritedTemporalChanges || nd.deferredTemporalChanges)) return false;
  const actions = nd.currentFrameActionDetails;
  if (!actions.length) return false;
  const kinds = actionKinds(nd.policyLayout.outputs);
  for (let j = 0; j < actions.length; j++) {
    const a = actions[j],
      i = a.outputIndex,
      k = kinds[i >>> 1];
    const second = k === 'vector' ? actions[++j] : null;
    if (k === 'vector' && second?.outputIndex !== i + 2) continue;
    const base = coreMean(nd, a),
      yaw = second ? coreMean(nd, second) : 0;
    const actual = decode(nd, k, a.sampledAction),
      without = decode(nd, k, sameDraw(a, base));
    const turn = second ? second.sampledAction - sameDraw(second, yaw) : 0;
    if (inherited) {
      const value = decode(nd, k, receivedDraw(nd.temporal, a, base));
      const angle = second ? receivedDraw(nd.temporal, second, yaw) - sameDraw(second, yaw) : 0;
      if (distance(value, without, angle) >= 0.05) return true;
      continue;
    }
    const change = distance(actual, without, turn);
    if (!visit && change >= 0.05) return true;
    if (visit) visit(i, k, a, second, actual, without, turn, change, base, yaw);
  }
  return false;
}

export function changedCommand(b) {
  return decisions(b.brain?.brainNode?.neuronData);
}

export function inheritedCommand(b) {
  const nd = b.brain?.brainNode?.neuronData;
  return !!nd?.temporal?.received && decisions(nd, null, true);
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

// Only for a selected controller with mixed signals. Keep the normalized
// receptor readings fixed. Omitting one can change the joint normalization
// of every product, so project the whole plan once per omission and share
// the resulting features across all sampled motors, including directions.
function mixedProbe(s) {
  const { slots, products, senses, weights } = s,
    n = slots.length,
    extra = products.length;
  const start = (weights.length / (n + extra)) * n;
  const reduced = new Float64Array(n * extra);
  for (let j = 0; j < n; j++) {
    if (senses[2 * n + j]) projectProducts(products, senses, n, reduced, j * extra, j);
  }
  // Match driveTemporal's two ordered sums. With no omission keep only
  // direct links. With one receptor omitted keep all surviving products.
  return (action, base, omit = -1) => {
    const motor = action.outputIndex / 2;
    let direct = 0;
    for (let j = 0; j < n; j++) {
      if (j !== omit) direct += weights[motor * n + j] * senses[2 * n + j];
    }
    let mean = base + direct;
    if (omit >= 0) {
      let mixed = 0;
      for (let j = 0; j < extra; j++) {
        mixed += weights[start + motor * extra + j] * reduced[omit * extra + j];
      }
      mean += mixed;
    }
    return sameDraw(action, mean);
  };
}

// Measure the effect on the decoded physical command, including turns
// and binary grip thresholds. Individual effects need not add up.
function strongest(nd, points, measure) {
  const s = nd.temporal,
    n = s.slots.length,
    first = nd.inputVectorSize - points * ORGAN_INPUTS;
  let peak = 0,
    best = null;
  for (let j = 0; j < n; j++) {
    const response = s.senses[2 * n + j];
    if (!response) continue;
    const effect = measure(j, response);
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

// Group live receptor columns by their outermost paid build and signal.
// A cell's support can itself have a developmental address. inspectSites
// has already resolved that nesting and separated repeated visits.
function buildGroups(nd, points, sites) {
  const s = nd.temporal;
  if (!sites?.length || s.received === undefined) return [];
  const first = nd.inputVectorSize - points * ORGAN_INPUTS;
  const origins = [];
  for (const row of sites) {
    if (!row.pattern?.length) continue;
    const builds = new Map();
    for (const [visit, , , cell] of row.pattern) {
      if (!builds.has(visit)) builds.set(visit, { row, build: visit + 1, signals: new Map() });
      origins[cell] = builds.get(visit);
    }
  }
  const groups = [];
  if (!origins.length) return groups;
  for (let j = 0; j < s.slots.length; j++) {
    const slot = s.slots[j] - first;
    const event = origins[Math.floor(slot / ORGAN_INPUTS)];
    if (!event) continue;
    const signal = ORGAN_LABELS[slot % ORGAN_INPUTS];
    if (!event.signals.has(signal)) {
      const group = { row: event.row, build: event.build, signal, columns: [] };
      groups.push(group);
      event.signals.set(signal, group);
    }
    event.signals.get(signal).columns.push(j);
  }
  return groups;
}

// Replay a single motor mean in the same order as driveTemporal. Restore
// only the specified direct coefficients. A null receipt represents all
// zeros. Product terms, including those using these signals, remain live.
function restoredDraw(s, action, base, columns) {
  const n = s.slots.length, m = action.outputIndex / 2;
  let direct = 0, cursor = 0, changed = false;
  for (let j = 0; j < n; j++) {
    const index = m * n + j;
    let weight = s.weights[index];
    if (j === columns[cursor]) {
      cursor++;
      weight = s.received?.[index] ?? 0;
      if (weight !== s.weights[index] && s.senses[2 * n + j]) changed = true;
    }
    direct += weight * s.senses[2 * n + j];
  }
  if (!changed) return action.sampledAction;
  let mean = base + direct;
  const extra = s.products?.length ?? 0;
  if (extra) {
    const start = (s.weights.length / (n + extra)) * n + m * extra;
    let mixed = 0;
    for (let j = 0; j < extra; j++) mixed += s.weights[start + j] * s.senses[3 * n + j];
    mean += mixed;
  }
  return sameDraw(action, mean);
}

export function inspectResponses(body, sites) {
  if (sites) for (const row of sites) if (row.commands) delete row.commands;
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
  if (s.products) info.products = s.products.length;
  if (s.received !== undefined) {
    info.retained = 0;
    if (s.received) for (const w of s.received) if (w) info.retained++;
  }
  // Only the selected organism sends these two counts to the viewer.
  // Pending coefficients are inert and cannot explain a current decision.
  const dormant = nd.pendingGrowth?.temporal;
  if (dormant) {
    let mixed = 0;
    if (dormant.groups) {
      for (let i = 1; i < dormant.links.length; i += 3)
        if (dormant.links[i] >= dormant.inputs.length) mixed++;
    }
    info.waiting = { links: dormant.links.length / 3, mixed };
  }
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
  let probe, groups;
  decisions(nd, (i, k, a, second, actual, without, turn, change, base, yaw) => {
    const row = slot.get(i);
    if (!row) return;
    const angle = second ? second.sampledAction + body.brain.heading : null;
    const sample = (row.sample = { actual, without, angle, turn, change, source: null });
    // Keep only the largest command change for each living build.
    // All intermediate matrices stay in the simulation worker.
    groups ??= buildGroups(nd, body.massPoints.length, sites);
    for (const group of groups) {
      const { row: site, build, signal, columns } = group;
      const restored = decode(nd, k, restoredDraw(s, a, base, columns));
      const restoredAngle = second ? restoredDraw(s, second, yaw, columns) + body.brain.heading : null;
      const shift = distance(actual, restored, second ? angle - restoredAngle : 0);
      if (shift < 1e-10) continue;
      const commands = (site.commands ??= []);
      const prior = commands.findIndex(c => c.build === build);
      if (prior >= 0 && commands[prior].shift >= shift) continue;
      const result = {build, signal, receptors: columns.length, label: row.label, cells: row.cells,
        actual, restored, angle, restoredAngle, shift};
      if (prior < 0) commands.push(result);
      else commands[prior] = result;
    }
    if (s.received) {
      sample.received = decode(nd, k, receivedDraw(s, a, base));
      const angleDraw = second ? receivedDraw(s, second, yaw) : 0;
      sample.receivedTurn = second ? second.sampledAction - angleDraw : 0;
      sample.receivedShift = distance(sample.received, without, second ? angleDraw - sameDraw(second, yaw) : 0);
      sample.lifetimeShift = distance(actual, sample.received, sample.receivedTurn);
    }
    if (s.products) {
      probe ??= mixedProbe(s);
      sample.direct = decode(nd, k, probe(a, base));
      sample.directTurn = second ? second.sampledAction - probe(second, yaw) : 0;
      sample.interaction = distance(actual, sample.direct, sample.directTurn);
    }
    const n = s.slots.length,
      offset = (i / 2) * n;
    sample.source = strongest(nd, body.massPoints.length, (j, response) => {
      if (probe) {
        const level = decode(nd, k, probe(a, base, j));
        const radians = second ? second.sampledAction - probe(second, yaw, j) : 0;
        return distance(actual, level, radians);
      }
      const drive = response * s.weights[offset + j];
      const radians = second ? response * s.weights[offset + n + j] : 0;
      return distance(actual, decode(nd, k, a.sampledAction - drive), radians);
    });
  });
  return info;
}
