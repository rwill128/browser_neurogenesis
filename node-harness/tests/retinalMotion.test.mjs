import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RETINAL_RULES, writeRetinalChange,
} from '../../sim-server/public/full-sim/js/classes/retinalMotion.mjs';

const reach = 52;
const ray = (range, angle = 0, signal = 1) =>
  [signal, signal * (range / reach), signal * (angle / Math.PI)];
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, `${x} vs ${y}`);
function motion(previous, current) {
  const out = [];
  assert.equal(writeRetinalChange(out, 0, previous, current, 0, reach), 2);
  return out;
}

test('a new or blank eye has no motion, even if a blank contains stale coordinates', () => {
  assert.equal(RETINAL_RULES, 124);
  const visible = ray(12, 1.3), blank = [0, 0.75, -0.3];
  for (const [a, b] of [[null, visible], [visible, blank], [blank, visible], [blank, blank]])
    assert.deepEqual(motion(a, b), [0, 0]);
  assert.deepEqual(motion(ray(0), ray(0, 2)), [0, 0]);
  assert.ok(motion(ray(0.25), ray(0, 2))[0] > 0);
  assert.equal(motion(ray(0.25), ray(0, 2))[1], 0);
  assert.equal(motion(ray(0), ray(1, -2))[1], 0);
  assert.ok(motion(ray(0), ray(1e-12))[0] < 0);
});

test('reversing time reverses approach, and either dim reading bounds both components', () => {
  const halfUnit = 0.5 / Math.sqrt(0.5) * Math.exp(-((0.5 / 4) ** 4));
  for (const [s, t] of [[1, 1], [0.08, 0.9], [0.6, 0.035]]) {
    const a = ray(11, 0.9, s), b = ray(10.5, 0.9, t);
    near(motion(a, b)[0], Math.min(s, t) * halfUnit);
    near(motion(b, a)[0], -Math.min(s, t) * halfUnit);
    near(motion(a, b)[1], 0);
    near(Math.hypot(...motion(a, ray(11, 0.9, t))), 0);
  }
});

test('the spatial response uses world units, independent of the reach of a particular eye', () => {
  const expected = motion(ray(7, 0.2), ray(7.5, 0.3));
  for (const distance of [12, 40, 84]) {
    const out = [];
    writeRetinalChange(out, 0, [1, 7 / distance, 0.2 / Math.PI], [1, 7.5 / distance, 0.3 / Math.PI], 0, distance);
    near(out[0], expected[0]);
    near(out[1], expected[1]);
  }
});

test('clockwise slip crosses the branch cut continuously and vanishes at opposite bearings', () => {
  const gap = 0.02;
  const direct = motion(ray(20, -gap), ray(20, gap));
  const across = motion(ray(20, Math.PI - gap), ray(20, -Math.PI + gap));
  assert.ok(direct[1] > 0);
  near(across[0], 0);
  near(across[1], direct[1]);
  near(motion(ray(20, gap), ray(20, -gap))[1], -direct[1]);
  assert.deepEqual(motion(ray(20, Math.PI), ray(20, -Math.PI)), [0, 0]);
  assert.deepEqual(motion(ray(1), ray(1, Math.PI)), [0, 0]);
  for (const sign of [-1, 1]) {
    const side = motion(ray(1), ray(1, sign * (Math.PI - 1e-9)))[1];
    assert.ok(sign * side > 0 && Math.abs(side) < 1e-9);
  }
});

test('Cartesian projection agrees for mixed radial and transverse motion, including distant switches', () => {
  for (const [x, y, u, v] of [[0, 1, 0.3, 2], [-2, 0, -1, -0.7], [1, -0.5, 0, 0],
    [20, 11, 18, 11], [20, 11, 17, 11], [20, 11, 12, 11], [4, 0, -4, 0.1], [0, 10, 20, -10]]) {
    const a = Math.hypot(x, y), b = Math.hypot(u, v), d = Math.hypot(u - x, v - y);
    const [inward, clockwise] = motion(ray(a, Math.atan2(y, x), 0.8), ray(b, Math.atan2(v, u), 0.7));
    const gx = (x + u) / (a + b), gy = (y + v) / (a + b);
    const gain = 0.7 * Math.exp(-((d / 4) ** 4)) / Math.hypot(0.5, d);
    near(inward, -((u - x) * gx + (v - y) * gy) * gain);
    near(clockwise, ((v - y) * gx - (u - x) * gy) * gain);
    assert.ok(Math.hypot(inward, clockwise) <= (d >= 8 ? 1.2e-7 : 0.7));
  }
});

test('writes only two slots in the live input vector, with no reads from adjacent channels', () => {
  const previous = Object.freeze([NaN, ...ray(8, -0.1), NaN]);
  const current = Float64Array.of(NaN, ...ray(7, 0.1), 99, 99, NaN);
  const pair = motion(previous.slice(1, 4), current.slice(1, 4));
  const expected = current.slice();
  expected.set(pair, 4);
  assert.equal(writeRetinalChange(current, 4, previous, current, 1, reach), 6);
  assert.deepEqual(current, expected);
  // Even overlapping output slots cannot corrupt the second calculation.
  assert.equal(writeRetinalChange(current, 1, previous, current, 1, reach), 3);
  assert.deepEqual([...current.slice(1, 3)], pair);
});
