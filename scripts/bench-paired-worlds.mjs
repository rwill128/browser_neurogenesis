#!/usr/bin/env node
// Compare two complete simulation trees in the same browser. This deliberately
// excludes drawing and transport. Use bench-viewer.mjs to time interaction.
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { worldScales, CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';

const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: 'string', default: '1321' },
    scale: { type: 'string', default: '8' },
    warmup: { type: 'string', default: '80' },
    ticks: { type: 'string', default: '200' },
    rules: { type: 'string', default: String(CURRENT_RULES) },
    cpu: { type: 'boolean' },
    training: { type: 'boolean' },
  },
});
const options = Object.fromEntries(
  ['seed', 'scale', 'warmup', 'ticks', 'rules'].map((key) => [key, Number(values[key])]),
);
if (
  positionals.length < 1 ||
  positionals.length > 2 ||
  !worldScales.includes(options.scale) ||
  !Object.values(options).every(Number.isSafeInteger) ||
  options.warmup < 0 ||
  options.ticks < 1 ||
  options.rules < 1
)
  throw new Error(
    'Use bench-paired-worlds.mjs BASE [CANDIDATE] [--scale 8 --warmup 80 --ticks 200 --seed 1321 --rules 27 --cpu --training]',
  );
options.gpu = !values.cpu;
options.training = !!values.training;
const roots = [positionals[0], positionals[1] ?? '.'].map((dir) => resolve(dir, 'sim-server/public'));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  // Distinct module URLs isolate all the simulation globals. Serve just the
  // two local source trees, with no development server or network access.
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') return route.abort();
    if (url.pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Benchmark</title>',
        headers: {
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'require-corp',
        },
      });
    const match = /^\/(0|1)\/(.+\.m?js)$/.exec(url.pathname);
    if (!match) return route.abort();
    const root = roots[Number(match[1])],
      file = resolve(root, match[2]);
    if (!file.startsWith(root + sep)) return route.abort();
    const body = await readFile(file).catch(() => null);
    if (!body) return route.fulfill({ status: 404 });
    return route.fulfill({ body, contentType: 'text/javascript' });
  });
  await page.goto('http://localhost/');
  const results = await page.evaluate(async ({ seed, scale, rules, gpu, warmup, ticks, training }) => {
    // Hash fixed-size chunks independent of the writer's stream boundaries.
    // This bounds peak memory and keeps all serialization outside timing.
    async function fingerprint(stream) {
      const hash = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
      const parts = [],
        block = new Uint8Array(2 ** 22);
      let used = 0,
        bytes = 0;
      for await (const a of stream) {
        bytes += a.length;
        for (let pos = 0; pos < a.length; ) {
          const n = Math.min(a.length - pos, block.length - used);
          block.set(a.subarray(pos, pos + n), used);
          pos += n;
          used += n;
          if (used === block.length) {
            parts.push(...(await hash(block)));
            used = 0;
          }
        }
      }
      if (used) parts.push(...(await hash(block.subarray(0, used))));
      const digest = await hash(Uint8Array.from(parts));
      return { bytes, fingerprint: Array.from(digest, (v) => v.toString(16).padStart(2, '0')).join('') };
    }
    async function setup(index) {
      const load = (name) => import('/' + index + '/' + name);
      const { createBasin } = await load('observatory/world.mjs');
      const { checkpointFrames } = await load('observatory/checkpoints.mjs');
      const w = await createBasin({ scale, seed, rules, gpu });
      if (gpu && !w.fluid.solver)
        throw new Error('Hardware WebGPU required. Use --cpu for a CPU comparison.');
      let trainingTime = 0,
        calls = 0;
      if (training) {
        const { Brain } = await load('full-sim/js/classes/Brain.js');
        const original = Brain.prototype._trainRecurrentPolicy;
        Brain.prototype._trainRecurrentPolicy = function (nd) {
          const start = performance.now();
          original.call(this, nd);
          trainingTime += performance.now() - start;
          calls++;
        };
      }
      const samples = [];
      return {
        async step(measure) {
          const start = performance.now();
          w.step();
          await w.fluid.settled();
          if (measure) samples.push(performance.now() - start);
          else trainingTime = calls = 0;
          if (gpu && !w.fluid.solver) throw new Error('Lost WebGPU during benchmark.');
        },
        async finish() {
          const sorted = samples.sort((a, b) => a - b);
          const result = {
            backend: w.fluid.backend,
            tick: w.tick,
            living: w.population.length,
            meanMs: sorted.reduce((a, b) => a + b, 0) / ticks,
            medianMs: sorted[Math.floor(ticks / 2)],
            p95Ms: sorted[Math.ceil(0.95 * ticks) - 1],
            updates: training ? calls : undefined,
            trainingUsPerUpdate: calls ? (1000 * trainingTime) / calls : undefined,
            ...(await fingerprint(checkpointFrames(w))),
          };
          w.dispose();
          return result;
        },
      };
    }
    const runs = [await setup(0), await setup(1)];
    // Switch the first runner every two ticks so that the ten-tick
    // training cycle alternates order as well.
    for (let i = 0; i < warmup + ticks; i++) {
      const first = (i >> 1) & 1;
      await runs[first].step(i >= warmup);
      await runs[1 - first].step(i >= warmup);
    }
    return { baseline: await runs[0].finish(), candidate: await runs[1].finish() };
  }, options);
  const { baseline, candidate } = results;
  const same = baseline.bytes === candidate.bytes && baseline.fingerprint === candidate.fingerprint;
  console.log(JSON.stringify({ options, ...results, same }, null, 2));
  if (!same) throw new Error('The final checkpoints differ. Inspect state before interpreting timing.');
} finally {
  await browser.close();
}
