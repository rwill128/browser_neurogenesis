#!/usr/bin/env node
// Run once per ruleset with the same seed, size and backend. Rows are cumulative
// from the opening tick, including on resume. A matched seed does not imply
// matched encounters after the first difference between the worlds.
// node scripts/audit-surfaces.mjs --rules 103 --scale 8 --seed 1321 --ticks 6000 --native-gpu
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { link, open, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { layerWork } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { RING_RULES, SECTORS } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { SURFACE_RULES } from '../sim-server/public/full-sim/js/classes/surfaceGenes.mjs';
import { FANG_PASS_RULES } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { LOAD_RULES } from '../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { CIRCULATION_RULES } from '../sim-server/public/full-sim/js/engine/circulation.mjs';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { seedState } from '../sim-server/public/observatory/seed-state.mjs';
import { donorState } from '../sim-server/public/observatory/donor-state.mjs';
import { crossedRegion } from '../sim-server/public/observatory/seedJourney.mjs';
import { footprintHistory } from '../sim-server/public/observatory/surfaceFilm.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { openReviewWriter } from './review-writer.mjs';

const fresh = () => ({ count: 0, energy: 0 });
function add(group, paid) {
  group.count++;
  group.energy += paid;
}

// Compare the price of clearing the actual footprint to the same width on
// the opposite side of this cell. Hold the measured load and hardness fixed.
// This asks whether work would remain, not how an opposite bite would move
// the bodies or how much energy a second attacker could actually receive.
function patchAudit() {
  return {
    contacts: 0, bare: 0, noBudget: 0, noBudgetAtFullReserve: 0, noBudgetBreaches: 0, cellLoss: 0,
    localOnlyClear: 0, oppositeOnlyClear: 0, localOnlyResidual: 0, oppositeOnlyResidual: 0,
    paidLocalOnlyResidual: 0, blockedOppositeOnlyResidual: 0,
    examples: { local: [], opposite: [], noBudget: [] },
  };
}

function comparePatch(totals, tick, a, prey, fang, target, load, paid, budget) {
  const { patch, width, work } = load;
  const { before, after, meanBefore, meanAfter, opposite, count } = patch;
  totals.contacts++;
  if (patch.continuous) {
    const arcs=totals.arcs ??= { compressed:0, maxIntervals:0, totalError:0, maxError:0, subBin:0 };
    arcs.maxIntervals=Math.max(arcs.maxIntervals,(target.ring?.arcs?.length ?? 2)/2);
    if (count<1) arcs.subBin++;
    if (patch.mergeError!==undefined) {
      arcs.compressed++;
      arcs.totalError+=patch.mergeError;
      arcs.maxError=Math.max(arcs.maxError,patch.mergeError);
    }
  }
  if (!before) totals.bare++;
  if (!budget) {
    totals.noBudget++;
    // A same-pass debit can leave space that was unavailable at the
    // opening. This is the actual reserve at this contact, not a cause.
    if (a.creatureEnergy >= a.currentMaxEnergy) totals.noBudgetAtFullReserve++;
    if (before > 0 && !after) totals.noBudgetBreaches++;
  }
  // A patch covers only part of the cell. The summed local thickness loss
  // in loads.totalLoss is different from the loss in whole-cell means.
  totals.cellLoss += meanBefore - meanAfter;
  assert.ok(Math.abs(meanBefore - meanAfter - (before - after) * count / SECTORS) < 1e-12);
  // A completely dulled edge cannot cut or feed on either side.
  if (load.sharpness === 0) return;
  const price = layerWork(width, prey.surfaceGenes.hardness, load.sharpness);
  const here = before * price, there = opposite * price;
  if (work >= here && work < there) totals.localOnlyClear++;
  if (work >= there && work < here) totals.oppositeOnlyClear++;
  let examples;
  if (work > here && work <= there) {
    totals.localOnlyResidual++;
    if (paid > 0) {
      totals.paidLocalOnlyResidual++;
      examples = totals.examples.local;
    }
  } else if (work > there && work <= here) {
    totals.oppositeOnlyResidual++;
    if (budget && !paid) {
      totals.blockedOppositeOnlyResidual++;
      examples = totals.examples.opposite;
    }
  }
  if (!budget && before > 0 && !after) examples = totals.examples.noBudget;
  if (examples && examples.length < 4) examples.push({
    tick, attacker: a.id, victim: prey.id, fang: fang.policyOrigin, locus: target.policyOrigin,
    cell: prey.massPoints.indexOf(target) + 1, x: target.pos.x, y: target.pos.y,
    width, work, paid, localCost: here, oppositeCost: there, ...patch,
  });
}

// A point's identity survives changes to the array of tissues. A replacement
// at the same slot, or an inherited copy in another body, starts a new record.
export function contactLedger(w) {
  const lastMeal = new WeakMap(), lastStrike = new WeakMap();
  const exchanges = { ...fresh(), cells: 0, sameTick: 0, laterSame: 0, laterOther: 0, outsideCore: 0 };
  const loads = w.rules >= LOAD_RULES ? { contacts: 0, closing: 0, core: 0, paid: 0,
    normalWork: 0, frictionWork: 0, totalLoss: 0, totalBreaches: 0, peakSpeed: 0,
    centerSeparating: 0, paidWithCenterSeparating: 0, examples: [] } : null;
  // Reporting bins only. Include contacts that dissipate motion even if
  // there is no room to feed. A core has no projected tip and cannot grip.
  if (loads) loads.coatedTips = [0,.25,.5,.75].map(minHardness=>({
    minHardness, contacts:0, paid:0, neededFriction:0,
  }));
  if (w.rules >= CIRCULATION_RULES) loads.local = { ...fresh(), emptied: 0, largest: 0, examples: [] };
  const footprints = w.rules >= RING_RULES && footprintHistory();
  if (footprints) loads.patches = patchAudit();
  // observeStrike fires synchronously before observeLoad only when the
  // contact has a positive feeding budget. Wear alone need not qualify.
  let fundedLoad;
  function observeLoad(a, prey, fang, target, tooth, load, before, after, paid) {
    loads.contacts++;
    if (!load) {
      assert.equal(paid, 0);
      assert.equal(after, before);
      return;
    }
    loads.closing++;
    if (footprints) {
      assert.equal(load.patch.before, before);
      assert.equal(load.patch.after, after);
      comparePatch(loads.patches, w.tick, a, prey, fang, target, load, paid, fundedLoad === load);
      fundedLoad = undefined;
    }
    if (!tooth.tip) loads.core++;
    else if (before>0) {
      const hardness=prey.surfaceGenes.hardness;
      const bin=loads.coatedTips[Math.min(3, Math.floor(hardness*4))];
      ++bin.contacts;
      if (paid>0) {
        ++bin.paid;
        // At equality the coating is gone but no work remains to draw
        // energy. Keep all earlier strikes and the current pose fixed.
        if (load.normalWork<=before*layerWork(load.width,hardness,load.sharpness)) ++bin.neededFriction;
      }
    }
    if (paid > 0) loads.paid++;
    if (paid > 0 && loads.local) {
      const { available } = load, remaining = target.localReserve;
      assert.ok(available >= paid && remaining >= 0 &&
        Math.abs(available - paid - remaining) <= 1e-12 * Math.max(1, available));
      const local = loads.local;
      add(local, paid);
      if (remaining === 0) local.emptied++;
      local.largest = Math.max(local.largest, paid);
      if (local.examples.length < 8) local.examples.push({ tick: w.tick, attacker: a.id, victim: prey.id,
        cell: prey.massPoints.indexOf(target) + 1, locus: target.policyOrigin, available, paid, remaining });
    }
    loads.normalWork += load.normalWork;
    loads.frictionWork += load.work - load.normalWork;
    loads.totalLoss += before - after;
    loads.peakSpeed = Math.max(loads.peakSpeed, load.closing);
    if (load.centerClosing < 0) {
      loads.centerSeparating++;
      if (paid > 0) loads.paidWithCenterSeparating++;
    }
    if (before > 0 && !after) {
      loads.totalBreaches++;
      if (loads.examples.length < 8) loads.examples.push({ tick: w.tick, attacker: a.id, victim: prey.id,
        before, after, paid, ...load });
    }
  }
  const strikes = w.rules < SURFACE_RULES ? null : {
    ...fresh(), cells: 0, sameTick: 0, laterSame: 0, laterOther: 0,
    potential: 0, blocked: 0, partial: 0, unimpeded: 0, worn: 0, breached: 0,
    motion: { coated: 0, core: 0, saturated: 0, loss: 0, lossWithoutSlide: 0, breaksFromSlide: 0 },
    repeatBreach: 0, repeatBreachByOther: 0, sameTickAfterBreach: fresh(), laterSameAfterBreach: fresh(), laterOtherAfterBreach: fresh(),
    openingsUsedLater: 0, openingsUsedByOtherLater: 0, examples: { same: [], other: [] },
  };
  function repeat(totals, previous, id) {
    if (!previous) totals.cells++;
    else if (previous.tick === w.tick) totals.sameTick++;
    else if (previous.id === id) totals.laterSame++;
    else totals.laterOther++;
  }
  function observeExchange(a, prey, energy, fang, target, distSq, radii) {
    add(exchanges, energy);
    repeat(exchanges, lastMeal.get(target), a.id);
    if (distSq > radii * radii) exchanges.outsideCore++;
    lastMeal.set(target, { tick: w.tick, id: a.id });
  }
  function observeStrike(a, prey, fang, target, paid, before, after, potential,
    tip, fangRadius, normal, lateral, slide, stationary, load) {
    if (footprints) fundedLoad = load;
    if (before > 0 && stationary !== undefined) {
      const m = strikes.motion;
      m.coated++;
      if (!tip) m.core++;
      if (slide === 1) m.saturated++;
      m.loss += before - after;
      m.lossWithoutSlide += before - stationary;
      if (after === 0 && stationary > 0) m.breaksFromSlide++;
    }
    const previousCell = lastStrike.get(target);
    const footprint = footprints && footprints(target, load.patch, w.tick);
    const previous = footprint ? footprint.last : previousCell;
    add(strikes, paid);
    // Cell-level encounter counts remain comparable across rules. Only
    // exact footprint matches can contribute to a later breach or reuse.
    repeat(strikes, previousCell, a.id);
    strikes.potential += potential;
    // Potential is the amount payable here with a bare target under the
    // current state. Summing it does not simulate a world without shell.
    if (!paid) strikes.blocked++;
    else if (paid < potential) strikes.partial++;
    else strikes.unimpeded++;
    if (after < before) strikes.worn++;
    // Carry a breach across any number of intervening contacts at zero.
    // Positive material on arrival closes the previous episode. A zero
    // shell with no observed breach (including at load) proves nothing.
    let opening = before === 0 ? previous?.opening : null;
    const hit = () => ({ tick: w.tick, attacker: a.id, fang: fang.policyOrigin,
      x: target.pos.x, y: target.pos.y, paid, potential, before, after,
      ...(footprint && { patch: { ...load.patch } }) });
    if (before > 0 && after === 0) {
      strikes.breached++;
      if (previous?.after === before && previous.after < previous.before && previous.tick < w.tick) {
        strikes.repeatBreach++;
        if (previous.id !== a.id) strikes.repeatBreachByOther++;
      }
      opening = { hit: hit(), used: false, other: false };
    } else if (opening && paid > 0) {
      if (opening.hit.tick === w.tick) add(strikes.sameTickAfterBreach, paid);
      else {
        const other = opening.hit.attacker !== a.id;
        add(other ? strikes.laterOtherAfterBreach : strikes.laterSameAfterBreach, paid);
        if (!opening.used) strikes.openingsUsedLater++;
        if (other && !opening.other) strikes.openingsUsedByOtherLater++;
        const examples = other ? strikes.examples.other : strikes.examples.same;
        if (examples.length < 4 && !(other ? opening.other : opening.same)) {
          examples.push({ prey: prey.id, locus: target.policyOrigin, type: target.nodeType,
            breach: opening.hit, meal: hit() });
        }
        opening.used = true;
        if (other) opening.other = true;
        else opening.same = true;
      }
    }
    const last = { tick: w.tick, id: a.id, before, after, opening };
    lastStrike.set(target, last);
    if (footprint) footprint.last = last;
  }
  return { exchanges, strikes, loads, observeExchange, observeStrike, observeLoad };
}

const genes = ['coat', 'bias', 'hardness'];
const byGene = make => Object.fromEntries(genes.map(k => [k, make()]));
const birthGroup = surface => ({
  born: 0, eligible600: 0, alive600: 0, sameRegion: 0, unknownRegion: 0,
  inheritance: surface ? { known: 0, differentFromBoth: 0, localKnown: 0, localChanged: 0,
    largestLocalCoatShiftAt600: null, byGene: byGene(() =>
    ({ novel: 0, outsideRange: 0, sumNearestDifference: 0 })) } : null,
});

// Compare a direct child's region to its living parent's at admission.
// For seeds check pollen release vs contact, then launch vs landing vs
// germination. Ignore the handoff gap on the receiving cell. Neither test
// excludes travel between samples. Alleles count as novel if they differ
// from both recorded parents, even if still between the two values.
export function admissions(w) {
  const surface = w.rules >= SURFACE_RULES;
  const direct = birthGroup(surface), sprouted = birthGroup(surface);
  const pending = new Map(), parents = new Map();
  const started = w.tick;
  let births = w.births;
  function remember(b) {
    if (surface) parents.set(b.id, b.surfaceGenes);
  }
  for (const b of w.population) remember(b);
  function admit(b) {
    const seed = b.pollenParentId != null, row = seed ? sprouted : direct;
    const parent = parents.get(b.parentBodyId);
    const donor = seed ? parents.get(b.pollenParentId) : parent;
    row.born++;
    const journey = b.observation.journey;
    const region = w.living.get(b.parentBodyId)?.observation.regionId;
    const known = seed ? !!journey : region != null;
    const local = known && (seed ? !crossedRegion(journey, w.regions) : region === b.observation.regionId);
    if (!known) row.unknownRegion++;
    if (local) row.sameRegion++;
    const due = w.tick + 600;
    if (!pending.has(due)) pending.set(due, []);
    const record = { id: b.id, row };
    pending.get(due).push(record);
    if (!surface || !parent || !donor) return;
    const r = row.inheritance;
    r.known++;
    let novel = false;
    for (const key of genes) {
      const a = parent[key], d = donor[key], v = b.surfaceGenes[key], g = r.byGene[key];
      const diff = Math.min(Math.abs(v - a), Math.abs(v - d));
      g.sumNearestDifference += diff;
      if (diff > 0) { g.novel++; novel = true; }
      if (v < Math.min(a, d) || v > Math.max(a, d)) g.outsideRange++;
    }
    if (novel) r.differentFromBoth++;
    if (local) {
      r.localKnown++;
      if (novel) r.localChanged++;
      // Only the small, immutable recipes need survive to follow-up.
      record.parents = seed ? [parent, donor] : [parent];
    }
  }
  // Illustrative extreme among survivors, chosen by inherited coat change.
  // Current material also depends on cell placement, reserves and wear.
  function example(r, b, sources) {
    const shift = Math.min(...sources.map(g => Math.abs(g.coat - b.surfaceGenes.coat)));
    if (shift <= (r.largestLocalCoatShiftAt600?.shift ?? 0)) return;
    const { tick, path } = b.observation;
    r.largestLocalCoatShiftAt600 = {
      id: b.id, born: tick, tick: w.tick, x: path.x, y: path.y, shift,
      parent: b.parentBodyId, donor: b.pollenParentId ?? null, sources, genes: b.surfaceGenes,
      cells: b.massPoints.length,
      meanShell: b.massPoints.reduce((sum, p) => sum + (p.shell ?? 0), 0) / b.massPoints.length,
    };
  }
  function observe() {
    if (births !== w.births) {
      const expected = w.births - births;
      let found = 0;
      for (const b of w.population) if (b.observation.tick === w.tick) {
        admit(b);
        remember(b);
        found++;
      }
      assert.equal(found, expected, 'Birth census does not match admissions');
      births = w.births;
    }
    const due = pending.get(w.tick);
    if (due) {
      for (const { id, row, parents: sources } of due) {
        row.eligible600++;
        const b = w.living.get(id);
        if (!b) continue;
        row.alive600++;
        if (sources) example(row.inheritance, b, sources);
      }
      pending.delete(w.tick);
    }
    // Keep parent recipes available through posthumous germination. Parents
    // already dead when a save was opened remain outside the known sample.
    if (surface && (w.tick - started) % 600 === 0) {
      const keep = new Set();
      for (const m of w.dispersal.motes) {
        if (m.kind === 'pollen') keep.add(donorState(m.donor).record.id);
        else {
          const b = seedState(m);
          keep.add(b.seedParents?.[0]?.id ?? b.parentBodyId);
          keep.add(b.seedParents?.[1]?.id ?? b.pollenParentId);
        }
      }
      for (const id of parents.keys()) if (!w.living.has(id) && !keep.has(id)) parents.delete(id);
    }
  }
  return { observe, direct, sprouted };
}

// The engine transfers lifetime counters of removed bodies to these totals.
// Eating includes seeds and detritus. Photosynthesis is gross before clipping.
function gains(w) {
  const { photosynthesis, eating, predation } = w.state.globalEnergyGains;
  const totals = { photosynthesis, eating, predation, seedsWithinEating: w.dispersal.stats.seedIntake ?? 0 };
  for (const b of w.population) {
    totals.photosynthesis += b.energyGainedFromPhotosynthesis;
    totals.eating += b.energyGainedFromEating;
    totals.predation += b.energyGainedFromPredation;
  }
  return totals;
}

function residents(w, start) {
  const r = { population: w.population.length, initialAlive: 0, fanged: 0, fangs: 0, cells: 0,
    plankton: 0, detritus: 0, seeds: 0, maxGeneration: 0 };
  const groups = w.rules < SURFACE_RULES ? null : {
    initial: { bodies: 0, cells: 0, covered: 0, meanShell: 0, meanGenes: byGene(() => 0) },
    newborns: { bodies: 0, cells: 0, covered: 0, meanShell: 0, meanGenes: byGene(() => 0) },
  };
  for (const b of w.population) {
    const initial = b.observation.tick <= start, group = initial ? groups?.initial : groups?.newborns;
    if (initial) r.initialAlive++;
    if (group) {
      group.bodies++;
      for (const k of genes) group.meanGenes[k] += b.surfaceGenes[k];
    }
    r.maxGeneration = Math.max(r.maxGeneration, b.generation);
    let fangs = 0;
    for (const p of b.massPoints) {
      r.cells++;
      if (p.nodeType === NodeType.PREDATOR) fangs++;
      if (group) {
        group.cells++;
        group.meanShell += p.shell ?? 0;
        if (p.shell > 0) group.covered++;
      }
    }
    if (fangs) r.fanged++;
    r.fangs += fangs;
  }
  if (groups) for (const g of Object.values(groups)) {
    g.meanShell = g.cells ? g.meanShell / g.cells : null;
    for (const k of genes) g.meanGenes[k] = g.bodies ? g.meanGenes[k] / g.bodies : null;
  }
  for (const p of w.state.particles) if (p.life > 0 && !p.isEaten) {
    if (p.detritusEnergy === undefined) r.plankton++;
    else r.detritus++;
  }
  for (const m of w.dispersal.motes) if (m.kind === 'seed' && !m.consumed) r.seeds++;
  return { ...r, surfaces: groups };
}

export async function auditSurfaces(w, { ticks, every = 600, movie, recordEvery = 120, report = () => {} }) {
  assert.ok(Number.isInteger(w.rules) && w.rules >= 103 && w.rules <= CURRENT_RULES && w.habitat === 'archipelago');
  assert.ok([ticks, every, recordEvery].every(n => Number.isSafeInteger(n) && n > 0));
  const start = w.tick, gpu = !!w.fluid.solver, grid = w.state.spatialGrid;
  const before = gains(w), firstDeaths = w.deaths, entries = admissions(w), contacts = contactLedger(w);
  const hooks = ['observeExchange', ...(contacts.strikes ? ['observeStrike'] : [])];
  if (contacts.loads) hooks.push('observeLoad');
  for (const k of hooks) assert.ok(!(k in grid), 'Use a dedicated world without other feeding observers');
  for (const k of hooks) Object.defineProperty(grid, k, { value: contacts[k], configurable: true });
  let elapsed = 0;
  function sample() {
    const income = gains(w);
    for (const k of Object.keys(income)) income[k] -= before[k];
    const { strikes, exchanges, loads } = contacts;
    if (loads) assert.equal(loads.paid, exchanges.count);
    if (loads?.local) assert.equal(loads.local.energy, exchanges.energy);
    if (loads?.patches) {
      assert.equal(loads.patches.contacts, loads.closing);
      assert.equal(loads.patches.noBudget, loads.closing - strikes.count);
    }
    const close = v => Math.abs(v - exchanges.energy) < 1e-8 * Math.max(1, exchanges.energy);
    assert.ok(close(income.predation), 'Exchange ledger and gross predation differ');
    if (strikes) {
      assert.ok(close(strikes.energy), 'Strike and exchange ledgers differ');
      assert.equal(strikes.count - strikes.blocked, exchanges.count);
    }
    return { rules: w.rules, seed: w.seed, scale: w.scale, backend: gpu ? 'native-gpu' : 'cpu',
      start, tick: w.tick, stepMs: w.tick === start ? null : elapsed / (w.tick - start),
      residents: residents(w, start), deaths: w.deaths - firstDeaths, income,
      ...structuredClone({ direct: entries.direct, sprouted: entries.sprouted, exchanges, strikes, ...(loads && { loads }) }) };
  }
  try {
    await movie?.capture(w);
    report(sample());
    for (let i = 1; i <= ticks; i++) {
      const t = performance.now();
      await advance(w, gpu);
      entries.observe();
      elapsed += performance.now() - t;
      if (movie && (i % recordEvery === 0 || i === ticks)) await movie.capture(w);
      if (i % every === 0 && i < ticks) report(sample());
    }
  } finally {
    for (const k of hooks) delete grid[k];
  }
  return { ...sample(), digest: await digest(w) };
}

// Publish completed files only, without replacing any existing output.
async function save(w, path) {
  const tmp = path + '.' + randomUUID() + '.part', file = await open(tmp, 'wx', 0o600);
  try {
    await pipeline(saveStream(w), file.createWriteStream({ flush: true }));
    await link(tmp, path);
  } finally {
    await file.close();
    await unlink(tmp);
  }
}

export async function main(args, report = row => console.log(JSON.stringify(row))) {
  const strings = ['rules', 'ticks', 'scale', 'seed', 'every', 'record', 'record-every', 'save', 'resume'];
  const { values: v } = parseArgs({ args, options: {
    ...Object.fromEntries(strings.map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, 'bare-founders': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log(`node scripts/audit-surfaces.mjs [--rules 103..${CURRENT_RULES} --scale 4 --seed 1321 | --resume FILE.ngz] [--ticks 3600 --every 600] [--native-gpu] [--record FILE.ngv --record-every 120] [--save FILE.ngz]\n--bare-founders sets only the starting coat gene to zero in a fresh R104 or R105 comparison. Descendants can still mutate.`);
    return;
  }
  if (v.resume && (v.seed || v.scale || v.rules)) throw new Error('The save defines the seed, size and rules.');
  if (v['record-every'] && !v.record) throw new Error('Provide --record for --record-every.');
  const seed = Number(v.seed ?? 1321), scale = Number(v.scale ?? 4), rules = Number(v.rules ?? FANG_PASS_RULES);
  const ticks = Number(v.ticks ?? 3600), every = Number(v.every ?? 600), recordEvery = Number(v['record-every'] ?? 120);
  if (v['bare-founders'] && (v.resume || ![SURFACE_RULES, FANG_PASS_RULES].includes(rules)))
    throw new Error('Bare founders require a fresh surface world.');
  if (![ticks, every, recordEvery].every(n => Number.isSafeInteger(n) && n > 0) ||
    !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Check seed, ticks and intervals.');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = v.resume ? await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE }) :
    await createBasin({ seed, scale, rules, habitat: 'archipelago', gpu });
  let movie;
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Use the solver matching the archive');
    if (v['bare-founders']) {
      // Keep the same founder draws, anatomy, tooth geometry and neural
      // updates. Make the intervention once, before any tissue is paid for.
      for (const b of w.population) b.surfaceGenes.coat = 0;
      const emit = report;
      report = row => emit({ ...row, bareFounders: true });
    }
    if (v.record) movie = await openReviewWriter(v.record);
    const final = await auditSurfaces(w, { ticks, every, movie, recordEvery, report });
    if (v.save) await save(w, v.save);
    if (movie) final.recording = await movie.finish();
    report(final);
  } finally {
    w.dispose();
    await movie?.abort();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
