import assert from 'node:assert/strict';
import test from 'node:test';
import { alternateSample, auditMotorScores } from '../../scripts/audit-motor-scores.mjs';
import {
  GRIP_THRESHOLD, LATCH_RULES, gripClosed,
} from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import {
  actionScores, conditionalZ, idleChance,
} from '../../sim-server/public/full-sim/js/classes/motorScore.mjs';
import { settleTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';

const grip = 'locus/7/4/0/GRABBER_TOGGLE/0';
const near = (value, expected, tolerance = 1e-11) =>
  assert.ok(Math.abs(value - expected) <= tolerance, `${value} vs ${expected}`);
const thresholds = [-GRIP_THRESHOLD, GRIP_THRESHOLD];
const sample = (gripThreshold, sampledAction, mean = .2, stdDev = 1) =>
  Object.freeze({ gripThreshold, sampledAction, mean, stdDev, outputIndex: 0 });

test('a change in grip and a maintained state have the log-probability scores of the effective threshold', () => {
  const h = 1e-5;
  for (const t of thresholds) for (const sd of [Math.exp(-3) + 1e-6, 1, Math.E + 1e-6]) {
    for (const offset of [-3, -.4, 0, .6, 3]) {
      const mean = t + offset * sd;
      let meanScore = 0, scaleScore = 0;
      for (const side of [-1, 1]) {
        const a = sample(t, t + side, mean, sd);
        const { z, q } = actionScores(a, grip, true);
        assert.equal(z, conditionalZ(a, grip));
        const logP = (m, logScale) => Math.log(idleChance(side * (t - m), sd * Math.exp(logScale)));
        near((logP(mean + h * sd, 0) - logP(mean - h * sd, 0)) / (2 * h), z, 1e-7);
        near((logP(mean, h) - logP(mean, -h)) / (2 * h), q, 1e-7);
        const p = Math.exp(logP(mean, 0));
        meanScore += p * z;
        scaleScore += p * q;
      }
      near(meanScore, 0);
      near(scaleScore, 0);
    }
  }
});

test('the prior latch separates identical draws and merges neutral with reinforcing commands', () => {
  for (const t of thresholds) {
    const held = t < 0, side = Math.sign(t);
    const neutral = sample(t, .1 * side);
    const expected = actionScores(neutral, grip);
    assert.equal(Math.sign(expected.z), held ? 1 : -1);
    assert.ok(expected.q < 0);
    for (const raw of [-5 * side, -t, 0, t]) {
      const a = sample(t, raw);
      assert.equal(gripClosed(raw, t), held);
      assert.deepEqual(actionScores(a, grip), expected);
      const copy = alternateSample(a, grip, true);
      assert.notEqual(copy.sampledAction, raw);
      assert.equal(copy.gripThreshold, t);
      assert.deepEqual(actionScores(copy, grip), expected);
    }
    const rare = actionScores(sample(t, t + side, -t, Math.exp(-3) + 1e-6), grip);
    assert.equal(Math.sign(rare.z), side);
    assert.ok(Number.isFinite(rare.q) && rare.q > 1000);
  }
  assert.notDeepEqual(actionScores(sample(-2, 0), grip), actionScores(sample(2, 0), grip));
  // Very small positive raw values can round to exactly .5 in the legacy sigmoid.
  assert.deepEqual(actionScores(sample(undefined, Number.MIN_VALUE), grip),
    actionScores(sample(undefined, -1), grip));
});

test('the sensory trace uses the signed threshold saved with the decision through a later reward', () => {
  for (const t of thresholds) {
    const a = sample(t, .2 * Math.sign(t), -.3, 1.2);
    const s = {
      slots: [0], senses: [0, 0, .7], trace: [0], gradient: [0], gene: { rate: .1 },
    };
    const residual = a.stdDev * actionScores(a, grip).z;
    settleTemporal(s, [a], 0, .9, [grip]);
    near(s.trace[0], residual * .7);
    settleTemporal(s, [], 2, .9, [grip]);
    near(s.gradient[0], 2 * .9 * .7 * residual);
    assert.equal(Math.sign(s.gradient[0]), t < 0 ? 1 : -1);
  }
});

test('equivalent training draws leave a latched world exactly unchanged including neutral grips', async () => {
  const result = await auditMotorScores({ rules: LATCH_RULES, seed: 1321, scale: 1, ticks: 32 });
  const { gripOn, gripOff, gripChangedByLatch } = result.alternate.changed;
  assert.ok(gripOn && gripOff && gripChangedByLatch);
  assert.equal(result.ordinary.finalPose, result.alternate.finalPose);
  assert.equal(result.ordinary.digest, result.alternate.digest);
});
