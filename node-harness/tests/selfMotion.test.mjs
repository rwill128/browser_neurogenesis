import test from 'node:test';
import assert from 'node:assert/strict';
import {
  measureSelfMotion,
  sampleSelfMotion,
} from '../../sim-server/public/full-sim/js/classes/selfMotion.mjs';

const check = (a, b) => {
  assert.equal(a.length, b.length);
  a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-10, [x, b[i]].join(' vs ')));
};

// The initial cloud has zero mass-weighted offset and unequal masses.
function specimen(theta, dx, dy, scale = 1) {
  const c = Math.cos(theta) * scale,
    s = Math.sin(theta) * scale;
  const massPoints = [
    [2, 0, 2],
    [-4, 0, 1],
    [0, -3, 1],
    [0, 1, 3],
  ].map(([x, y, mass]) => ({
    mass,
    pos: { x: 19150 + dx + c * x - s * y, y: 13600 + dy + s * x + c * y },
    prevPos: { x: 19150 + x, y: 13600 + y },
    ageTicks: 1,
  }));
  return { massPoints };
}
test('recovers signed travel and finite rotation under expansion, contraction and large map offsets', () => {
  for (const turn of [0, 0.015, -0.08, 0.6, -2.7, Math.PI - 0.001]) {
    for (const scale of [0.25, 1, 1.8]) {
      const body = specimen(turn, -0.19, 0.33, scale),
        out = [];
      measureSelfMotion(body, out);
      check(out, [-0.19, 0.33, turn]);
    }
  }
});
test('pure drift and spin use signed motor axes, independent of the whole scene orientation', () => {
  for (const heading of [0, Math.PI / 2, 2.4, -2.9]) {
    const x = 0.14,
      y = -0.07,
      c = Math.cos(heading),
      s = Math.sin(heading);
    const body = specimen(-0.05, x * c - y * s, x * s + y * c);
    const out = new Float64Array([77, 0, 0, 0, 88]);
    const g = Math.hypot(0.35, x, y);
    assert.equal(sampleSelfMotion(body, heading, out, 1), 4);
    check(out, [77, x / g, y / g, -Math.SQRT1_2, 88]);
  }
});
test('no false spin or travel after a heading switch, remapping, cell loss or growth', () => {
  const body = specimen(0, 0.24, -0.12);
  body.massPoints.reverse();
  body.massPoints.pop();
  body.massPoints.unshift({ ...body.massPoints[0], ageTicks: 0, mass: 100, pos: { x: 19190, y: 13655 } });
  const out = [];
  measureSelfMotion(body, out);
  check(out, [0.24, -0.12, 0]);
  body.massPoints.length = 2;
  measureSelfMotion(body, out);
  check(out, [0.24, -0.12, 0]);
  body.massPoints[1].isFixed = true;
  for (const n of [2, 1, 0]) {
    body.massPoints.length = n;
    measureSelfMotion(body, out);
    check(out, [0, 0, 0]);
  }
});
