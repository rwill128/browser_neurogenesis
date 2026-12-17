import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createFlow, FlowInputs } from '../../sim-server/public/observatory/flow.mjs';

const settings = (scale) => ({
  ...config,
  WORLD_WIDTH: 600 * scale,
  WORLD_HEIGHT: 440 * scale,
  FLUID_GRID_SIZE_CONTROL: 96 * scale,
  FLUID_REFERENCE_SIZE: 96,
  FLUID_FORCE_FULL_DOMAIN: true,
  FLUID_ACTIVE_TILE_SIZE_CELLS: 8,
  MAX_FLUID_VELOCITY_COMPONENT: 1.5,
});

test('a full-resolution 16× wider ocean keeps the original cell spacing and address range', async () => {
  const field = await createFlow(settings(16), { gpu: false });
  assert.equal(field.size, 1536);
  assert.equal(field.referenceSize, 96);
  assert.equal(field.scaleX, 600 / 96);
  assert.equal(field.scaleY, 440 / 96);
  const last = 1536 ** 2 - 1;
  assert.equal(field.IX(1535, 1535), last);
  field.addVelocity(1535, 1535, 0.25, -0.5);
  assert.equal(field.Vx[last], 0.25);
  assert.equal(field.Vy[last], -0.5);
  assert.equal(field.Vx[0], 0);
  for (const plane of [field.densityR, field.densityG, field.densityB, field.Vx, field.Vy]) {
    assert.equal(plane.length, 1536 ** 2);
  }
});

test('advection uses physical spacing and preserves the legacy unscaled convention when unset', async () => {
  for (const [size, reference, travel] of [[96, 96, 0.8], [192, 96, 0.8], [192, undefined, 1.6]]) {
    const spec = { ...settings(size / 96), FLUID_REFERENCE_SIZE: reference };
    const field = await createFlow(spec, { gpu: false });
    const c = size / 2;
    const index = field.IX(c, c);
    field.Vx.fill(0.5);
    field.densityR0[index] = 100;
    field.advectDensityRGB();
    field.advect(0, field.densityG, field.densityR0, field.Vx, field.Vy, field.dt);
    for (const dye of [field.densityR, field.densityG]) {
      assert.equal(dye[index] + dye[index + 1] + dye[index + 2], 100);
      assert.ok(Math.abs((dye[index + 1] + 2 * dye[index + 2]) / 100 - travel) < 1e-6);
    }
  }
});

test('an identical local velocity and dye impulse evolves independently of ocean extent', async () => {
  async function patch(scale, variableViscosity) {
    const field = await createFlow(settings(scale), { gpu: false });
    const c = field.size / 2;
    if (variableViscosity) {
      const viscosity = new Float32Array(field.size ** 2).fill(1.32);
      viscosity[field.IX(c, c)] = 0.72;
      field.setViscosityField(viscosity);
    }
    field.addVelocity(c, c, 0.23, -0.06);
    field.addDensity(c, c, 180, 80, 60, 50 / config.DYE_PULL_RATE);
    for (let i = 0; i < 3; i++) field.step(i);
    assert.ok(field.densityR[field.IX(c, c)] > 1);
    const sample = [];
    for (const plane of [field.Vx, field.Vy, field.densityR, field.densityG, field.densityB]) {
      for (let y = -7; y <= 7; y++) {
        const start = field.IX(c - 7, c + y);
        sample.push(...plane.subarray(start, start + 15));
      }
    }
    return sample;
  }
  for (const variable of [false, true]) {
    const small = await patch(1, variable);
    const large = await patch(3, variable);
    const maxError = Math.max(...small.map((v, i) => Math.abs(v - large[i])));
    assert.ok(maxError < 1e-5, 'local transport drifted by ' + maxError);
  }
});

test('sparse input growth retains existing splats, including the first and last grid addresses', () => {
  const count = 1536 ** 2;
  const inputs = new FlowInputs(count);
  assert.ok(inputs.data.length < count, 'avoid preallocating eight floats per ocean cell');
  inputs.push(count - 1, 1, 2);
  for (let i = 0; i < 5000; i++) inputs.push(i, 0.5, -0.25);
  inputs.push(count - 1, 2, 1);
  assert.equal(inputs.count, 5001);
  assert.deepEqual([...inputs.data.subarray(0, 3)], [count - 1, 3, 3]);
  assert.deepEqual([...inputs.data.subarray(40000, 40003)], [4999, 0.5, -0.25]);
  inputs.reset();
  inputs.push(0, 3, 4);
  inputs.push(count - 1, 5, 6);
  assert.equal(inputs.count, 2);
  assert.deepEqual([...inputs.data.subarray(0, 3)], [0, 3, 4]);
  assert.deepEqual([...inputs.data.subarray(8, 11)], [count - 1, 5, 6]);
});
