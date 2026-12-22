#!/usr/bin/env node
// Follow a pedigree through a complete production continuation. No grid
// hooks, policy overrides or additional random draws are needed.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { incidentLight } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { PATH_RULES } from '../sim-server/public/observatory/lifePath.mjs';
import { effectiveLight } from '../sim-server/public/observatory/epochs.mjs';
import { depthBand, offshoreVisits } from './audit-depth.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage = `Usage: node scripts/audit-offshore-family.mjs --resume WORLD.ngz --id ID --ticks N [--native-gpu] [--expect END_DIGEST]

Follow the focal animal and demonstrable descendants via either parent.
The opening family is a lower bound. Missing earlier parent links cannot
be inferred from a founder, a form or a shared location. A birth counts
when a child enters the population, including after a parent's death.

Each live reading uses the current center at a completed tick. Offshore
means depth >= .82. Regions are the named areas, not reference banks.
Local chains require a direct birth in the parent's region and uninterrupted
offshore residence there from enrollment through the birth. The first
member may predate the window. The from-birth chain excludes that prefix.
Seed journeys do not prove continuous residence.

Opening intake is lifetime gross intake at enrollment. Window changes
include the final step of a dying body. Individual offshore visits only
measure gains between two live offshore readings. Food includes loose
plankton and detritus together, with seed intake reported separately.`;

// Records retain short consecutive maternal histories. A seed also keeps
// both parents' immediate pedigrees, sometimes bridging a deceased donor.
// Admitted IDs increase, so sorting the child endpoints visits parents
// first even when living bodies have been reordered by the solver.
function extendPedigree(via, bodies) {
  const links = [];
  function add(parent, child) {
    if (parent != null && child != null && parent < child) links.push([parent, child]);
  }
  function read(record, parent, donor) {
    add(parent, record.id);
    add(donor, record.id);
    const a = record.observation?.ancestors;
    if (a?.length && a.at(-1).id === parent)
      for (let i = 1; i < a.length; i++) add(a[i - 1].id, a[i].id);
  }
  for (const b of bodies) {
    read(b, b.parentBodyId, b.pollenParentId);
    for (const p of b.seedParents ?? []) read(p, p.descent?.parents?.[0], p.descent?.parents?.[1]);
  }
  links.sort((a, b) => a[1] - b[1]);
  for (const [parent, child] of links) if (via.has(parent)) {
    if (!via.has(child)) via.set(child, new Set());
    via.get(child).add(parent);
  }
}

function intake(b) {
  const seeds = b.observation.seedIntake ?? 0;
  return {
    light: b.energyGainedFromPhotosynthesis, food: b.energyGainedFromEating - seeds, seeds,
    prey: b.energyGainedFromPredation, transferred: b.energyTransferredToOffspring ?? 0,
    baseIncludingShell: b.energyCostFromBaseNodes, growth: b.totalGrowthEnergySpent ?? 0,
  };
}

function location(w, b) {
  const { x, y } = b.observation.path, f = w.fluid;
  const i = f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
  const depth = w.state.depthField[i];
  return { tick: w.tick, x, y, depth, offshore: depthBand(depth) === 'offshore',
    region: w.regions.areas[b.observation.regionId].name, reserve: b.creatureEnergy, cells: b.massPoints.length };
}

// Include both enrollment and the final living reading. A center can sit
// in a different depth band from some of its tissue. Neither light nor
// nutrient here is an estimate of what was actually earned earlier.
function recordExposure(w, b, r, here) {
  const f = w.fluid, e = r.exposure;
  const sky = effectiveLight(w);
  e.readings++;
  if (here.offshore) e.offshore++;
  if (here.region !== r.first.region || !here.offshore) e.sameOffshoreRegion = false;
  e.minDepth = Math.min(e.minDepth, here.depth);
  e.maxDepth = Math.max(e.maxDepth, here.depth);
  let all = true;
  for (const p of b.massPoints) {
    const { x, y } = p.pos, i = f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
    e.cellReadings++;
    if (depthBand(w.state.depthField[i]) === 'offshore') e.offshoreCells++;
    else all = false;
    e.maxCellLight = Math.max(e.maxCellLight, incidentLight(f, w.state.lightField[i], x, y) * sky);
    e.maxCellNutrient = Math.max(e.maxCellNutrient, w.state.nutrientField[i]);
  }
  if (all) e.allCellsOffshore++;
}

// A member carries one link back, rather than an unbounded copy of the
// pedigree. A local chain can start anew with any observed offshore birth.
function longestChain(records, fromBirth) {
  let best = [];
  for (const r of records.values()) {
    if (r.localParent == null) continue;
    const ids = [r.id];
    let p = r;
    while (p.localParent != null) {
      p = records.get(p.localParent);
      if (fromBirth && p.born < p.first.tick) break;
      ids.push(p.id);
    }
    if (ids.length > 1 && ids.length > best.length) best = ids.reverse();
  }
  return best;
}

export function watchOffshoreFamily(w, id) {
  assert.ok(w.habitat === 'archipelago' && w.rules >= PATH_RULES, 'Use an Archipelago save with recorded paths');
  assert.ok(Number.isSafeInteger(id) && id >= 0, 'Select an organism ID');
  const start = w.tick, via = new Map([[id, new Set()]]);
  const records = new Map(), active = new Map(), events = [];
  let tick = start, births = w.births;

  function enroll(b) {
    const first = location(w, b), opening = w.tick === start;
    const parent = b.parentBodyId ?? null, donor = b.pollenParentId ?? null;
    const familyParents = [parent, donor].filter(p => via.has(p));
    const mother = records.get(parent);
    // A seed can drift between release and admission. A dead parent's last
    // pose also cannot establish co-residence at its child's admission.
    const local = !opening && donor === null && first.offshore && mother?.death === null &&
      mother.exposure.sameOffshoreRegion && first.region === mother.first.region;
    const visits = offshoreVisits(w, b.id);
    const r = {
      id: b.id, born: b.observation.tick, generation: b.generation, parent, donor,
      familyParents, opening, first, last: first, death: null, cause: null,
      localParent: local ? parent : null, recycling: b.surfaceGenes?.recycling ?? null,
      openingIntake: intake(b), visits: visits.visits,
      exposure: { readings: 0, offshore: 0, sameOffshoreRegion: true, minDepth: first.depth, maxDepth: first.depth,
        cellReadings: 0, offshoreCells: 0, allCellsOffshore: 0, maxCellLight: 0, maxCellNutrient: 0 },
    };
    records.set(b.id, r);
    active.set(b.id, { b, r, visits });
    recordExposure(w, b, r, first);
    if (!opening && first.offshore) visits.visits[0].start = 'born';
    if (!opening) {
      const posthumous = familyParents.filter(p => {
        const death = records.get(p)?.death;
        return death != null && death < w.tick;
      });
      events.push({ type: 'birth', id: b.id, ...first, parent, donor, route: donor == null ? 'direct' : 'seed',
        familyParents, posthumous, local: !!local });
    }
  }

  function close(b, r) {
    const final = intake(b);
    r.window = Object.fromEntries(Object.keys(final).map(k => [k, final[k] - r.openingIntake[k]]));
  }

  extendPedigree(via, w.population);
  for (const b of w.population) if (via.has(b.id)) enroll(b);
  assert.ok(active.size, 'No demonstrable living family at the opening tick');

  function observe() {
    assert.equal(w.tick, tick + 1, 'Observe each completed tick exactly once');
    tick = w.tick;
    const from = events.length;
    // Keep removed bodies for just this step, so the last paid meal and
    // terminal costs are counted without inventing a new living position.
    for (const [key, { b, r, visits }] of active) {
      visits.sample();
      if (!w.living.has(key)) {
        r.death = tick;
        r.cause = b.unstableReason ?? null;
        close(b, r);
        active.delete(key);
        events.push({ type: 'death', tick, id: key, cause: r.cause, last: r.last });
        continue;
      }
      const here = location(w, b);
      if (here.offshore !== r.last.offshore)
        events.push({ type: here.offshore ? 'enter' : 'leave', id: key, ...here });
      recordExposure(w, b, r, here);
      r.last = here;
    }
    if (w.births !== births) {
      const admitted = w.population.filter(b => b.observation.tick === tick);
      assert.equal(admitted.length, w.births - births, 'Missing an admission');
      births = w.births;
      extendPedigree(via, admitted);
      for (const b of admitted) if (via.has(b.id)) enroll(b);
    }
    return events.slice(from);
  }

  function finish() {
    assert.equal(w.tick, tick, 'Missing final observation');
    for (const { b, r } of active.values()) close(b, r);
    const members = [...records.values()];
    const born = members.filter(r => !r.opening);
    return {
      id, seed: w.seed, rules: w.rules, scale: w.scale, start, end: tick,
      opening: members.length - born.length, alive: active.size, deaths: members.length - active.size,
      direct: born.filter(r => r.donor == null).length, sprouts: born.filter(r => r.donor != null).length,
      bornOffshore: born.filter(r => r.first.offshore).length,
      localDirect: born.filter(r => r.localParent != null).length,
      longestLocal: longestChain(records, false), longestFromBirth: longestChain(records, true),
      // Known but already absent intermediates may have no individual row.
      pedigree: [...via].flatMap(([child, parents]) => Array.from(parents, parent => [parent, child])),
      members, events,
    };
  }
  return { observe, finish };
}

// onEvent(event, world) runs at the completed tick, after GPU settlement.
// A caller saving checkpoints may see multiple events at one tick.
export async function auditOffshoreFamily(w, { id, ticks, onEvent, expect }) {
  assert.ok(Number.isSafeInteger(ticks) && ticks >= 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid tick count');
  const tracker = watchOffshoreFamily(w, id), gpu = !!w.fluid.solver;
  for (let i = 0; i < ticks; i++) {
    await advance(w, gpu);
    const events = tracker.observe();
    if (onEvent) for (const event of events) await onEvent(structuredClone(event), w);
  }
  const result = tracker.finish();
  result.digest = await digest(w);
  if (expect !== undefined) assert.equal(result.digest, expect, 'Unexpected final digest');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, ticks: { type: 'string' }, expect: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (v.help) console.log(usage);
  else {
    if (!v.resume || !v.id || !v.ticks) throw new Error(usage);
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
      console.log(JSON.stringify(await auditOffshoreFamily(w, {
        id: Number(v.id), ticks: Number(v.ticks), expect: v.expect,
      })));
    } finally { w.dispose(); }
  }
}
