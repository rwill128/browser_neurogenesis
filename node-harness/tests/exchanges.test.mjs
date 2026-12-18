import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectExchanges, startExchanges, stopExchanges } from '../../sim-server/public/observatory/exchanges.mjs';

function world(tick = 0, rules = 66) {
  const state = { spatialGrid: [] };
  const living = new Map();
  function add(id, born = basin.tick) {
    const b = { id, observation: { tick: born } };
    living.set(id, b);
    return b;
  }
  function pay(to, from, amount) {
    state.spatialGrid.observeExchange(living.get(to), living.get(from), amount);
  }
  const basin = { state, tick, rules, living, add, pay };
  add(0, 0);
  add(1, 0);
  return basin;
}

test('start on a completed frame, gate old semantics, and reset at load or birth', () => {
  const old = world(100, 65);
  assert.equal(startExchanges(old), false);
  assert.equal(old.state.spatialGrid.observeExchange, undefined);
  const w = world(100);
  assert.equal(inspectExchanges(w, 0), undefined);
  assert(startExchanges(w));
  assert.equal(Object.keys(w.state.spatialGrid).length, 0);
  assert.equal(inspectExchanges(w, 0).since, 100);
  assert.equal(inspectExchanges(w, 0).received, 0);
  assert.equal(inspectExchanges(w, 99), undefined);
  w.tick++;
  w.add(2);
  w.pay(0, 1, 5);
  assert(startExchanges(w));
  assert.equal(inspectExchanges(w, 0).received, 5);
  assert.equal(inspectExchanges(w, 2).since, 101);
  const other = world(101);
  assert(startExchanges(other));
  assert.equal(inspectExchanges(other, 0).received, 0);
  stopExchanges(w);
  assert.equal(w.state.spatialGrid.observeExchange, undefined);
  assert.equal(inspectExchanges(w, 0), undefined);
  assert(startExchanges(w));
  assert.equal(inspectExchanges(w, 0).since, 101);
  assert.equal(inspectExchanges(w, 0).received, 0);
});

test('several fangs and several opponents never offset an unrelated payment', () => {
  const w = world();
  w.add(2);
  startExchanges(w);
  w.tick = 1;
  w.pay(0, 1, 2);
  w.pay(0, 2, 6);
  w.pay(1, 0, 5);
  w.pay(0, 1, 1);
  w.pay(2, 0, 2);
  w.tick++;
  w.pay(1, 0, 7);
  w.pay(2, 0, 0);
  const s = inspectExchanges(w, 0);
  assert.equal(s.received, 9);
  assert.equal(s.lost, 14);
  assert.equal(s.net, -5);
  assert.equal(s.matched, 5);
  assert.equal(s.mutualTicks, 1);
  assert.equal(s.recent.matched, 5);
  assert.deepEqual(s.recent.partners, [
    { id: 1, living: true, lastTick: 2, received: 3, lost: 12, net: -9, matched: 3, mutualTicks: 1 },
    { id: 2, living: true, lastTick: 1, received: 6, lost: 2, net: 4, matched: 2, mutualTicks: 1 },
  ]);
  assert.equal(inspectExchanges(w, 1).matched, 3);
  assert.equal(inspectExchanges(w, 2).net, -4);
  assert.equal(JSON.stringify(s), JSON.stringify(structuredClone(s)));
  s.recent.partners[0].id = -1;
  w.living.delete(1);
  const latest = inspectExchanges(w, 0);
  assert.equal(latest.recent.partners[0].id, 1);
  assert.equal(latest.recent.partners[0].living, false);
  assert.equal(inspectExchanges(w, 1), undefined);
  w.add(1);
  assert.equal(inspectExchanges(w, 1).received, 0);
});

