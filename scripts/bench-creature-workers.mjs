// Paired throughput and health check for changes that can alter evolution.
// Use two trusted source trees. No rendering, display packets or save hashing.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { browserScales, CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';

const usage = 'Usage: node scripts/bench-creature-workers.mjs BASE [CANDIDATE] [--seed 1321] [--scale 8] ' +
  '[--base-rules 180] [--rules N] [--warmup 60] [--ticks 160] [--block 20]\n' +
  '       node scripts/bench-creature-workers.mjs --observe [--seed 1321] [--scale 8] [--rules N] [--ticks 10000] [--block 250]';

// Serialized into each Chrome process. Keep all checks outside timed ticks.
export async function measureCreatures(w, { setup, count }) {
  if (setup) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Worker setup failed');
  }
  const { drift, particles, instabilityTelemetry: removals, globalEnergyGains } = w.state;
  function check() {
    const solver = w.fluid.solver;
    if (w.fluid.backend !== 'WebGPU' || !solver?.worker || solver.closed || drift?.stats.workers !== 2)
      throw Error('Expected WebGPU and three live workers at tick ' + w.tick);
  }
  check();
  const start = w.tick, times = new Array(count);
  for (let i = 0; i < count; i++) {
    const t = performance.now();
    w.step();
    await w.fluid.settled();
    times[i] = performance.now() - t;
  }
  check();
  if (w.tick !== start + count) throw Error('Incomplete block at tick ' + w.tick);

  // Like world.sample(), include the lifetime intake of bodies that died.
  const intake = { ...globalEnergyGains };
  const finite = Number.isFinite;
  const vector = v => finite(v.x) && finite(v.y);
  let cells = 0, maxCells = 0, reserves = 0, uninitialized = 0;
  for (const b of w.population) {
    cells += b.massPoints.length;
    maxCells = Math.max(maxCells, b.massPoints.length);
    reserves += b.creatureEnergy;
    intake.photosynthesis += b.energyGainedFromPhotosynthesis;
    intake.eating += b.energyGainedFromEating;
    intake.predation += b.energyGainedFromPredation;
    for (const p of b.massPoints) {
      // Verlet velocity comes from the difference between successive positions.
      if (!vector(p.pos) || !vector(p.prevPos) || !finite(p.pos.x - p.prevPos.x) || !finite(p.pos.y - p.prevPos.y))
        throw Error('Invalid position or velocity on body ' + b.id + ' at tick ' + w.tick);
      if (p.localReserve === undefined) uninitialized++; // New cells open their account on first use.
      else if (!finite(p.localReserve)) throw Error('Invalid local reserve on body ' + b.id + ' at tick ' + w.tick);
    }
  }
  if (!finite(reserves) || !Object.values(intake).every(finite)) throw Error('Invalid energy at tick ' + w.tick);
  for (const p of particles) if (!vector(p.pos) || !vector(p.vel) || !finite(p.life))
    throw Error('Invalid particle at tick ' + w.tick);
  for (const m of w.dispersal.motes) if (!vector(m) || !finite(m.vx) || !finite(m.vy))
    throw Error('Invalid mote at tick ' + w.tick);
  const population = w.population.length;
  const { workers, ...particleStats } = drift.stats;
  return {
    times,
    census: {
      tick: w.tick, population, cells, meanCells: population ? cells / population : 0, maxCells,
      particles: particles.length, motes: w.dispersal.motes.length, maxGeneration: w.maxGeneration,
      reserves, uninitialized, births: w.births, deaths: w.deaths,
      physicsRemovals: removals.totalPhysicsRemoved, unknownRemovals: removals.totalUnknownRemoved,
    },
    // The engine's "instability" ledger also includes ordinary deaths.
    counters: {
      intake, removedByReason: { ...removals.removedByReason }, removedByPhysicsKind: { ...removals.removedByPhysicsKind },
      drift: particleStats, cells: drift.cells?.stats && { ...drift.cells.stats },
      sight: drift.sight?.stats && { ...drift.sight.stats },
    },
  };
}

async function launch(root, options) {
  const { startChrome } = await import(pathToFileURL(resolve(root, 'scripts/webgpu-world.mjs')).href);
  return startChrome(options, { intervene: measureCreatures });
}

function summarize({ rules, before, after, times, blocks }, ticks) {
  const n = times.length;
  if (n !== ticks || !times.every(t => Number.isFinite(t) && t >= 0)) throw Error('Invalid tick samples');
  times.sort((a, b) => a - b);
  const meanMs = times.reduce((s, v) => s + v, 0) / n;
  if (!meanMs) throw Error('No elapsed time');
  // Population differences compound over time. Show how much living
  // tissue each build actually carried alongside raw throughput. A
  // trapezoid between censuses handles the partial final block too.
  let last = before.census, cellTicks = 0, bodyTicks = 0;
  for (const block of blocks) {
    const dt = block.tick - last.tick;
    cellTicks += (last.cells + block.cells) * dt / 2;
    bodyTicks += (last.population + block.population) * dt / 2;
    last = block;
  }
  const delta = {};
  for (const [key, values] of Object.entries(after.counters)) {
    if (!values) continue;
    delta[key] = {};
    for (const [name, value] of Object.entries(values)) {
      const change = value - (before.counters[key]?.[name] ?? 0);
      if (!Number.isFinite(change)) throw Error('Invalid counter ' + key + '.' + name);
      delta[key][name] = change;
    }
  }
  for (const key of ['births', 'deaths', 'physicsRemovals', 'unknownRemovals'])
    delta[key] = after.census[key] - before.census[key];
  return {
    rules, tps: 1000 / meanMs, meanMs,
    estimatedMeanCells: cellTicks / n, estimatedMeanPopulation: bodyTicks / n,
    medianMs: (times[(n - 1) >> 1] + times[n >> 1]) / 2, p95Ms: times[Math.ceil(0.95 * n) - 1],
    before: before.census, after: after.census, delta, blocks,
  };
}

