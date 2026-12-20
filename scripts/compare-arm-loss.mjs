#!/usr/bin/env node
// Supply pairs of complete audit-arm-loss.mjs --events reports in any order.
// Keep the same entrants at all ages, including those who died very early.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const ages = [5000, 5400, 6000];
const horizon = ages.at(-1);
// The Archipelago minimum cell lifetime is 1160 × 4 ticks. Renewal first
// requires age > 60% of that deadline. Later births can follow divergent
// histories even when both runs happen to assign the same numeric ID.
const lastEntry = 1160 * 4 * 3 / 5;

function entrants(report, until) {
  assert.ok(Array.isArray(report.events) && report.events.length === report.linkedAtAdmission,
    'Expected a complete audit-arm-loss --events report');
  const rows = new Map();
  for (const r of report.events) {
    assert.ok(Number.isSafeInteger(r.id) && r.id >= 0 && Number.isSafeInteger(r.born) &&
      r.born >= 0 && r.born <= report.tick && Number.isInteger(r.initial) && r.initial >= 2 && r.initial <= 8,
      'Invalid linked admission');
    if (r.born > until) continue;
    assert.ok(!rows.has(r.id), 'Duplicate admission ID');
    if (r.died !== undefined)
      assert.ok(Number.isSafeInteger(r.died) && r.died >= r.born && r.died <= report.tick, 'Invalid death tick');
    if (r.belowTwo !== undefined) {
      const e = r.belowTwo;
      assert.ok(Number.isSafeInteger(e.tick) && e.tick > r.born && e.tick <= (r.died ?? report.tick) &&
        e.tick - r.born === e.age && (e.after === 0 || e.after === 1), 'Invalid arm loss');
    }
    rows.set(r.id, r);
  }
  return rows;
}

function summarize(pairs) {
  const atAge = {};
  for (const age of ages) {
    const alive = { r142: 0, r143: 0, both: 0 };
    const linked = { r142: 0, r143: 0, both: 0 };
    const linkedAmongBothAlive = { r142: 0, r143: 0 };
    for (const [a, b] of pairs) {
      const t = a.born + age;
      // End-of-tick status. Death takes precedence over a simultaneous loss.
      const x = (a.died ?? Infinity) > t, y = (b.died ?? Infinity) > t;
      const u = x && (a.belowTwo?.tick ?? Infinity) > t;
      const v = y && (b.belowTwo?.tick ?? Infinity) > t;
      alive.r142 += x;
      alive.r143 += y;
      alive.both += x && y;
      linked.r142 += u;
      linked.r143 += v;
      linked.both += u && v;
      linkedAmongBothAlive.r142 += u && y;
      linkedAmongBothAlive.r143 += v && x;
    }
    atAge[age] = { alive, linked, linkedAmongBothAlive };
  }
  return { enrolled: pairs.length, founders: pairs.filter(([r]) => r.born === 0).length, atAge };
}

export function compareArmLoss(reports) {
  const groups = new Map(), all = [], worlds = [];
  assert.ok(reports.length, 'Provide R142 and R143 audit reports');
  for (const r of reports) {
    assert.ok([142, 143].includes(r.rules) && Number.isSafeInteger(r.seed) && Number.isInteger(r.scale) &&
      r.scale > 0 && Number.isSafeInteger(r.tick) && r.tick >= horizon, 'Expected an R142 or R143 run through tick 6000');
    const key = r.seed + '/' + r.scale;
    if (!groups.has(key)) groups.set(key, {});
    const group = groups.get(key);
    assert.ok(!group[r.rules], 'Duplicate run for ' + key);
    group[r.rules] = r;
  }
  for (const { 142: a, 143: b } of groups.values()) {
    assert.ok(a && b && a.tick === b.tick && a.backend === b.backend, 'Pair both rules at the same seed, scale, backend and tick');
    const until = Math.min(a.tick - horizon, lastEntry);
    const left = entrants(a, until), right = entrants(b, until);
    assert.equal(left.size, right.size, 'Different admission cohorts');
    const pairs = [];
    for (const [id, x] of left) {
      const y = right.get(id);
      assert.ok(y && x.born === y.born && x.initial === y.initial && (x.parent ?? null) === (y.parent ?? null),
        'Different admission at seed ' + a.seed + ' for #' + id);
      pairs.push([x, y]);
      all.push([x, y]);
    }
    worlds.push({ seed: a.seed, scale: a.scale, backend: a.backend, tick: a.tick, admittedThrough: until, ...summarize(pairs) });
  }
  worlds.sort((a, b) => a.seed - b.seed || a.scale - b.scale);
  return { opportunity: horizon, worlds, pooled: summarize(all) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2);
  if (files.includes('--help') || !files.length) {
    console.log('node scripts/compare-arm-loss.mjs R142.json R143.json [MORE_PAIRS...]');
    if (!files.length) process.exitCode = 1;
  } else {
    const reports = [];
    for (const file of files) reports.push(JSON.parse(await readFile(file, 'utf8')));
    console.log(JSON.stringify(compareArmLoss(reports), null, 2));
  }
}
