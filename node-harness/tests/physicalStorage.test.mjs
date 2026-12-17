import test from 'node:test';
import assert from 'node:assert/strict';
import { Vec2, initializeMatrix, initializeVector } from '../../js/utils.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { Spring } from '../../js/classes/Spring.js';

test('policy storage preserves every double and the seeded draw order, including empty layers', () => {
  const actual = mulberry32(1321), reference = mulberry32(1321);
  withRandomSource(actual, () => {
    for (const [rows, cols, range] of [[0, 2, 1], [3, 0, 0.5], [12, 187, 0.081], [22, 12, 1]]) {
      const draw = () => (reference() * 2 - 1) * range;
      const weights = initializeMatrix(rows, cols, range);
      assert.deepEqual(weights, Array.from({ length: rows }, () => Array.from({ length: cols }, draw)));
      assert.equal(new Set(weights).size, rows);
      assert.deepEqual(initializeVector(rows, range), Array.from({ length: rows }, draw));
      assert.equal(actual.getState(), reference.getState());
    }
  });
});

test('interleaved spring solves match the vector equations exactly and store no transient vectors', () => {
  const rng = mulberry32(953);
  const sample = () => 1000 * (rng() - 0.5);
  const points = Array.from({ length: 8 }, () => new MassPoint(0, 0));
  const springs = points.map((p, i) =>
    new Spring(p, points[(i + 1) % points.length], rng(), rng(), rng() * 20, i % 2 === 0));
  const expected = points.map(() => new Vec2());
  for (let step = 0; step < 64; step++) {
    for (const p of points) {
      p.pos = new Vec2(sample(), sample());
      p.prevPos = new Vec2(sample(), sample());
    }
    if (step % 3 === 0) points[1].pos.copyFrom(points[0].pos);
    for (const [i, spring] of springs.entries()) {
      const { p1, p2, stiffness, dampingFactor, restLength } = spring;
      const offset = p1.pos.sub(p2.pos);
      if (offset.mag() !== 0) {
        const direction = offset.normalize();
        const relative = p1.pos.sub(p1.prevPos).sub(p2.pos.sub(p2.prevPos));
        const elastic = direction.mul(-stiffness * (offset.mag() - restLength));
        const damping = direction.mul(-dampingFactor * Vec2.dot(relative, direction));
        const force = elastic.add(damping);
        expected[i].addInPlace(force);
        expected[(i + 1) % points.length].addInPlace(force.mul(-1));
      }
      spring.applyForce();
    }
    assert.deepEqual(points.map(p => p.force), expected);
  }
  assert.ok(springs.every(s => Object.values(s).every(value => !(value instanceof Vec2))));
});
