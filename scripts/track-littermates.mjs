// Follow an admission window to a common age in a private copy of a WebGPU save.
// Track surviving parents as well as siblings. Never install a simulation hook.
import { startChrome } from './webgpu-world.mjs';

async function track(w, { window, age }) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Expected three workers');
  const start = w.tick, births = w.births, tracked = new Map(), cohort = [];
  const mix = points => points.map(p => p.nodeType).sort().join('');
  while (w.tick < start + window + age) {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver || w.tick <= start) throw Error('Lost WebGPU');
    if (w.tick <= start + window) {
      for (const b of w.population) {
        const o = b.observation;
        if (o.tick !== w.tick) continue;
        const p = w.living.get(o.parent);
        const row = { id:b.id, born:w.tick, region:o.regionId, parent:o.parent, seed:o.donor != null,
          parentFrame:o.ancestors.at(-1)?.cells, parentLive:p?.massPoints.length, frame:b.blueprintPoints.length,
          mix:mix(b.blueprintPoints), energy:b.creatureEnergy, wait:b.effectiveReproductionCooldown,
          threshold:b.reproductionEnergyThreshold, lastAge:0, children:0, broods:0 };
        tracked.set(b.id,row);
        cohort.push(row);
      }
    }
    for (const [id,row] of tracked) {
      const b = w.living.get(id);
      if (!b) { tracked.delete(id); continue; }
      row.lastAge = w.tick - row.born;
      row.children = b.observation.offspring;
      row.broods = b.reproductionEventsCompleted;
      row.first = b.observation.experience?.first?.age;
      row.grown = b.growthNodesAdded;
      row.lastSize = b.massPoints.length;
      if (row.lastAge === age) tracked.delete(id);
    }
  }
  return { start, end:w.tick, seed:w.seed, scale:w.scale, rules:w.rules, window, age,
    areas:w.regions.areas.map(a => a.name), births:w.births - births, cohort };
}

const [resume, admission='900', follow='1500'] = process.argv.slice(2);
const window = Number(admission), age = Number(follow);
if (!resume || ![window,age].every(n => Number.isSafeInteger(n) && n > 0))
  throw Error('Expected CHECKPOINT.ngz [admission ticks] [follow-up ticks]');
const host = await startChrome({resume}, {intervene:track});
try {
  const data = await host.intervene({window,age});
  if (!data.cohort.length) throw Error('No births observed in the admission window');
  console.log(JSON.stringify(data));
} finally { await host.dispose(); }
