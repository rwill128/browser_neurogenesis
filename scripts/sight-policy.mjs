// Offline matched first-sight trials. Capture before the learning window,
// enroll in the same live world, then replay from the caller's verified
// recruitment checkpoint. Never rebind earlier coefficients by index alone.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { identity, wiring } from './replay-foraging.mjs';
import { parameters, trainBatch } from './replay-learning.mjs';

const sources = new WeakMap(), running = new WeakSet();
const controller = b => b?.brain?.brainNode?.neuronData;
const owners = (w, b, nd) => [w, b, b.brain, b.brain.brainNode, nd, nd.policyLayout];

function plan(b, nd) {
  return { ...wiring(nd), version: b.nnTopologyVersion ?? 0, cell: b.brain.brainNode.policyOrigin,
    localOrigins: nd.localMemory?.rows.map(row => row.origin) };
}

// Compare the untrained baseline too. In particular, a replacement with
// identical motor counts need not have the original recurrent connections.
function innate(nd) {
  const hash = createHash('sha256');
  const add = row => hash.update(row instanceof Float64Array ? row : Float64Array.from(row));
  for (const row of parameters(nd.innatePolicy)) add(row);
  for (const row of nd.localMemory?.rows ?? []) add(row.innate);
  return hash.digest('hex');
}

export function capturePolicy(w, b) {
  const nd = controller(b);
  if (!nd?.weightsHH || !nd.outputVectorSize || w.living.get(b.id) !== b) return null;
  const record = {
    tick: w.tick, who: identity(w, b), wiring: structuredClone(plan(b, nd)), innate: innate(nd),
    updates: nd.learningUpdates, temporalUpdates: nd.temporalUpdates ?? 0,
    rows: parameters(nd).map(row => Float64Array.from(row)),
  };
  // Keep neither a dead individual nor the recruitment world alive.
  sources.set(record, owners(w, b, nd).map(o => new WeakRef(o)));
  return record;
}

export function compatiblePolicy(w, b, record, { reloaded = false } = {}) {
  const nd = controller(b);
  if (!record || !nd?.weightsHH || !nd.outputVectorSize || w.living.get(b.id) !== b ||
      !(w.tick > record.tick && nd.learningUpdates > record.updates &&
        (nd.temporalUpdates ?? 0) >= record.temporalUpdates)) return false;
  if (!reloaded) {
    const saved = sources.get(record);
    if (!saved || !owners(w, b, nd).every((o, i) => saved[i].deref() === o)) return false;
  }
  if (!isDeepStrictEqual(identity(w, b), record.who) || !isDeepStrictEqual(plan(b, nd), record.wiring) ||
      innate(nd) !== record.innate) return false;
  const rows = parameters(nd);
  return rows.length === record.rows?.length && rows.every((r, i) => {
    const prior = record.rows[i];
    return prior instanceof Float64Array && prior.length === r.length && prior.every(Number.isFinite);
  });
}

function switchAtDecision(w, b, nd, record, stats) {
  assert.ok(compatiblePolicy(w, b, record, { reloaded: true }), 'Policy changed before the first decision');
  stats.tick = w.tick;
  stats.updates = nd.learningUpdates - record.updates;
  stats.temporalUpdates = (nd.temporalUpdates ?? 0) - record.temporalUpdates;
  const rows = parameters(nd);
  for (let i = 0; i < rows.length; i++) {
    const live = rows[i], original = record.rows[i];
    stats.coefficients += live.length;
    for (let j = 0; j < live.length; j++) {
      if (!Object.is(live[j], original[j])) stats.changed++;
      if (stats.earlier) live[j] = original[j];
    }
  }
}

// Install during grid.observeFood.sight, before the controller gathers.
// A restored fork must have the same opening digest and sighting, checked
// by the caller. No reference data are consulted after the first forward.
export function installPolicyTrial(w, b, record, { earlier = false, freeze = true } = {}) {
  assert.ok(compatiblePolicy(w, b, record, { reloaded: true }), 'Incompatible earlier policy');
  const brain = b.brain, node = brain.brainNode, nd = controller(b), layout = nd.policyLayout;
  assert.ok(!running.has(brain), 'Policy trial already installed');
  const stats = {
    from: record.tick, tick: null, earlier, freeze, changed: 0, coefficients: 0,
    updates: 0, temporalUpdates: 0, frozenBatches: 0, withheld: 0, remappedAt: null, replacedAt: null,
  };
  // Growth uses the ordinary inheritance/remapping path. Keep freezing
  // this controller's subsequent updates in its new coordinates. Never
  // transplant a second time or freeze a successor brain.
  function active() {
    if (b.brain !== brain || brain.brainNode !== node || node.neuronData !== nd)
      stats.replacedAt ??= w.tick;
    if (stats.replacedAt !== null) return false;
    if (nd.policyLayout !== layout) stats.remappedAt ??= w.tick;
    return true;
  }
  const forward = brain._propagateBrainOutputs, train = brain._trainRecurrentPolicy;
  const initialize = brain.initialize;
  const hooks = {
    _propagateBrainOutputs(...args) {
      if (this === brain) {
        const current = active();
        if (stats.tick === null) {
          assert.ok(current && stats.remappedAt === null, 'Controller replaced before its first decision');
          switchAtDecision(w, b, nd, record, stats);
        }
      }
      return forward.apply(this, args);
    },
    _trainRecurrentPolicy(current) {
      // The first decision must include any update due from the last
      // pre-sighting choice. Freeze only batches that run after that.
      if (this !== brain || !active() || current !== nd || !freeze || stats.tick === null)
        return train.call(this, current);
      stats.frozenBatches++;
      if (trainBatch(current, () => train.call(this, current), true)) stats.withheld++;
    },
    initialize(...args) {
      const result = initialize.apply(this, args);
      if (this === brain) active();
      return result;
    },
  };
  // Per-instance and nonenumerable. A concurrent control world and food
  // observer callbacks (including shadow forwards) are unaffected.
  const names = Object.keys(hooks);
  assert.ok(Object.isExtensible(brain) && names.every(k => !Object.hasOwn(brain, k)),
    'Use a controller without other instance hooks');
  for (const key of names) Object.defineProperty(brain, key, { configurable: true, value: hooks[key] });
  running.add(brain);
  let restored = false;
  return { stats, restore() {
    if (!restored) {
      active();
      for (const key of names) delete brain[key];
      running.delete(brain);
      restored = true;
    }
    return stats;
  } };
}
