import { cues, historyGroups, withoutCue } from './historyCues.mjs';
import { gripClosed } from '../full-sim/js/classes/gripLatch.mjs';
import { thrustEffort } from '../full-sim/js/classes/commandFeedback.mjs';
import { ORGAN_INPUTS, ORGAN_LABELS, MOTOR_DEPTH_LABEL } from '../full-sim/js/classes/organSenses.mjs';
import { sigmoid } from '../full-sim/js/utils.js';
import { LOCAL_DYE, RAY_DYE, FLOW, LIGHT, CONTACT, SIGHT, IMAGE, POSE, MEMBRANE, expressedFamilies, temporalFamily } from '../full-sim/js/classes/temporal.mjs';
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

// Each alternative starts at the grip state *before* this draw. Reading
// isGrabbing here would put the actual switch into its own comparison.
function decode(nd, k, action, sample = action.sampledAction) {
  if (k === 'vector') return thrustEffort(nd, sample);
  if (k === 'spring') return Math.max(0, Math.tanh(sample));
  if (k === 'grip') return Number(gripClosed(sample, action.gripThreshold));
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
    const actual = decode(nd, k, a),
      without = decode(nd, k, a, sameDraw(a, base));
    const turn = second ? second.sampledAction - sameDraw(second, yaw) : 0;
    if (inherited) {
      const value = decode(nd, k, a, receivedDraw(nd.temporal, a, base));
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

// Remodeling replaces the compiled temporal object. Weight updates do
// not change which receptors are wired, so classify each layout once.
const wired = new WeakMap();
function wiredMask(nd) {
  const s = nd.temporal;
  let mask = wired.get(s);
  if (mask === undefined) {
    mask = expressedFamilies(nd);
    wired.set(s, mask);
  }
  return mask;
}

export function hasMultipleSenses(nd) {
  const mask = nd?.temporal?.gene.mask;
  if (!(mask & (mask - 1))) return false;
  const live = wiredMask(nd);
  return !!(live & (live - 1));
}

const families = [
  [LOCAL_DYE, 'Local pigment'],
  [RAY_DYE, 'Target color'],
  [CONTACT, 'Touch'],
  [FLOW, 'Flow'],
  [LIGHT, 'Light'],
  [SIGHT, 'Sight'],
  [IMAGE, 'Target position'],
  [POSE, 'Posture'],
  [MEMBRANE, 'Membrane response'],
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

// Map coordinates come before the motion and command inputs. Their
// order follows the live tissues, with an extra pair for each eye.
// Never infer a cell from a label's slash count (developmental names nest).
function responseSources(nd, count) {
  const first = nd.inputVectorSize - count * ORGAN_INPUTS;
  const map = [];
  if (nd.bodyMapWidth && nd.temporal.gene.mask & (IMAGE | POSE)) {
    let cell = -1;
    for (let i = nd.motionStart - nd.bodyMapWidth; i < nd.motionStart; i += 2) {
      const pose = nd.policyLayout.inputs[i].startsWith('pose/');
      if (pose) ++cell;
      if (cell < 0 || cell >= count) continue;
      const source = pose ? 'Cell' : 'Target';
      map[i] = {cell, sense:source+' forward position'};
      map[i+1] = {cell, sense:source+' lateral position'};
    }
  }
  if (nd.retinalWidth && nd.temporal.gene.mask & SIGHT) {
    let slot = nd.motionStart - nd.bodyMapWidth - nd.retinalWidth;
    let cell = -1;
    for (let i = nd.motionStart - nd.bodyMapWidth; i < nd.motionStart; i += 2) {
      if (nd.policyLayout.inputs[i].startsWith('pose/')) { cell++; continue; }
      map[slot++] = {cell, sense:'Retinal approach'};
      map[slot++] = {cell, sense:'Retinal turn'};
    }
  }
  return nd.temporal.slots.map(i => {
    const slot = i - first;
    if (slot < 0) return map[i];
    if (slot < count * ORGAN_INPUTS) {
      const key = nd.policyLayout?.inputs[i];
      const label = key?.endsWith('/Mouth fringe') ? 'Mouth fringe'
        : key?.endsWith('/Trace change') ? 'Trace change'
        : key?.endsWith('/Food trace') ? 'Food trace'
        : key?.endsWith('/Membrane response') ? 'Membrane response'
        : key?.endsWith('/' + MOTOR_DEPTH_LABEL) ? MOTOR_DEPTH_LABEL
        : key?.endsWith('/Uptake') ? 'Uptake'
        : key?.endsWith('/Pressure forward') ? 'Pressure forward'
        : key?.endsWith('/Pressure lateral') ? 'Pressure lateral' : ORGAN_LABELS[slot%ORGAN_INPUTS];
      return {cell:Math.floor(slot/ORGAN_INPUTS), sense:label};
    }
  });
}

// Measure the effect on the decoded physical command, including turns
// and binary grip thresholds. Individual effects need not add up.
function strongest(nd, sources, measure) {
  const s = nd.temporal, n = s.slots.length;
  let peak = 0,
    best = null;
  for (let j = 0; j < n; j++) {
    const response = s.senses[2 * n + j];
    if (!response) continue;
    const effect = measure(j, response);
    if (effect <= peak || !sources[j]) continue;
    peak = effect;
    best = { ...sources[j], effect, response };
  }
  return best;
}

// Group live receptor columns by their outermost paid build and signal.
// A cell's support can itself have a developmental address. inspectSites
// has already resolved that nesting and separated repeated visits.
function buildGroups(nd, sources, sites) {
  const s = nd.temporal;
  if (!sites?.length || s.received === undefined) return [];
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
    const event = origins[sources[j]?.cell];
    if (!event) continue;
    const signal = sources[j].sense;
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
  const gene = s.gene, live = wiredMask(nd);
  const wiredFamilies = families.filter(([bit]) => live & bit);
  const info = {
    families: wiredFamilies.map(([bit, name]) => {
      if (bit === MEMBRANE && s.slots.some(i => nd.policyLayout.inputs[i].endsWith('/Food trace')))
        return 'Membrane response and food trace';
      if (bit === CONTACT && s.slots.some(i => /\/(Mouth fringe|Uptake)$/.test(nd.policyLayout.inputs[i])))
        return 'Touch and feeding';
      return name;
    }),
    halfLife: gene.halfLife,
    links: s.weights.length,
    updates: nd.temporalUpdates,
    inherited: nd.inheritedTemporalChanges,
    grown: nd.deferredTemporalChanges ?? 0,
    rows: [],
  };
  // An empty list also distinguishes new readings from older films that
  // listed all inherited families together without checking the wiring.
  if (gene.mask !== live || info.families.length > 1)
    info.unwired = families.filter(([bit]) => (gene.mask & bit) && !(live & bit)).map(([, name]) => name);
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
  const channels=historyGroups(nd);
  if (channels.size) info.cues=Object.keys(cues).filter(key=>channels.has(key));
  // Flow already has its own row. Split the broader contact and chemical
  // families into their physical readings, even on a one-family brain.
  const parts=info.cues?.filter(key=>key!=='flow');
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
  let probe, groups, sources, omissions, components;
  decisions(nd, (i, k, a, second, actual, without, turn, change, base, yaw) => {
    const row = slot.get(i);
    if (!row) return;
    const angle = second ? second.sampledAction + body.brain.heading : null;
    const sample = (row.sample = { actual, without, angle, turn, change, source: null });
    if (k === 'grip' && a.gripThreshold !== undefined) sample.gripWasClosed = a.gripThreshold < 0;
    // One omission per expressed family, in the same order as info.families.
    // Reuse each reduced projection for all actuators. An inactive family
    // leaves the sampled command unchanged, including its random residual.
    function measure(remaining) {
      if (!remaining) return { value:actual, turn:0, shift:0 };
      const draw = (action,core) => sameDraw(action, projectedMean(remaining,action,core,remaining.weights));
      const value = decode(nd,k,a,draw(a,base));
      const radians = second ? second.sampledAction - draw(second,yaw) : 0;
      return { value, turn:radians, shift:distance(actual,value,radians) };
    }
    if (wiredFamilies.length > 1) {
      omissions ??= wiredFamilies.map(([bit]) => muteFamily(nd,bit));
      sample.omissions = omissions.map(measure);
    }
    if (parts?.length > 1) {
      components ??= parts.map(key=>withoutCue(s,channels.get(key)));
      sample.parts=components.map(measure);
    }
    // Keep only the largest command change for each living build.
    // All intermediate matrices stay in the simulation worker.
    sources ??= responseSources(nd, body.massPoints.length);
    groups ??= buildGroups(nd, sources, sites);
    for (const group of groups) {
      const { row: site, build, signal, columns } = group;
      const restored = decode(nd, k, a, restoredDraw(s, a, base, columns));
      const restoredAngle = second ? restoredDraw(s, second, yaw, columns) + body.brain.heading : null;
      const shift = distance(actual, restored, second ? angle - restoredAngle : 0);
      if (shift < 1e-10) continue;
      const commands = (site.commands ??= []);
      const prior = commands.findIndex(c => c.build === build);
      if (prior >= 0 && commands[prior].shift >= shift) continue;
      const result = {build, signal, receptors: columns.length, label: row.label, cells: row.cells,
        actual, restored, angle, restoredAngle, shift};
      if (sample.gripWasClosed !== undefined) result.gripWasClosed = sample.gripWasClosed;
      if (prior < 0) commands.push(result);
      else commands[prior] = result;
    }
    if (s.received) {
      sample.received = decode(nd, k, a, receivedDraw(s, a, base));
      const angleDraw = second ? receivedDraw(s, second, yaw) : 0;
      sample.receivedTurn = second ? second.sampledAction - angleDraw : 0;
      sample.receivedShift = distance(sample.received, without, second ? angleDraw - sameDraw(second, yaw) : 0);
      sample.lifetimeShift = distance(actual, sample.received, sample.receivedTurn);
    }
    if (s.products) {
      probe ??= mixedProbe(s);
      sample.direct = decode(nd, k, a, probe(a, base));
      sample.directTurn = second ? second.sampledAction - probe(second, yaw) : 0;
      sample.interaction = distance(actual, sample.direct, sample.directTurn);
    }
    const n = s.slots.length,
      offset = (i / 2) * n;
    sample.source = strongest(nd, sources, (j, response) => {
      if (probe) {
        const level = decode(nd, k, a, probe(a, base, j));
        const radians = second ? second.sampledAction - probe(second, yaw, j) : 0;
        return distance(actual, level, radians);
      }
      const drive = response * s.weights[offset + j];
      const radians = second ? response * s.weights[offset + n + j] : 0;
      return distance(actual, decode(nd, k, a, a.sampledAction - drive), radians);
    });
  });
  return info;
}

export const MAP_CHANGE_MIN = 0.05;

// Remove just one family after receptor adaptation and normalization.
// Keep the other readings fixed, but let the mixed projections change.
// A single-family circuit has no surviving terms and needs no scratch.
function muteFamily(nd, family, prefix) {
  const s=nd.temporal;
  if (s.gene.mask===family) return null;
  const n=s.slots.length, senses=s.senses.slice();
  let active=false;
  for (let j=0;j<n;j++) {
    const name=nd.policyLayout.inputs[s.slots[j]];
    if (prefix ? !name.startsWith(prefix) : temporalFamily(name)!==family) continue;
    if (senses[2*n+j]) active=true;
    senses[2*n+j]=0;
  }
  if (!active) return;
  if (s.products) projectProducts(s.products,senses,n,senses,3*n);
  // The compiled product plan is non-enumerable on a live controller.
  return { slots:s.slots, products:s.products, weights:s.weights, senses };
}

// One comparison per family, retaining the strongest fresh jet or swimmer
// decision. Express requested thrust, reversing the jet's exhaust direction.
// The actual subsequent recoil has its own independent measurement.
export function mapDecisions(body) {
  const nd=body.brain?.brainNode?.neuronData, mask=nd?.temporal?.gene.mask;
  if (!(mask & (IMAGE | POSE | (nd?.retinalWidth ? SIGHT : 0))) || !nd.bodyMapWidth || !nd.currentFrameActionDetails?.length) return;
  let results, image, pose, slip, ready=false;
  decisions(nd, (i, k, a, second, actual, without, turn, change, base, yaw)=>{
    if (k!=='vector') return;
    if (!ready) {
      if (mask & IMAGE) image=muteFamily(nd,IMAGE,'image/');
      if (mask & POSE) pose=muteFamily(nd,POSE,'pose/');
      // Slip is only part of Sight. Even a Sight-only circuit keeps
      // ordinary bearings and proximity in this comparison.
      if (nd.retinalWidth && mask & SIGHT) slip=muteFamily(nd,null,'slip/');
      ready=true;
    }
    function compare(key, remaining) {
      if (remaining===undefined) return;
      let muted=without, difference=turn, shift=change;
      if (remaining) {
        const draw=(action,core)=>sameDraw(action,projectedMean(remaining,action,core,remaining.weights));
        muted=decode(nd,k,a,draw(a,base));
        difference=second.sampledAction-draw(second,yaw);
        shift=distance(actual,muted,difference);
      }
      if (!(shift > (results?.[key]?.shift ?? 1e-10))) return;
      const port=nd.policyLayout.outputs[i], jet=port.endsWith('/JET/0');
      const cell=body.massPoints.findIndex(p=>port===p.policyOrigin+'/'+p.nodeType+(jet?'/JET/0':'/SWIMMER/0'))+1;
      if (!cell) return;
      const angle=second.sampledAction+(jet?Math.PI:0);
      (results ??= {})[key]={ cell, actual, without:muted, angle, withoutAngle:angle-difference, shift };
    }
    compare('image',image);
    compare('pose',pose);
    compare('slip',slip);
  });
  return results;
}

// Record fresh propulsion draws on the ordinary branch. Rank them by
// the effect of removing this cue on just this draw. On the other branch,
// follow the same material motor if it was sampled on that tick. The
// observed motor key is never passed into the animal's controller.
export function strokeForCue(body, cue, matching, correction) {
  if (correction===null && !matching) return;
  const nd=body.brain.brainNode.neuronData, s=nd.temporal;
  const columns=historyGroups(nd).get(cue);
  const signals=matching ? null : columns && withoutCue(s,columns);
  if (!signals && !matching) return;
  const actions=nd.currentFrameActionDetails;
  let best;
  for (let j=0;j+1<actions.length;j++) {
    const a=actions[j], i=a.outputIndex, key=nd.policyLayout.outputs[i];
    const jet=key.endsWith('/JET/0');
    if (matching && key!==matching.key) continue;
    if (!jet && !key.endsWith('/SWIMMER/0')) continue;
    const second=actions[++j];
    if (second.outputIndex!==i+2) continue;
    const effort=thrustEffort(nd,a.sampledAction), angle=second.sampledAction+body.brain.heading+(jet?Math.PI:0);
    let local;
    if (!matching) {
      const draw=action=>action.sampledAction+
        (projectedMean(signals,action,coreMean(nd,action),signals.weights)-action.mean);
      const muted=thrustEffort(nd,draw(a)), mutedTurn=second.sampledAction-draw(second);
      const initialDraw=action=>sameDraw(action,action.mean+correction[action.outputIndex/2]);
      const other=correction ? thrustEffort(nd,initialDraw(a)) : muted;
      const turn=correction ? second.sampledAction-initialDraw(second) : mutedTurn;
      const shift=Math.hypot(effort-other*Math.cos(turn),other*Math.sin(turn));
      if (shift<=(best?.shift ?? 1e-10)) continue;
      local=correction ? {initial:other,turn,shift,muted,mutedTurn} : {muted,turn,shift};
    }
    const index=body.massPoints.findIndex(p=>key===p.policyOrigin+'/'+p.nodeType+(jet?'/JET/0':'/SWIMMER/0'));
    if (index<0) continue;
    const {x,y}=body.massPoints[index].pos;
    best={key,jet,x,y,cell:index+1,effort,angle,...local};
  }
  return best;
}
