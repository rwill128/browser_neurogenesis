// Detached, one-decision experiments on actual growth events. Only the
// command path of a duplicate is evaluated. No second world is advanced.
import assert from 'node:assert/strict';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { applyRngSnapshot, captureRngSnapshot } from '../sim-server/public/full-sim/js/engine/rngState.mjs';
import { encodeBody, decodeBody } from '../sim-server/public/observatory/specimens.mjs';

const neural = (brain) => brain.brainNode?.neuronData;
const kinds = ['inputs', 'outputs'];

// The stored pairs are [innate, inherited]. Only intervene on channels
// actually consumed at this expression, never on the entire inherited core.
function removeLearnedFraction(nd, growth) {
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
    if (remove) removeLearnedFraction(nd, growth);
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
  const control = replay(true);
  const motor = new Set(growth.outputs.map(([key]) => matched.nd.policyLayout.outputs.indexOf(key) & ~1));
  const actions = [];
  assert.equal(observed.actions.length, control.nd.currentFrameActionDetails.length);
  for (const [i, action] of observed.actions.entries()) {
    const alt = control.nd.currentFrameActionDetails[i];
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
    const value = control.physical[command];
    if (value !== actual) physical.push({ command, actual, control: value });
  }
  return {
    ...record.identity,
    inputs: growth.inputs.length,
    outputs: growth.outputs.length,
    localUnits: growth.local.length,
    sampled: observed.actions.length,
    actions,
    physical,
  };
}

let attached = false;
// For a dedicated Node process with one world. Restore the prototype even
// on an assertion failure. The simulation and its RNG keep their identities.
export function observeGrowthDecisions() {
  if (attached) throw new Error('A growth observer is already attached');
  const proto = Brain.prototype;
  const { initialize, _propagateBrainOutputs: propagate, _applyBrainActionsToPoints: apply } = proto;
  const awaiting = new WeakMap(),
    sampling = new WeakMap();
  let records = [];
  attached = true;
  proto.initialize = function (...args) {
    const nd = neural(this),
      pending = nd?.pendingGrowth,
      local = nd?.pendingLocal;
    if (!pending && !local) return initialize.apply(this, args);
    const candidates = local && [...local.keys()];
    const entries = kinds.map((kind) => (pending ? [...pending[kind]] : []));
    const result = initialize.apply(this, args);
    if (nd !== neural(this)) return result;
    const growth = awaiting.get(nd) ?? { inputs: [], outputs: [], local: [] };
    if (candidates)
      for (const origin of candidates) {
        if (local.has(origin)) continue;
        const row = nd.localMemory?.rows.find((r) => r.origin === origin);
        if (row?.theta.some((x, i) => x !== row.innate[i]))
          growth.local.push({ origin, values: row.theta.slice() });
      }
    for (const [i, kind] of kinds.entries())
      for (const [key, values] of entries[i]) {
        if (!pending[kind].has(key) && values.some((v, n) => n % 2 && v !== values[n - 1]))
          growth[kind].push([key, values]);
      }
    if (growth.inputs.length || growth.outputs.length || growth.local.length) awaiting.set(nd, growth);
    return result;
  };
  proto._propagateBrainOutputs = function (input) {
    const nd = neural(this),
      growth = awaiting.get(nd);
    if (growth) {
      awaiting.delete(nd);
      const b = this.softBody;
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
        _propagateBrainOutputs: propagate,
        _applyBrainActionsToPoints: apply,
      });
      attached = false;
    },
  };
}
