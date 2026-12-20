// Offline expression trial. The whole temporal projection, including any
// products, must be visual. The core and other learned pathways stay live.
import assert from 'node:assert/strict';
import { SIGHT, IMAGE, restoreTemporal } from '../sim-server/public/full-sim/js/classes/temporal.mjs';

export function hasVisualReceipt(b) {
  const nd = b?.brain?.brainNode?.neuronData;
  const s = nd?.temporal, mask = s?.gene?.mask, layout = nd?.policyLayout;
  if (mask !== SIGHT && mask !== IMAGE && mask !== (SIGHT | IMAGE)) return false;
  if (!s.slots?.length || !s.weights?.length || s.received === undefined ||
      !layout?.outputs?.length || layout.outputs.length !== nd.outputVectorSize) return false;
  // Reuse the checkpoint checks for real receptor membership, direct and
  // product row counts, motor pairs, and finite weights and receipts.
  try {
    const validated = restoreTemporal(layout, s);
    return validated.products?.length === s.products?.length;
  } catch {
    return false;
  }
}

// Install at first sight. Settlement and any training it triggers precede
// the real forward pass. Freeze expression only for that controller and
// that mapping. A successor never gets its predecessor's frozen array.
export function installVisualReceipt(w, b, { received = false } = {}) {
  assert.ok(w.living.get(b.id) === b && hasVisualReceipt(b), 'Expected a live, purely visual temporal receipt');
  const brain = b.brain, node = brain.brainNode, nd = node.neuronData;
  const { policyLayout, temporal } = nd;
  const stats = {
    tick: null, received: Boolean(received), changed: 0, coefficients: 0, remappedAt: null, replacedAt: null,
    temporalUpdates: 0, receivedNonzero: 0,
  };
  let expression, restored = false;
  function active() {
    if (b.brain !== brain || brain.brainNode !== node || node.neuronData !== nd)
      stats.replacedAt ??= w.tick;
    else if (nd.policyLayout !== policyLayout || nd.temporal !== temporal)
      stats.remappedAt ??= w.tick;
    return stats.replacedAt === null && stats.remappedAt === null;
  }
  function capture() {
    assert.ok(hasVisualReceipt(b), 'Invalid visual receipt at first decision');
    const { weights, received: receipt } = temporal;
    stats.tick = w.tick;
    stats.temporalUpdates = nd.temporalUpdates ?? 0;
    stats.coefficients = weights.length;
    expression = new Float64Array(weights.length);
    for (let i = 0; i < weights.length; i++) {
      // Null means a verified zero at first expression, including growth.
      const initial = receipt === null ? 0 : receipt[i];
      if (initial !== 0) stats.receivedNonzero++;
      if (weights[i] !== initial) stats.changed++;
      expression[i] = received ? initial : weights[i];
    }
  }

  const forward = brain._propagateBrainOutputs, initialize = brain.initialize;
  const hooks = {
    _propagateBrainOutputs(...args) {
      if (this !== brain || !active()) return forward.apply(this, args);
      if (!expression) capture();
      const live = temporal.weights;
      try {
        temporal.weights = expression;
        return forward.apply(this, args);
      } finally {
        // The sampler, next optimizer step and any offspring see live weights.
        temporal.weights = live;
      }
    },
    initialize(...args) {
      const result = initialize.apply(this, args);
      if (this === brain) active();
      return result;
    },
  };
  const names = Object.keys(hooks);
  assert.ok(Object.isExtensible(brain) && names.every(k => !Object.hasOwn(brain, k)),
    'Controller already has a trial hook');
  for (const key of names) Object.defineProperty(brain, key, { configurable: true, value: hooks[key] });
  return { stats, restore() {
    if (!restored) {
      active();
      for (const key of names) delete brain[key];
      restored = true;
    }
    return stats;
  } };
}
