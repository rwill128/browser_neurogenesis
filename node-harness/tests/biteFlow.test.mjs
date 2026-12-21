import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshotBiteFlow, startBiteFlow, stopBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { startExchanges, inspectExchanges, stopExchanges } from '../../sim-server/public/observatory/exchanges.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function scene(tick = 0, rules = 104) {
  const grid = [], living = new Map();
  const w = { rules, tick, living, state: { spatialGrid: grid } };
  for (const id of [0, 1, 2, 2 ** 40]) living.set(id, {
    id, massPoints: [{ policyOrigin: 'same' }, {}, {}], observation: { tick: 0 },
  });
  function strike(a, b, paid, fang = 0, target = 0) {
    const from = living.get(a), to = living.get(b);
    grid.observeBiteFlow(from, to, from.massPoints[fang], to.massPoints[target], paid, .2, .1, 3);
  }
  return { w, grid, strike };
}

test('live R104 only, idempotent at frame boundaries and independent of existing taps', () => {
  const old = scene(0, 103);
  assert.equal(startBiteFlow(old.w), false);
  assert.equal(old.grid.observeBiteFlow, undefined);
  const { w, grid, strike } = scene(50);
  const audit = () => {};
  Object.defineProperty(grid, 'observeStrike', { value: audit });
  assert.equal(startExchanges(w), true);
  assert.equal(snapshotBiteFlow(w), undefined);
  assert.equal(startBiteFlow(w), true);
  assert.equal(snapshotBiteFlow(w), undefined);
  assert.deepEqual(Object.keys(grid), []);
  strike(1, 0, 1); // This step was already complete at attachment.
  assert.equal(snapshotBiteFlow(w), undefined);
  w.tick++;
  strike(1, 0, 2);
  assert.equal(startBiteFlow(w), true);
  assert.equal(snapshotBiteFlow(w).since, 50);
  assert.equal(snapshotBiteFlow(w).rows[0].gain, 2);
  stopBiteFlow(w);
  assert.equal(snapshotBiteFlow(w), undefined);
  assert.equal('observeBiteFlow' in grid, false);
  assert.equal(grid.observeStrike, audit);
  assert.equal(typeof grid.observeExchange, 'function');
  assert.ok(startBiteFlow(w));
  assert.equal(snapshotBiteFlow(w), undefined);
  Object.defineProperty(grid, 'observeBiteFlow', { value: audit });
  assert.equal(startBiteFlow(w), false);
  stopBiteFlow(w);
  assert.equal(grid.observeBiteFlow, audit);
});

test('directed totals keep multiple fangs, reciprocal strikes and last blocked contact', () => {
  const { w, strike } = scene();
  startBiteFlow(w);
  w.tick++;
  strike(2 ** 40, 1, 2);
  strike(2, 0, 1);
  strike(0, 2, 1.25);
  strike(0, 1, 0);
  w.tick++;
  strike(0, 2, .5, 1, 1);
  strike(0, 2, 0, 2, 1);
  const expected = { since: 0, rows: [
    { a: 0, b: 1, gain: 0, blocked: 1, hits: 1, last: 1, paid: 0, fang: 0, target: 0 },
    { a: 0, b: 2, gain: 1.75, blocked: 1, hits: 3, last: 2, paid: 0, fang: 2, target: 1 },
    { a: 2, b: 0, gain: 1, blocked: 0, hits: 1, last: 1, paid: 1, fang: 0, target: 0 },
    { a: 2 ** 40, b: 1, gain: 2, blocked: 0, hits: 1, last: 1, paid: 2, fang: 0, target: 0 },
  ] };
  const first = snapshotBiteFlow(w);
  assert.deepEqual(first, expected);
  first.rows[1].gain = -99;
  assert.deepEqual(snapshotBiteFlow(w), expected);
});

test('the final strike alone associates coating history with a pair’s latest cells', () => {
  const { w, grid } = scene(50, 149);
  startBiteFlow(w);
  const a = w.living.get(0), b = w.living.get(1);
  a.surfaceGenes = b.surfaceGenes = { hardness: .5 };
  const hit = (from, to, index, paid, before, after) => {
    const fang = from.massPoints[index];
    fang.radius = 2;
    grid.observeBiteFlow(from, to, fang, to.massPoints[index], paid, before, after, 1, 1, 0, 0, after);
  };
  const rows = () => snapshotBiteFlow(w).rows;
  w.tick++;
  hit(a, b, 0, 1, .2, 0);
  hit(b, a, 0, 0, .8, .4);
  const breach = rows()[0];
  assert.equal(breach.coatedLast, true);
  hit(a, b, 1, 1, 0, 0);
  const [bare, defended] = rows();
  assert.equal(bare.target, 1);
  assert.deepEqual(bare.contact, breach.contact);
  assert.equal(bare.last, bare.contact.tick);
  assert.equal(bare.paid, bare.contact.paid);
  assert.ok(!Object.hasOwn(bare, 'coatedLast'));
  assert.equal(defended.coatedLast, true);
  hit(a, b, 2, 0, .3, .1);
  assert.equal(rows()[0].coatedLast, true);
  assert.equal(rows()[0].contact.order, 3);
  w.tick++;
  hit(a, b, 1, 1, 0, 0);
  assert.ok(!Object.hasOwn(rows()[0], 'coatedLast'));
});

