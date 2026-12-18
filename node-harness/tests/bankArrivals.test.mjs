import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { bankSummary, unpackArrivals } from '../../sim-server/public/observatory/bankArrivals.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';

test('sparse crossings reject missing surveys, bad flags, unordered entries and invalid slots', () => {
  const packet = { counts: { bodies: 3 }, passages: {} };
  assert.equal(unpackArrivals(packet), false);
  for (const arrivals of [[], [1, 10, 23], [2, 13], [22]]) {
    assert.equal(unpackArrivals({ ...packet, arrivals }), true);
  }
  for (const arrivals of [null, {}, [0], [4], [-1], [24], [8.5], ['3'], [9, 10], [17, 10], [2, 11, 23, 25]]) {
    assert.throws(() => unpackArrivals({ ...packet, arrivals }), /Invalid bank arrivals/);
  }
  assert.throws(
    () => unpackArrivals({ ...packet, passages: undefined, arrivals: [] }),
    /Invalid bank arrivals/,
  );
});

test('a second filter can require both legs, either parent or a live trait, within the current region', () => {
  const population = [0, 1, 2, 3, 5, 6, 7].map((route) => ({
    id: route,
    generation: 1,
    activityFlags: 0,
    observation: { regionId: route % 2 },
    reefGrips: Number(route > 5),
  }));
  const world = { population, bankArrival: (b) => ({ route: b.id }) };
  const find = (a, b, region = null) => observeLife(world, a, region, null, false, b);
  assert.equal(find('viaSeed', 'viaPollen').count, 2);
  assert.equal(find('viaSeed', 'localChild').count, 2);
  assert.equal(find('viaPollen', 'localChild').count, 2);
  assert.equal(find('localChild', 'grip').count, 2);
  assert.equal(find('grip', 'viaPollen').body.id, 7);
  assert.equal(find('viaSeed', 'grip', 0).body.id, 6);
  assert.equal(find('localChild', 'all').grips, 2);
  assert.equal(find('grip', 'viaSeed', 1).body.id, 7);
  assert.equal(find('viaSeed', 'localChild', 0).body.id, 6);
});

test('a sparse report survives lazy lookup and disappears cleanly on legacy and empty frames', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 4, habitat: 'archipelago', gpu: false, rules: 88 });
  t.after(() => w.dispose());
  const b = w.population[2];
  const sites = [1, 2, 2, 2, 3];
  b.observation.journey = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
  // Isolate the transport from the real survey. Other tests exercise
  // the corresponding admission events with known coordinates.
  const wrapper = Object.create(w, {
    bankArrival: { value: (body) => (body === b ? { route: 7, sites } : undefined) },
  });
  const { packet } = packView(wrapper, b.id);
  assert.deepEqual(packet.arrivals, [23]);
  assert.notEqual(packet.detail.observation.bankSites, sites);
  const live = unpackView(packet),
    film = unpackRecording(packet);
  for (const view of [live, film]) {
    assert.equal(view.hasArrivals, true);
    assert.equal(view.population[2].arrivalRoute, 7);
    assert.equal(observeLife(view, 'viaSeed', null, null, false, 'localChild').count, 1);
    assert.equal(observeLife(view, 'viaPollen').body.id, b.id);
    assert.equal(observeLife(view, 'localChild').count, 1);
  }
  assert.ok(film.population.every((x) => !x.shape));
  const target = live.population[2];
  const html = bankSummary(live, target);
  assert.match(html, /Bank 1 → 2/);
  assert.match(html, /Bank 2 → 3/);
  assert.match(html, /Had at least one child on bank 3/);
  for (const invalid of [
    [1, 2, 2, 2, 1],
    [w.passages.banks + 1, 2, 2, 2, 3],
    [1, 2, 2, 2, '3'],
    [1, 2],
    null,
  ]) {
    target.observation.bankSites = invalid;
    assert.equal(bankSummary(live, target), '');
  }
  target.observation.bankSites = sites;
  const prior = { ...packet, detail: null };
  delete prior.arrivals;
  unpackView(prior, live);
  assert.equal(live.hasArrivals, false);
  assert.equal(target.arrivalRoute, 0);
  assert.equal(target.observation.bankSites, undefined);
  unpackView({ ...prior, arrivals: [] }, live);
  assert.equal(live.hasArrivals, true);
  assert.equal(observeLife(live, 'viaSeed').count, 0);
});
