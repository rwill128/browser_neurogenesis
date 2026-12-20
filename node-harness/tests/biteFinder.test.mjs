import test from 'node:test';
import assert from 'node:assert/strict';
import { biteFinder, nextBite } from '../../sim-server/public/observatory/biteFinder.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';

const strike = (a, b, last, paid = 1) => ({
  a, b, last, paid, gain: paid, hits: 1, blocked: paid ? 0 : 1, fang: 0, target: 0,
});
function scene(...rows) {
  return {
    tick: 100, rules: 104, version: 1, biteFlow: { since: 40, rows },
    living: new Set([0, 1, 2, 3, 2 ** 42]),
  };
}

test('newest living encounter first, including blocked strikes and surviving animals that lost tissue', () => {
  const stale = strike(0, 2, 40), early = strike(2, 3, 101), dead = strike(3, 5, 100);
  const w = scene(stale, early, dead);
  assert.equal(nextBite(w), null);
  const blocked = strike(0, 2 ** 42, 100, 0), paid = strike(1, 3, 98);
  const shed = { ...strike(2, 0, 100), target: -1 };
  w.biteFlow.rows.push(shed, paid, blocked);
  assert.equal(nextBite(w), blocked);
  w.living.delete(blocked.b);
  assert.equal(nextBite(w), shed);
  w.living.delete(shed.b);
  assert.equal(nextBite(w), paid);
  w.biteFlow.since = 98;
  assert.equal(nextBite(w), null);
});

test('cycle pairs exactly once in either direction on a paused sample, without changing the observation', () => {
  const a = strike(1, 0, 100), b = strike(2, 1, 99), c = strike(3, 0, 98);
  const w = scene(a, strike(0, 1, 97), c, b, strike(1, 2, 99, 0));
  const snapshot = structuredClone(w);
  assert.equal(nextBite(w), a);
  assert.equal(nextBite(w, { a: 0, b: 1 }), b);
  assert.equal(nextBite(w, b), c);
  assert.equal(nextBite(w, c), a);
  assert.equal(nextBite(w, { a: 2, b: 3 }), a);
  assert.deepEqual(w, snapshot);
});

function fixture(w) {
  const nodes = { b: {}, span: {}, small: {} };
  const button = { querySelector: s => nodes[s], matches: () => button.held };
  const calls = [], notices = [];
  const ctl = biteFinder(button, {
    current: () => w, tracking: () => calls.at(-1),
    track: (a, b) => calls.push({ a, b }), notify: message => notices.push(message),
  });
  ctl.refresh();
  return { ...ctl, ...nodes, calls, notices, button };
}

test('a roster change during a press never substitutes another encounter or a descendant', () => {
  const w = scene(strike(0, 1, 100, 0), strike(2, 3, 99));
  const { refresh, b, span, small, button, notices, calls } = fixture(w);
  assert.equal(b.textContent, 'Watch bite');
  assert.equal(small.textContent, 'Blocked this tick');
  button.held = true;
  w.living.delete(0);
  w.version++;
  refresh();
  assert.equal(span.textContent, '#0 & #1');
  button.held = false;
  button.onclick();
  assert.equal(notices.length, 1);
  assert.deepEqual(calls, []);
  assert.equal(small.textContent, 'Bite · 1 tick ago');
  assert.equal(span.textContent, '#2 & #3');
  button.onclick();
  assert.deepEqual(calls, [{ a: 2, b: 3 }]);
  assert.equal(b.textContent, 'Refocus');
  w.biteFlow.rows.push(strike(1, 3, 100));
  w.version++;
  refresh();
  assert.equal(b.textContent, 'Next bite');
  button.onclick();
  assert.deepEqual(calls.at(-1), { a: 1, b: 3 });
});

test('empty and legacy frames clear the offer, including backwards seeks and restored IDs', () => {
  const w = scene(strike(0, 1, 97));
  const { button, reset, refresh, calls, small, span } = fixture(w);
  assert.equal(small.textContent, 'Bite · 3 ticks ago');
  w.version = -1;
  w.tick = 10;
  w.biteFlow = null;
  refresh();
  assert.ok(button.disabled && !button.hidden);
  assert.equal(span.textContent, '');
  reset();
  Object.assign(w, scene(strike(0, 1, 96, 0)));
  button.onclick();
  assert.deepEqual(calls, []);
  refresh();
  assert.equal(small.textContent, 'Blocked · 4 ticks ago');
  reset();
  w.rules = 103;
  refresh();
  assert.ok(button.hidden && button.disabled);
});

test('a real strike is findable in the worker and film without materializing recorded anatomy', async t => {
  const w = await createBasin({ rules: 104, scale: 1, seed: 1321, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  packView(w);
  for (let i = 0; i < 72; i++) w.step();
  const { packet } = packView(w);
  const live = unpackDisplay(packet), film = unpackRecording(packet);
  const row = nextBite(live);
  assert.ok(row && live.living.has(row.a) && live.living.has(row.b));
  assert.deepEqual(nextBite(film), row);
  const f = fixture(film);
  f.button.onclick();
  assert.deepEqual(f.calls, [{ a: row.a, b: row.b }]);
  assert.ok(film.population.every(body => body.shape === null));
});
