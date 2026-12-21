// Replay the four early Archipelagos used for the Natural view study.
// The strike observer runs after payment. The viewer independently keeps
// only the last strike and a rolling total for each direction.
import { startChrome } from './webgpu-world.mjs';

async function observe(w, end) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { startBiteFlow, snapshotBiteFlow } = await import('./observatory/biteFlow.mjs');
  if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w, 2)) || !startBiteFlow(w))
    throw new Error('This study requires parallel flow, two drift workers and bite history.');
  const initial = w.population.length;
  const strikes = [];
  let blockedAfterGain = 0;
  w.state.spatialGrid.observeStrike = (a, b, fang, target, paid, before, after) => {
    strikes.push({ tick: w.tick, a: a.id, b: b.id, paid, before, after, reserve: b.creatureEnergy + paid });
  };
  while (w.tick < end) {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw new Error('Lost WebGPU');
    for (const r of snapshotBiteFlow(w)?.rows ?? []) {
      if (r.last === w.tick && !r.paid && r.gain > 0) blockedAfterGain++;
    }
  }
  return { scale: w.scale, seed: w.seed, rules: w.rules, tick: w.tick,
    everAlive: initial + w.births, blockedAfterGain, strikes };
}

function spans(strikes, gap) {
  const latest = new Map(), runs = [];
  for (const { a, b, tick, paid, reserve } of strikes) {
    const key = a + '/' + b;
    let run = latest.get(key);
    if (!run || tick - run.end > gap) {
      run = { start: tick, reserve, paid: 0 };
      latest.set(key, run);
      runs.push(run);
    }
    run.end = tick;
    run.paid += paid;
  }
  return runs;
}

function median(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const worlds = [];
for (const seed of [1321, 1322]) {
  for (const scale of [4, 8]) {
    const host = await startChrome({ seed, scale, rules: 149, habitat: 'archipelago', controller: 'adaptive' }, { intervene: observe });
    try {
      const world = await host.intervene(2400);
      const { strikes, ...info } = world;
      worlds.push(world);
      console.log({ ...info, fighters: new Set(strikes.flatMap(r => [r.a, r.b])).size,
        pairs: new Set(strikes.map(r => Math.min(r.a, r.b) + '/' + Math.max(r.a, r.b))).size,
        blocked: strikes.filter(r => !r.paid).length,
        breached: strikes.filter(r => r.paid && r.before).length,
        bare: strikes.filter(r => r.paid && !r.before).length });
    } finally {
      await host.dispose();
    }
  }
}

const strikes = worlds.flatMap(w => w.strikes);
const hits = strikes.filter(r => r.paid);
console.log({ strikes: strikes.length, blockedAfterGain: worlds.reduce((n, w) => n + w.blockedAfterGain, 0),
  medianWearPercent: median(strikes.filter(r => !r.paid && r.before).map(r => 100 * (r.before - r.after) / r.before)),
  medianEnergy: median(hits.map(r => r.paid)), medianReservePercent: median(hits.map(r => 100 * r.paid / r.reserve)) });
for (const gap of [1, 12]) {
  const runs = worlds.flatMap(w => spans(w.strikes, gap));
  const paid = runs.filter(r => r.paid);
  // Gross receipts relative to the target's starting reserve. The target
  // may also feed or spend energy during the interval.
  console.log({ gap, runs: runs.length, singleTick: runs.filter(r => r.end === r.start).length,
    medianTicks: median(runs.map(r => r.end - r.start + 1)), paidRuns: paid.length,
    medianPaidRunPercent: median(paid.map(r => 100 * r.paid / r.reserve)),
    atLeastQuarter: paid.filter(r => r.paid >= .25 * r.reserve).length });
}
