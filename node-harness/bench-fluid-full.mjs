#!/usr/bin/env node
// node node-harness/bench-fluid-full.mjs [size=384] [ticks=40] [warmup=10] [runs=3]
// Same full-resolution cells, forcing and solver iterations. Time step() only.
// Alternate the two implementations to reduce ordering and temperature bias.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import config from '../sim-server/public/full-sim/js/config.js';
import { FluidField } from '../sim-server/public/full-sim/js/classes/FluidField.js';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';

// Use the original general span kernels on a domain containing every interior
// cell. Keep a distinct domain object to bypass the specialized dense kernels.
export class SpanReference extends FluidField {
  _compileDomain(bounds) {
    if (bounds === this.fullDomain) bounds = this.referenceDomain ??= this._normalizeDomain(null);
    return super._compileDomain(bounds);
  }

  seedMomentumTilesFromVelocityField() {
    // Exercise the original cell-by-cell scanner on the same velocity planes.
    const forced = this.config.FLUID_FORCE_FULL_DOMAIN;
    this.config.FLUID_FORCE_FULL_DOMAIN = false;
    try { super.seedMomentumTilesFromVelocityField(); }
    finally { this.config.FLUID_FORCE_FULL_DOMAIN = forced; }
  }
}

export const channels = ['Vx', 'Vy', 'densityR', 'densityG', 'densityB', 'Vx0', 'Vy0',
  'densityR0', 'densityG0', 'densityB0', '_linSolveEffectiveA', '_linSolveEffectiveCRecip'];

export function createField(Type, n, overrides = {}) {
  const settings = { ...config, FLUID_FORCE_FULL_DOMAIN: true, FLUID_REFERENCE_SIZE: 96,
    FLUID_ACTIVE_TILE_SIZE_CELLS: 8, MAX_FLUID_VELOCITY_COMPONENT: 1.5, ...overrides };
  const field = new Type(n, settings.FLUID_DIFFUSION, settings.FLUID_VISCOSITY, 1 / 60, 600 / 96, 440 / 96, settings);
  const rng = mulberry32(1321);
  field.setViscosityField(Float32Array.from({ length: n * n }, () => 0.2 + 9.8 * rng()));
  return field;
}

export function inject(field, tick) {
  const rng = mulberry32(777 + tick), n = field.size;
  const count = Math.ceil((n / 96) ** 2 * 32);
  for (let k = 0; k < count; k++) {
    const x = Math.floor(rng() * n), y = Math.floor(rng() * n);
    field.addVelocity(x, y, rng() * 0.6 - 0.3, rng() * 0.6 - 0.3);
    if (k % 3 === 0) field.addDensity(x, y, 135, 210, 32, 180);
  }
}

export function compareFields(ref, fast) {
  for (const name of channels) {
    const buf = field => Buffer.from(field[name].buffer, field[name].byteOffset, field[name].byteLength);
    assert.ok(buf(ref).equals(buf(fast)), name + ' diverged from the scalar solver');
  }
  assert.deepEqual(fast.getActiveTileTelemetry(), ref.getActiveTileTelemetry());
  assert.deepEqual(fast.momentumTiles, ref.momentumTiles);
  assert.deepEqual(fast.carrierTiles, ref.carrierTiles);
}

function benchmark() {
  const [n = 384, steps = 40, warm = 10, runs = 3] = process.argv.slice(2).map(Number);
  const classes = [SpanReference, FluidField];
  const samples = new Map(classes.map(Type => [Type, []]));
  for (let run = 0; run < runs; run++) {
    const pair = [];
    for (const Type of classes) {
      const field = createField(Type, n);
      pair.push(field);
      for (let t = 0; t < warm + steps; t++) {
        inject(field, t);
        const start = performance.now();
        field.step(t);
        if (t >= warm) samples.get(Type).push(performance.now() - start);
      }
    }
    compareFields(...pair);
    classes.reverse();
  }
  console.log(`${process.version}, ${n}² cells, ${runs} runs of ${steps} steps after ${warm} warm-up. All channels byte-identical.`);
  console.table([...samples].map(([Type, times]) => {
    times.sort((a, b) => a - b);
    const q = p => times[Math.ceil(p * times.length) - 1].toFixed(3);
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    return { kernel: Type.name, 'mean ms': mean.toFixed(3), p50: q(0.5), p95: q(0.95), p99: q(0.99) };
  }));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) benchmark();