export async function compareCreatures({
  base, candidate = '.', seed = 1321, scale = 8, baseRules = 180, rules = CURRENT_RULES,
  warmup = 60, ticks = 160, block = 20,
}, open = launch) {
  const profile = { seed, scale, habitat: 'tidelands', controller: 'adaptive' };
  if (!base || ![seed, baseRules, rules, warmup, ticks, block].every(Number.isSafeInteger) ||
      !browserScales(profile.habitat).includes(scale) || Math.min(baseRules, rules) < 177 ||
      warmup < 0 || ticks < 1 || block < 1) throw Error(usage);
  const worlds = [], rows = [];
  try {
    for (const [root, version] of [[base, baseRules], [candidate, rules]]) {
      const options = { ...profile, rules: version };
      const w = await open(root, options);
      worlds.push(w);
      for (const [key, value] of Object.entries({ ...options, tick: 0, backend: 'WebGPU' }))
        if (w[key] !== value) throw Error('Unexpected starting ' + key);
      if (w.bodyCount !== worlds[0].bodyCount || JSON.stringify(w.adapter) !== JSON.stringify(worlds[0].adapter))
        throw Error('Different initial population or adapter');
      rows.push({ rules: version, times: [], blocks: [] });
    }
    for (const [i, w] of worlds.entries()) rows[i].before = await w.intervene({ setup: true, count: 0 });
    for (const measuring of [false, true]) {
      const length = measuring ? ticks : warmup;
      for (let i = 0; i < length; i += block) {
        const first = (i / block) % 2, count = Math.min(block, length - i);
        for (const j of [first, 1 - first]) {
          const row = rows[j], result = await worlds[j].intervene({ count });
          const { times, census: { tick, population, cells, particles } } = result;
          if (times.length !== count || tick !== (measuring ? warmup : 0) + i + count)
            throw Error('Incomplete timing block');
          if (!measuring) row.before = result;
          else {
            row.after = result;
            row.times.push(...times);
            row.blocks.push({ tick, population, cells, particles, meanMs: times.reduce((s, t) => s + t, 0) / count });
          }
        }
      }
    }
    const [baseline, comparison] = rows.map(row => summarize(row, ticks));
    return {
      ...profile, warmup, ticks, block, workers: 3, backend: worlds[0].backend, adapter: worlds[0].adapter,
      initialPopulation: worlds[0].bodyCount, speedup: comparison.tps / baseline.tps, baseline, candidate: comparison,
    };
  } finally {
    await Promise.all(worlds.map(w => w.dispose()));
  }
}

// Single-world runs can last hours. Write each census as it completes
// so a failure leaves evidence and the runner holds at most one block.
export async function observeCreatures({
  seed = 1321, scale = 8, rules = CURRENT_RULES, ticks = 10000, block = 250,
}, report, open = launch) {
  const profile = { seed, scale, rules, habitat: 'tidelands', controller: 'adaptive' };
  if (![seed, rules, ticks, block].every(Number.isSafeInteger) || !browserScales(profile.habitat).includes(scale) ||
      rules < 177 || rules > CURRENT_RULES || ticks < 1 || block < 1) throw Error(usage);
  const w = await open('.', profile);
  try {
    if (w.tick !== 0 || Object.entries(profile).some(([key, value]) => w[key] !== value))
      throw Error('Unexpected starting world');
    let tick = 0, setup = true;
    do {
      const count = setup ? 0 : Math.min(block, ticks - tick);
      const { census, counters, times } = await w.intervene({ setup, count });
      setup = false;
      if (census.tick !== tick + count || times.length !== count) throw Error('Incomplete census at tick ' + tick);
      await report({ ...profile, census, counters, elapsedMs: times.reduce((s, v) => s + v, 0) });
      tick = census.tick;
    } while (tick < ticks);
  } finally {
    await w.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const keys = ['seed', 'scale', 'base-rules', 'rules', 'warmup', 'ticks', 'block'];
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { observe: { type: 'boolean' },
      ...Object.fromEntries(keys.map(k => [k, { type: 'string' }])) },
  });
  if (values.observe ? positionals.length || values.warmup !== undefined || values['base-rules'] !== undefined
    : positionals.length < 1 || positionals.length > 2) throw Error(usage);
  const [base, candidate] = positionals;
  const args = { base, candidate };
  for (const key of keys) {
    const value = values[key];
    if (value !== undefined) args[key === 'base-rules' ? 'baseRules' : key] = value.trim() ? Number(value) : NaN;
  }
  if (values.observe) await observeCreatures(args, row => console.log(JSON.stringify(row)));
  else console.log(JSON.stringify(await compareCreatures(args), null, 2));
}
