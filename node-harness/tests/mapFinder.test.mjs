import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { mapDecisions } from '../../sim-server/public/observatory/responses.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const basin = rules => createBasin({ rules, seed: 15, scale: 1, habitat: 'basin', gpu: false });

function checkChoices(w) {
  for (const [key, id] of [['imageChange', 2], ['poseChange', 12]]) {
    const match = observeLife(w, key);
    assert.equal(match.count, 1);
    assert.equal(match.body.id, id);
  }
  assert.equal(observeLife(w, 'imageChange', null, null, false, 'poseChange').count, 0);
}

test('two fresh map effects survive worker transfer and recording seeks, independent of food history', async t => {
  const learning = new Map(new Map(filterGroups).get('Learning'));
  assert.equal(learning.get('imageChange'), 'Target position changed thrust');
  assert.equal(learning.get('poseChange'), 'Posture changed thrust');
  const w = await basin(114);
  t.after(() => w.dispose());
  const n = w.population.length, step = Math.ceil(n / 8);
  assert.equal(activityBytes(n, 114) - activityBytes(n, 113), 2 * step);
  const dir = await mkdtemp(join(tmpdir(), 'map-finder-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'map.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  while (w.tick < 11) w.step();
  await writer.capture(w);
  await writer.finish();

  // Each family also has a real, nonzero effect below the finder threshold.
  for (const [key, above, below] of [['image', 2, 0], ['pose', 12, 35]]) {
    assert.ok(mapDecisions(w.living.get(above))[key].shift >= 0.05);
    const small = mapDecisions(w.living.get(below))[key].shift;
    assert.ok(small > 0 && small < 0.05);
  }
  checkChoices(w);
  const { packet, transfer } = packView(w, 2);
  const live = unpackDisplay(structuredClone(packet, { transfer }));
  assert.ok(live.development.mapChoice.image.shift >= 0.05);
  const film = await openReview(new Blob([await readFile(path)]));
  for (const view of [live, (await film.frame(1)).view]) {
    assert.ok(view.hasMapChanges && view.hasSeenMeal && view.hasBearingShift);
    checkChoices(view);
    assert.equal(observeLife(view, 'seenMeal').count, 0);
    assert.equal(observeLife(view, 'bearingShift').count, observeLife(w, 'bearingShift').count);
  }
  const early = (await film.frame(0)).view;
  assert.equal(observeLife(early, 'imageChange').count, 0);
  assert.equal(observeLife(early, 'poseChange').count, 0);
  const back = (await film.frame(1)).view;
  checkChoices(back);
  assert.ok(back.population.every(b => b.shape === null), 'search leaves recorded meshes unloaded');

  // A checkpoint-only conversion has no step function and no sightings log.
  const frozen = Object.create(w, { step: { value: undefined } });
  const compact = packView(frozen, null, live.buffers).packet;
  assert.equal(compact.counts.activities, packet.counts.activities - 2 * step);
  unpackDisplay(compact, live);
  checkChoices(live);
  assert.ok(live.hasMapChanges && !live.hasSeenMeal && !live.hasBearingShift);
  assert.equal(observeLife(live, 'bearingShift').count, 0);
});

test('R113 food flags cannot be mistaken for the two new map effects', async t => {
  const w = await basin(113);
  t.after(() => w.dispose());
  const view = unpackDisplay(packView(w).packet);
  while (w.tick < 11) w.step();
  unpackDisplay(packView(w, null, view.buffers).packet, view);
  assert.ok(view.hasSeenMeal && view.hasBearingShift && !view.hasMapChanges);
  assert.ok(observeLife(view, 'bearingShift').count > 0);
  assert.ok(view.population.every(b => b.imageChange === false && b.poseChange === false));
  for (const sample of [w, view]) {
    assert.equal(observeLife(sample, 'imageChange').count, 0);
    assert.equal(observeLife(sample, 'poseChange').count, 0);
  }
});
