// Detached, one-decision experiments on actual growth events. Only the
// command path of a duplicate is evaluated. No second world is advanced.
import assert from 'node:assert/strict';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { productNames, sameProduct } from '../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { applyRngSnapshot, captureRngSnapshot } from '../sim-server/public/full-sim/js/engine/rngState.mjs';
import { encodeBody, decodeBody } from '../sim-server/public/observatory/specimens.mjs';

const neural = (brain) => brain.brainNode?.neuronData;
const kinds = ['inputs', 'outputs'];
const hasChanges = (g) => g.inputs.length || g.outputs.length || g.local.length || g.temporal?.length;

// Responses are contiguous after the receptor means and powers. Weights
// instead store all direct motor rows first, then all mixed motor rows.
function temporalLayout(nd) {
  const { slots, products = [] } = nd.temporal;
  const { inputs, outputs } = nd.policyLayout;
  const direct = slots.map((i) => inputs[i]);
  const mixed = productNames(products, slots, nd.policyLayout);
  const n = slots.length;
  return {
    direct, mixed,
    at(m, column) {
      return column < n
        ? (m / 2) * n + column
        : (outputs.length / 2) * n + (m / 2) * mixed.length + (column - n);
    },
  };
}

// A new temporal connection starts at zero. Only actual deliveries can
// give a newly expressed endpoint a nonzero weight during initialization.
// Do not infer a delivery just because a dormant edge was pruned.
function arrivals(nd, previous, count) {
  const oldInputs = new Set(previous.inputs),
    oldOutputs = new Set(previous.outputs);
  const { outputs } = nd.policyLayout;
  const { direct, mixed, at } = temporalLayout(nd);
  // A changed projection of old receptors is not a new physical endpoint.
  const sensors = direct.concat(mixed);
  const added = sensors.map((s) =>
    Array.isArray(s) ? s.some((name, i) => i > 0 && !oldInputs.has(name)) : !oldInputs.has(s),
  );
  const links = [];
  for (let m = 0; m < outputs.length; m += 2) {
    const mean = outputs[m],
      scale = outputs[m + 1],
      newMotor = !oldOutputs.has(mean) && !oldOutputs.has(scale);
    for (let j = 0; j < sensors.length; j++) {
      if (!newMotor && !added[j]) continue;
      const weight = nd.temporal.weights[at(m, j)];
      if (weight) links.push({ sensor: sensors[j], mean, scale, weight, newMotor });
    }
  }
  assert.equal(links.length, count, 'Temporal deliveries disagree with the controller');
  return links;
}

// Another remodel can move or remove either endpoint before any decision.
// The engine zeroes ambiguous or replaced connections. Never follow a slot
// into a different receptor or motor, even if it has the same coefficient.
function resolveLinks(nd, growth) {
  const { inputs, outputs } = nd.policyLayout;
  const { direct, mixed, at } = temporalLayout(nd);
  const columns = new Map(direct.map((key, i) => [key, i]));
  const rows = new Map(outputs.map((key, i) => [key, i]));
  const active = [];
  for (const { sensor, mean, scale, weight, newMotor } of growth.temporal) {
    const m = rows.get(mean);
    if (m == null || m % 2 || outputs[m + 1] !== scale) continue;
    let column = columns.get(sensor);
    if (Array.isArray(sensor)) {
      const j = mixed.findIndex((group) => sameProduct(group, sensor));
      if (j < 0) continue;
      column = direct.length + j;
    }
    if (column == null) continue;
    const index = at(m, column);
    if (nd.temporal.weights[index] !== 0) active.push({ at: index, weight, newMotor, motor: m, column });
  }
  growth.temporal = active;
  // A co-delivered ordinary port or local cell can be lost in the same injury.
  growth.inputs = growth.inputs.filter(([key]) => inputs.includes(key));
  growth.outputs = growth.outputs.filter(([key]) => rows.has(key));
  growth.local = growth.local.filter(({ origin }) => nd.localMemory?.rows.some((r) => r.origin === origin));
}

// The stored pairs are [innate, inherited]. Only intervene on channels
// actually consumed at this expression, never on the entire inherited core.
function removeLearnedFraction(nd, growth) {
  for (const { at, weight } of growth.temporal ?? []) {
    assert.equal(nd.temporal.weights[at], weight, 'Temporal link changed before its first decision');
    nd.temporal.weights[at] = 0;
  }
  for (const { origin, values } of growth.local) {
    const row = nd.localMemory?.rows.find((r) => r.origin === origin);
    assert.ok(row, 'Local circuit disappeared before its first decision');
    assert.deepEqual(row.theta, values, 'Local circuit changed before its first decision');
    for (let i = 0; i < values.length; i++) row.theta[i] = row.innate[i];
  }
  for (const kind of kinds)
    for (const [key, values] of growth[kind]) {
      const j = nd.policyLayout[kind].indexOf(key);
      assert.ok(j >= 0, 'Channel disappeared before its first decision');
      let index = 0;
      function restore(row, i) {
        const innate = values[index++],
          inherited = values[index++];
        assert.equal(row[i], inherited, 'Channel changed before the first decision');
        row[i] = innate;
      }
      if (kind === 'inputs') {
        for (let i = 0; index < values.length; i++) restore(nd.weightsIH[i], j);
      } else {
        for (let i = 0; index < values.length - 2; i++) restore(nd.weightsHO[j], i);
        restore(nd.biasesO, j);
      }
    }
}

