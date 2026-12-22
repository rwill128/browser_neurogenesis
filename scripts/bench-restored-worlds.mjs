// Compare the same established WebGPU population in two trusted source trees.
// Separate Chrome processes keep both worlds within the per-isolate heap limit.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const usage =
  'Usage: node scripts/bench-restored-worlds.mjs WORLD.ngz BASE [CANDIDATE] [--warmup 60] [--ticks 160] [--block 20] [--parallel]';

// Playwright serializes this function into either source tree. Keep it
// self-contained. A numeric request is the original serial benchmark.
export async function measureRestored(w, request) {
  const { count, detailed, parallel, setup } =
    typeof request === 'number' ? { count: request } : request;
  if (setup && parallel) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w, 2)))
      throw Error('Parallel benchmark requires one water worker and two drift workers.');
  }
  function check() {
    const solver = w.fluid.solver;
    if (!solver || w.fluid.backend !== 'WebGPU') throw Error('Lost WebGPU at tick ' + w.tick);
    if (parallel && (!solver.worker || solver.closed || w.state.drift?.stats?.workers !== 2))
      throw Error('Expected three live workers at tick ' + w.tick);
  }
  check();
  const stats = parallel && w.state.drift.stats;
  const initial = stats && { ...stats };
  const census = () => ({
    tick: w.tick, population: w.population.length,
    cells: w.population.reduce((sum, b) => sum + b.massPoints.length, 0),
    particles: w.state.particles.length, motes: w.dispersal.motes.length,
    heapBytes: performance.memory?.usedJSHeapSize,
  });
  const tick = w.tick;
  const before = detailed && census();
  const times = new Array(count), settleMs = detailed && new Array(count);
  // Start after worker handoff, even with zero warmup. Include WebGPU
  // completion but exclude Playwright calls, process switches and save I/O.
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    const a = performance.now();
    w.step();
    const b = detailed && performance.now();
    await w.fluid.settled();
    const c = performance.now();
    check();
    times[i] = (detailed ? b : c) - a;
    if (detailed) settleMs[i] = c - b;
  }
  const elapsedMs = performance.now() - start;
  if (w.tick !== tick + count) throw Error('Incomplete simulation run.');
  if (!detailed && !parallel) return times;
  const result = detailed ? { before, after: census(), elapsedMs, stepMs: times, settleMs } : { times };
  if (parallel) {
    result.workers = 1 + stats.workers;
    // Late particle predictions are discarded by the live solver. Show
    // these misses separately from loss of an actual worker.
    result.drift = {
      batches: stats.batches - initial.batches,
      missed: stats.missed - initial.missed,
      predicted: stats.predicted - initial.predicted,
    };
    if (!Object.values(result.drift).every(n => Number.isSafeInteger(n) && n >= 0))
      throw Error('Missing or invalid drift counters.');
  }
  return result;
}

async function launch(root, resume) {
  const module = pathToFileURL(resolve(root, 'scripts/webgpu-world.mjs'));
  const { startChrome } = await import(module.href);
  return startChrome(
    { resume },
    {
      census: (w) => ({ tick: w.tick, living: w.population.length }),
      intervene: measureRestored,
    },
  );
}

async function finish(world, samples) {
  let bytes = 0;
  const hash = createHash('sha256');
  for await (const part of world.stream(false)) {
    bytes += part.byteLength;
    hash.update(part);
  }
  const { tick, living } = await world.census();
  const n = samples.length;
  samples.sort((a, b) => a - b);
  return {
    tick,
    living,
    bytes,
    sha256: hash.digest('hex'),
    meanMs: samples.reduce((s, v) => s + v, 0) / n,
    medianMs: (samples[(n - 1) >> 1] + samples[n >> 1]) / 2,
    p95Ms: samples[Math.ceil(0.95 * n) - 1],
  };
}

export async function compareRestored(
  { resume, base, candidate = '.', warmup = 60, ticks = 160, block = 20, parallel = false },
  open = launch,
) {
  if (
    !resume ||
    !base ||
    typeof parallel !== 'boolean' ||
    !Number.isSafeInteger(warmup) ||
    warmup < 0 ||
    !Number.isSafeInteger(ticks) ||
    ticks < 1 ||
    !Number.isSafeInteger(block) ||
    block < 1
  )
    throw new Error(usage);
  const worlds = [],
    samples = [[], []];
  const drift = () => ({ batches: 0, missed: 0, predicted: 0 });
  const totals = [drift(), drift()];
  try {
    for (const root of [base, candidate]) worlds.push(await open(root, resolve(resume)));
    const [a, b] = worlds;
    for (const k of ['tick', 'scale', 'rules', 'seed', 'bodyCount', 'backend']) {
      if (a[k] !== b[k]) throw new Error('Different starting worlds at ' + k);
    }
    // Finish both handoffs before measuring either world, even without warmup.
    if (parallel) for (const w of worlds) {
      const info = await w.intervene({ count: 0, parallel, setup: true });
      if (info.workers !== 3) throw Error('Expected three live workers in both worlds.');
    }
    // Reverse the order after matched blocks. A full training cycle then
    // samples both orders. Complete each pair before scheduling another.
    for (const measure of [false, true]) {
      const count = measure ? ticks : warmup;
      for (let i = 0; i < count; i += block) {
        const first = (i / block) % 2;
        for (const index of [first, 1 - first]) {
          const n = Math.min(block, count - i);
          const result = await worlds[index].intervene(parallel ? { count: n, parallel } : n);
          if (parallel && (result.workers !== 3 || !result.drift))
            throw Error('Expected three live workers in both worlds.');
          const times = parallel ? result.times : result;
          if (times.length !== n) throw Error('Incomplete timing block.');
          if (measure) {
            samples[index].push(...times);
            if (parallel) {
              for (const key of Object.keys(totals[index])) totals[index][key] += result.drift[key];
            }
          }
        }
      }
    }
    const baseline = await finish(a, samples[0]);
    const comparison = await finish(b, samples[1]);
    if (
      baseline.tick !== a.tick + warmup + ticks ||
      comparison.tick !== baseline.tick ||
      baseline.bytes !== comparison.bytes ||
      baseline.sha256 !== comparison.sha256
    )
      throw new Error('Final checkpoints differ or replay is incomplete. Discard timing.');
    if (parallel) {
      baseline.drift = totals[0];
      comparison.drift = totals[1];
    }
    return {
      ...(parallel && { workers: 3 }),
      start: a.tick,
      scale: a.scale,
      seed: a.seed,
      rules: a.rules,
      warmup,
      ticks,
      block,
      baseline,
      candidate: comparison,
    };
  } finally {
    await Promise.all(worlds.map((w) => w.dispose()));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      parallel: { type: 'boolean' },
      warmup: { type: 'string', default: '60' },
      ticks: { type: 'string', default: '160' },
      block: { type: 'string', default: '20' },
    },
  });
  if (positionals.length < 2 || positionals.length > 3) throw new Error(usage);
  const [resume, base, candidate] = positionals;
  const report = await compareRestored({
    resume,
    base,
    candidate,
    parallel: values.parallel,
    warmup: Number(values.warmup),
    ticks: Number(values.ticks),
    block: Number(values.block),
  });
  console.log(JSON.stringify(report, null, 2));
}
