#!/usr/bin/env node
// Observe one independent window, starting with no memory of earlier damage.
// node scripts/audit-return.mjs --seed 5417 --scale 8 --ticks 3000 --native-gpu
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { considerSurface, REPAIR_DELAY, TOOTH_REACH } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { RING_RULES } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { FangPass, projectFang } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { footprintHistory } from '../sim-server/public/observatory/surfaceFilm.mjs';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const tally = () => ({ count: 0, energy: 0 });
function add(t, paid) {
  t.count++;
  t.energy += paid;
}

// What would this one fang reach if nothing blocked its path? Compare the
// actual rounded tip with the largest search disk, independent of orientation.
// The minimum gap between all cell disks excludes the projecting fangs and
// struts. A positive disk gap by itself does not establish loss of reach.
function separation(w, o, config) {
  const { a, prey, fang, target } = o;
  if (a.isUnstable || prey.isUnstable || fang.detached || target.detached ||
      !a.massPoints.includes(fang) || !prey.massPoints.includes(target) ||
      fang.nodeType !== NodeType.PREDATOR) return { missing: true };
  const dx = wrapDelta(target.pos.x - fang.pos.x, w.width);
  const dy = wrapDelta(target.pos.y - fang.pos.y, w.height);
  const tooth = projectFang(a, fang, config);
  const { ux, uy, tip, length } = tooth;
  const along = Math.max(0, Math.min(length, dx * ux + dy * uy));
  const distance = Math.hypot(dx, dy);
  const gap = tip ? Math.hypot(dx - along * ux, dy - along * uy) - tip - target.radius :
    distance - fang.radius - target.radius;
  considerSurface(tooth, target, dx, dy, dx * dx + dy * dy, target.radius);
  let disks = Infinity;
  for (const f of a.massPoints) if (!f.detached) {
    for (const p of prey.massPoints) if (!p.detached) {
      const x = wrapDelta(p.pos.x - f.pos.x, w.width), y = wrapDelta(p.pos.y - f.pos.y, w.height);
      disks = Math.min(disks, Math.hypot(x, y) - f.radius - p.radius);
    }
  }
  return { reachable: !!tooth.item, gap, disks, maxReachGap: distance - target.radius - fang.radius * TOOTH_REACH };
}

const kinds = ['continuous', 'inReach', 'outsidePose', 'beyondReach', 'unknown', 'otherFang', 'otherAnimal'];
const group = () => ({ ...tally(), openings: 0 });
const groups = () => Object.fromEntries(kinds.map(k => [k, group()]));
function kindOf(gaps) {
  if (!gaps.length) return 'continuous';
  if (gaps.some(g => g.maxReachGap > 1e-8)) return 'beyondReach';
  if (gaps.some(g => g.reachable === false)) return 'outsidePose';
  return gaps.some(g => g.missing) ? 'unknown' : 'inReach';
}

