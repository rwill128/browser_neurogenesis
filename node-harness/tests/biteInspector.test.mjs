import assert from 'node:assert/strict';
import test from 'node:test';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';

const strike = (a, b, gain, blocked = 0) => ({
  a, b, gain, blocked, hits: blocked + Number(gain > 0), last: 93, paid: gain, fang: -1, target: -1,
});

function scene(...rows) {
  return {
    tick: 100, rules: 104, selectedId: 0, buffers: [],
    living: new Map([0, 1, 2].map(id => [id, { id }])),
    biteFlow: { since: 40, rows },
  };
}

test('the inspector counts both directions, blocks by the defender and zero net without merging other pairs', () => {
  const w = scene(strike(2, 0, 5), strike(0, 1, 3.25, 2), strike(1, 0, 3.25, 7),
    strike(0, 8, 1.375), strike(2, 1, 123));
  const html = recentBites(w, w.living.get(0));
  assert.match(html, /Last 60 ticks/);
  assert.match(html, /#0 blocked 7 bites<br>#1 blocked 2 bites/);
  assert.match(html, /title="0" class="">0</);
  assert.match(html, /class="loss">−5.00</);
  assert.match(html, /title="1.375" class="surplus">\+1.38</);
  assert.match(html, /<tfoot>[\s\S]*−3.63</);
  assert.match(html, /#8<small>No longer alive/);
  assert.doesNotMatch(html, /123|data-exchange="8"/);
  assert.deepEqual([...html.matchAll(/data-exchange="(\d+)" data-owner="0"/g)].map(m => m[1]), ['1', '2']);
  assert.match(html, /reserve/);
  w.selectedId = 1;
  assert.equal(recentBites(w, w.living.get(0)), '');
  assert.match(recentBites(w, w.living.get(1)), /data-exchange="0" data-owner="1"/);
});

test('a blocked-only opponent remains visible for the measured window, invalid and unrelated rows stay hidden', () => {
  const w = scene(strike(0, 1, 0, 3));
  const show = () => recentBites(w, w.living.get(0));
  w.tick = 93;
  w.biteFlow.since = 92;
  assert.match(show(), /This tick[\s\S]*#1 blocked 3 bites/);
  assert.match(recentBites(scene(strike(1, 0, 0, 1)), {id: 0}), /#0 blocked 1 bite</);
  assert.doesNotMatch(show(), /surplus|class="loss"|<tfoot>/);
  assert.equal(recentBites({ ...w, rules: 103 }, w.living.get(0)), '');
  assert.equal(recentBites({ ...w, biteFlow: null }, w.living.get(0)), '');
  for (const bad of [{ a: 2 }, { b: '<svg>' }, { last: 92 }, { last: 94 }, { gain: NaN }, { blocked: -1 }]) {
    w.biteFlow.rows = [{ ...strike(0, 1, 0, 3), ...bad }];
    assert.equal(show(), '');
  }
});

test('a paid bite and two blocked strikes in a worker or film retain one tracking control and the earlier totals', async t => {
  const w = await createBasin({ seed: 1321, rules: 104, gpu: false, scale: 1 });
  t.after(() => w.dispose());
  const a = w.population.find(b => b.massPoints.some(p => p.nodeType === 0));
  const fang = a.massPoints.find(p => p.nodeType === 0);
  const b = w.population.find(b => b !== a), grid = w.state.spatialGrid;
  packView(w);
  w.tick = 1;
  grid.observeExchange(a, b, 10);
  w.tick = 61;
  grid.observeExchange(a, b, 2);
  for (const paid of [0, 2, 0]) grid.observeBiteFlow(a, b, fang, b.massPoints[0], paid);
  const packet = packView(w, a.id).packet;
  const pane = {};
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  for (const v of [unpackDisplay(packet), unpackRecording(packet)]) {
    const body = v.living.get(a.id);
    const recent = recentBites(v, body);
    assert.match(recent, /\+2.00/);
    assert.match(recent, new RegExp('#' + b.id + ' blocked 2 bites'));
    details(v, body, false);
    assert.match(pane.innerHTML, /Recent bites[\s\S]*Living shell[\s\S]*Fang exchanges[\s\S]*\+12.00/);
    assert.equal(pane.innerHTML.match(/data-exchange=/g)?.length, 1);
    v.biteFlow = null;
    details(v, body, false);
    assert.doesNotMatch(pane.innerHTML, /Recent bites/);
    assert.match(pane.innerHTML, /Fang exchanges[\s\S]*data-exchange/);
  }
});
