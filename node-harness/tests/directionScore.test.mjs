import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIRECTION_SCORE_RULES, directionScore, directionConcentration,
} from '../../sim-server/public/full-sim/js/classes/directionScore.mjs';

const jet = 'locus/1/2/7/JET/2', swimmer = 'dev/3/5/SWIMMER/2';
const turn = 2 * Math.PI, narrow = Math.exp(-3) + 1e-6, broad = Math.E + 1e-6;
const scales = [narrow, .35, 1, 1.9, broad];
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b);

// Independently sum an oversized set of Gaussian densities in log space.
function logDensity(angle, mean, sd) {
  const terms = [];
  for (let k = -12; k <= 12; k++) terms.push(-.5 * ((angle + k * turn - mean) / sd) ** 2);
  const peak = Math.max(...terms);
  return peak + Math.log(terms.reduce((sum, x) => sum + Math.exp(x - peak), 0)) - Math.log(sd * Math.sqrt(turn));
}

function derivative(f, h) {
  return (8 * (f(h) - f(-h)) - (f(2*h) - f(-2*h))) / (12*h);
}

test('only fresh direction ports are circular and the original action remains untouched', () => {
  assert.equal(DIRECTION_SCORE_RULES, 123);
  const action = Object.freeze({ sampledAction: 0.6, mean: -0.4, stdDev: 0.125 });
  for (const port of [jet, swimmer]) assert.deepEqual(directionScore(action, port), { z: 8, q: 63 });
  for (const port of [undefined, null, 2, {}, 'JET/2', 'id/JET/0', 'id/JET/3', 'id/JET/2/other',
    'id/SWIMMER/0', 'id/EMITTER/2', 'id/GRABBER_TOGGLE/0', 'muscle/id/mean'])
    assert.equal(directionScore(action, port), undefined);
});

test('mean and log-scale scores differentiate the wrapped likelihood on both sides of a turn', () => {
  for (const stdDev of scales) for (const angle of [-3.1, -1.4, -.1, 0, .62, 2.7, Math.PI, 4.1]) {
    const mean = .375, sampledAction = mean + angle;
    const { z, q } = directionScore({ sampledAction, mean, stdDev }, jet);
    const dm = derivative(h => logDensity(sampledAction, mean + h, stdDev), stdDev * 1e-4);
    const ds = derivative(h => logDensity(sampledAction, mean, stdDev * Math.exp(h)), 1e-4);
    near(z, stdDev * dm, 2e-8);
    near(q, ds, 2e-8);
  }
});

test('a complete turn is invisible and reflecting the angle changes only the sign of the mean score', () => {
  for (const stdDev of scales) for (const angle of [.125, 1.75, Math.PI - .003, Math.PI]) {
    const score = d => directionScore({ sampledAction: d, mean: 0, stdDev }, swimmer);
    const { z, q } = score(angle);
    near(score(-angle).z, -z, 1e-14);
    near(score(-angle).q, q, 1e-14);
    for (const k of [-3, -1, 1, 3]) {
      const alias = score(angle + k*turn);
      near(alias.z, z, 2e-11);
      near(alias.q, q, 2e-11);
    }
  }
});

test('opposite angles retain uncertainty in scale, even when both nearest densities underflow', () => {
  for (const stdDev of scales) for (const sampledAction of [Math.PI, -Math.PI]) {
    const { z, q } = directionScore({ sampledAction, mean: 0, stdDev }, jet);
    assert.equal(z, 0);
    assert.ok(q > 0 && Number.isFinite(q));
    if (stdDev === narrow) near(q, (Math.PI / stdDev) ** 2 - 1, 1e-12);
  }
  // For these narrow angles only the two nearest images have nonzero mass.
  const d = Math.PI - 2 * Number.EPSILON, gap = Math.PI - d;
  const { z } = directionScore({ sampledAction: d, mean: 0, stdDev: narrow }, jet);
  const reference = (Math.PI * Math.tanh(Math.PI * gap / narrow ** 2) - gap) / narrow;
  near(z / reference, 1, 1e-14);
});

test('with direction-independent reward, both expected scores vanish at every policy scale', () => {
  const mean = .79, step = turn / 1024;
  for (const stdDev of scales) {
    let mass = 0, first = 0, second = 0, resultant = 0;
    for (let i = 0; i < 1024; i++) {
      const sampledAction = (i + .23) * step;
      const probability = step * Math.exp(logDensity(sampledAction, mean, stdDev));
      const { z, q } = directionScore({ sampledAction, mean, stdDev }, swimmer);
      mass += probability;
      first += probability * z;
      second += probability * q;
      resultant += probability * Math.cos(sampledAction - mean);
    }
    near(mass, 1, 2e-14);
    near(first, 0, 2e-14);
    near(second, 0, 2e-14);
    near(resultant, directionConcentration(stdDev), 2e-14);
  }
});
