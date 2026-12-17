#!/usr/bin/env node
// The app's CPU bodies and WebGPU field, measured separately on the same
// hardware. Run with Node and the sim-server playwright-core dependency.
// node scripts/bench-flow-boundary.mjs [--scale 16] [--ticks 36]
// Optional --reference DIR loads prior flow.mjs and flow-kernels.mjs from
// that directory and compares identical inputs in alternating solver order.
import { worldScales } from '../sim-server/public/observatory/dimensions.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
const { values } = parseArgs({ options: {
  reference: { type: 'string' }, scale: { type: 'string', multiple: true }, ticks: { type: 'string', default: '24' },
} });
const scales = values.scale?.map(Number) ?? [8, 16];
const ticks = Number(values.ticks);
if (!Number.isSafeInteger(ticks) || ticks < 2 || scales.some(x => !worldScales.includes(x))) {
  throw new Error('Use --scale 4, 8, 12 or 16 and --ticks N (at least two).');
}
const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', args: ['--js-flags=--max-old-space-size=8192'] });
const root = new URL('../sim-server/public/', import.meta.url);
try {
  for (const scale of scales) {
    const page = await browser.newPage();
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.warn(m.text()); });
    await page.route('http://localhost/**', async route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<title>Flow</title>',
        headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } });
      if (!/\.m?js$/.test(pathname)) return route.abort();
      const reference = values.reference && ['/reference/flow.mjs','/reference/flow-kernels.mjs'].includes(pathname);
      const body = await readFile(reference ? join(values.reference, pathname.slice(11)) : new URL(pathname.slice(1), root));
      return route.fulfill({ contentType: 'text/javascript', body });
    });
    await page.goto('http://localhost/');
    const result = await page.evaluate(async ({ scale, ticks, reference }) => {
      const { createBasin } = await import('/observatory/world.mjs');
      const world = await createBasin({ seed: 1321, scale, gpu: true });
      const f = world.fluid, solver = f.solver;
      if (!solver) throw new Error('Hardware WebGPU is required.');
      const { vendor, architecture } = solver.device.adapterInfo;
      const percentiles = v => {
        const sorted = v.slice().sort((a,b) => a-b);
        const q = p => +sorted[Math.ceil(p * v.length) - 1].toFixed(3);
        return { median: q(0.5), p95: q(0.95) };
      };
      // Measure the actual main-thread tail after full physics, then extract
      // a packet of real body impulses and dye for isolated repeated solves.
      const physical = [], tail = [];
      // Copy the exact call sequence into a flat tape for repeatable CPU-side
      // sampling. Use float64 until the genuine splat merger rounds its inputs.
      const tape = new Float64Array((world.population.length * 40 + world.rocks.length) * 7);
      let length = 0;
      for (let i = 0; i < 5; i++) {
        if (i === 4) {
          const before = solver.serial;
          for (const name of ['addDensity', 'addVelocity']) {
            const prior = f[name];
            f[name] = function(...args) {
              if (solver.serial !== before) {
                tape[length++] = args.length;
                tape.set(args, length);
                length += args.length;
              }
              return prior.apply(this, args);
            };
          }
        }
        const start = performance.now();
        world.step();
        const end = performance.now();
        await f.settled();
        if (i > 0 && i < 4) {
          physical.push(end - start);
          tail.push(performance.now() - end);
        }
      }
      delete f.addDensity;
      delete f.addVelocity;
      const packet = f.pendingInputs();

      function probe(field) {
        const gpu = field.solver;
        const samples = { collect: [], dispatch: [], waits: [], copies: [], total: [], fence: [] };
        let mapped, copied;
        // Instrument mapping and JS publication of all five f32 planes.
        for (const buffer of gpu.free) {
          const get = buffer.getMappedRange.bind(buffer), unmap = buffer.unmap.bind(buffer);
          buffer.getMappedRange = (...args) => { mapped = performance.now(); return get(...args); };
          buffer.unmap = () => { unmap(); copied = performance.now(); };
        }
        gpu.inputs.reset();
        async function replay(i, fenceOnly) {
          const start = performance.now();
          for (let j = 0; j < length;) {
            const n = tape[j++];
            if (n === 4) field.addVelocity(tape[j], tape[j+1], tape[j+2], tape[j+3]);
            else field.addDensity(tape[j], tape[j+1], tape[j+2], tape[j+3], tape[j+4], tape[j+5]);
            j += n;
          }
          if (i === -6) {
            const merged = field.pendingInputs();
            if (merged.length !== packet.length || merged.some((v,k) => !Object.is(v, packet[k]))) {
              throw new Error('Replay changed the merged input batch.');
            }
          }
          const t = performance.now();
          field.step(i);
          const submitted = performance.now();
          await field.settled();
          const end = performance.now();
          if (field.solver !== gpu || (!fenceOnly && gpu.published !== gpu.serial)) throw new Error('Incomplete solve.');
          if (i < 0) return;
          if (fenceOnly) { samples.fence.push(end - t); return; }
          samples.collect.push(t - start);
          samples.total.push(end - t);
          samples.copies.push(copied - mapped);
          samples.waits.push(mapped - submitted);
          samples.dispatch.push(submitted - t);
        }
        return { field, replay, samples };
      }
      // Use two fresh fields so instrumentation, live body caches and JIT
      // warmup on the capture world don't favor one side of the comparison.
      world.dispose();
      const probes = [];
      const modules = ['/observatory/flow.mjs'];
      if (reference) modules.push('/reference/flow.mjs');
      for (const module of modules) {
        const { createFlow } = await import(module);
        const field = await createFlow(f.config);
        if (!field.solver) throw new Error('Cannot initialize measurement device.');
        field.setViscosityField(f.viscosityField);
        field.solver.planes.forEach((plane,k) => plane.set(solver.planes[k]));
        field.restoreInputs(packet);
        probes.push(probe(field));
      }
      async function alternate(fenceOnly) {
        for (let i = -6; i < ticks; i++) {
          for (let j = 0; j < probes.length; j++) {
            await probes[(j + (i & 1)) % probes.length].replay(i, fenceOnly);
          }
        }
      }
      await alternate(false);
      const hashes = [];
      for (const [i, plane] of probes[0].field.solver.planes.entries()) {
        if (!plane.every(Number.isFinite) || !plane.some(v => v !== 0)) throw new Error('Invalid sensor plane');
        if (reference) {
          const old = probes[1].field.solver.planes[i];
          const mismatch = plane.findIndex((v, k) => !Object.is(v, old[k]));
          if (mismatch !== -1) throw new Error('Reference mismatch in plane ' + i + ', cell ' + mismatch);
        }
        const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', plane));
        hashes.push(Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('').slice(0, 16));
      }
      // Diagnostic control only. Issue the same full GPU work and staging
      // copy, waiting for its fence but never mapping it. No organism steps
      // use the resulting unpublished field.
      for (const p of probes) {
        p.field.solver.read = async function(target) {
          await this.device.queue.onSubmittedWorkDone();
          this.free.push(target);
        };
      }
      await alternate(true);
      if (reference) {
        // A non-aligned grid and impulses at each corner exercise both wall
        // conventions, including a backtrace crossing two edges in one step.
        const fields = [];
        for (const module of modules) {
          const { createFlow } = await import(module);
          const field = await createFlow({ ...f.config, FLUID_GRID_SIZE_CONTROL: 63 });
          if (!field.solver) throw new Error('No GPU for edge parity test.');
          fields.push(field);
        }
        for (const wrap of [false, true]) {
          for (const field of fields) {
            field.clear();
            field.useWrapping = wrap;
          }
          for (const iterations of [1, 3, 6]) {
            for (const field of fields) {
              field.config.FLUID_SOLVER_ITERATIONS_PRESSURE = iterations;
              for (const x of [0, 62]) for (const y of [0, 62]) {
                field.addVelocity(x, y, x ? -1 : 1, y ? -1 : 1);
                field.addDensity(x, y, 100 + x, 200 - y, 30, 88);
              }
              field.step(iterations);
              await field.settled();
            }
            const control = fields[1].solver.planes;
            fields[0].solver.planes.forEach((plane, p) => {
              if (plane.some((v, k) => !Object.is(v, control[p][k]))) throw new Error('Edge parity failed.');
            });
          }
        }
        for (const field of fields) field.dispose();
      }
      const summary = samples => Object.fromEntries(Object.entries(samples).map(([k,v]) => [k,percentiles(v)]));
      const result = {
        vendor, architecture, scale, seed: world.seed, ticks, cells: solver.cells,
        bodies: world.population.length, points: world.population.reduce((n,b) => n + b.massPoints.length, 0),
        activeInputs: packet.length / 8, readbackBytes: solver.cells * 20, hashes,
        milliseconds: summary({ physical, tail, ...probes[0].samples }),
        referenceMilliseconds: reference ? summary(probes[1].samples) : undefined,
      };
      for (const p of probes) p.field.dispose();
      return result;
    }, { scale, ticks, reference: Boolean(values.reference) });
    console.log(JSON.stringify({ chrome: browser.version(), ...result }));
    await page.close();
  }
} finally {
  await browser.close();
}
