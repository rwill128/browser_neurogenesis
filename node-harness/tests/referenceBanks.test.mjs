import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createEnvironmentFields } from '../../sim-server/public/full-sim/js/engine/environmentFields.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createRegions } from '../../sim-server/public/observatory/regions.mjs';
import { referenceBanks } from '../../sim-server/public/observatory/referenceBanks.mjs';

test('four-neighbour banks include exactly 40,000 units, rank by area, then first raster cell', () => {
  const fluid = { size: 8, scaleX: 125, scaleY: 80 };
  const light = new Float64Array(64);
  const nutrients = new Float64Array(64).fill(1);
  // Four qualifying cells at each top corner, five along the bottom.
  // The three left edge cells touch the bottom bank only at a diagonal.
  for (const i of [0, 1, 8, 9, 6, 7, 14, 15, 24, 32, 40, 49, 50, 51, 52, 53]) light[i] = 0.13614;
  nutrients[0] = 0.58;
  light[0] = 1;
  nutrients[10] = 0.58 - 1e-8;
  light[10] = 1;
  light[11] = 0.13614 - 1e-8;
  const { count, bankAt } = referenceBanks(fluid, light, nutrients);
  assert.equal(count, 3);
  assert.equal(bankAt(125, 480), 1);
  assert.equal(bankAt(0, 0), 2);
  assert.equal(bankAt(249.9, 159.9), 2);
  assert.equal(bankAt(999.9, 80), 3);
  assert.equal(bankAt(250, 80), 0);
  assert.equal(bankAt(375, 80), 0);
  assert.equal(bankAt(0, 400), 0);
  assert.equal(bankAt(-0.01, 0), 0);
  assert.equal(bankAt(1000, 0), 0);
  assert.equal(bankAt(125, 640), 0);
  assert.equal(bankAt(NaN, 0), 0);
});

test('tiny patches cannot exhaust IDs or wrap at the right edge', () => {
  const size = 384;
  const fluid = { size, scaleX: 6.25, scaleY: 440 / 96 };
  const field = new Float32Array(size * size);
  for (let i = 0; i < field.length; i++) field[i] = (i + Math.floor(i / size)) % 2;
  // More than 65,535 singleton patches before the last bank.
  field.fill(1, size * (size - 4));
  const { bankAt, count } = referenceBanks(fluid, field, field);
  assert.equal(count, 1);
  assert.equal(bankAt(8, 1), 0);
  assert.equal(bankAt(8, 1759), 1);
  const light = new Float32Array(16);
  light[3] = light[4] = 1;
  assert.equal(referenceBanks({ size: 4, scaleX: 200, scaleY: 100 }, light, light).count, 0);
});

test('rebuilding from saved baseline planes preserves the lookup after the original fields change', () => {
  const fluid = { size: 128, scaleX: 2, scaleY: 2 };
  const light = new Float32Array(128 * 128).fill(1);
  const nutrients = light.slice();
  const original = referenceBanks(fluid, light, nutrients);
  assert.equal(original.count, 1);
  const saved = structuredClone({ fluid, light, nutrients });
  assert.ok(saved.light.every((x) => x === 1) && saved.nutrients.every((x) => x === 1));
  light.fill(0);
  nutrients.fill(0);
  fluid.scaleY = 0.1;
  assert.equal(original.bankAt(255, 255), 1);
  const restored = referenceBanks(saved.fluid, saved.light, saved.nutrients);
  assert.equal(restored.count, 1);
  assert.equal(restored.bankAt(255, 255), 1);
  saved.light.fill(0, 9999);
  assert.equal(referenceBanks(saved.fluid, saved.light, saved.nutrients).count, 0);
  assert.throws(() => referenceBanks(saved.fluid, light, nutrients.subarray(1)), RangeError);
});

test('Archipelago matches the independent original and revised 4× bank censuses cell by cell', () => {
  const size = 384;
  // SHA-256 of the independent survey labels in row-major, little-endian u16.
  for (const [rules, seed, count, digest] of [
    [77, 1321, 1, '7db475e87450063d2a129b806899ca4bda51abdc21b993d625c6072a27a6dbcd'],
    [78, 1321, 4, '50eb75b16e8384814cd2e3619aac745a272f62b9d1e53c1c40012fe8cada2464'],
    [78, 7319, 5, '31aad58ea5de08716fb25d959a9349591ff7d642bab70f92dc19669b7268b49e'],
  ]) {
    const rng = mulberry32(seed);
    const state = createEnvironmentFields({ size, random: rng });
    const fluid = { size, scaleX: 600 / 96, scaleY: 440 / 96 };
    state.fluidField = fluid;
    createRegions({
      state,
      config: { ...config, EVOLUTION_RULES: rules, WORLD_WIDTH: 2400, WORLD_HEIGHT: 1760 },
      rng,
      archipelago: true,
    });
    const result = referenceBanks(fluid, state.lightField, state.nutrientField);
    assert.equal(result.count, count);
    const grid = Buffer.alloc(size * size * 2);
    for (let i = 0; i < size * size; i++) {
      const x = (i % size + 0.5) * fluid.scaleX;
      const y = (Math.floor(i / size) + 0.5) * fluid.scaleY;
      grid.writeUInt16LE(result.bankAt(x, y), i * 2);
    }
    assert.equal(createHash('sha256').update(grid).digest('hex'), digest);
  }
});
