import test from 'node:test';
import assert from 'node:assert/strict';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';

test('velocity projection preserves bitwise bounds including signed zero, NaN and subnormals', () => {
  const f = new FluidField(5, 0, 0, 1 / 60, 1, 1);
  const edge = [-Infinity, -5, -1, -0.1, -(2 ** -149), -0, +0, 2 ** -149, 0.1, 1, 5, Infinity, NaN];
  for (const limit of [1, 1 / 7, 0.1, 2 ** -150, 2 ** 150, Infinity, 0, -0, -1, NaN, undefined]) {
    f.maxVelComponent = limit;
    const velocity = new Float32Array(edge);
    const reference = velocity.slice();
    for (let i = 0; i < reference.length; i++) {
      reference[i] = Math.max(-limit, Math.min(reference[i], limit));
    }
    f.clampVelocityComponents(velocity);
    assert.deepEqual(new Uint32Array(velocity.buffer), new Uint32Array(reference.buffer), 'limit ' + limit);
  }
});

test('ordinary arrays keep the original number coercions', () => {
  const f = new FluidField(5, 0, 0, 1 / 60, 1, 1);
  f.maxVelComponent = 1;
  const values = [null, '0.2', '2', Number.MIN_VALUE, -0, -Infinity, NaN, undefined];
  const expected = values.map(value => Math.max(-1, Math.min(value, 1)));
  f.clampVelocityComponents(values);
  assert.deepEqual(values, expected);
});
