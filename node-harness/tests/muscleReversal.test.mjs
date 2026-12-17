import assert from 'node:assert/strict';
import test from 'node:test';
import { assay, reversals, child, run } from '../muscleReversal.mjs';
import { prepare, leaf, data } from '../muscleAssay.mjs';
import config from '../../js/config.js';

test('irregular reversals balance duration and alternate side', () => {
  for (const dwell of [10, 15, 30, 60, 180])
    for (const seed of [3, 1145, 7001]) {
      const seq = reversals(seed, 360 / dwell, dwell);
      assert.equal(
        seq.reduce((a, b) => a + b, 0),
        0,
      );
      assert.equal(
        seq.reduce((a, b) => a + Math.abs(b), 0),
        720,
      );
      assert.ok(seq.every((d, i) => d !== 0 && (!i || d * seq[i - 1] < 0)));
      assert.deepEqual(seq, reversals(seed, 360 / dwell, dwell));
    }
});

test('masked paired controls stay at chance with delayed net rewards and normal work costs', async () => {
  const { rows } = await assay({
    start: 3001,
    seeds: 2,
    pairs: 2,
    dwell: 60,
    testPairs: 2,
    testDwell: 60,
  });
  for (const { scores: s, training } of rows) {
    assert.ok(training.dynamic.updates > 0);
    assert.ok(training.blind.updates > 0);
    assert.equal(training.frozen.updates, 0);
    assert.equal(s.blind.lit, 0.5);
    assert.equal(s.acute_blind.lit, 0.5);
    assert.equal(s.acute_blind.response, 0);
    const base = s.frozen.photo - s.frozen.net - s.frozen.hold - s.frozen.work;
    for (const m of Object.values(s)) {
      assert.equal(m.updates, 0);
      assert.ok(Math.abs(m.photo - m.net - m.hold - m.work - base) < 1e-7);
      assert.ok(Math.abs(m.lit * 240 * (17.6 / 60) - m.photo) < 1e-7);
    }
  }
});

test('a normal newborn receives matched one-quarter parameter changes with no ongoing motion or hidden state', async () => {
  await prepare();
  const a = leaf(3001);
  run(a, reversals(18, 2, 60), 0.65, 7001, config.LEARNING_RATE);
  const newborn = child(3001, a),
    parent = data(a),
    nd = data(newborn);
  assert.ok(nd.inheritedLearning > 0);
  assert.ok(nd.hiddenState.every((x) => x === 0));
  assert.equal(nd.pendingState, null);
  assert.equal(newborn.muscles[0].activation, 0);
  for (const k of ['weightsIH', 'weightsHO', 'weightsHH', 'biasesH', 'biasesO']) {
    const baseline = parent.innatePolicy[k];
    function check(initial, trained, actual) {
      if (typeof initial === 'number') assert.equal(actual, initial + 0.25 * (trained - initial));
      else initial.forEach((x, i) => check(x, trained[i], actual[i]));
    }
    check(baseline, parent[k], nd[k]);
  }
});
