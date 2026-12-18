import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { PERIODIC_RULES } from '../../sim-server/public/full-sim/js/engine/topology.mjs';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';
import { nativeFlowProvider } from '../../scripts/native-flow.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';

const planes = ['Vx', 'Vy', 'densityR', 'densityG', 'densityB'];
const native = process.env.BASIN_TEST_NATIVE_GPU === '1';
const noMixing = { FLUID_DIFFUSION: 0, FLUID_VISCOSITY: 0, FLUID_REFERENCE_SIZE: 60 };

async function field(t, gpu, overrides = {}) {
  const f = await createFlow({
    ...config, EVOLUTION_RULES: PERIODIC_RULES, IS_WORLD_WRAPPING: true,
    WORLD_WIDTH: 600, WORLD_HEIGHT: 440, FLUID_GRID_SIZE_CONTROL: 23, FLUID_REFERENCE_SIZE: 96,
    FLUID_FORCE_FULL_DOMAIN: true, FLUID_ACTIVE_TILE_SIZE_CELLS: 5, FLUID_ACTIVE_TILE_HALO_TILES: 1,
    DYE_PULL_RATE: 1, MAX_FLUID_VELOCITY_COMPONENT: 1.5, FLUID_FADE_RATE: 0, ...overrides,
  }, { gpu });
  t.after(() => f.dispose());
  assert.equal(f.backend, gpu ? 'WebGPU' : 'CPU');
  return f;
}

async function advance(f, tick) {
  f.step(tick);
  await f.settled();
}

function sum(a) {
  return a.reduce((total, x) => total + x, 0);
}

function current(f, x, y) {
  f.Vx.fill(x);
  f.Vy.fill(y);
  f.restoreInputs(new Float32Array());
}

function inject(f, x, y, tick) {
  f.addVelocity(x - 1, y, 0.42, -0.23);
  f.addVelocity(x + f.size - 1, y - f.size, -0.022 * tick, 0.07);
  f.addVelocity(x + 1, y - 1, -0.52, 0.67);
  f.addDensity(x - 1, y - 1, 201, 10, 9, 28);
  f.addDensity(x + f.size - 1, y + f.size - 1, 1, 61, 200, 7);
  f.addDensity(x, y, 0, 255, 39, 24);
}

function assertShift(a, b, dx, dy, keys = planes) {
  for (const key of keys) {
    const p = a[key], q = b[key], n = a.size;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = x + y * n, j = (x + dx) % n + ((y + dy) % n) * n;
      if (!Object.is(p[k], q[j])) assert.fail(`${key} at (${x}, ${y}): ${p[k]} vs shifted ${q[j]}`);
    }
  }
}

