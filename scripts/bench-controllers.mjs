// Paired Chrome experiments. The optional frozen arm is a causal control,
// excluded from performance comparisons because it copies weights each batch.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';

async function compare(neural, { warmup, ticks, block, frozen, parallel }) {
  const { createBasin } = await import('./observatory/world.mjs');
  const { motionCharge } = await import('./observatory/energyTrail.mjs');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  const { TRIAL, trainBatch } = await import('./full-sim/js/classes/trialControl.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { seed, scale, habitat, rules } = neural;
  const worlds = [neural], rows = [], cohorts = new Map();
  let reverted = 0;
  const hold = { train(nd, pass) { if (trainBatch(nd, pass, true)) reverted++; } };
  // Compare founder geometry, stores, cell types and common inherited traits
  // before the first movement. A controller is the intended difference.
  function anatomy(b) {
    return JSON.stringify([b.id, b.creatureEnergy, b.waterCoupling, b.surfaceGenes, b.dispersalGenes,
      b.blueprintPoints, b.blueprintSprings, b.massPoints.map(p => [p.nodeType, p.pos.x, p.pos.y, p.radius])]);
  }
  // Select before any experience or survival differences. Keep the records
  // of those that die, and exclude seed uptake from the particle total.
  function feeding(w) {
    const members = cohorts.get(w);
    if (!members) return;
    let fed = 0, loose = 0, motion = 0, alive = 0, reproduced = 0;
    for (const b of members) {
      const intake = b.energyGainedFromEating - (b.observation.seedIntake ?? 0);
      loose += intake;
      fed += Number(intake > 1e-8);
      motion += motionCharge(b);
      alive += Number(w.living.has(b.id));
      reproduced += Number(b.observation.offspring > 0);
    }
    return { count: members.length, fed, loose, motion, alive, reproduced };
  }
  function census(w) {
    let cells = 0, choices = 0, updates = 0, acting = 0, descendants = 0, cores = 0;
    let { eating, photosynthesis, predation } = w.state.globalEnergyGains;
    for (const b of w.population) {
      if (!!b.motionGene !== (w.controller === 'genetic') || (b.motionGene && b.brain.brainNode))
        throw Error('Mixed controller population');
      cells += b.massPoints.length;
      cores += Number(!!b.brain.brainNode);
      descendants += Number(b.generation > 0);
      const life = b.observation.experience;
      choices += life.choices;
      acting += Number(life.choices > 0);
      updates += life.updates;
      eating += b.energyGainedFromEating;
      photosynthesis += b.energyGainedFromPhotosynthesis;
      predation += b.energyGainedFromPredation;
    }
    return { tick: w.tick, bodies: w.population.length, cells, cores, acting, choices, updates, descendants,
      births: w.births, deaths: w.deaths, maxGeneration: w.maxGeneration, eating, photosynthesis, predation, feeding: feeding(w) };
  }
  function prepare(w) {
    if (!w.fluid.solver) throw Error('Missing WebGPU');
    if (w.population.length !== neural.population.length ||
        w.population.some((b, i) => anatomy(b) !== anatomy(neural.population[i])))
      throw Error('Unmatched stocking');
    if (frozen) cohorts.set(w, w.population.filter(b => b.numEaterNodes && (b.numJetNodes || b.numSwimmerNodes) &&
      !b.numPredatorNodes && !b.massPoints.some(p => p.nodeType === NodeType.PHOTOSYNTHETIC)));
    rows.push({ mode: worlds.indexOf(w) === 2 ? 'frozen' : w.controller ?? 'neural',
      samples: [census(w)], times: [], bodyTicks: 0, cellTicks: 0 });
  }
  try {
    worlds.push(await createBasin({ seed, scale, habitat, rules, controller: 'genetic' }));
    if (frozen) worlds.push(await createBasin({ seed, scale, habitat, rules }));
    for (const w of worlds) {
      prepare(w);
      if (parallel && (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w, 2))))
        throw Error('Parallel flow unavailable');
    }
    // Each world settles before the next starts. Rotate the run order in
    // short blocks, so temporary load and warm-up do not favor one system.
    for (const measured of [false, true]) {
      const limit = measured ? ticks : warmup;
      for (let t = 0, round = 0; t < limit; t += block, round++) {
        for (let j = 0; j < worlds.length; j++) {
          const i = (j + round) % worlds.length, w = worlds[i], row = rows[i];
          for (let k = t; k < Math.min(t + block, limit); k++) {
            if (i === 2) for (const b of w.population) b[TRIAL] ??= hold;
            if (measured) {
              row.bodyTicks += w.population.length;
              for (const b of w.population) row.cellTicks += b.massPoints.length;
            }
            const start = performance.now();
            w.step();
            await w.fluid.settled();
            if (measured) row.times.push(performance.now() - start);
            if (!w.fluid.solver) throw Error('Lost hardware WebGPU');
            if (w.tick % 600 === 0 || k + 1 === limit) row.samples.push(census(w));
          }
        }
      }
    }
    return rows.map(({ mode, times, samples, bodyTicks, cellTicks }) => {
      const seconds = times.reduce((a, b) => a + b, 0) / 1000;
      times.sort((a, b) => a - b);
      return { mode, bodyTicks, cellTicks, samples, ...(mode === 'frozen' ? { reverted } :
        { seconds, ticksPerSecond: ticks / seconds, cellsPerSecond: cellTicks / seconds,
          medianMs: times[Math.floor(0.5 * ticks)], p95Ms: times[Math.floor(0.95 * ticks)] }) };
    });
  } finally {
    for (const w of worlds.slice(1)) w.dispose();
  }
}

const { values } = parseArgs({ options: {
  seed: { type: 'string', default: '1321' }, habitat: { type: 'string', default: 'archipelago' },
  scale: { type: 'string', default: '4' }, warmup: { type: 'string', default: '120' },
  ticks: { type: 'string', default: '480' }, block: { type: 'string', default: '6' },
  frozen: { type: 'boolean', default: false }, parallel: { type: 'boolean', default: false },
} });
for (const key of ['seed', 'scale', 'warmup', 'ticks', 'block']) {
  const n = Number(values[key]);
  if (!Number.isSafeInteger(n) || n < (['seed', 'warmup'].includes(key) ? 0 : 1)) throw Error('Invalid --' + key);
  values[key] = n;
}
const host = await startChrome(values, { intervene: compare });
try {
  console.log(JSON.stringify({ ...values, rules: host.rules, adapter: host.adapter, rows: await host.intervene(values) }));
} finally {
  await host.dispose();
}
