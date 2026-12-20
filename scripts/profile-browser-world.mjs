#!/usr/bin/env node
// Profile one complete saved WebGPU world in headless Chrome, without rendering.
// Example: node scripts/profile-browser-world.mjs artifacts/wiring348/replay/1321-4830.ngz --out artifacts/profiles
// Repeat with --no-profile for timing without V8 sampling. See --help for outputs.
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

const help = `Usage: node scripts/profile-browser-world.mjs WORLD.ngz --out DIR
         [--warmup 100] [--ticks 450] [--interval-us 750] [--no-profile]

Requires a browser-sized WebGPU checkpoint, Chrome with hardware WebGPU and
sim-server's playwright-core. Each run creates a new subdirectory in DIR.
summary.json contains timings, world and hardware details and sample rankings.
ticks.json retains the step and settle durations in ms for each tick in order.
Open chrome.cpuprofile in DevTools for full stacks. --no-profile skips sampling.
Run on a quiet machine. The settle time includes readback and callbacks after
world.step() returns. GPU execution can overlap the synchronous step.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    warmup: { type: 'string', default: '100' },
    ticks: { type: 'string', default: '450' },
    'interval-us': { type: 'string', default: '750' },
    'no-profile': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (values.help) {
  console.log(help);
  process.exit(0);
}
const warmup = Number(values.warmup), ticks = Number(values.ticks), interval = Number(values['interval-us']);
const sample = !values['no-profile'];
if (positionals.length !== 1 || !positionals[0] || !values.out ||
    ![warmup, ticks, interval].every(Number.isSafeInteger) || warmup < 0 || ticks < 1 || interval < 1)
  throw new Error(help);
const save = resolve(positionals[0]);
if (!(await stat(save)).isFile()) throw new Error('Expected a WebGPU checkpoint file.');
await mkdir(values.out, { recursive: true });

// Stream large saves over loopback as in webgpu-world.mjs. Keep a handle to
// this page for the DevTools profiler. Only expose the requested save and JS.
const root = new URL('../sim-server/public/', import.meta.url);
const prefix = '/' + randomUUID() + '/';
const hash = createHash('sha256');
let origin, opened = false;
const server = createServer(async (req, res) => {
  const reject = () => res.writeHead(404).end();
  if (req.method !== 'GET' || 'http://' + req.headers.host !== origin || !req.url.startsWith(prefix)) return reject();
  const path = req.url.slice(prefix.length);
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!path) {
      res.setHeader('Content-Type', 'text/html');
      return res.end('<!doctype html><title>WebGPU profiling</title>');
    }
    if (path === 'resume' && !opened) {
      opened = true;
      res.setHeader('Content-Type', 'application/octet-stream');
      const input = createReadStream(save);
      input.on('data', part => hash.update(part));
      return await pipeline(input, res);
    }
    if (!/^[\w-]+(?:\/[\w-]+)*\.m?js$/.test(path)) return reject();
    res.setHeader('Content-Type', 'text/javascript');
    await pipeline(createReadStream(new URL(path, root)), res);
  } catch (error) {
    res.destroy(error);
  }
});

const round = x => +x.toFixed(3);
function stats(data) {
  const sorted = data.toSorted((a, b) => a - b);
  const n = sorted.length;
  return {
    mean: round(data.reduce((s, x) => s + x, 0) / n),
    median: round((sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2),
    p95: round(sorted[Math.ceil(.95 * n) - 1]),
    p99: round(sorted[Math.ceil(.99 * n) - 1]),
    max: round(sorted.at(-1)),
  };
}

// Percentages refer to non-idle samples, not elapsed time. Inclusive counts
// span the full stack and count a recursive call only once per sample.
function hotspots(profile) {
  const frames = new Map(), parent = new Map();
  for (const { id, callFrame: f, children = [] } of profile.nodes) {
    const source = f.url.replace(origin + prefix, '');
    const name = f.functionName || '(anonymous)';
    const key = source ? name + ' @ ' + source + ':' + (f.lineNumber + 1) : name;
    frames.set(id, { name, source, key });
    for (const child of children) parent.set(child, id);
  }
  const leaf = new Map(), stack = new Map(), modules = new Map(), paths = new Map();
  const add = (table, key) => table.set(key, (table.get(key) ?? 0) + 1);
  const samples = profile.samples ?? [];
  let idle = 0;
  for (const id of samples) {
    const f = frames.get(id);
    if (f.name === '(idle)' || f.name === '(root)') {
      idle++;
      continue;
    }
    add(leaf, f.key);
    add(modules, f.source || f.name);
    const path = [];
    for (let n = id; n !== undefined; n = parent.get(n)) {
      const row = frames.get(n);
      if (row.name !== '(root)') path.push(row.key);
    }
    for (const key of new Set(path)) add(stack, key);
    add(paths, path.slice(0, 4).reverse().join(' > '));
  }
  const active = samples.length - idle;
  const top = table => Array.from(table, ([name, count]) => ({
    name, count, activePct: round(100 * count / active),
  })).sort((a, b) => b.count - a.count).slice(0, 30);
  return {
    intervalUs: interval, samples: samples.length, idle, active,
    self: top(leaf), inclusive: top(stack), modules: top(modules), paths: top(paths),
  };
}

// All clocks run inside Chrome, without a Playwright round trip per step.
async function measure(w, count) {
  const census = () => ({
    tick: w.tick, population: w.population.length, cells: w.population.reduce((sum, b) => sum + b.massPoints.length, 0),
    particles: w.state.particles.length, motes: w.dispersal.motes.length, heapBytes: performance.memory?.usedJSHeapSize,
  });
  const before = census(), stepMs = new Array(count), settleMs = new Array(count);
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    const a = performance.now();
    w.step();
    const b = performance.now();
    await w.fluid.settled();
    const c = performance.now();
    if (!w.fluid.solver || w.fluid.backend !== 'WebGPU') throw Error('Lost WebGPU at tick ' + w.tick);
    stepMs[i] = b - a;
    settleMs[i] = c - b;
  }
  const elapsedMs = performance.now() - start;
  if (w.tick !== before.tick + count) throw Error('Incomplete simulation run.');
  return { before, after: census(), elapsedMs, stepMs, settleMs };
}

const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
let browser;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--enable-gpu', '--enable-precise-memory-info', '--js-flags=--max-old-space-size=8192'],
  });
  const page = await browser.newPage();
  await page.goto(origin + prefix);
  const world = await page.evaluateHandle(async () => {
    const { maxBrowserScale } = await import('./observatory/world.mjs');
    const { loadStream } = await import('./observatory/checkpoints.mjs');
    const file = await fetch('resume');
    if (!file.ok) throw Error('Failed to open checkpoint.');
    const w = await loadStream(file.body, undefined, { maxScale: maxBrowserScale });
    const adapter = w.fluid.solver?.device.adapterInfo;
    if (!adapter || adapter.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(adapter.description))
      throw Error('A hardware WebGPU checkpoint and adapter are required.');
    return w;
  });
  const meta = await world.evaluate(w => {
    const { seed, tick, habitat, rules, scale, width, height } = w;
    const { vendor, architecture, description } = w.fluid.solver.device.adapterInfo;
    return { seed, tick, habitat, rules, scale, width, height, backend: w.fluid.backend, vendor, architecture, description };
  });
  const cdp = sample && await page.context().newCDPSession(page);
  if (cdp) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval });
  }
  const warm = await world.evaluate(measure, warmup);
  if (cdp) await cdp.send('Profiler.start');
  const measured = await world.evaluate(measure, ticks);
  const cpu = cdp && (await cdp.send('Profiler.stop')).profile;
  await world.evaluate(w => w.dispose());

  const { before, after, elapsedMs, stepMs, settleMs } = measured;
  const summary = {
    save, fileSha256: hash.digest('hex'), chrome: browser.version(), ...meta,
    warmup, ticks, profile: sample, before, after, elapsedMs: round(elapsedMs),
    ticksPerSecond: round(1000 * ticks / elapsedMs), stepMs: stats(stepMs), settleMs: stats(settleMs),
    totalMs: stats(stepMs.map((v, i) => v + settleMs[i])),
    settleWallPct: round(100 * settleMs.reduce((s, x) => s + x, 0) / elapsedMs),
  };
  const directory = await mkdtemp(join(resolve(values.out), 'profile-'));
  const output = (name, data) => writeFile(join(directory, name), JSON.stringify(data));
  await output('ticks.json', { warm, measured });
  if (cpu) await output('chrome.cpuprofile', cpu);
  const hot = cpu ? hotspots(cpu) : null;
  await output('summary.json', { ...summary, hot });
  console.log(JSON.stringify({ directory, ...summary, topSelf: hot?.self.slice(0, 5) }, null, 2));
} finally {
  server.close();
  server.closeAllConnections();
  await browser?.close();
}
