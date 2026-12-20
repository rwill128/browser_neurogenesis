// Record the basal price at each cell, in the exposure it actually paid.
// Residence uses whole-animal centers. A straddling body can therefore
// appear in one residence band while paying costs in two or three bands.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { collectionRate, reclaimCapacity, RECYCLING_RULES } from '../sim-server/public/full-sim/js/classes/recycling.mjs';
import { RENEWAL_RULES } from '../sim-server/public/full-sim/js/classes/renewal.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { depthBand, depthCensus, residence } from './audit-depth.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

function sample(rules) {
  // Count a cell only once per band, without retaining discarded organs.
  return { seen: new WeakSet(), short: new WeakSet(), row: {
    cells: 0, updates: 0, demand: 0, reused: 0, externalDemand: 0, delivered: 0, unmet: 0,
    shortageCells: 0, shortageUpdates: 0, chargedOnShortage: 0,
    captured: 0, uncollected: 0, overflow: 0, stockChange: 0,
    charged: 0, without: 0, cheaper: 0, dearer: 0,
    ...(rules >= RENEWAL_RULES && { renewalMaterial: 0, renewalWork: 0 }),
  } };
}
function measure({ row, seen, short }, p, trait, before, after, dt, reused, charged, raw, supplied,
  renewalMaterial, renewalWork) {
  const fresh = dt * (1 - reused), delivered = fresh * supplied;
  const processed = dt * reused + delivered;
  const captured = collectionRate(trait) * processed;
  if (!seen.has(p)) { seen.add(p); row.cells++; }
  row.updates++;
  row.demand += dt;
  row.reused += reused * dt;
  row.externalDemand += fresh;
  row.delivered += delivered;
  row.unmet += fresh - delivered;
  row.captured += captured;
  row.uncollected += processed - captured;
  row.overflow += Math.max(0, before - renewalMaterial - dt * reused + captured - reclaimCapacity(trait));
  // The stock debit is an amount. Work is a rate included in charged.
  if (row.renewalMaterial !== undefined) {
    row.renewalMaterial += renewalMaterial;
    row.renewalWork += dt * renewalWork;
  }
  // Sum only in-cell changes at the charged tile. Migrating cells carry
  // their previous stocks across bands. Death and shedding are separate.
  row.stockChange += after - before;
  if (supplied < 1 && fresh > 0) {
    if (!short.has(p)) { short.add(p); row.shortageCells++; }
    row.shortageUpdates++;
    row.chargedOnShortage += charged * dt;
  }
  row.charged += charged * dt;
  row.without += raw * dt;
  if (charged < raw) row.cheaper++;
  if (charged > raw) row.dearer++;
}

// R119 reports synchronously with implicit full supply. R120 can settle
// after the point moved or left the mesh. Only the billing tile is valid.
export function recyclingExposures(w) {
  const f = w.fluid;
  const shelf = sample(w.rules), slope = sample(w.rules), offshore = sample(w.rules);
  const bands = { shelf, slope, offshore };
  function observe(p, trait, before, after, dt, reused, charged, raw, supplied = 1, tile,
    renewalMaterial = 0, renewalWork = 0) {
    if (tile === undefined && w.rules === RECYCLING_RULES)
      tile = f.IX(Math.floor(p.pos.x/f.scaleX), Math.floor(p.pos.y/f.scaleY));
    if (!(supplied >= 0 && supplied <= 1) || f.depthField[tile] === undefined)
      throw Error('Invalid recycling delivery or missing billing tile');
    measure(bands[depthBand(f.depthField[tile])], p, trait, before, after, dt, reused, charged, raw, supplied,
      renewalMaterial, renewalWork);
  }
  return { exposures: { shelf: shelf.row, slope: slope.row, offshore: offshore.row }, observe };
}

function distribution(w) {
  const values = w.population.map(b => b.surfaceGenes.recycling).sort((a,b) => a-b);
  return { living: values.length, sum: values.reduce((s,v) => s+v,0),
    median: values.length ? (values[values.length >> 1]+values[(values.length-1) >> 1])/2 : null };
}

