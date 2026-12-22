import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { EMBEDDING_RULES } from '../../sim-server/public/full-sim/js/engine/embedding.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { embeddedPose, liveEmbedding, readEmbeddings } from '../../sim-server/public/observatory/embeddedView.mjs';
import { formColor } from '../../sim-server/public/observatory/pigment.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { showTeeth } from '../../sim-server/public/observatory/toothView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function marks(world, pos) {
  const caught = [];
  showTeeth(world, { ...pos, w: 640, h: 480, z: 14 }, world, makeShapeReader(),
    null, null, () => {}, caught);
  return caught;
}

test('a cuff follows the first physical intersection, even across a periodic edge', () => {
  const p = { pos: { x: 99, y: 2 }, radius: 1 };
  const q = { pos: { x: 1.5, y: 2 }, radius: 1 };
  const prey = { id: 12, massPoints: [q] };
  const world = { living: new Map([[12, prey]]), width: 100, height: 100 };
  const tooth = { tip: .35, length: 1.8, ux: 1, uy: 0 };
  const hold = { id: 12, siteIndex: 0, depth: .42 };
  const pose = embeddedPose(world, p, tooth, hold);
  assert.equal(pose.x, 100.5);
  assert.equal(pose.y, 2);
  assert.equal(pose.color, formColor(prey));
  assert.ok(embeddedPose(world, p, tooth, { ...hold, depth: .2 }).depth < pose.depth);
  q.pos.y += 3;
  assert.equal(embeddedPose(world, p, tooth, hold), undefined);
  q.pos.y = 2;
  tooth.length = .9;
  assert.equal(embeddedPose(world, p, tooth, hold), undefined);
});

test('an actual embedded tooth stays visible only while held on live, borrowed and review frames', async t => {
  const world = await createBasin({ scale: 4, seed: 1321, habitat: 'archipelago',
    controller: 'adaptive', rules: EMBEDDING_RULES, gpu: false });
  t.after(() => world.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-caught-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'contact.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  while (world.tick < 19) world.step();
  const b = world.living.get(112), p = b.massPoints[9], pos = { ...p.pos };
  assert.equal(p.embedded.id, 127);
  await writer.capture(world);
  const packet = packView(world).packet;
  const [row] = packet.embeddedTeeth;
  assert.deepEqual(row.slice(0, 4), [112, 9, 127, 7]);
  const view = unpackDisplay(packet), saved = unpackRecording(packet);
  const [actual] = marks(world, pos), [display] = marks(view, pos);
  assert.equal(actual.color, formColor(world.living.get(127)));
  assert.ok(Math.hypot(display.x - actual.x, display.y - actual.y) < .001);
  assert.deepEqual(marks(saved, pos), [display]);
  assert.ok(saved.population.every(b => !b.shape));
  // A missing locus must not redirect a grip to its successor.
  assert.equal(liveEmbedding(world, b, { ...p, embedded: { ...p.embedded, site: 'gone' } }), undefined);
  const prior = { ...view, rules: EMBEDDING_RULES - 1 };
  assert.throws(() => readEmbeddings([row], prior, 200), /Invalid embedded/);
  for (const rows of [[], [row, row], [row.slice(1)]])
    assert.throws(() => readEmbeddings(rows, view, 200), /embedded/);
  for (const [i, value] of [[0, -1], [1, 200], [2, 112], [3, -1], [4, .0], [4, 2], [5, NaN], [5, 1.2]]) {
    const bad = row.with(i, value);
    assert.throws(() => readEmbeddings([bad], view, 200), /Invalid embedded/);
  }
  world.step();
  assert.equal(marks(world, pos).length, 1);
  world.step();
  assert.equal(p.embedded, undefined);
  await writer.capture(world);
  await writer.finish();
  unpackDisplay(packView(world).packet, view);
  assert.equal(view.embeddedTeeth, undefined);
  assert.deepEqual(marks(view, pos), []);
  const file = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) assert.deepEqual(marks((await file.frame(i)).view, pos), i ? [] : [display]);
});
