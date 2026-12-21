// node scripts/bench-chemistry.mjs --seed 1321,1322 --scale 4 --ticks 2400 --compare
// A complete Archipelago with no interventions. Count each body only once
// per category, even if many tissues respond over its lifetime.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';

async function study(world, { ticks, compare }) {
  const { createBasin } = await import('./observatory/world.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { eyeRow } = await import('./full-sim/js/classes/eyeResponses.mjs');
  const { NodeType: N } = await import('./full-sim/js/classes/constants.js');
  const { habitat, controller, seed, scale } = world;
  const types = { [N.PREDATOR]: 'fang', [N.EATER]: 'mouth', [N.PHOTOSYNTHETIC]: 'chloroplast',
    [N.SWIMMER]: 'swimmer', [N.JET]: 'jet' };
  const counts = new Map(), first = {};
  function seen(name, id) {
    let ids = counts.get(name);
    if (!ids) {
      counts.set(name, ids = new Set());
      first[name] = { id, tick: world.tick };
    }
    ids.add(id);
  }
  function exposure(id, type, load) {
    if (!(load >= .08)) return;
    seen('affected', id);
    seen(type, id);
    if (load >= .4) seen(type + 'Half', id);
    if (load >= .8) {
      seen('blocked', id);
      seen(type + 'Blocked', id);
    }
  }
  function observe() {
    for (const b of world.population) {
      const id = b.id;
      seen('living', id);
      for (const p of b.massPoints) {
        if (p.detached) continue;
        if (p.nodeType === N.EMITTER) seen('emitter', id);
        else if (p.nodeType === N.EYE) {
          const r = eyeRow(b.dyeReceptors, p);
          if (!r.enabled) continue;
          seen('receptor', id);
          if (p.dyeSignal >= .05) seen('detected', id);
          if (r.inherited?.some(x => Math.abs(x) > 1e-9)) seen('inherited', id);
          if (r.learned?.some((x, i) => Math.abs(x - (r.inherited?.[i] ?? 0)) > 1e-9)) seen('changed', id);
        } else if (p.dyeLoad) exposure(id, types[p.nodeType], p.dyeLoad);
      }
      if (b.muscles) for (const s of b.muscles) exposure(id, 'muscle', s.dyeLoad);
    }
  }
  function totals(excludeEmitters) {
    // Exclude bodies with an emitter at ANY observed time, including one
    // grown after exposure. This cannot identify an individual source.
    const emitter = counts.get('emitter');
    return Object.fromEntries(Array.from(counts, ([name, ids]) =>
      [name, excludeEmitters ? Array.from(ids).filter(id => !emitter?.has(id)).length : ids.size]));
  }

  if (world.rules !== 149) {
    world.dispose();
    world = await createBasin({ habitat, controller, seed, scale, rules: 149 });
  }
  // Rotate the order of ten-tick blocks. Count only step + GPU settlement
  // in the timing window. The two rules can produce different populations.
  const warmup = Math.min(120, Math.floor(ticks / 4));
  const runs = [{ w: world, ms: 0 }];
  try {
    if (compare) runs.push({ w: await createBasin({ habitat, controller, seed, scale, rules: 148 }), ms: 0 });
    for (const { w } of runs) {
      if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w, 2))) throw Error('Parallel WebGPU required');
    }
    observe();
    for (let start = 0; start < ticks; start += 10) {
      for (const row of runs) {
        const { w } = row;
        while (w.tick < Math.min(ticks, start + 10)) {
          const before = performance.now();
          w.step();
          await w.fluid.settled();
          if (w.tick > warmup) row.ms += performance.now() - before;
          if (!w.fluid.solver) throw Error('Lost WebGPU');
          if (w === world) observe();
        }
      }
      runs.reverse();
    }
    return {
      seed, scale, habitat, controller, ticks, rules: world.rules, warmup,
      timing: runs.sort((a, b) => b.w.rules - a.w.rules).map(({ w, ms }) => ({
        rules: w.rules, ticksPerSecond: 1000 * (ticks - warmup) / ms,
        living: w.population.length, births: w.births, deaths: w.deaths })),
      unique: totals(false), neverObservedWithEmitter: totals(true), first,
    };
  } finally {
    for (const { w } of runs) w.dispose();
  }
}

const { values } = parseArgs({ options: {
  seed: { type: 'string', default: '1321' }, scale: { type: 'string', default: '4' },
  ticks: { type: 'string', default: '2400' }, compare: { type: 'boolean', default: false },
} });
const seeds = values.seed.split(',').map(Number), scale = Number(values.scale), ticks = Number(values.ticks);
if (!/^\d+(,\d+)*$/.test(values.seed) || !seeds.every(Number.isSafeInteger) ||
    ![4, 8, 12, 16, 24].includes(scale) || !Number.isSafeInteger(ticks) || ticks < 1)
  throw Error('Expected --seed 1321,1322 --scale 4 --ticks 2400 [--compare]');
for (const seed of seeds) {
  const host = await startChrome({ seed, scale, habitat: 'archipelago', controller: 'adaptive' }, { intervene: study });
  try {
    console.log(JSON.stringify(await host.intervene({ ticks, compare: values.compare })));
  } finally {
    await host.dispose();
  }
}
