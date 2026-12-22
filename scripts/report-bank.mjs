#!/usr/bin/env node
// Summarize one independent replay per input. Crossing counts include returns.
// Gains are attributed to the bank at the start of the step, even on exit.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';

function median(values) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const i = values.length >> 1;
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}

export function reportBank(rows) {
  if (rows.length < 2) throw new Error('Need the initial census and at least one interval.');
  const first = rows[0], last = rows.at(-1);
  const lastExit = new Map(), dead = new Set();
  let previous = first;
  for (const r of rows) {
    if (['rules', 'bank', 'scale', 'treatment', 'seed'].some(k => r[k] !== first[k]) ||
        (r !== first && r.tick <= previous.tick)) throw new Error('Mixed or unordered replays.');
    if (r.residents !== previous.residents + r.births + r.sprouts + r.entries - r.exits - r.deaths.length ||
        r.residents !== r.bodies.length || r.exits !== r.departures.length)
      throw new Error('Population mismatch at tick ' + r.tick);
    for (const event of r.departures) lastExit.set(event.id, event);
    for (const event of r.outsideDeaths) {
      if (dead.has(event.id) || lastExit.get(event.id)?.tick !== event.exit || event.tick <= event.exit)
        throw new Error('Unmatched death at tick ' + event.tick);
      dead.add(event.id);
    }
    previous = r;
  }
  const sum = key => rows.reduce((total, r) => total + r[key], 0);
  const food = sum('eaten'), light = sum('light') - sum('overflow'), prey = sum('prey');
  const pairs = rows.flatMap(r => r.comparisons);
  const outside = rows.flatMap(r => r.outsideDeaths);
  const measured = outside.every(d => Number.isFinite(d.depth) && Number.isFinite(d.maxDepth));
  const offshore = outside.filter(d => d.depth >= .82);
  let depth;
  if (first.depth) {
    depth = {};
    for (const name of ['shelf', 'slope', 'offshore']) {
      const totals = depth[name] = {};
      for (const k of Object.keys(first.depth[name]))
        totals[k] = rows.reduce((n, r) => n + r.depth[name][k], 0);
    }
    for (const key of ['births', 'deaths']) {
      const world = key === 'births' ? 'worldBirths' : 'worldDeaths';
      if (Object.values(depth).reduce((n, d) => n + d[key], 0) !== last[world] - first[world])
        throw new Error('Depth census mismatch for ' + key);
    }
  }
  const has = (b, type) => b.nodes.includes(type);
  const lightLed = last.bodies.filter(b => b.light > 0 && b.light >= Math.max(b.eat, b.prey));
  const mouth = b => has(b, NodeType.EATER);
  const leaf = b => has(b, NodeType.PHOTOSYNTHETIC);
  return {
    seed: first.seed, scale: first.scale, rules: first.rules, bank: first.bank, treatment: first.treatment,
    from: first.tick, to: last.tick, start: first.residents, end: last.residents,
    firstEmpty: first.residents ? rows.find(r => r.firstEmpty != null)?.firstEmpty ?? null : first.tick,
    births: sum('births'), sprouts: sum('sprouts'), entries: sum('entries'), exits: sum('exits'),
    deathsInside: rows.reduce((n, r) => n + r.deaths.length, 0),
    distinctDepartures: lastExit.size, eastwardWaterAtLastExit: [...lastExit.values()].filter(e => e.vx > 0).length,
    deathsOutside: dead.size, depletedOutside: outside.filter(d => d.cause === 'energy_depleted').length,
    reachedDeepBeforeDeath: measured ? outside.filter(d => d.maxDepth >= .82).length : null,
    deepAtDeath: measured ? offshore.length : null,
    depletedAtDepth: measured ? offshore.filter(d => d.cause === 'energy_depleted').length : null,
    depth,
    medianTicksToDeathOutside: median(outside.map(d => d.tick - d.exit)),
    pairedWindows: pairs.length, pairedBodies: new Set(pairs.map(p => p.id)).size,
    medianFoodBefore: median(pairs.map(p => p.before.food)), medianFoodAfter: median(pairs.map(p => p.after.food)),
    medianUpkeepBefore: median(pairs.map(p => p.before.upkeep).filter(Number.isFinite)),
    medianUpkeepAfter: median(pairs.map(p => p.after.upkeep).filter(Number.isFinite)),
    lowerFoodAfter: pairs.filter(p => p.before.food > p.after.food).length,
    lowerReserveChangeAfter: pairs.filter(p => p.before.reserve > p.after.reserve).length,
    light, food, prey, mouthPlankton: sum('plankton'), mouthDebris: sum('debris'),
    seedFood: sum('seeds'), nectar: sum('nectar'), filter: sum('filter'),
    residentTicks: sum('residentTicks'), lastLightLed: lightLed.length, lastLightLedWithMouth: lightLed.filter(mouth).length,
    lastLightLedThatAte: lightLed.filter(b => b.eat > 0).length,
    lastMouthAndLeaf: last.bodies.filter(b => leaf(b) && mouth(b)).length,
    lastMouthOnly: last.bodies.filter(b => !leaf(b) && mouth(b)).length,
    lastLeafOnly: last.bodies.filter(b => leaf(b) && !mouth(b)).length,
  };
}

// Each row contains the census at its tick and totals since the preceding
// census. An empty bank has no resident mean, even while grains accumulate.
export function bankSeries(rows) {
  const lines = ['tick,residents,alive_outside,original_inside,original_outside,births,sprouts,entries,exits,' +
    'deaths_inside,deaths_outside,plankton_stock_count,plankton_arrivals,mean_food_multiplier,mean_sky_multiplier,' +
    'light_less_overflow,plankton_bites,debris_bites,filter_meals,seeds,nectar,predation'];
  for (const r of rows) {
    lines.push([r.tick, r.residents, r.away, r.cohort, r.cohortElsewhere, r.births, r.sprouts, r.entries,
      r.exits, r.deaths.length, r.outsideDeaths.length, r.grains, r.arrivals, r.food, r.sun,
      r.light - r.overflow, r.plankton, r.debris, r.filter, r.seeds, r.nectar, r.prey]
      .map(value => value == null ? '' : Math.round(value * 10000) / 10000).join(','));
  }
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { positionals: files, values } = parseArgs({ allowPositionals: true, options: { series: { type: 'boolean' } } });
  if (!files.length || (values.series && files.length !== 1))
    throw new Error('Expected replay-bank JSONL files, or --series with a single replay.');
  for (const file of files) {
    const rows = readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
    const report = reportBank(rows);
    console.log(values.series ? bankSeries(rows) : JSON.stringify(report));
  }
}
