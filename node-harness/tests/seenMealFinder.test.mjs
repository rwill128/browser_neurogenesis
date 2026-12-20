import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { RECEPTOR_RULES } from '../../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { filters, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { stopFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  activityBytes, applyViewDetail, inspectView, packView, unpackDisplay, unpackRecording,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const find = world => observeLife(world, 'seenMeal');
const eye = b => b.massPoints.find(p => p.nodeType === NodeType.EYE);
const mouth = b => b.massPoints.find(p => p.nodeType === NodeType.EATER);

test('only a meal from a previously seen particle qualifies through live inspection and playback', async t => {
  assert.equal(new Map(filters).get('seenMeal'), 'Ate food seen earlier');
  const w = await createBasin({ seed: 1321, scale: 1, rules: RECEPTOR_RULES, gpu: false });
  t.after(() => w.dispose());
  const n = w.population.length;
  const [a, b, c] = w.population.filter((body, i) => i >= 8 && eye(body) && mouth(body));
  const food = { pos: { x: 8, y: 10 } };
  const other = { pos: { ...food.pos } };
  const initial = packView(w).packet;
  assert.equal(initial.counts.activities, activityBytes(n, RECEPTOR_RULES, false) + 2 * Math.ceil(n / 8));
  const observer = w.state.spatialGrid.observeFood;
  w.step();
  for (const body of [a, b, c]) observer.sight(body, eye(body), food);
  observer.bite(b, mouth(b), food, 1);
  assert.equal(find(w).count, 0);
  w.step();
  observer.bite(a, mouth(a), food, 1);
  observer.bite(b, mouth(b), food, 1); // A repeated payment after a same-tick catch.
  observer.bite(c, mouth(c), other, 1); // Same coordinates, different object.
  Object.assign(eye(a), { seesTarget: true, eyeIrradiance: .01, nearestTargetDirection: 0 });
  const { packet, transfer } = packView(w, a.id, initial.buffers);
  const live = unpackDisplay(structuredClone(packet, { transfer }));
  assert.equal(live.hasSeenMeal, true);
  assert.equal(live.foodHistory.prior, 1);
  assert.equal(live.foodHistory.last.sight, 1);
  assert.equal(live.foodHistory.last.bite, 2);
  applyViewDetail(live, inspectView(w, b.id));
  assert.equal(live.foodHistory.same, 1);
  assert.equal(live.foodHistory.prior, 0);
  applyViewDetail(live, null);
  assert.equal(live.foodHistory, null);

  const dir = await mkdtemp(join(tmpdir(), 'seen-meal-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'meal.ngv');
  const writer = await openReviewWriter(path);
  try {
    await writer.capture(w);
    await writer.finish();
  } finally {
    await writer.abort();
  }
  const film = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await film.frame(0);
  for (const sample of [w, live, view]) {
    assert.equal(find(sample).count, 1);
    assert.equal(find(sample).body.id, a.id);
    assert.equal(observeLife(sample, 'dimSight', null, null, false, 'seenMeal').body.id, a.id);
  }
  assert.ok(view.population.every(body => body.shape === null), 'finder left recorded meshes unloaded');
  applyViewDetail(view, await detail(a.id));
  assert.equal(view.foodHistory.prior, 1);
  stopFoodHistory(w);
  unpackDisplay(packView(w, a.id, live.buffers).packet, live);
  assert.equal(live.hasSeenMeal, true);
  assert.equal(find(live).count, 0);
  assert.equal(live.foodHistory, null);
  assert.equal(find(view).count, 1);
});

test('early R111 recordings and checkpoint conversions retain dim sight without promising meal history', async t => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: RECEPTOR_RULES, gpu: false });
  t.after(() => w.dispose());
  Object.assign(eye(w.population[0]), { seesTarget: true, eyeIrradiance: .01, nearestTargetDirection: 0 });
  const live = unpackDisplay(packView(w).packet);
  assert.equal(live.hasSeenMeal, true);
  const snapshot = Object.create(w, { step: { value: undefined } });
  const legacy = packView(snapshot, null, live.buffers).packet;
  assert.equal(legacy.counts.activities, legacy.counts.bodies + 24 * Math.ceil(legacy.counts.bodies / 8));
  unpackDisplay(legacy, live);
  for (const sample of [live, unpackRecording(legacy)]) {
    assert.equal(sample.hasDimSight, true);
    assert.equal(sample.hasSeenMeal, false);
    assert.equal(sample.hasBearingShift, false);
    assert.equal(observeLife(sample, 'dimSight').count, 1);
    assert.equal(find(sample).count, 0);
    assert.ok(sample.population.every(b => b.seenMeal === false));
  }
});
