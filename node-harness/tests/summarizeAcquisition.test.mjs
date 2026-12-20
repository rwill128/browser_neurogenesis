import test from 'node:test';
import assert from 'node:assert/strict';
import { comparisonPage, summarizeAcquisition } from '../../scripts/summarize-acquisition.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';

function film(repeats = 1, ids = [11]) {
  const seed = 4093;
  const header = { seed, rules: 112, scale: 4, start: 100, ticks: 3, repeats, initial: 'pose', end: 'sham',
    cohort: ids.map(id => ({ id, first: { tick: 101, kind: 'plankton', key: id * 10 } })) };
  const rows = [header];
  function add(id, policy, vision, key, noRecoil = false) {
    const frames = [101, 102, 103].map(tick => ({ tick, meal: 0, food: [1, 1, 1],
      cells: [[N.PREDATOR, 1, 1, 4], [N.EATER, 27, 1, 2], [N.EATER, 2398, 1757, 1]] }));
    rows.push({ id, policy, vision, key, noRecoil, initial: 'pose', start: 100, ticks: 3, endHash: 'sham',
      death: null, motorCost: 2, impulses: noRecoil ? 0 : 1, suppressed: noRecoil ? 1 : 0,
      seeds: 500, plankton: { first: null, energy: 0 }, detritus: { first: null, energy: 0 },
      target: { caught: null, gained: 0, rewired: null, frames } });
  }
  for (const id of ids) {
    add(id, 'online', 'accurate', seed);
    for (const key of [seed, seed + 0x9e3779b9].slice(0, repeats)) {
      for (const vision of ['accurate', 'blank', 'scramble'])
        for (const policy of ['earlier', 'acquired']) add(id, policy, vision, key);
      add(id, 'acquired', 'accurate', key, true);
    }
  }
  return rows;
}

test('a replay selects a single subject, keeps original poses and refuses broken geometry', async () => {
  const rows = film(2, [11, 77]);
  for (const r of rows.slice(1)) for (const frame of r.target.frames) frame.links = [[0,1]];
  rows[0].history = 240;
  const run = rows.find(r => r.id === 77 && r.noRecoil);
  const frames = run.target.frames;
  frames[1].note = '</script><script>no()</script>';
  const html = await comparisonPage(rows, 77);
  assert.ok(!html.includes('<script>no()'));
  const data = JSON.parse(html.match(/id="data">(.+?)<\/script>/)[1]);
  assert.equal(data.id, 77);
  assert.equal(data.trials.length, 2);
  assert.equal(data.history, 240);
  assert.deepEqual(data.trials[0].noRecoil.frames, frames);
  await assert.rejects(comparisonPage(rows, 14), /outside cohort/);
  frames[2].links = [[0,3]];
  await assert.rejects(comparisonPage(rows, 77), /geometry/);
  await assert.rejects(comparisonPage(rows.filter(r => r !== run), 77), /Missing noRecoil/);
});

test('pairs by animal and exploration key, never replicating the online sham or counting seeds', async () => {
  const [header, ...rows] = film(2, [11, 77]);
  const accurate = rows.filter(r => r.id === 11 && r.policy === 'acquired' && r.vision === 'accurate' && !r.noRecoil);
  accurate[0].detritus = { first: 102, energy: 5 };
  accurate[1].plankton = { first: 101, energy: 9 };
  accurate[1].motorCost = 6;
  const result = await summarizeAcquisition([header, ...rows.reverse()]);
  assert.equal(result.arms.acquired.loose, 14);
  assert.equal(result.arms.acquired.meanFirstLoose, 1.5);
  assert.equal(result.arms.acquired.looseHits, 2);
  assert.equal(result.arms.acquired.captures, 0);
  assert.equal(result.arms.acquired.n, 4);
  assert.equal(result.arms.noRecoil.suppressed, 4);
  assert.equal(result.arms.online.n, 2);
  assert.equal(result.paired['online-acquired'].meanLoose, -2.5);
  assert.equal(result.paired['acquired-earlier'].meanMotorCost, 1);
  assert.equal(result.animals[0].paired['acquired-acquiredBlank'].meanLoose, 7);
  assert.equal(result.animals[1].paired['acquired-earlier'].meanLoose, 0);
  assert.equal(result.animals[0].trials[0].key, header.seed);
  assert.ok(!('online' in result.animals[0].trials[1]));
});

