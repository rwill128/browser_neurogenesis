import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { admissions, auditSurfaces, contactLedger, main } from '../../scripts/audit-surfaces.mjs';
import { readWorld } from '../../scripts/run-world.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';

test('an opening belongs to one physical point and persists only while bare', () => {
  const w = { tick: 0, rules: 104 }, l = contactLedger(w);
  const cell = { nodeType: 2, pos: { x: 10, y: 12 }, policyOrigin: 'locus/9/3' };
  function hit(tick, id, before, after, paid, target = cell) {
    w.tick = tick;
    const a = { id }, prey = { id: 9 }, fang = { policyOrigin: 'locus/' + id + '/0' };
    if (paid) l.observeExchange(a, prey, paid, fang, target, 5, 2);
    l.observeStrike(a, prey, fang, target, paid, before, after, 1);
  }
  hit(1, 1, .5, .3, 0);
  hit(2, 2, .3, 0, .75);
  hit(2, 1, 0, 0, 1);  // Another body in the same step.
  hit(3, 2, 0, 0, 1);
  hit(3, 4, 0, 0, 1, { ...cell }); // A new physical point at the same locus.
  hit(4, 3, 0, 0, 1);
  hit(5, 4, 0, 0, 1);
  hit(32, 1, .5, .1, 0); // Positive on arrival ends the previous opening.
  hit(33, 1, .1, 0, 0); // Exact depletion without a meal.
  hit(34, 1, 0, 0, 1);
  const { strikes: s, exchanges: e } = l;
  assert.equal(s.count, 10);
  assert.deepEqual([s.blocked, s.partial, s.unimpeded], [3, 1, 6]);
  assert.deepEqual([s.breached, s.repeatBreach, s.repeatBreachByOther], [2, 2, 1]);
  assert.deepEqual([s.openingsUsedLater, s.openingsUsedByOtherLater], [2, 1]);
  assert.deepEqual([s.sameTickAfterBreach.count, s.laterOtherAfterBreach.count, s.laterSameAfterBreach.count], [1, 2, 2]);
  assert.equal(s.examples.other.length, 1);
  const { breach, meal } = s.examples.other[0];
  assert.deepEqual([breach.attacker, breach.tick, meal.attacker, meal.tick], [2, 2, 3, 4]);
  assert.equal(e.energy, s.energy);
  assert.equal(e.count, 7);
  assert.equal(e.outsideCore, 7);
  assert.equal(e.cells + e.sameTick + e.laterSame + e.laterOther, 7);
});

test('R103 reports successful transfers only, even on multiple contacts in one tick', () => {
  const w = { tick: 1, rules: 103 }, l = contactLedger(w), target = {};
  const pay = (id) => l.observeExchange({ id }, {}, 2, {}, target, 4, 2);
  pay(0); pay(1);
  w.tick++;
  pay(0);
  assert.deepEqual(l.exchanges, { count: 3, energy: 6, cells: 1, sameTick: 1, laterSame: 0, laterOther: 1, outsideCore: 0 });
  assert.equal(l.strikes, null);
});

test('count admissions, posthumous crosses, allele changes and fixed follow-up without right censoring', () => {
  const body = (id, tick, coat, bias, hardness) => ({
    id, observation: { tick, regionId: 1 }, surfaceGenes: { coat, bias, hardness },
  });
  const a = body(0, 0, .2, .3, .4), b = body(1, 0, .8, .4, .6);
  const w = { rules: 104, tick: 0, births: 0, population: [a, b], living: new Map([[0, a], [1, b]]),
    regions: { regionAt: x => ({ id: x > 2 ? 1 : 0 }) }, dispersal: { motes: [] } };
  const h = admissions(w);
  function born(child, parent, donor) {
    child.parentBodyId = parent;
    child.pollenParentId = donor;
    w.births++;
    w.living.set(child.id, child);
    w.population.push(child);
  }
  for (w.tick = 1; w.tick <= 1201; w.tick++) {
    if (w.tick === 1) {
      a.observation.regionId = 0; // Current parent location matters.
      born(body(2, 1, .2, .31, .4), 0);
      born(body(3, 1, .2, .3, .4), 0);
    }
    if (w.tick === 4) {
      for (const id of [0, 1, 2]) w.living.delete(id);
      w.population = [w.living.get(3)];
      w.dispersal.motes.push({ kind: 'seed', embryo: { parentBodyId: 0, pollenParentId: 1 } });
    }
    if (w.tick === 601) {
      w.dispersal.motes.length = 0;
      const child = body(4, 601, .5, .4, .7);
      child.observation.journey = [1, 2, 3, 2, 5, 6, 5, 6, 3, 6, 6, 1, 601, 7, 6];
      born(child, 0, 1);
    }
    if (w.tick === 602) born(body(5, 602, .5, .4, .7), 0, 99);
    h.observe();
  }
  const { direct, sprouted } = h;
  assert.deepEqual([direct.born, direct.sameRegion, direct.eligible600, direct.alive600], [2, 0, 2, 1]);
  assert.equal(direct.inheritance.differentFromBoth, 1);
  assert.deepEqual([sprouted.born, sprouted.sameRegion, sprouted.unknownRegion, sprouted.eligible600, sprouted.alive600],
    [2, 0, 1, 1, 1]);
  assert.equal(sprouted.inheritance.known, 1);
  const { coat, bias, hardness } = sprouted.inheritance.byGene;
  assert.deepEqual([coat.novel, coat.outsideRange, bias.novel, hardness.outsideRange], [1, 0, 0, 1]);
});

