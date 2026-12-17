#!/usr/bin/env node
// Run with Node, Chrome and the sim-server playwright-core dev dependency.
// The benchmark imports the live application modules via Playwright's local
// request handler. It requires no HTTP server or traffic to external sites.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) console.warn(message.text());
  });
  const root = new URL('../sim-server/public/', import.meta.url);
  await page.route('http://localhost/**', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') {
      return route.fulfill({ contentType: 'text/html', body: '<title>Fluid benchmark</title>' });
    }
    if (!pathname.endsWith('.js') && !pathname.endsWith('.mjs')) return route.abort();
    const body = await readFile(new URL(pathname.slice(1), root));
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  await page.goto('http://localhost/');
  const { hardware, rows } = await page.evaluate(async () => {
    const { createFlow } = await import('/observatory/flow.mjs');
    const { default: config } = await import('/full-sim/js/config.js');
    const adapter = await navigator.gpu?.requestAdapter();
    const available = adapter && !adapter.info?.isFallbackAdapter;
    const hardware = available ? [adapter.info?.vendor, adapter.info?.architecture].join(' ') : 'CPU only';
    const rows = [];
    Object.assign(config, {
      FLUID_GRID_SIZE_CONTROL: 96, WORLD_WIDTH: 1440, WORLD_HEIGHT: 920,
      FLUID_FORCE_FULL_DOMAIN: true, FLUID_ACTIVE_TILE_SIZE_CELLS: 8,
      FLUID_SOLVER_ITERATIONS_PRESSURE: 4,
    });

    // Step in pairs to permit pipelining, but never exceed the readback ring.
    // Every measured tick executes a separate solve and returns all five planes.
    for (const gpu of available ? [false, true] : [false]) {
      const field = await createFlow(config, { gpu });
      const expected = gpu ? 'WebGPU' : 'CPU';
      if (field.backend !== expected) throw new Error('WebGPU initialization failed');
      const step = tick => {
        for (let k = 0; k < 700; k++) {
          const x = (k * 73) % field.size;
          const y = (k % 13) * 7;
          field.addVelocity(x, y, 0.02, -0.02);
          if (k % 5 === 0) field.addDensity(x, y, 153, 52, 210, 8);
        }
        field.step(tick);
      };

      const ticks = 360;
      let mainMs = 0;
      let start = 0;
      for (let i = -60; i < ticks; i += 2) {
        if (i === 0) start = performance.now();
        const pairStart = performance.now();
        step(i + 60);
        step(i + 61);
        if (i >= 0) mainMs += performance.now() - pairStart;
        await field.settled();
      }
      const elapsed = performance.now() - start;
      if (field.backend !== expected) throw new Error('Backend changed during benchmark');
      const channels = [field.Vx, field.Vy, field.densityR, field.densityG, field.densityB];
      if (channels.some(values => !values.every(Number.isFinite) || !values.some(v => v !== 0))) {
        throw new Error(expected + ' produced invalid or empty sensor values');
      }
      rows.push({
        solver: expected,
        'main thread ms/step': +(mainMs / ticks).toFixed(3),
        'wall ms/step': +(elapsed / ticks).toFixed(3),
        'completed steps/s': Math.round(1000 * ticks / elapsed),
      });

      // Check that a burst is bounded and a pre-reset read cannot repopulate
      // a cleared world. This is deliberately outside the timed interval.
      for (let i = 0; i < 8; i++) step(i);
      if (field.solver?.pending.size > 2) throw new Error('Readback ring overflow');
      field.clear();
      await field.settled();
      if (channels.some(values => values.some(v => v !== 0))) throw new Error('Stale field after reset');
      field.dispose();
    }
    return { hardware, rows };
  });
  console.log(`Chrome ${browser.version()} / ${hardware} / 96×96 full grid / 700 pushes + 140 dye deposits per tick`);
  console.log('360 measured steps after 60 warm-up steps. Wall time includes solve and CPU-visible readback, in batches of two.');
  console.table(rows);
} finally {
  await browser.close();
}
