#!/usr/bin/env node
// Observe each admission, even if the animal dies between summaries. Keep
// private worlds unmodified and follow both parents of germinated seeds.
import { createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { startChrome } from './webgpu-world.mjs';

const [dir, ...args] = process.argv.slice(2);
const [seed, ticks = 12000, scale = 4, rules = 201] = args.map(Number);
if (!dir || ![seed, ticks, scale, rules].every(Number.isSafeInteger) || ticks < 1 || ![200, 201].includes(rules))
  throw Error('Usage: node scripts/survey-shaft-forks.mjs NEW_DIR SEED [TICKS SCALE RULES]');
const settings = { seed, scale, rules, habitat: 'tidelands', controller: 'adaptive' };
const saves = process.env.FORK_SAVES === '1';
await mkdir(dir);
const host = await startChrome(settings, {
  async intervene(w, { until, saves }) {
    if (!w.forkSurvey) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      const { tissueName, pointColor } = await import('./observatory/tissues.mjs');
      const { wrapDelta } = await import('./full-sim/js/engine/topology.mjs');
      const { forkStats } = w.rules >= 201 ? await import('./full-sim/js/engine/shaftForks.mjs') : {};
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Workers unavailable');
      const s = w.forkSurvey = { carriers: new Map(), active: new Set(), frames: [], births: 0,
        milestones: new Set(), cellTicks: 0, founders: w.population.length };

      function pose(b, stats) {
        const { x, y } = b.massPoints[0].pos;
        const tags = new Map(b.blueprintPoints.map(p => [p.policyLocus, p.fork]));
        const cells = b.massPoints.map((p, i) => ({
          x: wrapDelta(p.pos.x - x, w.width), y: wrapDelta(p.pos.y - y, w.height),
          r: p.radius, role: tissueName(p), color: pointColor(p),
          junction: stats.junctions.find(j => j.living === i)?.depth,
          site: tags.get(p.policyOrigin),
        }));
        const edges = b.springs.map(l => [b.massPoints.indexOf(l.p1), b.massPoints.indexOf(l.p2)]);
        s.frames.push({ id: b.id, tick: w.tick, live: stats.live, depth: stats.liveDepth, cells, edges });
      }

      s.admit = b => {
        s.births++;
        const parent = b.parentBodyId, pollen = b.pollenParentId;
        const born = b.observation.tick;
        if (born !== w.tick) throw Error('Late admission');
        const stats = forkStats?.(b, true);
        const carries = stats?.forks > 0;
        const loci = stats?.junctions.map(j => b.blueprintPoints[j.index].policyLocus) ?? [];
        for (const id of [parent, pollen]) {
          const p = s.carriers.get(id);
          if (p) p.children.push({ id: b.id, born, carries, pollen: id === pollen,
            shared: p.loci.filter(l => loci.includes(l)).length });
        }
        if (!carries) return;
        const mutation = b.planChange?.shaftFork;
        const row = { id: b.id, born, gen: b.generation, parent, pollen, mutation, plan: b.blueprintPoints.length,
          forks: stats.forks, depth: stats.depth, loci, peak: 0, peakDepth: 0, liveTicks: 0, children: [] };
        s.carriers.set(b.id, row);
        s.active.add(b.id);
      };

      s.sample = () => {
        for (const id of s.active) {
          const row = s.carriers.get(id), b = w.living.get(id);
          if (!b) {
            row.died = w.tick;
            s.active.delete(id);
            continue;
          }
          const stats = forkStats(b, true);
          const age = w.tick - row.born;
          if (stats.live) row.liveTicks++;
          // Save the actual pose, even if shedding later erases a branch.
          if (!age || stats.liveDepth > row.peakDepth || stats.live > row.peak ||
              (row.mutation && age === 300)) pose(b, stats);
          row.peak = Math.max(row.peak, stats.live);
          row.peakDepth = Math.max(row.peakDepth, stats.liveDepth);
          row.live = stats.live;
          if (!saves || !stats.live || !row.mutation) continue;
          const kind = stats.liveDepth > 1 ? 'recursive' : row.mutation.copies > 1 && stats.live > 1 ? 'repeated' : 'single';
          if (s.milestones.has(kind)) continue;
          s.milestones.add(kind);
          (s.save ??= []).push({ id, kind });
        }
      };
    }
    const s = w.forkSurvey;
    while (w.tick < until && !s.save) {
      const tick = w.tick + 1, births = w.births;
      for (const b of w.population) s.cellTicks += b.massPoints.length;
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver || w.tick !== tick) throw Error('Lost GPU or tick');
      if (w.births !== births) {
        for (const b of w.population) if (b.observation.tick === tick) s.admit(b);
        if (s.births !== w.births) throw Error('Incomplete birth census at ' + tick);
      }
      s.sample();
    }
    const frames = s.frames, save = s.save;
    s.frames = [];
    s.save = undefined;
    return { tick: w.tick, pop: w.population.length, founders: s.founders, births: w.births,
      deaths: w.deaths, physics: w.state.instabilityTelemetry.totalPhysicsRemoved,
      maxGeneration: w.maxGeneration, cellTicks: s.cellTicks, events: w.state.mutationStats,
      carriers: [...s.carriers.values()], frames, save };
  },
});
try {
  if (host.rules !== rules || host.seed !== seed || host.tick !== 0) throw Error('Unexpected world');
  let tick = 0, seconds = 0;
  while (tick < ticks) {
    const start = performance.now();
    const data = await host.intervene({ until: Math.min(ticks, tick + 600), saves });
    seconds += (performance.now() - start) / 1000;
    tick = data.tick;
    const { carriers, frames, events, ...summary } = data;
    const path = dir + '/' + tick;
    await writeFile(path + '.json', JSON.stringify({ ...settings, seconds, ...data }), { flag: 'wx' });
    console.log(JSON.stringify({ ...summary, seed, seconds, carriers: carriers.length,
      mutated: carriers.filter(b => b.mutation).length, repeated: carriers.filter(b => b.mutation?.copies > 1).length,
      recursive: carriers.filter(b => b.peakDepth > 1).length, parents: carriers.filter(b => b.children.length).length }));
    if (data.save) await pipeline(host.stream(true), createWriteStream(path + '.ngz', { flags: 'wx' }));
  }
} finally {
  await host.dispose();
}
