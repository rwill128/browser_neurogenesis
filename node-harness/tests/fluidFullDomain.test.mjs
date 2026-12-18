import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { SpanReference, channels, createField, inject, compareFields } from '../bench-fluid-full.mjs';

test('full solver reproduces all twelve pre-optimization buffers after 11 ticks', () => {
  const f = createField(FluidField, 97, {
    FLUID_DIFFUSION: 0.00047, FLUID_VISCOSITY: 0.0005, FLUID_FADE_RATE: 0.005,
    FLUID_SOLVER_ITERATIONS_VELOCITY: 4, FLUID_SOLVER_ITERATIONS_PRESSURE: 3,
    FLUID_SOLVER_ITERATIONS_DENSITY: 2, MIN_VISCOSITY_MULTIPLIER: 0.2, MAX_VISCOSITY_MULTIPLIER: 10,
  });
  for (let t = 0; t < 11; t++) {
    inject(f, t);
    f.step(t);
  }
  // Snapshot the original solver's Float32 bit patterns in little-endian order.
  const hash = createHash('sha256');
  for (const name of channels) {
    const bytes = Buffer.alloc(f[name].byteLength);
    const bits = new Uint32Array(f[name].buffer);
    for (let i = 0; i < bits.length; i++) bytes.writeUInt32LE(bits[i], 4 * i);
    hash.update(bytes);
  }
  assert.equal(hash.digest('hex'), 'a1578da8b55060c50b1158eda070ff9144c4041209a4e7ac98b716e10b2118d6');
});

for (const [label, n, options, wrapping = false, uniform = false] of [
  ['even domain and edited viscosity', 96, {}],
  ['partial edge tiles and edited viscosity', 67, {}],
  ['wrapping and alternate iteration counts', 35, {
    FLUID_SOLVER_ITERATIONS_VELOCITY: 1, FLUID_SOLVER_ITERATIONS_PRESSURE: 5,
    FLUID_SOLVER_ITERATIONS_DENSITY: 3, FLUID_REFERENCE_SIZE: 35,
  }, true],
  ['single-cell tiles and uniform viscosity', 17, { FLUID_ACTIVE_TILE_SIZE_CELLS: 1 }, false, true],
  ['larger tiles than domain', 7, { FLUID_ACTIVE_TILE_SIZE_CELLS: 16 }],
  ['sparse domain with inactive spans', 71, { FLUID_FORCE_FULL_DOMAIN: false }],
]) {
  test('full-resolution scalar parity for ' + label, () => {
    const fields = [SpanReference, FluidField].map(Type => createField(Type, n, options));
    for (const f of fields) {
      f.useWrapping = wrapping;
      if (uniform) f.setViscosityField(null);
      if (options.FLUID_FORCE_FULL_DOMAIN === false) continue;
      const rng = mulberry32(59);
      for (const key of ['Vx', 'Vy', 'densityR', 'densityG', 'densityB']) {
        const velocity = key.startsWith('V');
        for (let i = 0; i < n * n; i++) f[key][i] = velocity ? rng() * 4 - 2 : rng() * 255;
      }
    }
    for (let t = 0; t < 16; t++) {
      for (const f of fields) {
        if (t === 3) f.dt = 1 / 38;
        if (f.viscosityField) {
          f.viscosityField.set([NaN, Infinity, -1, 9000, 0, 0.7], n + 1 + t);
        }
        inject(f, t);
        f.step(t);
      }
      compareFields(...fields);
    }
  });
}

test('momentum first-hit order and expiry match per-cell marking across tile boundaries', () => {
  const fields = [SpanReference, FluidField].map(Type => createField(Type, 35, {
    FLUID_ACTIVE_TILE_TTL_STEPS: 3, FLUID_MOMENTUM_ACTIVITY_SPEED_THRESHOLD: 0.125,
  }));
  for (let t = 0; t < 8; t++) {
    for (const f of fields) {
      f.Vx.fill(0);
      f.Vy.fill(0);
      if (t < 3) {
        for (let y = 1; y < 34; y++) {
          for (let x = 1; x < 34; x++) {
            if ((x + y + t) % 5 === 0) f.Vy[y * 35 + x] = -0.125;
          }
        }
      }
      f.seedMomentumTilesFromVelocityField();
      f._finalizeActiveTileTelemetry();
    }
    compareFields(...fields);
  }
  assert.equal(fields[1].momentumTiles.count, 0);
});

test('staggered sweeps match scalar updates for narrow grids and all row remainders', () => {
  for (let n = 3; n <= 13; n++) {
    for (const wrapping of [false, true]) {
      const fields = [SpanReference, FluidField].map(Type => createField(Type, n, {
        FLUID_SOLVER_ITERATIONS_PRESSURE: 1 + n % 4,
      }));
      for (const f of fields) {
        f.useWrapping = wrapping;
        const rng = mulberry32(1000 + n);
        // The in-place solver reads old scratch, even on the first iteration.
        for (const key of channels) {
          if (key.startsWith('_')) continue;
          for (let i = 0; i < n * n; i++) f[key][i] = i % 11 ? rng() * 3 - 1.5 : -0;
        }
      }
      for (let t = 0; t < 4; t++) {
        for (const f of fields) f.step(t);
        compareFields(...fields);
      }
    }
  }
});