test('a local birth example uses observed shell only at its age-600 follow-up', () => {
  const a = { id: 0, observation: { tick: 0, regionId: 0 }, surfaceGenes: { coat: .2, bias: 0, hardness: 0 } };
  const b = { id: 1, parentBodyId: 0, observation: { tick: 1, regionId: 0, path: { x: 15, y: 20 } },
    surfaceGenes: { coat: .25, bias: 0, hardness: 0 }, massPoints: [{}, {}] };
  const w = { rules: 104, tick: 0, births: 0, population: [a], living: new Map([[0, a]]), dispersal: { motes: [] } };
  const h = admissions(w), r = h.direct.inheritance;
  w.population.push(b); w.living.set(1, b); w.births++;
  for (w.tick = 1; w.tick <= 600; w.tick++) h.observe();
  assert.deepEqual([r.localKnown, r.localChanged, r.largestLocalCoatShiftAt600], [1, 1, null]);
  b.massPoints[0].shell = .18;
  h.observe();
  const e = r.largestLocalCoatShiftAt600;
  assert.deepEqual([e.parent, e.id, e.tick, e.genes.coat, e.meanShell], [0, 1, 601, .25, .09]);
});

test('observer cleanup and matched fresh runs leave both physical archives unchanged', async () => {
  for (const rules of [103, 104, 105, 108, 109, 110, 111, 112]) {
    const open = () => createBasin({ scale: 1, seed: 1321, rules, habitat: 'archipelago', gpu: false });
    const plain = await open();
    let expected;
    try {
      for (let i = 0; i < 4; i++) plain.step();
      expected = await digest(plain);
    } finally { plain.dispose(); }
    const w = await open(), rows = [];
    try {
      const end = await auditSurfaces(w, { ticks: 4, every: 2, report: row => rows.push(row) });
      assert.equal(end.digest, expected);
      assert.deepEqual(rows.map(r => r.tick), [0, 2]);
      assert.equal(end.strikes === null, rules === 103);
      assert.equal(rows[0].residents.surfaces?.initial.covered, rules === 103 ? undefined : 0);
      if (rules >= 104) assert.ok(end.residents.surfaces.initial.covered > 0);
      await assert.rejects(auditSurfaces(w, { ticks: 1, report: () => { throw Error('interrupted'); } }), /interrupted/);
      for (const k of ['observeExchange', 'observeStrike', 'observeLoad']) assert.equal(k in w.state.spatialGrid, false);
    } finally { w.dispose(); }
  }
});

test('bare founders are an explicitly marked initial condition for fresh living-surface trials only', async () => {
  const args = ['--bare-founders', '--scale', '1', '--seed', '1321', '--ticks', '3'], rows = [];
  await main(args, r => rows.push(r));
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.ok(row.bareFounders);
    const g = row.residents.surfaces.initial;
    assert.equal(g.meanGenes.coat, 0);
    assert.ok(g.meanGenes.hardness > 0 && g.meanGenes.bias > 0);
    assert.equal(g.covered, 0);
  }
  await assert.rejects(main(['--bare-founders', '--resume', 'anything.ngz']), /fresh/);
  await assert.rejects(main([...args, '--rules', '103']), /fresh/);
});

test('CLI emits sampled review and resumable final save without overwriting an existing file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'surfaces-'));
  const archive = join(dir, 'end.ngz'), recording = join(dir, 'series.ngv');
  try {
    const rows = [];
    const args = ['--rules', '104', '--scale', '1', '--ticks', '3', '--save', archive];
    await main([...args, '--record', recording, '--record-every', '2'], r => rows.push(r));
    const movie = await openReview(new Blob([await readFile(recording)]));
    assert.deepEqual(movie.ticks, [0, 2, 3]);
    assert.equal((await movie.frame(2)).view.tick, 3);
    const restored = await readWorld(archive, undefined, { gpu: false });
    try { assert.equal(await digest(restored), rows.at(-1).digest); }
    finally { restored.dispose(); }
    await assert.rejects(main(args, () => {}), { code: 'EEXIST' });
    assert.deepEqual((await readdir(dir)).sort(), ['end.ngz', 'series.ngv']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('hardness counts cover loaded tips, including the upper endpoint, with and without room to eat',()=>{
  const l=contactLedger({rules:109,tick:1});
  const hit=(hardness,normalWork,paid,tip=1,before=.5)=>{
    l.observeLoad({id:1},{id:2,surfaceGenes:{hardness}}, {}, {}, {tip},
      {width:2,normalWork,work:.1,closing:.3,centerClosing:.2},before,0,paid);
  };
  hit(1,.06,1); // Closing exactly clears the layer. Only friction can pay.
  hit(.75,.08,1);
  hit(.99,.01,0);
  hit(.749,.02,1);
  hit(.5,.01,1,0); // Core contact.
  hit(.25,.01,1,1,0); // Bare tissue.
  assert.deepEqual(l.loads.coatedTips.map(b=>[b.contacts,b.paid,b.neededFriction]),
    [[0,0,0],[0,0,0],[1,1,1],[3,2,1]]);
});
