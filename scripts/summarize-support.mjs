#!/usr/bin/env node
// node scripts/summarize-support.mjs results/*.json
// Read the unrounded counters from replay-support. The identities in
// plan.branch belong to the opening mesh. Later cells can reuse array slots.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const modes = ['normal', 'support', 'comparison'];
const sum = a => a.reduce((s, v) => s + v, 0);
const alive = (a, tick) => a.death === null || a.death > tick;
const present = (a, tick, cell) => alive(a, tick) &&
  !a.losses.some(e => e.tick <= tick && e.lost.includes(cell));

// Each withheld cell has its own deadline. The common observation window
// always ends relative to the support deadline, even in the other control.
function cutoff(r, mode) {
  const a = r[mode], { cell, due } = r.plan[mode], tick = r.tick + due;
  const e = a.losses.find(e => e.lost.includes(cell));
  if (e && e.tick < tick) {
    assert.ok(!e.expired.includes(cell), 'Withheld cell expired early');
    return { status: 'shed' };
  }
  if (!e && !alive(a, tick)) return { status: 'dead' };
  if (!e && tick > a.stop) return { status: 'later' };
  assert.ok(e?.tick === tick && e.expired.includes(cell), 'Missing scheduled expiry');
  const shed = e.lost.filter(i => !e.expired.includes(i));
  // Only the original cells have matched identities. Another co-expiry
  // may also cause shedding, even in the ordinary world.
  const extra = shed.filter(i => i <= r.plan.count && present(r.normal, tick, i));
  return { status: 'due', shed: shed.length, extra: extra.length };
}

function summarize(r) {
  const p = r.plan, due = r.tick + p.support.due, arms = modes.map(m => r[m]);
  assert.equal(p.branch.length, new Set(p.branch).size);
  for (const [i, a] of arms.entries()) {
    assert.equal(a.mode, modes[i]);
    assert.ok(a.start === r.tick && a.due === due && a.stop === due + 120, 'Unmatched observation window');
    assert.deepEqual(a.frames[0], r.normal.frames[0]);
    const loss = a.losses.find(e => e.lost.includes(p.support.cell));
    assert.equal(a.supportLost, loss?.tick ?? null);
    assert.equal(a.supportExpired, loss?.expired.includes(p.support.cell) ?? false);
    assert.equal(a.supportTicks, Math.max(0, Math.min(a.stop + 1, a.death ?? Infinity, a.supportLost ?? Infinity) - due - 1));
    if (!alive(a, due)) {
      assert.equal(a.branch, null);
      continue;
    }
    const live = a.frames.find(f => f.tick === due).cells.map(c => c[0]);
    const expected = p.branch.filter(c => present(a, due, c));
    assert.deepEqual(live.filter(c => p.branch.includes(c)), expected);
    assert.deepEqual(a.branch.cells.map(c => live[c.cell - 1]), expected);
    assert.equal(a.branch.cellTicks, sum(a.branch.cells.map(c => c.cellTicks)));
  }
  const s = cutoff(r, 'support'), c = cutoff(r, 'comparison');
  // Partition all predicted collateral in the support-withheld world.
  const fate = { early: 0, dead: 0, expired: 0, shed: 0, kept: 0 };
  for (const id of p.branch) {
    const event = r.support.losses.find(e => e.tick <= due && e.lost.includes(id));
    if (event) fate[event.tick < due ? 'early' : event.expired.includes(id) ? 'expired' : 'shed']++;
    else fate[alive(r.support, due) ? 'kept' : 'dead']++;
  }
  const branch = key => arms.map(a => a.branch?.[key] ?? 0);
  return {
    seed: r.seed, scale: r.scale, rules: r.rules, id: p.id, start: r.tick, due, s, c,
    sameType: p.support.type === p.comparison.type, planned: p.branch.length, fate,
    supportTicks: arms.map(a => a.supportTicks),
    cells: branch('cellTicks'), push: branch('pushTicks'), sight: branch('sawTicks'),
    sun: arms.map(a => a.branchSun), food: branch('intake'), work: arms.map(a => a.renewal),
    survival: arms.map(a => Number(alive(a, a.stop))),
  };
}

function table(rows) {
  rows.sort((a, b) => a.seed - b.seed || a.start - b.start || a.id - b.id);
  assert.equal(new Set(rows.map(r => [r.seed, r.scale, r.id].join('/'))).size, rows.length, 'Repeated animal');
  assert.ok(rows.every(r => r.rules === rows[0].rules), 'Mixed simulation rules');
  const count = fn => sum(rows.map(fn));
  const triplet = (r, key, digits) => modes.map((_, i) =>
    (r ? r[key][i] : count(x => x[key][i])).toFixed(digits)).join('/');
  function line(r) {
    const n = fn => r ? fn(r) : count(fn);
    const status = mode => r ? r[mode].status : count(x => Number(x[mode].status === 'due'));
    return [r ? r.seed + '/#' + r.id : 'All ' + rows.length, r?.start ?? '', r?.due ?? '', status('s'), status('c'),
      ['s','c'].map(m => n(x => x[m].shed ?? 0)).join('/'), n(x => x.s.extra ?? 0), n(x => x.planned),
      ['early', 'dead', 'expired', 'shed', 'kept'].map(k => n(x => x.fate[k])).join('/'),
      triplet(r, 'cells', 0), triplet(r, 'push', 0), triplet(r, 'sight', 0),
      triplet(r, 'sun', 1), triplet(r, 'food', 1), triplet(r, 'work', 2)];
  }
  const lines = [['Seed/ID', 'Start', 'Due', 'S', 'C', 'Shed', 'Extra', 'Plan', 'Fate',
    'Cell-ticks', 'Push', 'Sight', 'Light', 'Food', 'Work'], ...rows.map(line), line(null)];
  const width = lines[0].map((_, i) => Math.max(...lines.map(l => String(l[i]).length)));
  console.log('N/S/C = ordinary / support renewal off / comparison renewal off. Due is the support deadline.');
  for (const l of lines) console.log(l.map((x, i) => String(x).padStart(width[i])).join(' '));
  console.log('S and C show each withheld cell at its own deadline. Totals count on-time expirations. Later means beyond follow-up.');
  console.log('Shed counts other non-expiring cells at each on-time loss (S/C). Extra counts those in S still present in N.');
  console.log('Fate of planned cells in S = lost earlier / died with body / expired on deadline / shed on deadline / retained.');
  console.log('Next 120 ticks (N/S/C) include zeros after death. Push and sight count cell-ticks. Light and food are gross branch gains.');
  console.log('Work is whole-body renewal energy. End-of-tick support presence ' + triplet(null, 'supportTicks', 0) +
    '. Survived ' + triplet(null, 'survival', 0) + '. Same tissue type in ' + count(r => Number(r.sameType)) + ' pairs.');
  console.log('On-time losses with collateral (S/C) ' + ['s','c'].map(m => count(r => Number(r[m].shed > 0))).join('/') +
    '. Cases with fewer planned cell-ticks in S than N ' + count(r => Number(r.cells[1] < r.cells[0])) + '.');
}

const files = process.argv.slice(2);
if (!files.length || files.includes('--help')) {
  console.log('node scripts/summarize-support.mjs results/*.json');
  if (!files.length) process.exitCode = 1;
} else {
  const rows = [];
  for (const file of files) rows.push(summarize(JSON.parse(await readFile(file, 'utf8'))));
  table(rows);
}