export async function auditRecycling(w, ticks, onBirth) {
  assert.ok(w.rules >= RECYCLING_RULES && Number.isSafeInteger(ticks) && ticks >= 0);
  const f = w.fluid, grid = w.state.spatialGrid, start = w.tick;
  const depth = p => f.depthField[f.IX(Math.floor(p.x/f.scaleX),Math.floor(p.y/f.scaleY))];
  const band = b => depthBand(depth(b.observation.path));
  const { exposures, observe } = recyclingExposures(w);
  const history = residence(w), initial = depthCensus(w), opening = distribution(w);
  const visits = new Map(), kids = [];
  assert.ok(!('observeRecycling' in grid || 'quoteMaintenance' in grid || 'expressRecycling' in grid));
  Object.defineProperty(grid, 'observeRecycling', { configurable: true,
    value(b, p, trait, before, after, dt, reused, _price, charged, raw, supplied = 1, tile,
      renewalMaterial = 0, renewalWork = 0) {
      observe(p, trait, before, after, dt, reused, charged, raw, supplied, tile, renewalMaterial, renewalWork);
      const v = visits.get(b.id);
      if (v?.sample) measure(v.sample, p, trait, before, after, dt, reused, charged, raw, supplied,
        renewalMaterial, renewalWork);
    } });
  try {
    for (let t=0; t<ticks; t++) {
      await advance(w, !!f.solver);
      history.observe();
      for (const b of w.population) if (b.observation.tick === w.tick) {
        const parent = visits.get(b.parentBodyId);
        if (parent) parent.record.children.push({ tick: w.tick, id: b.id, band: band(b), direct: b.pollenParentId == null });
        if (band(b) === 'offshore') {
          const first = sample(w.rules);
          const v = { tick: w.tick, id: b.id, direct: b.pollenParentId == null, parent: b.parentBodyId,
            paid: b.provisions.fromParent, cellCount: b.massPoints.length, initial: b.creatureEnergy,
            trait: b.surfaceGenes.recycling, depth: depth(b.observation.path), first600: first.row, children: [] };
          visits.set(b.id, { record: v, sample: first });
          kids.push(v);
        }
        if (onBirth) await onBirth(b,band(b));
      }
      for (const [id,entry] of visits) {
        const v = entry.record;
        const b = w.living.get(id);
        if (!b) { v.died = w.tick; visits.delete(id); continue; }
        if (!v.left && band(b) !== 'offshore') v.left = w.tick;
        v.last = { tick: w.tick, light: b.energyGainedFromPhotosynthesis, eating: b.energyGainedFromEating,
          prey: b.energyGainedFromPredation, seeds: b.observation.seedIntake, energy: b.creatureEnergy };
        if (w.tick - v.tick === 600) {
          v.at600 = v.last;
          entry.sample = null;
        }
      }
    }
  } finally { delete grid.observeRecycling; }
  const activity = history.finish();
  assert.equal(kids.length, activity.offshore.direct + activity.offshore.sprouts);
  return { seed: w.seed, rules: w.rules, scale: w.scale, start, end: w.tick, initial, after: depthCensus(w),
    opening, closing: distribution(w), activity, exposures, kids, digest: await digest(w) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: { resume: { type: 'string' }, ticks: { type: 'string' },
    'native-gpu': { type: 'boolean' }, expect: { type: 'string' }, help: { type: 'boolean' } } });
  if (v.help || !v.resume) {
    console.log('node scripts/audit-recycling.mjs --resume WORLD.ngz [--ticks 7200] [--native-gpu] [--expect END_DIGEST]');
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
      const result = await auditRecycling(w, Number(v.ticks ?? 7200));
      if (v.expect) assert.equal(result.digest, v.expect);
      console.log(JSON.stringify(result));
    } finally { w.dispose(); }
  }
}