for (const hardware of [false, true]) {
  const label = hardware ? 'native WebGPU' : 'CPU';
  const options = { skip: hardware && !native && 'Set BASIN_TEST_NATIVE_GPU=1 on a hardware adapter.' };
  const provider = () => hardware ? nativeFlowProvider() : false;

  test(label + ' transports all cells across both seams and returns after one circuit', options, async t => {
    const f = await field(t, await provider(), noMixing);
    const n = f.size;
    current(f, 1, -1);
    assert.equal(f.IX(-0.2, 2 * n), n - 1);
    assert.equal(f.IX(4 * n, -3 * n - 1), n * (n - 1));
    f.addDensity(-1, 2 * n, 192, 48, 16, 50);
    for (let step = 1; step <= n; step++) {
      await advance(f, step);
      const k = (step - 1) + (n - step) * n;
      assert.equal(f.densityR[k], 192);
      assert.equal(f.densityG[k], 48);
      assert.equal(f.densityB[k], 16);
      assert.equal(sum(f.densityR), 192);
      assert.ok(f.Vx.every(x => x === 1) && f.Vy.every(y => y === -1));
    }
    f.clear();
    current(f, 0.25, 0.5);
    f.addDensity(n - 1, n - 1, 128, 0, 0, 50);
    await advance(f, 1);
    assert.deepEqual([f.densityR.at(-1), f.densityR[n * (n - 1)], f.densityR[n - 1], f.densityR[0]],
      [48, 16, 48, 16]);
    assert.equal(sum(f.densityR), 128);
  });

  test(label + ' matches an interior translation under pressure, varying viscosity, dye and fade', options, async t => {
    const gpu = await provider();
    const a = await field(t, gpu, { FLUID_FADE_RATE: 0.005 });
    const b = await field(t, gpu, { FLUID_FADE_RATE: 0.005 });
    for (const [f, dx, dy] of [[a, 0, 0], [b, 11, 7]]) {
      const viscosity = new Float32Array(f.Vx.length);
      for (let i = 0; i < viscosity.length; i++) {
        viscosity[f.IX(i % f.size + dx, Math.floor(i / f.size) + dy)] = 0.45 + (i % 13) / 2;
      }
      f.setViscosityField(viscosity);
    }
    for (let tick = 0; tick < 12; tick++) {
      inject(a, 0, 0, tick);
      inject(b, 11, 7, tick);
      await advance(a, tick);
      await advance(b, tick);
      assertShift(a, b, 11, 7);
    }
    assert.ok(a.densityB[0] > 0 && a.Vx.some(x => x > 0.02));
  });

  test(label + ' conserves dye with diffusion and uniform drift when fade is off', options, async t => {
    const f = await field(t, await provider());
    current(f, 0.3125, -0.1875);
    f.addDensity(0, 0, 148, 213, 21, 50);
    for (let i = 0; i < 40; i++) await advance(f, i);
    for (const [key, initial] of [['densityR', 148], ['densityG', 213], ['densityB', 21]]) {
      assert.ok(f[key].every(x => x >= 0 && x <= initial));
      assert.ok(Math.abs(sum(f[key]) / initial - 1) < 1e-5, key + ' sum ' + sum(f[key]));
    }
  });
}

test('only periodic rules give all cells area and wrap the active-tile halo', async t => {
  const old = await field(t, false, { EVOLUTION_RULES: PERIODIC_RULES - 1, IS_WORLD_WRAPPING: false });
  assert.equal(old.periodic, false);
  assert.equal(old.fullDomain.xMin, 1);
  assert.equal(old.IX(-1, 0), 0);
  const f = await field(t, false);
  assert.equal(f.fullDomain.xMin, 0);
  assert.equal(f.fullDomain.yMax, f.size - 1);
  f.addDensity(-1, f.size, 100, 12, 15, 50);
  f.Vx[f.size - 1] = 1;
  f.seedMomentumTilesFromVelocityField();
  for (const tracker of [f.carrierTiles, f.momentumTiles]) {
    assert.equal(tracker.count, 9);
    for (const x of [3, 4, 0]) for (const y of [4, 0, 1])
      assert.ok(tracker.index[x + y * 5] >= 0);
  }
});

test('worker and serial periodic solvers agree, including wrapped impulses, tile marks and odd iteration counts', async t => {
  const opts = { FLUID_SOLVER_ITERATIONS_PRESSURE: 4, FLUID_SOLVER_ITERATIONS_VELOCITY: 3,
    FLUID_SOLVER_ITERATIONS_DENSITY: 3 };
  const a = await field(t, false, opts), b = await field(t, false, opts);
  for (const f of [a, b]) f.setViscosityField(new Float32Array(f.Vx.length).fill(1));
  const lane = await enableParallelWater({ fluid: b });
  try {
    for (let tick = 1; tick <= 12; tick++) {
      for (const f of [a, b]) {
        inject(f, tick, -tick, tick);
        f.viscosityField[tick] = tick < 6 ? 3 : 0.32;
      }
      lane.launch(b.dt);
      assert.ok(lane.pending);
      a.step(tick);
      b.step(tick);
      for (const name of [...planes, ...planes.map(key => key + '0'), 'carrierTiles', 'momentumTiles'])
        assert.deepEqual(a[name], b[name]);
    }
  } finally {
    await lane.close();
  }
});
