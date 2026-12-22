#!/usr/bin/env node
// Run a full Tidelands world. Observe complete water ↔ land transitions
// without equating a centre crossing or birth on a beach with walking.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { openReviewWriter } from './review-writer.mjs';
import { browserScales } from '../sim-server/public/observatory/dimensions.mjs';

const { values } = parseArgs({ options: {
  seed: { type:'string', default:'1321' }, scale: { type:'string', default:'4' },
  ticks: { type:'string', default:'6000' }, interval: { type:'string', default:'500' },
  record: { type:'string' },
} });
const seed = Number(values.seed), scale = Number(values.scale);
const ticks = Number(values.ticks), interval = Number(values.interval);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || !browserScales('tidelands').includes(scale) ||
    ![ticks, interval].every(n => Number.isSafeInteger(n) && n > 0)) throw Error('Invalid survey range.');

const host = await startChrome({ seed, scale, rules:177, habitat:'tidelands', controller:'adaptive' }, {
  async intervene(w, steps) {
    if (!w.shoreSurvey) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      const { location } = await import('./observatory/shoreLife.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Three workers required.');
      w.shoreSurvey = { location, last: new Map() };
    }
    const { location, last } = w.shoreSurvey;
    const start = w.tick, before = w.births, dead = w.deaths;
    const stats = () => ({ living:0, planted:0, muscles:0, cells:0, births:0, deaths:0, maxGen:0 });
    const sites = { water:stats(), shore:stats(), land:stats() };
    const crossings = [];
    for (let t=steps ? 1 : 0; t<=steps; t++) {
      if (t) {
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('WebGPU lost.');
      }
      for (const [b,r] of last) if (!w.living.has(b.id)) {
        sites[r.site].deaths++;
        last.delete(b);
      }
      for (const b of w.population) {
        const { zone:site, planted:feet } = location(w.fluid, b.massPoints);
        const row = sites[site];
        let r = last.get(b);
        if (!r) {
          if (w.tick) row.births++;
          last.set(b, r = { site });
        }
        r.site = site;
        if (site !== 'shore') {
          if (r.side && site !== r.side) {
            const {x,y} = b.getAveragePosition();
            crossings.push({ id:b.id, tick:w.tick, from:r.side, left:r.seen, to:site, x, y, feet });
          }
          r.side = site;
          r.seen = w.tick;
        }
        if (t === steps) {
          row.living++;
          row.maxGen = Math.max(row.maxGen,b.generation);
          row.cells += b.massPoints.length;
          if (feet) row.planted++;
          if (b.springs.some(s=>s.contractility>0)) row.muscles++;
        }
      }
    }
    if (last.size !== w.population.length || Object.values(sites).reduce((n,r)=>n+r.births,0) !== w.births-before ||
        Object.values(sites).reduce((n,r)=>n+r.deaths,0) !== w.deaths-dead) throw Error('Population census mismatch');
    return { start, tick:w.tick, births:w.births, deaths:w.deaths, population:w.population.length, sites, crossings };
  },
});
try {
  const film = values.record && await openReviewWriter(values.record);
  for (let steps=0; ; steps=Math.min(interval,ticks-host.tick)) {
    const row = await host.intervene(steps);
    host.tick = row.tick;
    console.log(JSON.stringify({seed,scale,...row}));
    if (film) await film.capture(host);
    if (host.tick===ticks) break;
  }
  if (film) await film.finish();
} finally { await host.dispose(); }
