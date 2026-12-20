import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { encounterOutcome, foodDetail } from '../../sim-server/public/observatory/foodHistory.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, geometryBytes, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const caught = 'grainCaught', missed = 'grainMissed';
const counts = w => [caught, missed].map(key => observeLife(w, key).count);

// A CP316 recording has the meal-learning plane, but neither encounter plane.
// Retain every following field and the original geometry on either side.
function beforeEncounters(w) {
  const { packet } = packView(w, null, undefined, { exactGeometry: true });
  const { counts: c } = packet, drop = 2 * Math.ceil(c.bodies / 8);
  const end = geometryBytes({ ...c, ancestry: 0, ranges: 0, surface: 0, foodMotion: 0, foodStock: 0 });
  new Uint8Array(packet.buffers[1]).copyWithin(end - drop, end);
  packet.buffers[1] = packet.buffers[1].slice(0, -drop);
  c.activities -= drop;
  return {
    tick: w.tick, snapshot: () => packet,
    inspectGroup: (start, end) => w.population.slice(start, end).map(b => {
      const d = inspectView(w, b.id);
      if (d.foodHistory) delete d.foodHistory.encounter;
      return d;
    }),
  };
}

test('finished encounters stay distinct in live, transferred, earlier and later recorded frames', async t => {
  const feeding = new Map(new Map(filterGroups).get('Feeding'));
  assert.ok(feeding.has(caught) && feeding.has(missed));
  const w = await createBasin({ seed: 15, scale: 1, habitat: 'basin', rules: 134, gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'encounter-finder-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'watch.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  while (w.tick < 31) w.step();
  const legacy = beforeEncounters(w);
  await writer.capture(legacy);
  while (w.tick < 120) w.step();
  await writer.capture(w);
  await writer.finish();
  const film = await openReview(new Blob([await readFile(path)]));
  const expected = counts(w);
  assert.ok(expected.every(n => n > 0));
  const examples = [[5, caught, 'ate'], [0, missed, 'elapsed']];
  for (const [id, key, reason] of examples) {
    assert.equal(foodDetail(w, w.living.get(id)).encounter.reason, reason);
    assert.equal(observeLife(w, key, null, id).body.id, id);
  }
  const { packet, transfer } = packView(w, 5);
  const live = unpackDisplay(structuredClone(packet, { transfer }));
  assert.deepEqual(live.foodHistory.encounter, foodDetail(w, w.living.get(5)).encounter);
  function check(view) {
    assert.ok(view.hasEncounters);
    assert.deepEqual(counts(view), expected);
    assert.equal(observeLife(view, caught, null, null, false, missed).count, 0);
    for (const b of view.population) {
      const result = encounterOutcome(w, w.living.get(b.id));
      assert.equal(b.grainCaught, result === 'caught');
      assert.equal(b.grainMissed, result === 'missed');
    }
  }
  check(live);
  for (const index of [2, 1, 0, 2]) {
    const { view, detail } = await film.frame(index);
    assert.equal(view.hasEncounters, index !== 1);
    if (index === 2) check(view);
    else assert.deepEqual(counts(view), [0, 0]);
    assert.ok(view.population.every(b => b.shape === null), 'filtering does not decode recorded meshes');
    if (index === 1) assert.equal(observeLife(view, 'mealLesson').body.id, 10);
    for (const [id, , reason] of examples) {
      applyViewDetail(view, await detail(id));
      assert.equal(view.foodHistory?.encounter?.reason, index === 2 ? reason : undefined);
    }
  }
  unpackDisplay(legacy.snapshot(), live);
  assert.equal(live.hasEncounters, false);
  assert.deepEqual(counts(live), [0, 0]);
  assert.equal(observeLife(live, 'mealLesson').body.id, 10);
  unpackDisplay(packView(w, null, live.buffers).packet, live);
  check(live);
  // A checkpoint conversion cannot reconstruct a past encounter.
  const frozen = Object.create(w, { step: { value: undefined } });
  unpackDisplay(packView(frozen, 5, live.buffers).packet, live);
  assert.equal(live.hasEncounters, false);
  assert.deepEqual(counts(live), [0, 0]);
  assert.equal(live.foodHistory, null);
  const later = tick => Object.create(w, { tick: { value: tick } });
  assert.ok(observeLife(later(479), missed).count > 0);
  assert.deepEqual(counts(later(480)), [0, 0]);
});
