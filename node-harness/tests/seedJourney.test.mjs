import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { donorState } from '../../sim-server/public/observatory/donor-state.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  checkpointFrames,
  loadFrames,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import {
  seedJourney,
  validJourney,
  crossedRegion,
} from '../../sim-server/public/observatory/seedJourney.mjs';
import { journeyPanel, journeySites } from '../../sim-server/public/observatory/journeyView.mjs';
import {
  activityBytes,
  packView,
  unpackView,
  unpackRecording,
  inspectView,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';

const cold = (m) => typeof Object.getOwnPropertyDescriptor(m, 'embryo')?.get === 'function';
async function hash(stream) {
  const h = createHash('sha256');
  for await (const block of stream) h.update(block);
  return h.digest('hex');
}

test('five separate sites exclude a contact straddling a boundary, but include displacement after landing', () => {
  const regions = { regionAt: (x) => (x < 100 ? { id: 0, name: 'West' } : { id: 1, name: 'East' }) };
  const world = { regions, tick: 400 },
    seed = { x: 101, y: 10 };
  seedJourney({ x: 99, y: 10, releaseX: 90, releaseY: 10 }, seed, 10, 140);
  const row = seed.journey;
  assert.ok(validJourney(row, 140, 8));
  row.push(230, 112, 10, 0);
  assert.ok(validJourney(row, 230, 12));
  row[11] = 4;
  row.push(360, 112, 10);
  const b = { observation: { parent: 1, donor: 0, journey: row } };
  assert.ok(validJourney(row, 360));
  assert.equal(crossedRegion(row, regions), false);
  const sites = journeySites(world, b);
  assert.deepEqual(
    sites.map((s) => s.x),
    [90, 99, 101, 112, 112],
  );
  const text = journeyPanel(world, b, null);
  assert.match(text, /Pollen from #0/);
  assert.match(text, /4 attempts/);
  assert.match(text, /Pollen <b>9.0/);
  assert.match(text, /Seed <b>11.0/);
  row[13] = 98;
  assert.ok(crossedRegion(row, regions));
  assert.match(journeyPanel(world, b, 'journey'), /shifted 14.0 units/);
  row[9] = 98;
  assert.ok(crossedRegion(row, regions));
  row[6] = 98;
  assert.equal(crossedRegion(row, regions), false);
  row[1] = 110;
  assert.ok(crossedRegion(row, regions));
});

test('missing or inconsistent observations cannot fabricate a release site, retry or completed journey', () => {
  const seed = { x: 3, y: 5 };
  seedJourney({ x: 2, y: 4 }, seed, 2, 5);
  assert.equal(seed.journey, undefined);
  const sample = [2, 3, 4, 15, 7, 8, 9, 10, 20, 11, 12, 1, 24, 12, 13];
  for (const bad of [
    undefined,
    {},
    [],
    sample.slice(0, -1),
    ...[
      [0, 15],
      [3, 1],
      [8, 15],
      [9, NaN],
      [11, 0],
      [11, 6],
      [12, 25],
      [12, 19],
      [13, Infinity],
    ].map(([i, v]) => sample.with(i, v)),
  ]) {
    assert.equal(validJourney(bad, 24), false);
    assert.equal(journeyPanel({ tick: 24 }, { observation: { journey: bad } }), '');
  }
});

test('a real pollen release, fertilization and landing survive separate saves without waking the embryo', async (t) => {
  let w = await createBasin({ gpu: false, seed: 1321, rules: 57 });
  const run = (to) => {
    while (w.tick < to) w.step();
  };
  const restore = async () => {
    const before = await hash(checkpointBlocks(w));
    const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
    t.after(() => copy.dispose());
    assert.equal(await hash(checkpointFrames(copy)), before);
    w = copy;
  };
  const source = w;
  t.after(() => source.dispose());
  run(451);
  const grain = w.dispersal.motes.find(
    (m) => m.kind === 'pollen' && m.age === 0 && donorState(m.donor).record.id === 77,
  );
  assert.ok(grain);
  const origin = [grain.x, grain.y];
  await restore();
  run(455);
  const seed = () => w.dispersal.motes.find((m) => m.journey?.[0] === 451 && m.journey[1] === origin[0]);
  assert.ok(cold(seed()));
  const seedStart = seed();
  assert.deepEqual(seedStart.journey.slice(0, 4), [451, ...origin, 455]);
  assert.deepEqual(seedStart.journey.slice(6, 8), [seedStart.x, seedStart.y]);
  assert.notDeepEqual(seedStart.journey.slice(4, 6), seedStart.journey.slice(6, 8));
  await restore();
  assert.ok(cold(seed()));
  run(537);
  const landed = seed().journey.slice();
  assert.deepEqual(landed.slice(8), [537, seed().x, seed().y, 0]);
  const expected = landed.slice(0, 11).concat([1, 611, seed().x, seed().y]);
  await restore();
  assert.ok(cold(seed()));
  run(611);
  assert.ok(!seed());
  const child = w.living.get(92);
  assert.equal(child.pollenParentId, 77);
  assert.equal(child.parentBodyId, 35);
  assert.deepEqual(child.observation.journey, expected);
  assert.deepEqual(inspectView(w, 92).observation.journey, expected);
  assert.notEqual(inspectView(w, 92).observation.journey, child.observation.journey);
  await restore();
  assert.deepEqual(w.living.get(92).observation.journey, expected);
  while (source.tick < 611) source.step();
  assert.equal(await hash(checkpointBlocks(w)), await hash(checkpointBlocks(source)));
  assert.equal(w.population.filter((b) => b.observation.journey).length, 1);
});

test('only the crossing bit travels for an unselected body and it clears on live packet reuse', async (t) => {
  const w = await createBasin({ gpu: false, seed: 7319, rules: 57 });
  t.after(() => w.dispose());
  const b = w.population.at(-1);
  const at = w.regions.regionAt;
  w.regions.regionAt = (x, y) => (x < 100 ? { id: 0, name: 'West' } : { id: 1, name: 'East' });
  w.tick = 440;
  const sample = [10, 70, 30, 80, 105, 30, 109, 30, 140, 125, 20, 1, 400, 125, 20];
  b.observation.journey = sample;
  const plain = packView(w, null).packet;
  assert.equal(plain.detail, null);
  const n = w.population.length;
  assert.equal(plain.counts.activities - activityBytes(n, 56), Math.ceil(n / 8));
  const live = unpackView(plain);
  const recorded = unpackRecording(packView(w, b.id).packet);
  for (const world of [w, live, recorded]) {
    const found = observeLife(world, 'dispersed');
    assert.equal(found.count, 1);
    assert.equal(found.body.id, b.id);
  }
  assert.equal(live.living.get(b.id).observation.journey, undefined);
  assert.deepEqual(recorded.living.get(b.id).observation.journey, sample);
  assert.ok(live.hasJourneyData && recorded.hasJourneyData);
  unpackView(packView(w, b.id, live.buffers).packet, live);
  assert.deepEqual(live.living.get(b.id).observation.journey, sample);
  delete b.observation.journey;
  unpackView(packView(w, null, live.buffers).packet, live);
  assert.equal(live.living.get(b.id).observation.journey, undefined);
  assert.equal(observeLife(live, 'dispersed').count, 0);
  assert.equal(observeLife(recorded, 'dispersed').count, 1);
  w.regions.regionAt = at;
});
