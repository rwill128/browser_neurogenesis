// Compare the same saved or freshly seeded WebGPU world in two trusted source trees.
// Separate Chrome processes keep both worlds within the per-isolate heap limit.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CURRENT_RULES, DEFAULT_SCALE, defaultHabitatForRules, browserScales } from '../sim-server/public/observatory/dimensions.mjs';

const usage =
  'Usage: node scripts/bench-restored-worlds.mjs (WORLD.ngz | --seed N [--scale 8] [--rules N]) BASE [CANDIDATE] [--warmup 60] [--ticks 160] [--block 20] [--parallel [--pack-every N]] [--sequential] [--allow-divergence]';

// Playwright serializes this function into either source tree. Keep it
// self-contained. A numeric request is the original serial benchmark.
export async function measureRestored(w, request) {
  const { count, detailed, parallel, setup, packEvery } =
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
  // Fix packet demand to simulation time. A slower renderer or a backed-up
  // clock must never earn a speedup by asking for fewer display packets.
  const view = packEvery && await import('./observatory/viewPacket.mjs');
  const pack = view && (view.packLiveView ?? view.packView);
  let frames = 0, packMs = 0;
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
    if (pack && w.tick % packEvery === 0) {
      const startPack = performance.now();
      const { transfer } = await pack(w, null, globalThis.benchmarkSpare);
      globalThis.benchmarkSpare = transfer;
      packMs += performance.now() - startPack;
      frames++;
    }
    const c = performance.now();
    check();
    times[i] = (detailed ? b : c) - a;
    if (detailed) settleMs[i] = c - b;
  }
  const elapsedMs = performance.now() - start;
  if (w.tick !== tick + count) throw Error('Incomplete simulation run.');
  if (!detailed && !parallel) return times;
  const result = detailed ? { before, after: census(), elapsedMs, stepMs: times, settleMs } : { times };
  if (pack) result.packing = { frames, packMs };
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