test('compares one particle with all other loose receipts and preserves missing samples in older films', async () => {
  const rows = film();
  const [, , earlier, acquired] = rows;
  for (const r of rows.slice(1)) {
    Object.assign(r, { initialReserve: 100, initialCapacity: 100, finalReserve: 90, finalCapacity: 110 });
    for (const frame of r.target.frames) frame.links = [];
  }
  acquired.plankton = { first: 102, energy: 5 };
  acquired.detritus = { first: 101, energy: 7 };
  acquired.target.caught = 102;
  acquired.target.gained = 3;
  acquired.target.frames[1].meal = 2;
  acquired.target.frames[2].meal = 1;
  for (const [i, frame] of acquired.target.frames.entries())
    Object.assign(frame, { loose: [7, 11, 12][i], reserve: 100 - i*5, capacity: 110 });
  earlier.death = 102;
  earlier.finalReserve = earlier.finalCapacity = null;
  for (const f of earlier.target.frames) {
    if (f.tick >= earlier.death) f.cells = [];
    Object.assign(f, { loose: 0, reserve: f.cells.length ? 93 : null, capacity: f.cells.length ? 100 : null });
  }
  const html = await comparisonPage(rows, 11);
  const [trial] = JSON.parse(html.match(/id="data">(.+?)<\/script>/)[1]).trials;
  const r = trial.acquired;
  assert.deepEqual([r.firstLoose, r.caught, r.loose, r.gained, r.otherLoose], [101, 102, 12, 3, 9]);
  assert.deepEqual(r.frames, acquired.target.frames);
  assert.equal(trial.earlier.frames[1].reserve, null);
  assert.equal(trial.noRecoil.initialReserve, 100);
  assert.equal(trial.noRecoil.finalReserve, 90);
  assert.ok(!('loose' in trial.noRecoil.frames[0]) && !('reserve' in trial.noRecoil.frames[0]));
  const bad = change => {
    const copy = structuredClone(rows);
    change(copy[3].target.frames);
    return summarizeAcquisition(copy);
  };
  await assert.rejects(bad(f => { f[1].loose = 8; }), /cumulative loose/);
  await assert.rejects(bad(f => { f[2].loose = 13; }), /Loose intake/);
  await assert.rejects(bad(f => { f[2].reserve = 0; }), /Reserve disagrees/);
  await assert.rejects(bad(f => { delete f[0].loose; }), /Incomplete film/);
});

test('uses the wrapped rim gap of mouths only and compares misses on shared observable ticks', async () => {
  const rows = film();
  const [, , earlier, acquired] = rows;
  // Across the two seams the nearer mouth is 3,4 away, with two units of radii.
  earlier.target.frames[1].cells = [[N.EATER, 1, 1, 1]];
  earlier.target.frames[2].cells = [[N.EATER, 1, 1, 2]];
  acquired.target.frames[1].cells = [[N.PREDATOR, 1, 1, 1]];
  acquired.target.frames[2].food = null;
  const result = await summarizeAcquisition(rows);
  const run = result.animals[0].trials[0];
  assert.deepEqual(run.acquired.closest, { gap: 3, tick: 101 });
  assert.equal(run.acquired.noMouth, 1);
  assert.equal(run.acquired.lost, 103);
  assert.deepEqual(run.earlier.closest, { gap: -3, tick: 103 });
  assert.equal(result.arms.earlier.captures, 0, 'post-step overlap is not a receipt');
  assert.equal(result.paired['acquired-earlier'].meanMissGap, 0);
  assert.equal(result.paired['acquired-earlier'].missPairs, 1);
  assert.ok(!('gaps' in run.earlier));
});

