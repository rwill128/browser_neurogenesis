import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createFlow, FlowInputs } from '../../sim-server/public/observatory/flow.mjs';

test('overlapping deposits share a GPU writer and preserve dye pull order', () => {
  const inputs = new FlowInputs(16);
  inputs.push(5, 1, 2);
  inputs.dye(5, 200, 0, 0, 0.25);
  inputs.dye(5, 0, 150, 0, 0.5);
  inputs.push(5, -0.25, 1);
  inputs.push(1, 0, 1);
  assert.equal(inputs.count, 2);
  assert.deepEqual([...inputs.data.slice(0, 8)], [5, 0.75, 3, 0.375, 25, 75, 0, 0]);
  inputs.reset();
  inputs.push(1, 2, 0);
  inputs.dye(5, 0, 0, 255, 1);
  assert.equal(inputs.count, 2);
  assert.deepEqual([...inputs.data.slice(0, 8)], [1, 2, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual([...inputs.data.slice(8, 16)], [5, 0, 0, 0, 0, 0, 255, 0]);
});

test('dense and sparse GPU batches clear old slots and affine terms across growth and reuse', () => {
  const inputs = new FlowInputs(16384);
  // Grow beyond the first 2,048 records, then alternate the dense and
  // sparse reset paths. Reuse the same cells in a different insertion order.
  for (const count of [4097, 3, 255, 256, 0, 4097]) {
    for (let i = 0; i < count; i++) {
      const cell = ((count - i) * 71) % inputs.slots.length;
      inputs.push(cell, 0.25, -0.375);
      inputs.dye(cell, 64, 128, 192, 0.5);
      assert.equal(inputs.offset(cell), i * 8);
      assert.deepEqual([...inputs.data.subarray(i * 8, i * 8 + 8)], [cell, 0.25, -0.375, 0.5, 32, 64, 96, 0]);
    }
    assert.equal(inputs.count, count);
    inputs.reset();
    assert.equal(inputs.count, 0);
    assert.ok(inputs.slots.every(v => v === 0));
  }
});

test('the CPU fallback exposes the same world coordinates and organism sensors', async () => {
  const field = await createFlow({
    ...config, FLUID_GRID_SIZE_CONTROL: 32, WORLD_WIDTH: 800, WORLD_HEIGHT: 320,
  }, { gpu: false });
  assert.equal(field.backend, 'CPU');
  assert.equal(field.scaleX, 25);
  assert.equal(field.scaleY, 10);
  assert.equal(field.IX(-1, 33), 31 * 32);
  field.useWrapping = true;
  assert.equal(field.IX(-1, 33), 63);
  field.addDensity(-1, 33, 255, 0, 0, 50);
  assert.ok(field.densityR[63] > 0);
  field.clear();
  assert.equal(field.densityR[63], 0);
  await field.settled();
  field.dispose();
});

test('projection leaves a resolvable current after a local velocity impulse', async () => {
  const field = await createFlow({ ...config, FLUID_GRID_SIZE_CONTROL: 96 }, { gpu: false });
  field.addVelocity(47, 48, 0.17, 0.1);
  field.step(0);
  // Projecting pressure scratch before advection used to reduce this to ~1e-6.
  const i = field.IX(47, 48);
  assert.ok(field.Vx[i] > 0.01 && field.Vx[i] < 0.17);
  assert.ok(field.Vy[i] > 0.005 && field.Vy[i] < 0.1);
  for (const plane of [field.Vx, field.Vy]) assert.ok(plane.every(Number.isFinite));
});

test('a sparse tile can wake after the final active tile has expired', async () => {
  const field = await createFlow({ ...config, FLUID_GRID_SIZE_CONTROL: 16 }, { gpu: false });
  field.activeTileHalo = 0;
  field.activeTileTtlMax = 2;
  field.markCarrierCell(4, 4);
  field.step(0);
  field.step(1);
  assert.equal(field.carrierTiles.count, 0);
  field.markCarrierCell(4, 4);
  assert.equal(field.carrierTiles.count, 1);
});

test('turning off dye skips CPU RGB work while water, nutrients and food scent still move', async t => {
  const { enableParallelWater } = await import('../../scripts/parallel-water.mjs');
  const base = { ...config, EVOLUTION_RULES:221, FLUID_GRID_SIZE_CONTROL:32, FLUID_FORCE_FULL_DOMAIN:true };
  const fields = await Promise.all([true, false, false].map(DYES_ENABLED =>
    createFlow({ ...base, DYES_ENABLED }, { gpu:false })));
  t.after(() => fields.forEach(f => f.dispose()));
  const [on, off, worker] = fields;
  for (const f of fields) {
    f.setViscosityField(new Float32Array(32 * 32).fill(1));
    f.stock = new Float32Array(32 * 32);
    f.trace = new Float32Array(32 * 32);
    f.stock[0] = f.trace[0] = 1;
  }
  const lane = await enableParallelWater({ fluid:worker });
  assert.equal(worker.densityR.buffer instanceof SharedArrayBuffer, false);
  off.advectDensityRGB = () => assert.fail('dye advection ran');
  off.densityB0.fill(15);
  for (let tick = 0; tick < 4; tick++) {
    for (const f of fields) {
      f.addDensity(0, 0, 240, 100, 60, 50);
      f.addVelocity(0, 0, .06, -.05);
      if (f === worker) {
        lane.launch(f.dt);
        assert.ok(lane.pending);
      }
      f.step(tick);
      f.carry(f.stock, f.trace);
    }
    for (const f of [off, worker]) {
      for (const key of ['Vx', 'Vy', 'stock', 'trace']) assert.deepEqual(f[key], on[key], key);
      assert.equal(f.densityR.some(Boolean), false);
      for (const ms of ['diffuseDensityMs', 'advectDensityMs', 'fadeMs']) assert.equal(f.lastStepPerf[ms], 0);
    }
  }
  assert.ok(off.densityB0.every(v => v === 15));
  assert.ok(on.densityR.some(v => v > 0));
  assert.ok(off.Vx.some(v => v > 0) && off.stock[0] < 1 && off.trace[0] < 1);
});

test('velocity-only GPU deposits coalesce, grow and round-trip the existing save layout', async () => {
  const f = await createFlow({ ...config, FLUID_GRID_SIZE_CONTROL:64, DYES_ENABLED:false }, { gpu:false });
  const inputs = new FlowInputs(4096, false);
  f.solver = { inputs, cells:4096, upload() {} };
  f.addDensity(3, 3, 150, 220, 40, 50);
  assert.equal(inputs.count, 0);
  for (let i = 0; i < 3000; i++) {
    inputs.push(i, 1, .25);
    inputs.push(i, -.5, .25);
    assert.equal(inputs.offset(i), 3 * i);
  }
  const values = f.pendingInputs();
  assert.equal(values.length, 8 * inputs.count);
  assert.deepEqual([...values.slice(-8)], [2999, .5, .5, 1, 0, 0, 0, 0]);
  inputs.reset();
  f.restoreInputs(values);
  assert.deepEqual(f.pendingInputs(), values);
  inputs.reset();
  inputs.push(14, 1, 1);
  inputs.push(17, 1, 1);
  inputs.reset();
  assert.ok(inputs.slots.every(v => v === 0));
  values[4] = 1;
  assert.throws(() => f.restoreInputs(values), /Unexpected dye/);
});