test('resolve surviving point identity across reindexing, lost tissue and either death', () => {
  const { w, strike } = scene();
  startBiteFlow(w);
  w.tick = 5;
  strike(1, 2, 1);
  strike(2, 1, 0);
  const a = w.living.get(1), b = w.living.get(2);
  b.massPoints.reverse();
  a.massPoints[0] = { ...a.massPoints[0] };
  const sites = () => snapshotBiteFlow(w).rows.map(r => [r.a, r.b, r.fang, r.target]);
  assert.deepEqual(sites(), [[1, 2, -1, 2], [2, 1, 2, -1]]);
  w.tick++;
  strike(2, 1, 2, 1, 1);
  a.massPoints[1].detached = true;
  assert.deepEqual(sites(), [[1, 2, -1, 2], [2, 1, 1, -1]]);
  w.living.delete(1);
  assert.deepEqual(sites(), [[1, 2, -1, 2], [2, 1, 1, -1]]);
  w.living.delete(2);
  assert.equal(snapshotBiteFlow(w), undefined);
});

test('exact half-open 60-step window through wrap, high contact load and long quiet spells', () => {
  const { w, strike } = scene(91);
  startBiteFlow(w);
  for (let i = 1; i <= 181; i++) {
    w.tick++;
    strike(0, 1, i);
    if (i === 1) for (let j = 0; j < 500; j++) strike(0, 1, .25);
    if (i !== 1 && i !== 60 && i !== 61 && i !== 181) continue;
    const { since, rows: [r] } = snapshotBiteFlow(w);
    const n = Math.min(i, 60);
    assert.equal(since, w.tick - n);
    assert.equal(r.hits, n + (i <= 60 ? 500 : 0));
    assert.equal(r.gain, n * (2 * i - n + 1) / 2 + (i <= 60 ? 125 : 0));
  }
  w.tick += 59;
  assert.equal(snapshotBiteFlow(w).rows[0].hits, 1);
  w.tick++;
  assert.equal(snapshotBiteFlow(w), undefined);
  w.tick += 1800;
  strike(0, 1, 0);
  assert.equal(snapshotBiteFlow(w).rows[0].gain, 0);
});

test('natural blocked and paid strikes agree with the independent ledgers and preserve the trajectory', async () => {
  const open = () => createBasin({ rules: 104, seed: 1321, scale: 1, habitat: 'basin', gpu: false });
  const plain = await open();
  let expected;
  try {
    for (let i = 0; i < 72; i++) plain.step();
    expected = await digest(plain);
  } finally { plain.dispose(); }
  const w = await open(), grid = w.state.spatialGrid;
  const observed = [];
  Object.defineProperty(grid, 'observeStrike', { configurable: true, value(a, b, fang, target, paid) {
    observed.push({ tick: w.tick, a: a.id, b: b.id, paid });
  } });
  try {
    assert.ok(startExchanges(w));
    assert.ok(startBiteFlow(w));
    for (let i = 0; i < 72; i++) {
      w.step();
      snapshotBiteFlow(w);
    }
    const { since, rows } = snapshotBiteFlow(w);
    assert.equal(since, 12);
    const events = observed.filter(o => o.tick > since && o.a === 39 && o.b === 40);
    assert.ok(events.some(o => o.paid === 0) && events.some(o => o.paid > 0));
    const row = rows.find(r => r.a === 39 && r.b === 40);
    assert.equal(row.hits, events.length);
    assert.equal(row.blocked, events.filter(o => !o.paid).length);
    assert.equal(row.gain, events.reduce((sum, o) => sum + o.paid, 0));
    assert.equal(row.gain, inspectExchanges(w, 39).recent.partners.find(p => p.id === 40).received);
    assert.ok(row.fang >= 0 && row.target >= 0);
    assert.equal(await digest(w), expected);
  } finally {
    delete grid.observeStrike;
    stopBiteFlow(w);
    stopExchanges(w);
    w.dispose();
  }
});

test('the newest strike follows its original material frame across reindexing until expiry', () => {
  const { w, grid } = scene(50, 130);
  startBiteFlow(w);
  const a = w.living.get(0), b = w.living.get(1), target = b.massPoints[1];
  b.surfaceGenes = { hardness: .5 };
  const hit = (patch) => grid.observeBiteFlow(a, b, a.massPoints[0], target,
    1, 0, 0, 1, 1, 0, 0, 0, null, 0, { patch, width: 1, work: .01 });
  const latest = () => snapshotBiteFlow(w).rows[0];
  w.tick++;
  target.ring = { angle: -1 };
  hit({ start: 6, count: 2 });
  hit({ start: 31, count: 3 });
  b.massPoints.shift();
  target.ring.angle += .7;
  w.tick += 11;
  assert.equal(latest().target, 0);
  assert.deepEqual(latest().footprint, [31, 3]);
  assert.deepEqual(latest().footprint, [31, 3]);
  w.tick++;
  assert.equal(latest().footprint, undefined);
  hit({ start: 0, count: 8 });
  assert.deepEqual(latest().footprint, [0, 8]);
  target.ring = { ...target.ring };
  assert.equal(latest().footprint, undefined);
  hit({ start: 2, count: 4 });
  hit(undefined);
  assert.equal(latest().footprint, undefined);
  hit({ start: 4, count: 5 });
  target.detached = true;
  assert.equal(latest().footprint, undefined);
  assert.equal(latest().target, -1);
});