export function returnLedger(w) {
  const history = footprintHistory(), active = new Map(), recent = new Map();
  const totals = {
    contacts: 0, closing: 0, paid: 0, energy: 0, breaches: 0, fundedBreaches: 0, openingsUsedLater: 0,
    laterSame: tally(), laterOther: tally(), byContact: groups(), firstLater: groups(),
    continuous: { paidEveryLaterTick: 0, noLoad: 0, loadedUnpaid: 0, otherPatch: 0 },
    interrupted: { paidOnReentry: 0, firstExactPaymentAfterGap: 0, otherPrey: 0, otherCell: 0,
      unselected: 0, disksApart: 0, tipSeparated: 0, noFangOnTarget: 0, noFangOnPrey: 0 },
    examples: {},
  };
  let contacts = new Map(), funded;
  const payments = [];

  // As in audit-surfaces, only a strike with feeding budget can start this
  // particular chain of evidence. Store a serial on the weak ring history
  // so that no old attacker is kept alive by an enduring scar.
  function observeStrike(a, prey, fang, target, paid, before, after, potential,
    tip, fangRadius, normal, lateral, slide, stationary, load) {
    funded = load;
    const { patch } = load, entry = history(target, patch, w.tick);
    if (before > 0) {
      entry.serial = undefined;
      if (after !== 0) return;
      const serial = ++totals.fundedBreaches;
      if (!target.ring) return;
      entry.serial = serial;
      active.set(serial, { a, prey, fang, target, tick: w.tick, patch, frames: [], used: new Set() });
    } else if (paid > 0 && entry.serial) {
      const o = active.get(entry.serial);
      assert.ok(o && o.target === target && o.prey === prey);
      if (w.tick > o.tick) payments.push({ o, a, fang, paid });
    }
  }
  // No load can mean separation velocity, a tip already inside the surface,
  // or a degenerate constraint. It is still a geometric selection.
  function observeLoad(a, prey, fang, target, tooth, load, before, after, paid) {
    assert.ok(!contacts.has(fang), 'Several selected surfaces for one fang on a single tick');
    assert.ok(!paid || (load && funded === load));
    contacts.set(fang, { a, prey, target, paid, patch: load?.patch, funded: !!load && funded === load });
    funded = undefined;
    totals.contacts++;
    if (load) totals.closing++;
    if (before > 0 && after === 0) totals.breaches++;
    if (paid) totals.paid++;
    totals.energy += paid;
  }
  function frame(o, config) {
    const hit = contacts.get(o.fang);
    const row = { tick: w.tick, x: o.target.pos.x, y: o.target.pos.y };
    if (hit?.target === o.target) {
      const patch = hit.patch;
      return { ...row, selected: true, paid: hit.paid,
        state: !patch ? 'noLoad' : hit.paid ? 'paid' : hit.funded ? 'blocked' : 'noBudget',
        exact: patch?.start === o.patch.start && patch.count === o.patch.count };
    }
    let onTarget = false, onPrey = false;
    for (const c of contacts.values()) if (c.a === o.a && c.prey === o.prey) {
      onPrey = true;
      if (c.target === o.target) onTarget = true;
    }
    return { ...row, selected: false, ...separation(w, o, config), onTarget, onPrey,
      state: !hit ? 'unselected' : hit.prey === o.prey ? 'otherCell' : 'otherPrey',
      victim: hit?.prey.id, locus: hit?.target.policyOrigin };
  }
  function record({ o, a, fang, paid }) {
    const same = a === o.a, tooth = same && fang === o.fang;
    add(same ? totals.laterSame : totals.laterOther, paid);
    // Classify each receipt by the entire interval since the opening.
    // A single scar can first pay continuously and later after a break.
    const gaps = o.frames.filter(f => !f.selected);
    const kind = !same ? 'otherAnimal' : !tooth ? 'otherFang' : kindOf(gaps);
    const group = totals.byContact[kind];
    add(group, paid);
    if (!o.used.size) {
      totals.openingsUsedLater++;
      add(totals.firstLater[kind], paid);
      totals.firstLater[kind].openings++;
    }
    if (!o.used.has(kind)) group.openings++;
    if (kind === 'continuous') {
      const ticks = o.frames.slice(1), c = totals.continuous;
      if (ticks.every(f => f.paid > 0)) c.paidEveryLaterTick++;
      if (ticks.some(f => f.state === 'noLoad')) c.noLoad++;
      if (ticks.some(f => f.state === 'blocked' || f.state === 'noBudget')) c.loadedUnpaid++;
      if (ticks.some(f => f.state !== 'noLoad' && !f.exact)) c.otherPatch++;
    } else if (tooth) {
      const g = totals.interrupted;
      if (!o.frames.at(-2).selected) g.paidOnReentry++;
      // Count the first exact payment per renewed episode separately from
      // every subsequent draw. Several gaps can precede a single payment.
      if (gaps.at(-1).tick > (o.lastExact ?? o.tick)) g.firstExactPaymentAfterGap++;
      o.lastExact = w.tick;
      for (const key of ['otherPrey', 'otherCell', 'unselected']) if (gaps.some(f => f.state === key)) g[key]++;
      if (gaps.some(f => f.disks > 1e-8)) g.disksApart++;
      if (gaps.some(f => f.gap > 1e-8)) g.tipSeparated++;
      if (gaps.some(f => !f.onTarget)) g.noFangOnTarget++;
      if (gaps.some(f => !f.onPrey)) g.noFangOnPrey++;
    }
    // One example per class and opening. Prefer clearances outside the
    // entire search disk, then preserve encounter order on ties.
    const examples = totals.examples[kind] ??= [];
    if (!o.used.has(kind)) {
      const rank = Math.max(0, ...gaps.map(f => f.maxReachGap ?? 0));
      if (examples.length < 3 || rank > examples.at(-1).rank) {
        const e = { rank, opening: o.tick, tick: w.tick, attacker: o.a.id, recipient: a.id, prey: o.prey.id,
          fang: o.fang.policyOrigin, receivingFang: fang.policyOrigin, locus: o.target.policyOrigin,
          patch: { ...o.patch }, paid, openingFangTrace: o.frames.slice() };
        if (!tooth) e.receivingFangTrace = o.frames.map(({ tick }) => {
          const c = recent.get(tick).get(fang);
          return { tick, victim: c?.prey.id, target: c?.target.policyOrigin, sameCell: c?.target === o.target, paid: c?.paid };
        });
        examples.push(e);
        examples.sort((a, b) => b.rank - a.rank);
        if (examples.length > 3) examples.pop();
      }
    }
    o.used.add(kind);
  }
  function finish(config) {
    recent.set(w.tick, contacts);
    recent.delete(w.tick - REPAIR_DELAY - 1);
    for (const [serial, o] of active) {
      if (w.tick - o.tick > REPAIR_DELAY) active.delete(serial);
      else o.frames.push(frame(o, config));
    }
    for (const p of payments) record(p);
    payments.length = 0;
    contacts = new Map();
  }
  return { totals, observeStrike, observeLoad, finish };
}

