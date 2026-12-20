import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { hasBearingShift, stopFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { geometryBytes, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function record(t, capture) {
  const dir = await mkdtemp(join(tmpdir(), 'bearing-shift-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'shift.ngv'), writer = await openReviewWriter(path);
  try {
    await capture(writer);
    await writer.finish();
  } finally { await writer.abort(); }
  return openReview(new Blob([await readFile(path)]));
}

const find = w => observeLife(w, 'bearingShift');

test('food bearing finder follows real first-sight commands through transfer and backward seeks', async t => {
  const feeding = new Map(filterGroups).get('Feeding');
  assert.equal(new Map(feeding).get('bearingShift'), 'Food bearing changed a command');
  const w = await createBasin({ seed: 1321, scale: 2, rules: 112, gpu: false });
  t.after(() => w.dispose());
  const film = await record(t, async writer => {
    await writer.capture(w);
    w.step();
    await writer.capture(w);
  });
  const matches = w.population.filter(b => hasBearingShift(w, b)).map(b => b.id);
  assert.ok(matches.includes(8), 'a sighting in the second activity byte');
  const { packet, transfer } = packView(w);
  const live = unpackDisplay(structuredClone(packet, { transfer }));
  const recorded = (await film.frame(1)).view;
  for (const view of [w, live, recorded]) {
    assert.equal(find(view).count, matches.length);
    assert.equal(find(view).body.id, matches[0]);
    assert.equal(observeLife(view, 'seenMeal', null, null, false, 'bearingShift').count, 0);
    if (view === w) continue;
    assert.equal(view.hasBearingShift, true);
    assert.deepEqual(view.population.filter(b => b.bearingShift).map(b => b.id), matches);
  }
  assert.ok(recorded.population.every(b => b.shape === null));
  assert.equal(find((await film.frame(0)).view).count, 0);
  assert.equal(find((await film.frame(1)).view).count, matches.length);
  stopFoodHistory(w);
  unpackDisplay(packView(w, null, live.buffers).packet, live);
  assert.equal(find(live).count, 0);
  assert.ok(live.population.every(b => b.bearingShift === false));
  assert.equal(find(recorded).count, matches.length);
  stopFoodHistory(w);
  w.state.spatialGrid.observeFood = {}; // Another observer owns the grid.
  unpackDisplay(packView(w, null, live.buffers).packet, live);
  assert.equal(live.hasBearingShift, false);
  assert.equal(live.hasSeenMeal, false);
});

test('an older meal plane remains available without bearing data, and partial planes are rejected', async t => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 111, gpu: false });
  t.after(() => w.dispose());
  const live = unpackDisplay(packView(w).packet);
  assert.equal(live.hasBearingShift, true);
  const step = Math.ceil(w.population.length / 8);
  assert.ok(step > 1);
  const film = await record(t, async writer => {
    for (const drop of [step, 1]) {
      w.step();
      const packet = packView(w, null, undefined, { exactGeometry: true }).packet;
      // Strip only the last bit plane, retaining all geometry after it.
      const end = geometryBytes({ ...packet.counts, ancestry: 0, ranges: 0, surface: 0, foodMotion: 0 });
      const data = new Uint8Array(packet.buffers[1]);
      data.fill(0, end - 2 * step, end);
      data[end - 2 * step + 1] = 1; // A legacy seen-meal receipt for slot eight.
      data.copyWithin(end - drop, end);
      packet.buffers[1] = data.buffer.slice(0, -drop);
      packet.counts.activities -= drop;
      if (drop === step) unpackDisplay(packet, live);
      await writer.capture({ tick: w.tick, snapshot: () => packet,
        inspectGroup: (start, end) => w.population.slice(start, end).map(b => inspectView(w, b.id)) });
    }
  });
  for (const view of [live, (await film.frame(0)).view]) {
    assert.equal(view.hasSeenMeal, true);
    assert.equal(observeLife(view, 'seenMeal').body.id, view.population[8].id);
    assert.equal(view.hasBearingShift, false);
    assert.equal(find(view).count, 0);
    assert.ok(view.population.every(b => b.bearingShift === false));
  }
  await assert.rejects(film.frame(1), /Invalid or incomplete/);
});
