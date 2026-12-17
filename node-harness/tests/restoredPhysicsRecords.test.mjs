import test from 'node:test';
import assert from 'node:assert/strict';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { Vec2 } from '../../js/utils.js';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { Particle } from '../../js/classes/Particle.js';
import { Spring } from '../../js/classes/Spring.js';
import { decodeParticles, encodeParticles } from '../../sim-server/public/observatory/specimens.mjs';

test('restored physics records keep only the original fields, aliases, order and signed coordinates', () => {
  // Sparse records exercise older schemas that omit properties now supplied
  // by the regular constructors. The particle frame also holds mesh aliases.
  const point = Object.assign(Object.create(MassPoint.prototype), {
    pos: new Vec2(-0, 12.25), mass: 0.125, extension: undefined,
  });
  const spring = Object.assign(Object.create(Spring.prototype), { p2: point, p1: point });
  const food = Object.assign(Object.create(Particle.prototype), { pos: new Vec2(8, -1), vel: point.pos, life: 0.2, point, spring });
  const source = { point, spring, food };
  const bytes = encodeParticles([food]);
  const [restoredFood] = withRandomSource(() => assert.fail('restore drew random values'),
    () => decodeParticles(bytes, {}));
  const copy = { food: restoredFood, point: restoredFood.point, spring: restoredFood.spring };
  for (const key of Object.keys(source)) {
    const original = source[key], restored = copy[key];
    assert.equal(Object.getPrototypeOf(restored), Object.getPrototypeOf(original));
    assert.deepEqual(Reflect.ownKeys(restored), Reflect.ownKeys(original));
    for (const k of Object.keys(original)) {
      const descriptor = Object.getOwnPropertyDescriptor(restored, k);
      assert.ok(descriptor.enumerable && descriptor.writable && descriptor.configurable);
    }
  }
  assert.ok(copy.point.pos instanceof Vec2);
  assert.equal(copy.point.pos.x, -0);
  assert.equal(copy.food.vel, copy.point.pos);
  assert.equal(copy.spring.p1, copy.point);
  assert.equal(copy.spring.p2, copy.point);
  assert.deepEqual(encodeParticles([restoredFood]), bytes);
});
