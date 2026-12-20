import assert from 'node:assert/strict';
import test from 'node:test';
import {
  conditionalZ, idleChance, normalHazard,
} from '../../sim-server/public/full-sim/js/classes/motorScore.mjs';

const grip = 'id/GRABBER_TOGGLE/0';
const near = (a, b, tolerance) => assert.ok(Math.abs(a - b) <= tolerance, a + ' vs ' + b);

test('tail ratios and resting probabilities remain accurate near a cutoff and in rare decisions', () => {
  // Reference phi(t) / (erfc(t / sqrt(2)) / 2), computed outside JS.
  for (const [t, expected] of [
    [-10, 7.69459862670642e-23], [-3, 0.004437839042125664], [-2, 0.05524786267898997],
    [0, 0.7978845608028654], [.25, .9635539794164041], [2, 2.3732155328228406],
    [2.001, 2.374101283393788], [3, 3.283098654930434], [4, 4.225607144489467],
    [7, 7.137545613226506], [8, 8.121368112236066], [24, 24.041523230734523], [34, 34.029361097992975],
  ]) near(normalHazard(t) / expected, 1, 3e-12);
  assert.equal(idleChance(0, 1), .5);
  near(idleChance(1, 1), .15865525393145707, 1e-14);
  near(idleChance(-2, 2), .8413447460685429, 1e-14);
  near(idleChance(10, 1) / 7.61985302416047e-24, 1, 1e-13);
  assert.equal(idleChance(1000, 1), 0);
  assert.equal(idleChance(-1000, 1), 1);
});

test('both conditional scores agree with derivatives of log probability for each grip state', () => {
  const stdDev = 1.35, h = 1e-5;
  for (const mean of [-2, -.27, 0, .7, 2.25]) for (const sampledAction of [-1, 1]) {
    const z = conditionalZ({ mean, stdDev, sampledAction }, grip);
    const logP = (m, logShift) => Math.log(idleChance(-sampledAction * m, stdDev * Math.exp(logShift)));
    near((logP(mean + h, 0) - logP(mean - h, 0)) / (2 * h), z / stdDev, 1e-7);
    near((logP(mean, h) - logP(mean, -h)) / (2 * h), -mean / stdDev * z, 1e-7);
    // Averaging over the two physical commands should give zero score.
    const other = conditionalZ({ mean, stdDev, sampledAction: -sampledAction }, grip);
    const p = Math.exp(logP(mean, 0));
    near(p * z + (1 - p) * other, 0, 1e-12);
  }
});

test('condition only the command channels that collapse different draws into one action', () => {
  for (const mean of [-100, 0, 100]) {
    const action = { mean, stdDev: .05, sampledAction: 0 };
    const off = conditionalZ(action, grip);
    assert.ok(Number.isFinite(off) && off <= 0);
    const on = conditionalZ({ ...action, sampledAction: 1 }, grip);
    assert.ok(Number.isFinite(on) && on >= 0);
    for (const port of ['id/JET/0', 'id/SWIMMER/0', 'muscle/id:other/mean']) {
      assert.equal(conditionalZ(action, port), off);
      assert.equal(conditionalZ({ ...action, sampledAction: -4 }, port), off);
      assert.equal(conditionalZ({ ...action, sampledAction: 1e-8 }, port), undefined);
    }
    for (const port of [undefined, 'id/JET/2', 'id/SWIMMER/2', 'muscle/id:other/scale', 'id/EMITTER/0'])
      assert.equal(conditionalZ(action, port), undefined);
  }
});
