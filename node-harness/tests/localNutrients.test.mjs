import test from 'node:test';
import assert from 'node:assert/strict';
import { drawNutrients, nutrientFootprint } from '../../sim-server/public/observatory/nutrients.mjs';
import { dimensions, headlessScales } from '../../sim-server/public/observatory/dimensions.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function water(scale) {
  const { width, height, fieldSize: size } = dimensions(scale);
  return { size, scaleX: width / size, scaleY: height / size, IX: (x, y) => y * size + x };
}

test('the same local competition radius applies on every playable map', () => {
  for (const scale of headlessScales) {
    const fluid = water(scale);
    const { offsets } = nutrientFootprint(fluid, 13);
    assert.equal(offsets.length, 97);
    for (const { x, y, weight } of offsets) {
      const r = Math.hypot(x * fluid.scaleX, y * fluid.scaleY);
      assert.ok(r < 30);
      assert.ok(Math.abs(weight - (1 - (r / 30) ** 2)) < 1e-12);
    }
    assert.equal(offsets.find((q) => q.x === 0 && q.y === 0).weight, 1);
  }
});

test('nearby organisms draw from overlapping patches, with no debit across a wall or in distant water', () => {
  const fluid = water(4),
    field = new Float32Array(fluid.size ** 2).fill(1);
  const kernel = nutrientFootprint(fluid, 13);
  const position = (x, y) => ({ x: (x + 0.5) * fluid.scaleX, y: (y + 0.5) * fluid.scaleY });
  const at = (x, y) => field[fluid.IX(x, y)];
  drawNutrients(field, fluid, kernel, position(0, 0), 10);
  assert.equal(at(0, 0), Math.fround(0.985));
  assert.equal(at(fluid.size - 1, 0), 1);
  assert.equal(at(0, fluid.size - 1), 1);
  assert.equal(at(5, 0), 1);
  assert.equal(at(0, 7), 1);
  const shared = at(0, 3);
  assert.ok(shared < 1 && shared > at(0, 0));
  drawNutrients(field, fluid, kernel, position(0, 6), 10);
  assert.ok(at(0, 3) < shared);
  assert.equal(at(0, 9), shared);
  assert.equal(at(0, 20), 1);
  field[0] = 0.1;
  drawNutrients(field, fluid, kernel, position(0, 0), 24);
  assert.equal(at(0, 0), Math.fround(0.1));
});

test('legacy depletion reproduces the original raster order, boundaries and floor', () => {
  const fluid = water(1);
  const kernels = [1, 6, 12].map((r) => nutrientFootprint(fluid, r));
  const expected = Float32Array.from({ length: fluid.size ** 2 }, (_, i) => 0.8 + Math.sin(i) * 0.7);
  const fields = kernels.map(() => expected.slice());
  for (let n = 0; n < 240; n++) {
    const cx = n % fluid.size,
      cy = (67 * n) % fluid.size,
      cells = (n % 24) + 1;
    const pos = { x: (cx + 0.5) * fluid.scaleX, y: (cy + 0.5) * fluid.scaleY };
    for (let y = -4; y <= 4; y++)
      for (let x = -4; x <= 4; x++) {
        const weight = 1 - (x * x + y * y) / 17;
        if (weight <= 0 || cx + x < 0 || cy + y < 0 || cx + x >= fluid.size || cy + y >= fluid.size) continue;
        const i = fluid.IX(cx + x, cy + y);
        expected[i] = Math.max(0.12, expected[i] - 0.0015 * cells * weight);
      }
    for (let i = 0; i < kernels.length; i++) drawNutrients(fields[i], fluid, kernels[i], pos, cells);
  }
  for (const f of fields) assert.deepEqual(f, expected);
});

test('live tissue draws from the basin on the twelfth tick', async (t) => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 13 });
  t.after(() => w.dispose());
  // Isolate maintenance from the separate debit for a successful birth.
  for (const b of w.population) b.ticksSinceBirth = 0;
  const field = w.state.nutrientField,
    before = field.slice();
  for (let i = 0; i < 11; i++) w.step();
  assert.deepEqual(field, before);
  const expected = before.slice(),
    kernel = nutrientFootprint(w.fluid, 13);
  for (const b of w.population)
    drawNutrients(expected, w.fluid, kernel, b.getAveragePosition(), b.massPoints.length);
  w.step();
  assert.deepEqual(field, expected);
  assert.ok(field.some((v, i) => v < before[i]));
  assert.ok(field.every((v, i) => v <= before[i]));
});

test('only the local deficit recovers at the rate pinned by the saved rules', async (t) => {
  for (const [rules, rate] of [[23, 0.02275], [22, 0.026], [23, 0.02275]]) {
    const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules });
    t.after(() => w.dispose());
    for (const b of w.population) b.ticksSinceBirth = 0;
    const field = w.state.nutrientField;
    const full = w.checkpoint.baseNutrients.slice();
    assert.deepEqual(field, full);
    for (let i = 0; i < field.length; i += 2) field[i] *= 0.5;
    const patch = field.slice();
    for (let i = 0; i < 11; i++) w.step();
    assert.deepEqual(field, patch);
    const expected = patch.map((n, i) => n + rate * (full[i] - n));
    const kernel = nutrientFootprint(w.fluid, rules);
    for (const b of w.population)
      drawNutrients(expected, w.fluid, kernel, b.getAveragePosition(), b.massPoints.length);
    w.step();
    assert.deepEqual(field, expected);
    assert.deepEqual(w.checkpoint.baseNutrients, full);
  }
});