// Compare the commands actually written. Clamping, thresholds, cooldowns
// and later actuator passes can hide differences in a sampled action.
function commands(body) {
  const out = {};
  for (const [i, p] of body.massPoints.entries()) {
    const key = 'point ' + i + ' ';
    out[key + 'exertion'] = p.currentExertionLevel;
    out[key + 'grab'] = p.isGrabbing;
    for (let j = 0; j < 3; j++) out[key + 'dye ' + j] = p.dyeColor[j];
    if (p.swimmerActuation) {
      out[key + 'swim angle'] = p.swimmerActuation.angle;
      out[key + 'swim magnitude'] = p.swimmerActuation.magnitude;
    }
    if (p.jetData) {
      out[key + 'jet angle'] = p.jetData.currentAngle;
      out[key + 'jet magnitude'] = p.jetData.currentMagnitude;
    }
  }
  for (const [i, spring] of (body.muscles ?? []).entries()) out['muscle ' + i] = spring.excitation;
  return out;
}

function contrast(record, propagate, apply) {
  const { bytes, growth, input, before, after, dt, observed } = record;
  function replay(remove) {
    const b = decodeBody(bytes, {}),
      brain = b.brain,
      nd = neural(brain);
    if (remove) removeLearnedFraction(nd, remove);
    const rng = mulberry32(before.seed);
    assert.ok(applyRngSnapshot(rng, before));
    withRandomSource(rng, () => {
      propagate.call(brain, input);
      apply.call(brain, dt);
    });
    assert.deepEqual(captureRngSnapshot(rng), after);
    return { nd, physical: commands(b) };
  }
  const matched = replay(false);
  assert.deepEqual(matched.nd.currentFrameActionDetails, observed.actions);
  assert.deepEqual(matched.nd.rawOutputs, observed.outputs);
  assert.deepEqual(matched.physical, observed.physical);
  const control = replay(growth);
  const motor = new Set(growth.outputs.map(([key]) => matched.nd.policyLayout.outputs.indexOf(key) & ~1));
  // A new receptor centers on its first observation. A delivered link can
  // have zero response now and still affect a later decision.
  let respondingLinks = 0, mixedLinks = 0, respondingMixedLinks = 0;
  for (const { motor: row, column, newMotor } of growth.temporal ?? []) {
    if (newMotor) motor.add(row);
    const { senses, slots } = matched.nd.temporal;
    const responding = senses[2 * slots.length + column] !== 0;
    if (responding) respondingLinks++;
    if (column >= slots.length) {
      mixedLinks++;
      if (responding) respondingMixedLinks++;
    }
  }
  function differences(alternate) {
    const actions = [];
    assert.equal(observed.actions.length, alternate.nd.currentFrameActionDetails.length);
    for (const [i, action] of observed.actions.entries()) {
      const alt = alternate.nd.currentFrameActionDetails[i];
      assert.equal(action.outputIndex, alt.outputIndex);
      if (action.sampledAction !== alt.sampledAction)
        actions.push({
          output: action.outputIndex,
          label: action.label,
          actual: action.sampledAction,
          control: alt.sampledAction,
          newMotor: motor.has(action.outputIndex),
        });
    }
    const physical = [];
    for (const [command, actual] of Object.entries(observed.physical)) {
      const value = alternate.physical[command];
      if (value !== actual) physical.push({ command, actual, control: value });
    }
    return { actions, physical };
  }
  // Learned rows, biases and temporal links can reinforce or cancel one
  // another. Replay a second control that changes only the new temporal links.
  function isolate(links) {
    const muted =
      links.length === growth.temporal.length && !(growth.inputs.length || growth.outputs.length || growth.local.length)
        ? control : replay({ temporal: links, inputs: [], outputs: [], local: [] });
    const effect = differences(muted);
    const shifts = new Map();
    const { senses, slots } = matched.nd.temporal;
    for (const { motor, column, weight } of links) {
      const x = weight * senses[2 * slots.length + column];
      shifts.set(motor, (shifts.get(motor) ?? 0) + x);
    }
    for (const action of effect.actions) {
      const shift = shifts.get(action.output);
      const scale = Math.max(1, Math.abs(action.actual), Math.abs(action.control));
      assert.ok(
        Math.abs(action.actual - action.control - shift) <= 1e-10 * scale,
        'The newly arrived sensory signals must explain the change in sampled output',
      );
      action.inheritedShift = shift;
    }
    return effect;
  }
  const temporal = growth.temporal?.length ? isolate(growth.temporal) : null;
  const products = mixedLinks && (mixedLinks === growth.temporal.length ? temporal :
    isolate(growth.temporal.filter(link => link.column >= matched.nd.temporal.slots.length)));
  return {
    ...record.identity,
    inputs: growth.inputs.length,
    outputs: growth.outputs.length,
    localUnits: growth.local.length,
    ...(temporal ? { temporalLinks: growth.temporal.length, respondingLinks, muteTemporal: temporal } : {}),
    ...(mixedLinks ? { mixedLinks, respondingMixedLinks, muteProducts: products } : {}),
    sampled: observed.actions.length,
    ...differences(control),
  };
}