async function launch(root, options) {
  const module = pathToFileURL(resolve(root, 'scripts/webgpu-world.mjs'));
  const { startChrome } = await import(module.href);
  return startChrome(
    options,
    {
      // Outside the timed region. Count all live tissue and worker results
      // since launch, including warmup, so changed workloads stay visible.
      census: w => {
        let cells = 0, links = 0, energy = 0;
        for (const b of w.population) {
          cells += b.massPoints.length;
          links += b.springs.length;
          energy += b.creatureEnergy;
          for (const p of b.massPoints)
            if (!Number.isFinite(p.pos.x + p.pos.y + p.prevPos.x + p.prevPos.y + p.radius))
              throw Error('Non-finite pose at tick ' + w.tick);
        }
        if (!Number.isFinite(energy)) throw Error('Non-finite energy at tick ' + w.tick);
        const { drift, instabilityTelemetry } = w.state;
        return {
          tick:w.tick, living:w.population.length,
          ecosystem:{ cells, links, energy, births:w.births, deaths:w.deaths,
            physicsRemovals:instabilityTelemetry?.totalPhysicsRemoved,
            unknownRemovals:instabilityTelemetry?.totalUnknownRemoved },
          sinceLaunch:drift && { cells:drift.cells?.stats, sunlight:drift.sun?.stats, dye:w.fluid.solver?.dye?.stats },
        };
      },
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
  const { tick, living, ecosystem, sinceLaunch } = await world.census();
  const n = samples.length;
  const meanMs = samples.reduce((s, v) => s + v, 0) / n;
  samples.sort((a, b) => a - b);
  return {
    tick,
    living,
    ecosystem,
    sinceLaunch,
    bytes,
    sha256: hash.digest('hex'),
    meanMs,
    ticksPerSecond: 1000 / meanMs,
    medianMs: (samples[(n - 1) >> 1] + samples[n >> 1]) / 2,
    p95Ms: samples[Math.ceil(0.95 * n) - 1],
  };
}

export async function compareRestored(
  { resume, seed, scale, rules, base, candidate = '.', warmup = 60, ticks = 160, block = 20, parallel = false, sequential = false, allowDivergence = false, packEvery },
  open = launch,
) {
  // Match the same adaptive world in both trees, even if a
  // source tree has different default rules. Never override a save.
  const fresh = seed !== undefined;
  const options = fresh
    ? { seed, scale: scale ?? DEFAULT_SCALE, rules: rules ?? CURRENT_RULES, habitat: defaultHabitatForRules(rules), controller: 'adaptive' }
    : { resume: resume && resolve(resume) };
  if (fresh) {
    if (resume !== undefined || !Number.isSafeInteger(seed) || !browserScales(options.habitat).includes(options.scale) ||
        !Number.isSafeInteger(options.rules) || options.rules < 147 || options.rules > CURRENT_RULES)
      throw new Error(usage);
  } else if (!resume || scale !== undefined || rules !== undefined) throw new Error(usage);
  if (
    !base ||
    typeof parallel !== 'boolean' || typeof sequential !== 'boolean' || typeof allowDivergence !== 'boolean' ||
    (packEvery !== undefined && (!parallel || !Number.isSafeInteger(packEvery) || packEvery < 1 || packEvery > ticks)) ||
    !Number.isSafeInteger(warmup) ||
    warmup < 0 ||
    !Number.isSafeInteger(ticks) ||
    ticks < 1 ||
    !Number.isSafeInteger(block) ||
    block < 1
  )
    throw new Error(usage);
  const roots = [base, candidate], rows = [], samples = [[], []];
  const drift = () => ({ batches: 0, missed: 0, predicted: 0 });
  const totals = [drift(), drift()];
  const packing = [{ frames: 0, packMs: 0 }, { frames: 0, packMs: 0 }];
  const keys = ['tick', 'scale', 'rules', 'seed', 'habitat', 'controller', 'bodyCount', 'backend'];
  let start;
  // The default alternates matched blocks. Large saves can require more
  // memory than two simultaneous browsers have available. In that case,
  // finish and release each world before opening the next one.
  for (const group of sequential ? [[0], [1]] : [[0, 1]]) {
    const worlds = [];
    try {
      for (const index of group) {
        const w = worlds[index] = await open(roots[index], options);
        start ??= Object.fromEntries(keys.map(k => [k,w[k]]));
        for (const k of keys) {
          if (start[k] !== w[k]) throw Error('Different starting worlds at ' + k);
        }
      }
      if (parallel) for (const index of group) {
        const info = await worlds[index].intervene({ count: 0, parallel, setup: true });
        if (info.workers !== 3) throw Error('Expected three live workers in both worlds.');
      }
      for (const measure of [false, true]) {
        const count = measure ? ticks : warmup;
        for (let i = 0; i < count; i += block) {
          const order = !sequential && (i / block) % 2 ? [1, 0] : group;
          for (const index of order) {
            const n = Math.min(block, count - i);
            const result = await worlds[index].intervene(parallel ? { count: n, parallel, packEvery } : n);
            if (parallel && (result.workers !== 3 || !result.drift))
              throw Error('Expected three live workers in both worlds.');
            const times = parallel ? result.times : result;
            if (times.length !== n) throw Error('Incomplete timing block.');
            if (!measure) continue;
            samples[index].push(...times);
            if (packEvery) {
              packing[index].frames += result.packing.frames;
              packing[index].packMs += result.packing.packMs;
            }
            if (parallel) {
              for (const key of Object.keys(totals[index])) totals[index][key] += result.drift[key];
            }
          }
        }
      }
      for (const index of group) rows[index] = await finish(worlds[index], samples[index]);
    } finally {
      await Promise.all(worlds.map(w => w.dispose()));
    }
  }
  const [baseline, comparison] = rows;
  if (baseline.tick !== start.tick + warmup + ticks || comparison.tick !== baseline.tick)
    throw new Error('Incomplete replay. Discard timing.');
  const sameCheckpoint = baseline.bytes === comparison.bytes && baseline.sha256 === comparison.sha256;
  if (!sameCheckpoint && !allowDivergence)
    throw new Error('Final checkpoints differ. Discard timing.');
  if (parallel) {
    baseline.drift = totals[0];
    comparison.drift = totals[1];
  }
  if (packEvery) {
    const expected = Math.floor(baseline.tick / packEvery) - Math.floor((start.tick + warmup) / packEvery);
    if (packing.some(p => p.frames !== expected || !Number.isFinite(p.packMs)))
      throw Error('Different or incomplete frame counts. Discard timing.');
    [baseline.packing, comparison.packing] = packing;
  }
  return {
    sameCheckpoint,
    ...(sequential && { sequential }),
    ...(packEvery && { packEvery }),
    ...(fresh && { habitat: options.habitat, controller: options.controller }),
    ...(parallel && { workers: 3 }),
    start: start.tick,
    scale: start.scale,
    seed: start.seed,
    rules: start.rules,
    warmup,
    ticks,
    block,
    baseline,
    candidate: comparison,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      parallel: { type: 'boolean' },
      sequential: { type: 'boolean' },
      'allow-divergence': { type: 'boolean' },
      'pack-every': { type: 'string' },
      seed: { type: 'string' },
      scale: { type: 'string' },
      rules: { type: 'string' },
      warmup: { type: 'string', default: '60' },
      ticks: { type: 'string', default: '160' },
      block: { type: 'string', default: '20' },
    },
  });
  const resume = values.seed === undefined ? positionals.shift() : undefined;
  if (positionals.length < 1 || positionals.length > 2) throw new Error(usage);
  const [base, candidate] = positionals;
  const number = s => s === undefined ? undefined : s.trim() ? Number(s) : NaN;
  const report = await compareRestored({
    resume,
    seed: number(values.seed),
    scale: number(values.scale),
    rules: number(values.rules),
    base,
    candidate,
    parallel: values.parallel,
    sequential: values.sequential,
    allowDivergence: values['allow-divergence'],
    packEvery: number(values['pack-every']),
    warmup: Number(values.warmup),
    ticks: Number(values.ticks),
    block: Number(values.block),
  });
  console.log(JSON.stringify(report, null, 2));
}
