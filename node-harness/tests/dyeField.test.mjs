import test from 'node:test';
import assert from 'node:assert/strict';
import { waterEffects } from '../../sim-server/public/observatory/dyeKey.mjs';
import {
  dyeField,
  gains,
  measureLight,
  sampleDye,
  strongestDye,
} from '../../sim-server/public/observatory/dyeField.mjs';
import { rayTransmittance } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

function water() {
  const chemistry = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 3; i < chemistry.length; i += 4) chemistry[i] = 255;
  return { textures: { chemistry }, fluid: { size: 4, scaleX: 10, scaleY: 5 } };
}

test('the brightest dye cell excludes water depth, preserves ties and never changes a packet', () => {
  const world = water();
  const { chemistry } = world.textures;
  assert.equal(strongestDye(world), null);
  const field = dyeField(world);
  chemistry.set([3, 12, 7, 0], 12);
  chemistry.set([12, 5, 9, 0], 28);
  const frozen = chemistry.slice();
  assert.deepEqual(strongestDye(world), { x: 35, y: 2.5 });
  assert.deepEqual(sampleDye(field, { x: 30, y: 4.99 }), [3, 12, 7]);
  assert.deepEqual(sampleDye(field, { x: 40, y: 5 }), [12, 5, 9]);
  assert.deepEqual(chemistry, frozen);
  chemistry.fill(0);
  assert.deepEqual(sampleDye(field, { x: 35, y: 2.5 }), [0, 0, 0]);
});

test('packed light paths follow the eye solver across partial cells and distinguish opaque rocks', () => {
  const world = water();
  const { chemistry } = world.textures;
  chemistry.set([0, 0, 51, 255], 0);
  chemistry.set([12, 102, 7, 255], 4);
  chemistry.set([204, 30, 19, 255], 8);
  const field = dyeField(world);
  const a = { x: 5, y: 1 },
    b = { x: 22, y: 1 };
  const light = measureLight(field, [], a, b);
  assert.equal(light.distance, 17);
  assert.equal(light.blocked, false);
  assert.ok(Math.abs(light.transmission - Math.exp(-0.135 * (5 * 0.2 + 10 * 0.4 + 2 * 0.8))) < 1e-12);
  const rock = { x: 7, y: 2, radius: 1 };
  assert.deepEqual(measureLight(field, [rock], a, b), { ...light, blocked: true });
  assert.equal(measureLight(field, [{ ...rock, y: 2.01 }], a, b).blocked, false);
  const actual = { ...world.fluid, IX: (x, y) => x + y * 4 };
  for (const [i, c] of [...'RGB'].entries()) actual['density' + c] = chemistry.filter((_, j) => j % 4 === i);
  const end = { x: 33, y: 13 };
  assert.equal(measureLight(field, [], end, a).transmission, rayTransmittance(actual, end, a));
  assert.equal(measureLight(field, [], b, b).transmission, 1);
});

test('fixed hue-preserving enhancement resolves faint pigment and keeps peak intensity monotone', () => {
  assert.equal(gains[0], 0);
  assert.ok(gains[1] > 10);
  assert.ok(Math.abs(gains[255] - 0.92) < 1e-12);
  for (let i = 1; i <= 255; i++) assert.ok(i * gains[i] > (i - 1) * gains[i - 1]);
});

test('water readout distinguishes harmless hue, mixed pathways and recovery from stored load', () => {
  assert.equal(waterEffects([64, 64, 64]), 'No chemical activity');
  assert.equal(waterEffects([0, 120, 0]), 'Green · signal only');
  assert.equal(waterEffects([0, 1, 1]), 'Detectable by tuned receptors');
  assert.equal(waterEffects([0, 100, 100]), 'Cyan · weakens fangs');
  assert.equal(waterEffects([0, 60, 120]), 'Cyan · weakens fangs\nBlue · speeds recovery');
  assert.equal(waterEffects([120, 60, 0]), 'Amber · slows mouths\nRed · dims photosynthesis');
});
