import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { MOUTH_LINK_RULES } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { HIT_TICKS, writeLinkMouth } from '../../sim-server/public/observatory/linkPacket.mjs';
import { linkMatch } from '../../sim-server/public/observatory/linkView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  attachFeeding, geometryBytes, packView, recordedParents, unpackView, unpackDisplay, unpackRecording,
  validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = MOUTH_LINK_RULES) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, habitat: 'tidelands', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('a link can catch food and take damage at three independent locations in the same frame', async t => {
  const w = await basin(t), bodies = w.population.filter(b => b.springs.length);
  const first = bodies[0], last = bodies.at(-1);
  Object.assign(first.springs[0], { mouth: .001, feedTick: 0, feedAt: 0 });
  Object.assign(last.springs.at(-1), { mouth: .8, feedTick: 0, feedAt: .4,
    barb: .4, stingAt: .2, stingTick: 0, fray: .6, frayAt: .8, cutTick: 0, cutAt: .8 });
  const { packet, transfer } = packView(w, null, undefined, { exactGeometry: true });
  const wire = structuredClone(packet, { transfer }), c = wire.counts;
  assert.equal(c.linkMouth, c.springs);
  assert.equal(wire.buffers[1].byteLength, geometryBytes({ ...c, linkMouth: 0 }) + c.springs);
  assert.deepEqual(wire.linkMeals, [0, 0, 0, c.springs - 1, 102, 0]);
  validateReviewGeometry(wire);
  const saved = unpackRecording(wire), read = makeShapeReader();
  for (const frame of [unpackView(wire), unpackDisplay(wire), saved]) {
    assert.ok(frame.hasLinkMouth);
    for (const body of [first, last]) {
      const b = frame.living.get(body.id);
      assert.equal(linkMatch(frame, b, 'linkMouth'), true);
      assert.equal(linkMatch(frame, b, 'linkFed'), true);
    }
    const slot = read(frame.living.get(first.id)).springs[0];
    assert.equal(slot.mouth, 1 / 255);
    assert.equal(slot.feedAt, 0);
    const s = read(frame.living.get(last.id)).springs.at(-1);
    for (const key of ['mouth', 'feedTick', 'feedAt', 'stingTick', 'stingAt', 'frayAt', 'cutTick', 'cutAt'])
      assert.equal(s[key], last.springs.at(-1)[key], key);
  }
  assert.ok(saved.population.every(b => !b.shape));
  const rows = recordedParents(wire.buffers[1], c, wire.areas.length);
  attachFeeding(rows, wire.buffers[1], wire);
  for (const b of [first, last]) assert.equal(rows.find(row => row.id === b.id).ambiguousFood, true);
});

test('a meal fades after the same interval as a sting, without hiding the mouth', () => {
  const bytes = new Uint8Array(1), link = { mouth: 1, girth: 0, feedTick: 1, feedAt: 1 };
  assert.deepEqual(writeLinkMouth(bytes, 0, link, HIT_TICKS), [0, 255, HIT_TICKS - 1]);
  assert.equal(writeLinkMouth(bytes, 0, link, HIT_TICKS + 1), undefined);
  assert.equal(bytes[0], 255);
  link.detached = true;
  assert.equal(writeLinkMouth(bytes, 0, link, 1), undefined);
  assert.equal(bytes[0], 0);
});

test('the mouth plane follows compacted food stock and recycled slots lose all previous meals', async t => {
  const w = await basin(t), edge = w.population.flatMap(b => b.springs).at(-1);
  Object.assign(edge, { mouth: .8, feedTick: 0, feedAt: .4 });
  const previous = packView(w).packet, view = unpackDisplay(previous);
  const last = () => view.population.flatMap(b => b.springs).at(-1);
  const slot = last();
  assert.equal(slot.feedAt, .4);
  w.state.particles.length = 2;
  delete w.state.particles[0].planktonEnergy;
  delete edge.feedTick;
  edge.mouth = 1;
  for (const packet of [packView(w, null, previous.buffers).packet, packView(w, null, undefined, { exactGeometry: true }).packet]) {
    assert.equal(packet.counts.foodStock, undefined);
    assert.equal(packet.linkMeals, undefined);
    unpackDisplay(packet, view);
    assert.equal(last(), slot);
    assert.equal(slot.mouth, 1);
    assert.equal(slot.feedTick, undefined);
    assert.equal(slot.feedAt, undefined);
  }
  const old = packView(await basin(t, MOUTH_LINK_RULES - 1)).packet;
  assert.equal(old.counts.linkMouth, undefined);
  const saved = unpackRecording(old);
  assert.equal(saved.hasLinkMouth, false);
  assert.equal(makeShapeReader()(saved.population.find(b => b.springCount)).springs[0].mouth, undefined);
});

test('malformed, duplicate, stale and misplaced meal marks are rejected', async t => {
  const w = await basin(t), [first, second] = w.population.flatMap(b => b.springs);
  first.mouth = 1;
  second.mouth = 0;
  const packet = packView(w).packet, { counts, meta } = packet;
  for (const decode of [unpackView, unpackDisplay, unpackRecording, validateReviewGeometry]) {
    assert.throws(() => decode({ ...packet, meta: { ...meta, rules: MOUTH_LINK_RULES - 1 } }), /Invalid connection/);
    assert.throws(() => decode({ ...packet, counts: { ...counts, linkMouth: counts.springs - 1 } }), /Invalid connection/);
    for (const linkMeals of [[], [0, 5], [0, -1, -1], [0, 256, 0], [0, 0, -1], [0, 0, 1],
      [0, 0, HIT_TICKS], [1, 1, 0], [counts.springs, 0, 0], [0, 5, 0, 0, 6, 0]])
      assert.throws(() => decode({ ...packet, linkMeals }), /Invalid connection/);
  }
});

test('reviewing catches backwards and forwards restores the meal on the correct link', async t => {
  const w = await basin(t), dir = await mkdtemp(join(tmpdir(), 'ng-link-mouth-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'links.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  w.step();
  const b = w.population.find(b => b.springs.length);
  Object.assign(b.springs[0], { mouth: .8, feedTick: w.tick, feedAt: .2 });
  await writer.capture(w);
  await writer.finish();
  const review = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view } = await review.frame(i), s = view.living.get(b.id).springs[0];
    assert.equal(s.feedTick, i ? w.tick : undefined);
    assert.equal(s.feedAt, i ? .2 : undefined);
    if (i) assert.equal(s.mouth, .8);
  }
});
