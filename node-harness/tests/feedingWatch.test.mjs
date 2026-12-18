import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { readPoint } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import {
  feedingRows,
  feedingState,
  feedingWatch,
  pinnedFeeder,
} from '../../sim-server/public/observatory/feedingWatch.mjs';

function keys(world, body, ages) {
  const html = feedingRows(world, body, ages, null);
  return Array.from(html.matchAll(/data-feed="([^"]+)"/g), m => m[1]);
}

test('one physical mouth gains energy and then touches only, in worker and recording frames', async t => {
  const w = await createBasin({ scale: 1, seed: 7319, rules: 66, gpu: false });
  t.after(() => w.dispose());
  let display, key;
  for (const state of ['unknown', 'gained', 'touch']) {
    if (state !== 'unknown') await w.step();
    const body = w.living.get(42);
    assert.equal(feedingState(body.massPoints[9], w.rules), state);
    const { packet } = packView(w, body.id);
    display = unpackView(packet, display);
    for (const v of [display, unpackRecording(packet)]) {
      const b = v.living.get(42);
      key ??= keys(v, b, v.development.ages).at(-1);
      const item = pinnedFeeder(v, b, key);
      assert.equal(item.point, b.massPoints[9]);
      assert.equal(item.name, 'Mouth · Cell 10');
      assert.equal(feedingState(item.point, v.rules), state);
      assert.equal(feedingState(b.massPoints[0], v.rules), w.tick ? 'clear' : 'unknown');
    }
  }
});

test('older positive records still mean gross intake even when the body has no room for all of it', async t => {
  const w = await createBasin({ scale: 1, seed: 7319, rules: 65, gpu: false });
  t.after(() => w.dispose());
  const b = w.living.get(42), room = b.currentMaxEnergy - b.creatureEnergy;
  await w.step();
  assert.ok(b.energyGainedFromEating > room);
  assert.equal(b.creatureEnergy, b.currentMaxEnergy);
  const v = unpackRecording(packView(w, 42).packet);
  const seen = v.living.get(42);
  const panel = feedingRows(v, seen, v.development.ages);
  assert.match(panel, /Intake logged/);
  assert.doesNotMatch(panel, /Energy in|No contact/);
  await w.step();
  assert.equal(feedingState(b.massPoints[9], 65), 'unknown');
});

test('legacy intake may overflow, missing contact data stays unknown and pooled points reset', () => {
  const p = { pos: {} };
  const read = (type, value) => readPoint(p, 1, 2, 1, type * 4, value, 0);
  for (const type of [0, 1]) {
    read(type, 1);
    assert.equal(feedingState(p, 65), 'logged');
    assert.equal(feedingState(p, 60), 'unknown');
    assert.match(feedingRows({ rules: 65, tick: 2 }, { massPoints: [p] }), /overflow/);
    read(type, 0);
    assert.equal(feedingState(p, 66), 'unknown');
    read(type, 2);
    assert.equal(feedingState(p, 66), 'touch');
    assert.equal(feedingState(p, 65), 'unknown');
    read(type, 3);
    assert.equal(feedingState(p, 66), 'clear');
    read(3, 2);
    assert.equal(p.feedingContact, undefined);
    assert.equal(p.fedLastTick, false);
  }
});

test('same-age pins survive unrelated loss, never transfer to a surviving twin or replacement', () => {
  const inherited = { nodeType: 1, ageTicks: 20 };
  const twins = [0, 1].map(() => ({ nodeType: 0, ageTicks: 3 }));
  const body = { id: 9, absoluteAgeTicks: 20, massPoints: [inherited, ...twins] };
  const w = { tick: 40, rules: 66 };
  const [, a, b] = keys(w, body, [20, 3, 3]);
  assert.notEqual(a, b);
  body.massPoints.shift();
  body.massPoints.push({ nodeType: 0, ageTicks: 0 });
  for (const p of body.massPoints) p.ageTicks++;
  body.absoluteAgeTicks++;
  assert.equal(pinnedFeeder(w, body, a).point, twins[0]);
  assert.equal(pinnedFeeder(w, body, b).point, twins[1]);
  assert.equal(pinnedFeeder({ ...w, buffers: [], selectedId: 10 }, body, a), null);
  body.massPoints.shift();
  assert.equal(pinnedFeeder(w, body, a), null);
  assert.equal(pinnedFeeder(w, body, b), null);
  assert.deepEqual(keys(w, body, undefined), []);
});

test('a pinned observation dates the visible meal, drops stale history on a seek or unpin', () => {
  const cells = { span: {}, small: {}, b: { dataset: {} }, output: {} };
  const panel = { querySelector: tag => cells[tag] }, update = feedingWatch(panel);
  const mouth = { ageTicks: 8, nodeType: 1, fedLastTick: true, feedingContact: true };
  const body = { id: 1, absoluteAgeTicks: 8, massPoints: [mouth] };
  const w = { rules: 66, tick: 20 };
  const [pin] = keys(w, body, [8]);
  update(w, body, pin);
  assert.equal(cells.b.textContent, 'Energy in');
  mouth.fedLastTick = false;
  update({ ...w, tick: 24 }, body, pin);
  assert.equal(cells.b.textContent, 'Touch only');
  assert.equal(cells.output.textContent, 'Tick 20 · Energy in');
  update({ ...w, tick: 23 }, body, pin);
  assert.equal(cells.output.hidden, true);
  update(w, body, null);
  assert.equal(panel.hidden, true);
});
