#!/usr/bin/env node
// Full WebGPU survey. --ticks is additional simulated time after a resume.
// Each row covers (previous tick, tick]. banks[0] is outside major banks.
// Exposures, meals and deaths use the starting location of the step. Stocks,
// births and live crossings use the new positions. No bank labels enter physics.
// births includes sprouts. originalExits counts the opening cohort's first
// exit only. originalUnmoved means alive continuously in the original area.
// Duration maxima include earlier intervals but never time before this run.
// Fixed metrics require an actual stationary rock grip at step opening.
// fixedCatches counts filter interceptions (including debris and partial
// shares). fixedFilterMeals measures energy absorbed, possibly from older
// cargo. The longest holder is not necessarily the animal doing the feeding.
// Only loose plankton contribute to grain counts. 'eaten' means the last
// share left the water by mouth or filter. 'expired' can include leftovers.
// A surviving grain can leave and return repeatedly.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { openReviewWriter } from './review-writer.mjs';
import { browserScales } from '../sim-server/public/observatory/dimensions.mjs';

const { values } = parseArgs({ options: {
  seed: { type: 'string' }, rules: { type: 'string' }, scale: { type: 'string' },
  ticks: { type: 'string', default: '6000' }, interval: { type: 'string', default: '500' },
  resume: { type: 'string' }, record: { type: 'string' },
} });
const { resume, record } = values;
const seed = Number(values.seed ?? 3396761542), rules = Number(values.rules ?? 177);
const scale = Number(values.scale ?? 4), ticks = Number(values.ticks), interval = Number(values.interval);
if (![ticks, interval].every(n => Number.isSafeInteger(n) && n > 0) ||
    !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff ||
    ![176, 177].includes(rules) || !browserScales('archipelago').includes(scale) ||
    (resume && ['seed', 'rules', 'scale'].some(k => k in values)))
  throw new Error('Choose --resume WORLD.ngz or --seed UINT32 --rules 176|177 --scale N, plus positive --ticks and --interval.');

