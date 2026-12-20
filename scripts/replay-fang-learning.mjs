// Reproduce the #833 encounter in docs/CELL-RESERVES.md. Read two saves
// of the same R110 world. Discard each continuation before loading another.
import assert from 'node:assert/strict';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { parameters, trainBatch } from './replay-learning.mjs';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import config from '../sim-server/public/full-sim/js/config.js';

const [, , prior, contact] = process.argv;
if (!prior || !contact || process.argv.length !== 4)
  throw new Error('Expected two native Archipelago saves from seed 7319 at ticks 3985 and 4877.');
const gpu = await nativeFlowProvider();
const initial = '9969f262d5b8a9528d110343d3fc6937a32f63a0edf75fc29fa2805e13e23977';
const end = '347494686f5c06091583711aaa1800502c314f8c43145db7050bcb6ce400c5e1';

function wiring(nd) {
  return structuredClone([nd.controllerOrigin, nd.policyLayout, nd.hiddenLayerSize,
    nd.localMemory?.rows.map(r => r.offset), nd.temporal?.slots, nd.temporal?.products, nd.temporal?.gene]);
}

// Three growth events changed the available sensory inputs before contact.
// Only compare weights since the last change. Check the entire world at
// the fork to avoid matching superficially similar animals in different saves.
async function earlierWeights() {
  const w = await readWorld(prior, undefined, { gpu });
  try {
    assert.deepEqual([w.tick, w.seed, w.rules, w.habitat, w.scale], [3985, 7319, 110, 'archipelago', 8]);
    while (w.tick < 4532) await advance(w, true);
    const nd = w.living.get(833).brain.brainNode.neuronData, layout = nd.policyLayout;
    const before = { wiring: wiring(nd), rows: parameters(nd).map(r => r.slice()) };
    assert.equal(nd.learningUpdates, 43);
    while (w.tick < 4877) {
      await advance(w, true);
      assert.equal(w.living.get(833).brain.brainNode.neuronData.policyLayout, layout);
    }
    assert.equal(nd.learningUpdates, 78);
    assert.equal(await digest(w), initial);
    assert.deepEqual(wiring(nd), before.wiring);
    return before;
  } finally { w.dispose(); }
}

async function trial(before, policy, key) {
  const w = await readWorld(contact, undefined, { gpu });
  const train = Brain.prototype._trainRecurrentPolicy, act = Brain.prototype._applyBrainActionsToPoints;
  try {
    assert.equal(await digest(w), initial);
    const b = w.living.get(833), nd = b.brain.brainNode.neuronData, layout = nd.policyLayout;
    assert.deepEqual(wiring(nd), before.wiring);
    const rows = parameters(nd);
    assert.equal(rows.length, before.rows.length);
    const r = { policy, key, different: 0, batches: 0, contacts: 0, meals: 0, from775: 0, to775: 0,
      first: null, last: null };
    for (let i = 0; i < rows.length; i++) {
      assert.equal(rows[i].length, before.rows[i].length);
      for (let j = 0; j < rows[i].length; j++) {
        if (rows[i][j] !== before.rows[i][j]) r.different++;
        if (policy === 'frozen4532') rows[i][j] = before.rows[i][j];
      }
    }
    // Preserve the current hidden state, sensory history, body and pose.
    // In both frozen continuations process each batch and undo the writes.
    Brain.prototype._trainRecurrentPolicy = function (n) {
      if (this.softBody !== b) return train.call(this, n);
      if (trainBatch(n, () => train.call(this, n), policy !== 'online')) r.batches++;
    };
    Brain.prototype._applyBrainActionsToPoints = function (dt) {
      if (this.softBody !== b || key === null) return act.call(this, dt);
      const original = config.EXPLORATION_SEED;
      try {
        config.EXPLORATION_SEED = key;
        return act.call(this, dt);
      } finally { config.EXPLORATION_SEED = original; }
    };
    const grid = w.state.spatialGrid;
    assert.ok(!('observeLoad' in grid));
    Object.defineProperty(grid, 'observeLoad', { configurable: true,
      value(a, v, fang, target, tooth, load, before, after, paid) {
        if (a.id === 775 && v.id === 833) r.to775 += paid;
        if (a.id !== 833 || v.id !== 775) return;
        r.contacts++;
        if (paid > 0) {
          r.meals++;
          r.from775 += paid;
          r.first ??= w.tick;
          r.last = w.tick;
        }
      },
    });
    while (w.tick < 5557) {
      await advance(w, true);
      assert.equal(w.living.get(833)?.brain?.brainNode?.neuronData?.policyLayout, layout);
      if (w.tick === 4925) r.first48 = r.from775;
    }
    delete grid.observeLoad;
    r.reserve = b.creatureEnergy;
    r.total = b.energyGainedFromPredation;
    if (policy === 'online' && key === null) assert.equal(await digest(w), end);
    return r;
  } finally {
    Brain.prototype._trainRecurrentPolicy = train;
    Brain.prototype._applyBrainActionsToPoints = act;
    w.dispose();
  }
}

const before = await earlierWeights();
for (const key of [null, 1, 2, 3, 4]) for (const policy of ['online', 'frozen4877', 'frozen4532'])
  console.log(JSON.stringify(await trial(before, policy, key)));