export async function auditReturn(w, ticks) {
  assert.ok(w.rules >= RING_RULES && Number.isSafeInteger(ticks) && ticks > 0);
  const start = w.tick, gpu = !!w.fluid.solver, grid = w.state.spatialGrid;
  const ledger = returnLedger(w);
  const hooks = ['observeStrike', 'observeLoad'];
  for (const k of hooks) assert.ok(!(k in grid), 'Requires an independent world');
  for (const k of hooks) Object.defineProperty(grid, k, { value: ledger[k], configurable: true });
  const original = FangPass.prototype.finish;
  let passes = 0;
  // Read positions immediately after the shared fang pass, before reef
  // projection. The load changes previous positions only. Restore the
  // synchronous wrapper before yielding for the next GPU readback.
  function observe(population, config, g) {
    const result = original.apply(this, arguments);
    if (g === grid) {
      ledger.finish(config);
      passes++;
    }
    return result;
  }
  try {
    for (let i = 0; i < ticks; i++) {
      let step;
      try {
        FangPass.prototype.finish = observe;
        step = advance(w, gpu);
      } finally {
        FangPass.prototype.finish = original;
      }
      await step;
    }
    assert.equal(passes, ticks);
  } finally {
    for (const k of hooks) delete grid[k];
  }
  return { rules: w.rules, seed: w.seed, scale: w.scale, backend: gpu ? 'native-gpu' : 'cpu',
    start, tick: w.tick, ...ledger.totals, digest: await digest(w) };
}

export function verifyWindow(row, ref) {
  for (const k of ['rules', 'seed', 'scale', 'backend', 'start', 'tick', 'digest']) assert.equal(row[k], ref[k], k);
  for (const k of ['contacts', 'closing', 'paid']) assert.equal(row[k], ref.loads[k], k);
  assert.equal(row.energy, ref.exchanges.energy);
  assert.equal(row.breaches, ref.loads.totalBreaches);
  assert.equal(row.fundedBreaches, ref.strikes.breached);
  assert.equal(row.openingsUsedLater, ref.strikes.openingsUsedLater);
  assert.deepEqual(row.laterSame, ref.strikes.laterSameAfterBreach);
  assert.deepEqual(row.laterOther, ref.strikes.laterOtherAfterBreach);
}

async function main(args) {
  const { values: v } = parseArgs({ args, options: {
    seed: { type: 'string' }, scale: { type: 'string' }, resume: { type: 'string' },
    ticks: { type: 'string' }, reference: { type: 'string' }, 'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help) return console.log('node scripts/audit-return.mjs [--seed 1321 --scale 4 | --resume FILE.ngz] [--ticks 3000] [--reference audit-surfaces.jsonl] [--native-gpu]');
  if (v.resume && (v.seed || v.scale)) throw new Error('The save defines the seed and scale');
  const seed = Number(v.seed ?? 1321), ticks = Number(v.ticks ?? 3000);
  assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff && Number.isSafeInteger(ticks) && ticks > 0);
  const ref = v.reference && JSON.parse((await readFile(v.reference, 'utf8')).trim().split('\n').at(-1));
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = v.resume ? await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE }) :
    await createBasin({ seed, scale: Number(v.scale ?? 4), rules: RING_RULES, habitat: 'archipelago', gpu });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Use the solver matching the archive');
    const row = await auditReturn(w, ticks);
    if (ref) verifyWindow(row, ref);
    console.log(JSON.stringify(row));
  } finally {
    w.dispose();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