const options = resume ? { resume } : { seed, scale, rules, controller: 'adaptive', habitat: 'archipelago' };
const host = await startChrome(options, {
  async intervene(w, steps) {
    const { bankAt, count } = w.referenceBanks;
    const at = p => bankAt(p.x, p.y);
    const banks = Array.from({ length: count + 1 }, () => ({
      residents: 0, cells: 0, births: 0, sprouts: 0, deaths: 0, entries: 0, exits: 0,
      originalUnmoved: 0, originalExits: 0, residentTicks: 0, longestStay: 0,
      fixedTicks: 0, driftingTicks: 0, longestHold: 0, holder: null,
      filterTicks: 0, filterMeals: 0, fixedFilterTicks: 0, fixedFilterMeals: 0, fixedCatches: 0,
      grains: 0, grainTicks: 0, newGrains: 0, grainEntries: 0, grainExits: 0, eaten: 0, expired: 0,
    }));
    if (!w.shelterSurvey) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      const { DEPLOYED } = await import('./full-sim/js/engine/filterShape.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw new Error('Three workers required.');
      w.shelterSurvey = { bodies: new Map(), grains: new Map(), holds: new WeakMap(), DEPLOYED };
    }
    const { bodies, grains, holds, DEPLOYED } = w.shelterSurvey;
    const from = w.tick, births = w.births, deaths = w.deaths;
    function enroll(initial) {
      for (const b of w.population) if (!bodies.has(b)) {
        const bank = at(b.observation.path);
        bodies.set(b, { bank, original: initial, since: w.tick, meals: b.filterWeb?.meals ?? 0, caught: b.filterWeb?.caught ?? 0 });
        if (!initial) {
          banks[bank].births++;
          if (b.pollenParentId != null) banks[bank].sprouts++;
        }
      }
      // Follow surviving loose plankton by object identity, including partially
      // eaten grains. The first visible position can be after an initial drift.
      for (const p of w.state.particles) if (p.planktonEnergy !== undefined && !grains.has(p) && !p.isEaten && p.life > 0) {
        const bank = at(p.pos);
        grains.set(p, bank);
        if (!initial) banks[bank].newGrains++;
      }
    }
    if (!steps) enroll(true);
    const previous = banks.map(() => ({ residents: 0, grains: 0 }));
    for (const r of bodies.values()) previous[r.bank].residents++;
    for (const bank of grains.values()) previous[bank].grains++;
    for (let i = 0; i < steps; i++) {
      // Filtration precedes reef contact resolution. Count real purchase at
      // the opening pose, once per body even if several grippers are latched.
      for (const [b, r] of bodies) {
        const row = banks[r.bank];
        row.residentTicks++;
        row.longestStay = Math.max(row.longestStay, w.tick + 1 - r.since);
        let fixed = false, drifting = false;
        if (b.reefGrips || w.tick === from) for (const p of b.massPoints) {
          const c = p.reefContact;
          if (!c?.gripped) continue;
          if (!c.fixed) { drifting = true; continue; }
          fixed = true;
          let h = holds.get(p);
          if (!h || h.rock !== c.id || h.last !== w.tick - 1) {
            h = { rock: c.id, start: w.tick };
            holds.set(p, h);
          }
          h.last = w.tick;
          const duration = w.tick - h.start + 1;
          if (duration > row.longestHold) {
            row.longestHold = duration;
            row.holder = { id: b.id, rock: c.id, start: h.start };
          }
        }
        r.fixed = fixed;
        if (fixed) row.fixedTicks++;
        if (drifting) row.driftingTicks++;
        if (b.filterWeb?.a >= 0 && b.filterWeb.integrity >= DEPLOYED) {
          row.filterTicks++;
          if (fixed) row.fixedFilterTicks++;
        }
      }
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw new Error('WebGPU device lost.');
      for (const [b, r] of bodies) {
        const row = banks[r.bank], web = b.filterWeb;
        if (web) {
          row.filterMeals += web.meals - r.meals;
          if (r.fixed) {
            row.fixedFilterMeals += web.meals - r.meals;
            row.fixedCatches += web.caught - r.caught;
          }
          r.meals = web.meals;
          r.caught = web.caught;
        }
        if (!w.living.has(b.id)) {
          row.deaths++;
          bodies.delete(b);
          continue;
        }
        const next = at(b.observation.path);
        if (next === r.bank) continue;
        row.exits++;
        if (r.original) row.originalExits++;
        r.original = false;
        r.bank = next;
        r.since = w.tick;
        banks[next].entries++;
      }
      for (const [p, bank] of grains) {
        const row = banks[bank];
        row.grainTicks++;
        if (p.isEaten || p.life <= 0) {
          if (p.isEaten) row.eaten++;
          else row.expired++;
          grains.delete(p);
          continue;
        }
        const next = at(p.pos);
        if (next === bank) continue;
        row.grainExits++;
        banks[next].grainEntries++;
        grains.set(p, next);
      }
      enroll(false);
    }
    for (const [b, r] of bodies) {
      banks[r.bank].residents++;
      banks[r.bank].cells += b.massPoints.length;
      if (r.original) banks[r.bank].originalUnmoved++;
    }
    for (const bank of grains.values()) banks[bank].grains++;
    const total = { longestStay: 0, longestHold: 0, holder: null };
    for (const [i, r] of banks.entries()) {
      if (r.residents !== previous[i].residents + r.births + r.entries - r.deaths - r.exits ||
          r.grains !== previous[i].grains + r.newGrains + r.grainEntries - r.grainExits - r.eaten - r.expired)
        throw new Error('Census mismatch at bank ' + i);
      if (r.longestHold > total.longestHold) Object.assign(total, { longestHold: r.longestHold, holder: r.holder });
      total.longestStay = Math.max(total.longestStay, r.longestStay);
      for (const k of Object.keys(r)) if (k !== 'longestStay' && k !== 'longestHold' && k !== 'holder')
        total[k] = (total[k] ?? 0) + r[k];
    }
    if (total.births !== w.births - births || total.deaths !== w.deaths - deaths || total.residents !== w.population.length)
      throw new Error('World census mismatch');
    let liveGrains = 0;
    for (const p of w.state.particles)
      if (p.planktonEnergy !== undefined && !p.isEaten && p.life > 0) liveGrains++;
    if (total.grains !== liveGrains || total.grainEntries !== total.grainExits || total.entries !== total.exits)
      throw new Error('World inventory or crossing mismatch');
    return { from, tick: w.tick, living: total.residents, cells: total.cells, worldBirths: w.births, worldDeaths: w.deaths, total, banks };
  },
});
let writer;
try {
  if (![176, 177].includes(host.rules) || host.habitat !== 'archipelago' || !Number.isSafeInteger(host.tick + ticks))
    throw new Error('Choose a rules 176 or 177 Archipelago and a safe end tick.');
  if (record) writer = await openReviewWriter(record);
  const until = host.tick + ticks;
  for (let steps = 0; ; steps = Math.min(interval, until - host.tick)) {
    const row = await host.intervene(steps);
    host.tick = row.tick;
    console.log(JSON.stringify({ seed: host.seed, scale: host.scale, rules: host.rules, ...row }));
    if (writer) await writer.capture(host);
    if (host.tick === until) break;
  }
  if (writer) await writer.finish();
} catch (error) {
  await writer?.abort();
  throw error;
} finally {
  await host.dispose();
}
