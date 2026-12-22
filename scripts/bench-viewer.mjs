#!/usr/bin/env node
// Exercise the running app, including camera changes, worker transport,
// rendering and field readback. Compare equivalent source trees in order.
import { browserScales, dimensions, habitats } from '../sim-server/public/observatory/world.mjs';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    habitat: { type: 'string' },
    scale: { type: 'string', default: '8' },
    ticks: { type: 'string', default: '30' },
    warmup: { type: 'string', default: '6' },
    cpu: { type: 'boolean' },
    speed: { type: 'string', default: '1' },
    steady: { type: 'boolean' },
    parallel: { type: 'boolean' },
    resume: { type: 'string' },
    port: { type: 'string' },
  },
});
const scale = Number(values.scale),
  warmup = Number(values.warmup),
  ticks = Number(values.ticks);
const habitat = values.habitat ?? 'basin';
const speed = Number(values.speed);
// Playwright route interception can lose nested worker requests. Use the
// actual loopback launcher to measure the parallel schedule and its control.
if (values.port !== undefined && (!/^\d+$/.test(values.port) || +values.port < 1 || +values.port > 65535 || positionals.length))
  throw new Error('Use --port PORT without a checkout argument for a running local launcher.');
if (values.parallel && !values.port) throw new Error('Supply the launcher port with --parallel --port PORT.');
if (values.parallel && values.cpu) throw new Error('Parallel water requires WebGPU.');
if (![1, 2, 4].includes(speed)) throw new Error('Use --speed 1, 2 or 4.');
if (!Number.isSafeInteger(warmup) || warmup < 1) throw new Error('Use --warmup N with at least one tick.');
if (!Object.hasOwn(habitats, habitat)) throw new Error('Unknown habitat.');
if (!browserScales(habitat).includes(scale) || !Number.isSafeInteger(ticks) || ticks < 3)
  throw new Error('Use --scale ' + browserScales(habitat).join(', ') + ', --ticks N (at least three), [--habitat NAME] [--cpu] [repo roots…]');
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const directory of positionals.length ? positionals : ['.']) {
    const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // The HUD clock refreshes roughly four times per second. Observe actual
    // worker deliveries independently of HUD refreshes and animation frames.
    await page.addInitScript(() => {
      window.deliveries = [];
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', ({ data }) => {
            if (data?.packet?.meta) window.deliveries.push(performance.now());
          });
        }
      };
    });
    const root = resolve(directory, 'sim-server/public');
    if (!values.port) await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost') return route.abort();
      const name = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      const contentType = {
        js: 'text/javascript',
        mjs: 'text/javascript',
        css: 'text/css',
        html: 'text/html',
        svg: 'image/svg+xml',
      }[name.split('.').at(-1)];
      if (!contentType) return route.abort();
      return route.fulfill({ contentType, body: await readFile(resolve(root, '.' + name)) });
    });
    const origin = values.port ? 'http://127.0.0.1:' + values.port : 'http://localhost';
    await page.goto(
      origin + '/observatory/?seed=1321&size=' + scale + '&habitat=' + habitat + (values.cpu ? '&flow=cpu' : '') +
        (values.parallel ? '&compute=parallel' : '&compute=single') + (values.resume ? '&paused=1' : ''),
    );
    const button = page.locator('#speed').getByRole('button', { name: speed + '×', exact: true });
    await page.waitForFunction(() => document.querySelector('#clock').dataset.tick !== undefined, null, {
      timeout: 90000,
    });
    let restored;
    if (values.resume) {
      await page.locator('#archive').click();
      await page.locator('#openWorld:enabled').waitFor();
      const start = performance.now();
      await page.locator('#loadFile').setInputFiles(resolve(values.resume));
      await page.locator('#files').waitFor({ state: 'hidden', timeout: 90000 });
      await page.locator('#play[aria-label="Play"]:enabled').waitFor();
      restored = {
        restoredTick: Number(await page.locator('#clock').getAttribute('data-tick')),
        loadMs: Math.round(performance.now() - start),
      };
    }
    await button.click();
    if (await button.getAttribute('aria-pressed') !== 'true') throw new Error('Speed control did not change.');
    if (restored) await page.locator('#play').click();
    await page.waitForFunction((target) => Number(document.querySelector('#clock').dataset.tick) >= target, (restored?.restoredTick ?? 0) + warmup, {
      timeout: 90000,
    });
    const { width, height } = dimensions(scale, undefined, habitat);
    const launched = await page.locator('#habitat').getAttribute('title');
    if (
      (await page.locator('#habitatName').textContent()) !== habitats[habitat].name ||
      !launched?.startsWith(width + ' × ' + height + ' ·')
    )
      throw new Error('The source tree did not start the requested habitat and scale.');
    const result = await page.evaluate(async ({ ticks, steady }) => {
      const el = (id) => document.getElementById(id);
      const frame = () => new Promise(requestAnimationFrame);
      const tick = () => Number(el('clock').dataset.tick);
      const living = () => Number(el('count').textContent.replace(/\D/g, ''));
      const backend = el('engine').textContent.split(' · ')[0];
      const helpers = Number(el('engine').textContent.match(/\+(\d+) workers?/)?.[1] ?? 0);
      const initial = tick(),
        initialLiving = living(),
        gaps = [],
        start = performance.now();
      window.deliveries.length = 0;
      let last = start;
      while (tick() < initial + ticks) {
        if (performance.now() - start > 180000) throw new Error('Stalled viewer');
        // A real gesture on every animation frame exercises redraw as well as
        // input handling. Alternate direction to keep the same area visible.
        if (!steady) el(gaps.length % 2 ? 'minus' : 'plus').click();
        await frame();
        const now = performance.now();
        gaps.push(now - last);
        last = now;
      }
      const final = tick(),
        finalLiving = living(),
        ms = last - start;
      const updates = window.deliveries.map((time, i, arrivals) => time - (i ? arrivals[i - 1] : start));
      el('play').click();
      while (el('engine').dataset.state === 'pending') await frame();
      const pauseMs = performance.now() - last;
      gaps.sort((a, b) => a - b);
      updates.sort((a, b) => a - b);
      const round = (x) => Math.round(x * 100) / 100;
      const quantile = (q) => round(gaps[Math.ceil(q * gaps.length) - 1]);
      return {
        backend,
        helpers,
        seed: el('seedLabel').textContent,
        initial,
        final,
        initialLiving,
        finalLiving,
        elapsedMs: round(ms),
        ticksPerSecond: round(((final - initial) * 1000) / ms),
        frames: gaps.length,
        framesPerSecond: round((gaps.length * 1000) / ms),
        workerSnapshotsPerSecond: round((updates.length * 1000) / ms),
        p95SnapshotMs: updates.length ? round(updates[Math.ceil(0.95 * updates.length) - 1]) : null,
        p50FrameMs: quantile(0.5),
        p95FrameMs: quantile(0.95),
        maxFrameMs: quantile(1),
        gapsOver100ms: gaps.filter((x) => x > 100).length,
        pauseMs: round(pauseMs),
      };
    }, { ticks, steady: !!values.steady });
    if (errors.length) throw new Error(errors.join('\n'));
    if (!!values.parallel !== !!result.helpers) throw new Error('The viewer did not use the requested workers.');
    console.log(JSON.stringify({ directory: values.port ? origin : directory, habitat, scale, speed, warmup, steady: !!values.steady, chrome: browser.version(), ...restored, ...result }));
    await page.close();
  }
} finally {
  await browser.close();
}