test('a lost object or death can leave no measurable gap and still counts as a missed capture', async () => {
  const rows = film();
  const [, , earlier, acquired] = rows;
  earlier.target.frames[0].food = null;
  acquired.death = 101;
  for (const f of acquired.target.frames) f.cells = [];
  const { arms, paired } = await summarizeAcquisition(rows);
  assert.equal(arms.acquired.deaths, 1);
  assert.equal(arms.earlier.lost, 1);
  assert.equal(arms.earlier.meanMissGap, null, 'do not reacquire later geometry');
  const pair = paired['acquired-earlier'];
  assert.equal(pair.neither, 1);
  assert.equal(pair.missPairs, 0);
  assert.equal(pair.meanMissGap, null);
  assert.equal(pair.meanFirstTarget, null);
});

test('keeps first payment distinct from subsequent bites, other food, and later death', async () => {
  const rows = film();
  const [, , earlier, acquired] = rows;
  acquired.detritus = { first: 101, energy: 7 };
  acquired.plankton = { first: 102, energy: 12 };
  acquired.target.caught = 102;
  acquired.target.gained = 5;
  acquired.target.frames[1].meal = 2;
  acquired.target.frames[2].meal = 3;
  earlier.plankton = { first: 103, energy: 1 };
  earlier.death = earlier.target.caught = 103;
  earlier.target.gained = earlier.target.frames[2].meal = 1;
  earlier.target.frames[2].cells = [];
  const result = await summarizeAcquisition(rows);
  assert.equal(result.arms.acquired.loose, 19);
  assert.equal(result.arms.acquired.gained, 5);
  assert.equal(result.arms.earlier.captures, 1);
  assert.equal(result.arms.earlier.deaths, 1);
  assert.equal(result.animals[0].trials[0].acquired.closest, null);
  assert.equal(result.paired['acquired-earlier'].meanFirstTarget, -1);
  assert.equal(result.paired['acquired-earlier'].meanFirstLoose, -2);
  assert.equal(result.paired['acquired-noRecoil'].leftOnly, 1);
  assert.equal(result.paired['acquired-noRecoil'].missPairs, 0);
  // A receipt from the wrong kind cannot stand in for the registered target.
  rows[0].cohort[0].first.kind = 'detritus';
  await assert.rejects(summarizeAcquisition(rows), /target receipts/);
});

test('rejects missing, duplicate, unmatched, non-film and partial arms, including missing whole subjects', async () => {
  const rows = film();
  await assert.rejects(summarizeAcquisition(rows.slice(0, -1)), /Missing noRecoil/);
  await assert.rejects(summarizeAcquisition([...rows, rows[1]]), /Duplicate online/);
  await assert.rejects(summarizeAcquisition(film(2).slice(0, -7)), /Missing acquired/);
  const subset = film(1, [11, 77]).slice(0, rows.length);
  await assert.rejects(summarizeAcquisition(subset), /Missing acquired arm for #77/);
  assert.equal((await summarizeAcquisition(subset, { only: 11 })).analyzed, 1);
  const bad = change => {
    const copy = structuredClone(rows);
    change(copy);
    return summarizeAcquisition(copy);
  };
  await assert.rejects(bad(r => { r[1].endHash = 'altered'; }), /Online sham/);
  await assert.rejects(bad(r => { r[3].initial = 'wrong'; }), /checkpoint/);
  await assert.rejects(bad(r => { delete r[2].target.frames; }), /--film/);
  await assert.rejects(bad(r => r[2].target.frames.pop()), /--film/);
  await assert.rejects(bad(r => { r[2].target.caught = 101; }), /payment/);
  const empty = await summarizeAcquisition(film(1, []));
  assert.equal(empty.analyzed, 0);
  assert.equal(empty.paired['acquired-earlier'].meanLoose, null);
});