let attached = false;
// For a dedicated Node process with one world. Restore the prototype even
// on an assertion failure. The simulation and its RNG keep their identities.
export function observeGrowthDecisions(history) {
  if (attached) throw new Error('A growth observer is already attached');
  const proto = Brain.prototype;
  const { initialize, _propagateBrainOutputs: propagate, _applyBrainActionsToPoints: apply } = proto;
  const train = proto._trainRecurrentPolicy;
  const awaiting = new WeakMap(),
    sampling = new WeakMap();
  let records = [];
  attached = true;
  if (history) proto._trainRecurrentPolicy = function (nd) {
    const after = history.beforeTraining(nd);
    const result = train.call(this, nd);
    if (after) for (const finish of after) finish();
    return result;
  };
  proto.initialize = function (...args) {
    const nd = neural(this),
      pending = nd?.pendingGrowth,
      local = nd?.pendingLocal;
    if (!pending && !local) {
      const result = initialize.apply(this, args);
      if (nd && nd === neural(this)) history?.remodel(nd);
      return result;
    }
    const previous = nd.policyLayout,
      delivered = nd.deferredTemporalChanges ?? 0;
    const candidates = local && [...local.keys()];
    const entries = kinds.map((kind) => (pending ? [...pending[kind]] : []));
    const result = initialize.apply(this, args);
    if (nd !== neural(this)) return result;
    history?.remodel(nd);
    const growth = awaiting.get(nd) ?? { inputs: [], outputs: [], local: [] };
    const added = (nd.deferredTemporalChanges ?? 0) - delivered;
    if (added) growth.temporal = (growth.temporal ?? []).concat(arrivals(nd, previous, added));
    if (candidates)
      for (const origin of candidates) {
        if (local.has(origin)) continue;
        const row = nd.localMemory?.rows.find((r) => r.origin === origin);
        if (row?.theta.some((x, i) => x !== row.innate[i]))
          growth.local.push({ origin, values: row.theta.slice() });
      }
    for (const [i, kind] of kinds.entries())
      for (const [key, values] of entries[i]) {
        if (pending[kind].has(key) || !values.some((v, n) => n % 2 && v !== values[n - 1])) continue;
        // Retiring an impossible address is not an expression.
        if (!previous[kind].includes(key) && nd.policyLayout[kind].includes(key))
          growth[kind].push([key, values]);
      }
    if (hasChanges(growth)) awaiting.set(nd, growth);
    return result;
  };
  proto._propagateBrainOutputs = function (input) {
    const nd = neural(this),
      growth = awaiting.get(nd);
    if (growth) {
      awaiting.delete(nd);
      if (growth.temporal) resolveLinks(nd, growth);
      if (!hasChanges(growth)) return propagate.call(this, input);
      const b = this.softBody;
      if (growth.temporal) history?.start(nd, b, growth.temporal);
      const before = captureRngSnapshot(Math.random);
      assert.ok(before, 'Expected a seeded simulator RNG');
      sampling.set(nd, {
        bytes: encodeBody(b),
        input: input.slice(),
        before,
        growth,
        identity: {
          id: b.id,
          parent: b.parentBodyId,
          pollen: b.pollenParentId,
          generation: b.generation,
          age: b.absoluteAgeTicks,
        },
      });
    }
    return propagate.call(this, input);
  };
  proto._applyBrainActionsToPoints = function (dt) {
    const nd = neural(this),
      record = sampling.get(nd);
    const result = apply.call(this, dt);
    history?.sample(nd, this.softBody);
    if (record) {
      sampling.delete(nd);
      records.push({
        ...record,
        dt,
        after: captureRngSnapshot(Math.random),
        observed: {
          actions: nd.currentFrameActionDetails,
          outputs: nd.rawOutputs,
          physical: commands(this.softBody),
        },
      });
    }
    return result;
  };
  return {
    // Drain between steps so memory scales with one tick's events.
    drain() {
      const batch = records;
      records = [];
      return batch.map((r) => contrast(r, propagate, apply));
    },
    close() {
      if (!records) return;
      records = null;
      Object.assign(proto, {
        initialize,
        _trainRecurrentPolicy: train,
        _propagateBrainOutputs: propagate,
        _applyBrainActionsToPoints: apply,
      });
      attached = false;
    },
  };
}