test('as the ring wraps, keep all-time totals and omit an incomplete oldest tick', () => {
  const w = world();
  w.add(2);
  w.add(3);
  startExchanges(w);
  for (let i = 1; i <= 100; i++) {
    w.tick = i;
    for (let j = 1; j <= 3; j++) {
      w.pay(0, j, j);
      w.pay(j, 0, 0.5);
    }
  }
  const s = inspectExchanges(w, 0);
  assert.equal(s.received, 600);
  assert.equal(s.lost, 150);
  assert.equal(s.matched, 150);
  assert.equal(s.mutualTicks, 100);
  assert.equal(s.recent.truncated, true);
  assert.equal(s.recent.since, 79);
  assert.equal(s.recent.received, 21 * 6);
  assert.equal(s.recent.lost, 21 * 1.5);
  assert.equal(s.recent.matched, 21 * 1.5);
  const a = inspectExchanges(w, 1);
  assert.equal(a.recent.since, 40);
  assert.equal(a.recent.truncated, false);
  assert.equal(a.recent.received, 30);
  w.tick = 160;
  const expired = inspectExchanges(w, 0);
  assert.equal(expired.recent.truncated, false);
  assert.deepEqual(expired.recent.partners, []);
  assert.equal(expired.net, 450);
});

test('one oversized tick does not silently undercount two-way transfers', () => {
  const w = world();
  startExchanges(w);
  w.tick++;
  for (let j = 1; j <= 65; j++) {
    if (j > 1) w.add(j, 0);
    w.pay(0, j, 1);
  }
  w.pay(1, 0, 2);
  const s = inspectExchanges(w, 0);
  assert.equal(s.net, 63);
  assert.equal(s.matched, null);
  assert.equal(s.mutualTicks, null);
  assert.equal(s.recent.truncated, true);
  assert.equal(s.recent.since, 1);
  assert.deepEqual(s.recent.partners, []);
  assert.equal(inspectExchanges(w, 1).matched, 1);
  w.tick++;
  w.pay(0, 1, 1);
  w.pay(1, 0, 1);
  const fresh = inspectExchanges(w, 0);
  assert.equal(fresh.matched, null);
  assert.equal(fresh.recent.matched, 1);
  assert.equal(fresh.recent.partners[0].lastTick, 2);
});

import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { exchangePanel } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { packView, unpackView, inspectView, applyViewDetail } from '../../sim-server/public/observatory/viewPacket.mjs';

test('recorded and live views retain signed transfers, dates and exact pair identities across selection', async () => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 7319, rules: 66 });
  try {
    const [a, b, other] = w.population;
    assert.equal(w.state.spatialGrid.observeExchange, undefined);
    packView(w);
    assert.equal(inspectView(w, a.id).exchanges, undefined);
    w.tick++;
    w.state.spatialGrid.observeExchange(a, b, 7);
    w.state.spatialGrid.observeExchange(b, a, 3);
    w.state.spatialGrid.observeExchange(other, a, 5);
    const packet = packView(w, a.id).packet;
    const v = unpackView(packet);
    const draw = id => exchangePanel(v, v.living.get(id));
    const html = draw(a.id);
    assert.equal(html, exchangePanel(w, a));
    assert.match(html, /−1.00/);
    assert.match(html, /\+4.00/);
    assert.match(html, /Largest of 2/);
    assert.match(html, new RegExp('data-exchange="' + b.id + '"'));
    assert.equal(draw(b.id), '');
    const d = JSON.parse(JSON.stringify(inspectView(w, b.id)));
    applyViewDetail(v, d);
    assert.match(draw(b.id), /−4.00/);
    assert.equal(draw(a.id), '');
    v.living.delete(a.id);
    assert.match(draw(b.id), /no longer living/);
    assert.doesNotMatch(draw(b.id), /data-exchange/);
    d.exchanges.pair.id = '<b>invalid';
    assert.doesNotMatch(draw(b.id), /invalid/);
    d.exchanges.tick++;
    assert.equal(draw(b.id), '');
    delete d.exchanges;
    applyViewDetail(v, d);
    assert.equal(draw(b.id), '');
  } finally { w.dispose(); }
});
