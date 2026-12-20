import assert from 'node:assert/strict';
import test from 'node:test';
import { hasVisualReceipt, installVisualReceipt } from '../../scripts/visual-receipt.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { createTemporal, driveTemporal, IMAGE, LIGHT, SIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { previewState } from '../../sim-server/public/observatory/foodBearing.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const forward = '_propagateBrainOutputs';
const until = (w, tick) => { while (w.tick < tick) w.step(); };
async function basin(t, source) {
  const w = source ? await loadFrames(checkpointFrames(source), undefined, { gpu: false })
    : await createBasin({ seed: 1321, rules: 137, scale: 1, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  return w;
}

// Two direct visual inputs and one product. The core contributes zero.
function fixture(mask = SIGHT | IMAGE) {
  const policyLayout = { inputs: ['slip/eye/6/0/clockwise', 'image/eye/6/0/forward'],
    outputs: ['fin/1/JET/0', 'fin/1/JET/1'] };
  const gene = { mask, rate: .1, halfLife: 3, mix: 12 };
  const parent = createTemporal(policyLayout, gene);
  if (parent.weights.length === 3) parent.weights.set([1, -1, 2]);
  const temporal = createTemporal(policyLayout, gene, { source: parent, previous: policyLayout, recordReceipt: true });
  driveTemporal(temporal, [0, 0], [0, 0]);
  const nd = { policyLayout, temporal, outputVectorSize: 2, weightsIH: [[0, 0]], biasesH: [0],
    weightsHO: [[0], [0]], biasesO: [0, 0] };
  const brain = Object.assign(Object.create(Brain.prototype), { brainNode: { neuronData: nd } });
  const b = { brain, id: 7 }, w = { living: new Map([[b.id, b]]), tick: 1 };
  return { nd, b, w, brain, temporal };
}

test('only a complete, strictly visual projection with a verifiable receipt qualifies', () => {
  for (const mask of [SIGHT, IMAGE, SIGHT | IMAGE]) assert.ok(hasVisualReceipt(fixture(mask).b));
  for (const mask of [0, LIGHT, LIGHT | SIGHT, IMAGE | LIGHT]) assert.ok(!hasVisualReceipt(fixture(mask).b));
  assert.equal(hasVisualReceipt({}), false);
  const { nd, b, w, temporal } = fixture();
  for (const bad of [undefined, [], [0, NaN, 0], [0, 0, Infinity], [4, 0, 0]]) {
    temporal.received = bad;
    assert.ok(!hasVisualReceipt(b));
    assert.throws(() => installVisualReceipt(w, b), /receipt/);
  }
  temporal.received = null;
  assert.ok(hasVisualReceipt(b));
  nd.outputVectorSize = 0;
  assert.ok(!hasVisualReceipt(b));
  nd.outputVectorSize = 2;
  temporal.slots.reverse();
  assert.ok(!hasVisualReceipt(b));
  temporal.slots.length = 0;
  assert.ok(!hasVisualReceipt(b));
});

test('received includes parental direct and product values, frozen without aliasing either matrix', () => {
  const { nd, b, w, brain, temporal: s } = fixture();
  const live = s.weights;
  assert.deepEqual(Array.from(s.received), [.25, -.25, .5]);
  live[2] = -1;
  const trial = installVisualReceipt(w, b, { received: true });
  assert.ok(!Object.keys(brain).includes(forward));
  assert.throws(() => installVisualReceipt(w, b), /already/);
  // A preview on a detached receiver cannot start a trial.
  const other = fixture();
  brain[forward].call(other.brain, [1, 1]);
  assert.equal(trial.stats.tick, null);
  assert.notEqual(other.nd.temporal, s);
  w.tick++;
  brain[forward]([1, 1]);
  assert.ok(Math.abs(nd.rawOutputs[0] - .25) < 1e-14);
  assert.equal(s.weights, live);
  assert.equal(live[2], -1);
  assert.deepEqual(trial.stats, { tick: 2, received: true, changed: 1, coefficients: 3, receivedNonzero: 3,
    temporalUpdates: 0, remappedAt: null, replacedAt: null });
  // Mutate the source buffers independently to expose accidental aliases.
  const copy = s.received.slice();
  live.fill(1);
  s.received.fill(-1);
  const expected = [0, 0];
  driveTemporal({ ...s, products: s.products, senses: s.senses.slice(), weights: copy }, [.2, .65], expected);
  brain[forward]([.2, .65]);
  assert.deepEqual(nd.rawOutputs, expected);
  assert.equal(s.weights, live);
  assert.equal(trial.restore(), trial.restore());
  assert.ok(!Object.hasOwn(brain, forward) && !Object.hasOwn(brain, 'initialize'));
});

test('a failed forward immediately restores the live array and the final check detects replacement', () => {
  const { b, brain, w, temporal } = fixture();
  const live = temporal.weights;
  Object.setPrototypeOf(brain, {
    [forward]() {
      assert.notEqual(temporal.weights, live);
      throw new Error('interrupted');
    },
  });
  const trial = installVisualReceipt(w, b);
  assert.throws(() => brain[forward]([0, 1]), /interrupted/);
  assert.equal(temporal.weights, live);
  w.tick = 3;
  b.brain = fixture().brain;
  assert.equal(trial.restore().replacedAt, 3);
  assert.ok(!Object.hasOwn(brain, forward));
});

test('a different temporal circuit alone disarms expression, even if the old mapping comes back', () => {
  const { b, w, brain, nd, temporal } = fixture();
  const trial = installVisualReceipt(w, b, { received: true });
  brain[forward]([1, 1]);
  nd.temporal = fixture().temporal;
  w.tick++;
  brain[forward]([0, 1]);
  assert.equal(trial.stats.remappedAt, 2);
  nd.temporal = temporal;
  temporal.weights.fill(0);
  brain[forward]([1, 1]);
  assert.deepEqual(nd.rawOutputs, [0, 0]);
  trial.restore();
});

test('real pending training settles before capture, subsequent learning and sensory history remain live', async t => {
  const world = await basin(t);
  until(world, 20);
  const adult = await basin(t, world), received = await basin(t, world);
  until(world, 30);
  const unaltered = await digest(world);
  const results = [];
  for (const w of [adult, received]) {
    const b = w.living.get(4), nd = b.brain.brainNode.neuronData;
    const s = nd.temporal, live = s.weights;
    assert.equal(nd.temporalUpdates, 1);
    assert.equal(s.received, null);
    const trial = installVisualReceipt(w, b, { received: w === received });
    assert.equal(trial.stats.received, w === received);
    const grid = w.state.spatialGrid;
    let first, expression, checks = 0;
    Object.defineProperty(grid, 'observeFood', { configurable: true, value: {
      bite() {}, sight() {},
      decision(brain, input) {
        if (brain !== b.brain) return;
        if (!first) {
          assert.equal(nd.temporalUpdates, 2);
          assert.equal(trial.stats.tick, null);
          first = live.slice();
          expression = w === received ? new Float64Array(live.length) : first;
        }
        const expected = previewState({ ...nd, temporal: { ...s, products: s.products, weights: expression } }, input);
        return () => {
          assert.equal(s.weights, live);
          assert.deepEqual(nd.rawOutputs, expected.rawOutputs);
          assert.deepEqual(s.senses, expected.temporal.senses);
          assert.deepEqual(nd.hiddenState, expected.hiddenState);
          checks++;
        };
      },
    } });
    try {
      until(w, 30);
      const check = await digest(w);
      if (w === adult) assert.equal(check, unaltered);
      else assert.notEqual(check, unaltered);
      until(w, 42);
      assert.equal(checks, 22);
      assert.equal(nd.temporalUpdates, 4);
      assert.notDeepEqual(live, first);
      assert.equal(trial.stats.changed, first.filter(x => x !== 0).length);
      assert.ok(trial.stats.changed > 0);
      assert.equal(trial.stats.receivedNonzero, 0);
      assert.equal(trial.stats.temporalUpdates, 2);
      assert.equal(trial.stats.tick, 21);
      results.push(first);
    } finally {
      trial.restore();
      delete grid.observeFood;
    }
  }
  assert.deepEqual(results[0], results[1]);
});

test('actual growth ends the trial at reinitialization, before another decision', async t => {
  const w = await basin(t);
  until(w, 164);
  const b = w.living.get(19), nd = b.brain.brainNode.neuronData;
  const old = nd.temporal;
  const trial = installVisualReceipt(w, b);
  w.step();
  assert.notEqual(nd.temporal, old);
  assert.equal(trial.stats.remappedAt, 165);
  assert.equal(trial.restore().replacedAt, null);
});
