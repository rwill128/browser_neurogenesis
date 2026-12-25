#!/usr/bin/env node
// node scripts/fang-encounters.mjs WORLD.json [DIR ...]
// Each line is one independent audit. An owner enters once for all its
// paid fang tissue, including regrowth. Survivors have partial lifetimes.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { kinReason } from '../sim-server/public/full-sim/js/engine/kinRecognition.mjs';
import { upkeep } from './report-weapon-returns.mjs';

const stages = ['near', 'poweredNear', 'supportNear', 'aimed', 'projected'];
const outside = kin => !kin || kin === 'similar';
const covered = a => a.outside >= a.upkeep + a.self;

// Receipts aggregate all bites and lodged payments to one owner from a
// victim. The victim can survive. Neither a payment nor a contact implies
// purposeful pursuit. Older files without victim records give null counts.
function distinct(a, people) {
  if (!a.outside) return 0;
  if (!a.o.victims) return null;
  const ids = new Set();
  let paid = 0;
  for (const {id, energy} of a.o.victims) {
    const other = people.get(id);
    assert(other && Number.isFinite(energy) && energy > 0, 'Invalid victim receipt');
    if (!outside(kinReason(a.o, other))) continue;
    ids.add(id);
    paid += energy;
  }
  assert(Math.abs(paid - a.outside) < 1e-8 * Math.max(1, a.outside), 'Outside receipts disagree');
  return ids.size;
}

function summarize(all) {
  const count = f => all.filter(f).length;
  const sum = key => all.reduce((n,a) => n + a[key], 0);
  const fangTicks = sum('ticks');
  const rate = key => 1000 * sum(key) / fangTicks;
  // Probes include kin, assume full reach at first, and ignore obstructions.
  // Actual outside contacts use the solver's cell-pair episodes. The stages
  // count owners ever observed, potentially at different times and places.
  const funnel = { owners:all.length };
  for (const key of stages) funnel[key] = all.every(a => a[key] !== null) ? count(a => a[key]) : null;
  funnel.outsideContact = count(a => a.contacts);
  funnel.ateOutside = count(a => a.outside > 0);
  funnel.paidUpkeep = count(a => a.outside >= a.upkeep);
  funnel.coveredOutside = count(covered);
  return {
    funnel, fangTicks, outsideEpisodes:sum('contacts'), outsideEpisodesWithLoss:sum('wounded'),
    // Include all operating costs and self-wounds. Exclude kin, seeds
    // and scavenging from income. This is only the fang's balance.
    perThousandFangTicks:fangTicks ? {
      outside:rate('outside'), upkeep:rate('upkeep'), self:rate('self'),
      netOutside:rate('outside') - rate('upkeep') - rate('self'),
    } : null,
    coveredOutsideParents:count(a => covered(a) && a.o.children),
    coveredParentsWithChildAfterMeal:all.every(a => 'firstOutsideMeal' in a.o) ?
      count(a => covered(a) && a.laterChild) : null,
    distinctOutside:all.every(a => a.distinct !== null) ? {
      ownerVictimPairs:sum('distinct'),
      one:count(a => a.distinct === 1), twoOrMore:count(a => a.distinct >= 2),
      threeOrMore:count(a => a.distinct >= 3),
      coveredTwoOrMore:count(a => a.distinct >= 2 && covered(a)),
      coveredParentsTwoOrMore:count(a => a.distinct >= 2 && covered(a) && a.o.children),
    } : null,
  };
}

export function fangEncounters(w) {
  const people = new Map(w.owners.map(o => [o.id, o])), owners = new Map(), fangs = new Map();
  for (const r of w.rows) {
    if (r.thorn || r.surface || !r.ticks) continue;
    const o = people.get(r.id);
    assert(o && r.preyKin >= 0 && r.preyKin <= r.prey && Number.isFinite(upkeep(r) + r.self), 'Need audited fang costs and kin receipts');
    const a = owners.get(r.id) ?? {o, ticks:0, outside:0, upkeep:0, self:0, contacts:0, wounded:0};
    a.ticks += r.ticks;
    a.outside += r.prey - r.preyKin;
    a.upkeep += upkeep(r);
    a.self += r.self;
    for (const key of stages) a[key] = a[key] === null || r[key] == null ? null : !!(a[key] || r[key]);
    owners.set(r.id, a);
    fangs.set(r.key, a);
  }
  for (const e of w.episodes) {
    const a = fangs.get(e.key);
    if (!a || !outside(e.kin)) continue;
    a.contacts++;
    if (e.loss > 0) a.wounded++;
  }
  // Both seed and pollen parents qualify. Birth strictly after a meal
  // does not establish that the meal funded it or preceded provisioning.
  for (const child of w.owners) for (const id of [child.parentBodyId, child.pollenParentId]) {
    const a = owners.get(id);
    if (a && Number.isSafeInteger(a.o.firstOutsideMeal) && child.born > a.o.firstOutsideMeal) a.laterChild = true;
  }
  const all = [...owners.values()];
  for (const a of all) a.distinct = distinct(a, people);
  return {seed:w.seed, rules:w.rules, scale:w.scale, tick:w.tick,
    completed:summarize(all.filter(a => a.o.last < w.tick)), includingSurvivors:summarize(all)};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const paths = process.argv.slice(2);
  if (!paths.length) throw Error('Usage: node scripts/fang-encounters.mjs WORLD.json [DIR ...]');
  for (const path of paths) {
    const files = statSync(path).isDirectory() ?
      readdirSync(path).filter(f => /^w\d+\.json$/.test(f)).sort().map(f => join(path,f)) : [path];
    assert(files.length, 'No w*.json audits in ' + path);
    for (const file of files) console.log(JSON.stringify(fangEncounters(JSON.parse(readFileSync(file,'utf8')))));
  }
}
