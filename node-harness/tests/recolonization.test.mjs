import test from 'node:test';
import assert from 'node:assert/strict';
import { recolonization, validRecolonization, bankRecolonization, validBankRecolonization,
  EMPTY_TICKS, RESIDENT_TICKS } from '../../sim-server/public/observatory/recolonization.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';

// Script only the final per-tick census. Regions track population before the
// observer runs. One region starts empty, another loses its last resident.
function fixture(start = 0, banks = false) {
  const areas = [0, 1, 2].map(id => ({ id, population: id === 2 ? 0 : 1 }));
  const specimen = (id, regionId, tick) => ({
    id, observation: { regionId, tick, path: { x: 25 + 100 * regionId, y: 20 } },
  });
  const population = [specimen(0, 0, start), specimen(1, 1, start)];
  const w = {
    tick: start, width: 300, height: 100, births: 0, state: { nextSoftBodyId: 2 },
    regions: { areas, regionAt: x => areas[Math.floor(x / 100)] },
    population, living: new Map(population.map(b => [b.id, b])),
  };
  // The bank in named region 1 ranks second.
  if (banks) w.referenceBanks = { count: 2, bankAt: x => x < 100 ? 0 : x < 200 ? 2 : 1 };
  const create = banks ? bankRecolonization : recolonization;
  let tracker = create(w);
  // Each tuple is [id, destination, parent, optional seed journey].
  function step(...placements) {
    w.tick++;
    const before = w.living;
    w.living = new Map();
    for (const a of areas) a.population = 0;
    for (const [id, region, parent, seed] of placements) {
      w.state.nextSoftBodyId = Math.max(w.state.nextSoftBodyId, id + 1);
      const previous = before.get(id)?.observation.regionId;
      const b = before.get(id) ?? specimen(id, region, w.tick);
      if (parent != null) {
        b.parentBodyId = parent;
        w.births++;
        if (seed) {
          b.pollenParentId = 0;
          b.observation.journey = seed;
        }
      }
      b.observation.regionId = region;
      b.observation.path.x = 25 + region * 100;
      w.living.set(id, b);
      areas[region].population++;
      tracker.observe(b, previous);
    }
    w.population = [...w.living.values()];
    tracker.finish();
  }
  function advance(n) {
    const placements = w.population.map(b => [b.id, b.observation.regionId]);
    for (let i = 0; i < n; i++) step(...placements);
  }
  function restore() {
    const copy = JSON.parse(JSON.stringify(tracker.snapshot()));
    const before = tracker.report();
    tracker = create(w, copy);
    assert.deepEqual(tracker.report(), before);
    assert.deepEqual(tracker.snapshot(), copy);
  }
  return { w, step, advance, restore, report: () => tracker.report(), snapshot: () => tracker.snapshot() };
}

const journey = (start, x, end) => [start - 1, 25, 20, start, x, 20, x, 20, start + 1, 125, 20, 1, end, 125, 20];

test('a true vacancy requires both prior occupation and the full interval, with no phantom migration on import', () => {
  const { step, advance, restore, report, w } = fixture(180000);
  step([0, 0]);
  advance(EMPTY_TICKS - 2);
  step([0, 1]);
  step([0, 1], [2, 1, 0]);
  advance(RESIDENT_TICKS);
  assert.equal(report().total, 0);
  assert.equal(report().occupied[0].births, 1);
  step([0, 2]);
  step([0, 2], [3, 2, 0]);
  advance(RESIDENT_TICKS);
  assert.equal(report().total, 0);
  restore();
  const imported = recolonization(w).report();
  assert.equal(imported.start, w.tick);
  assert.equal(imported.occupied[0].since, w.tick);
  assert.equal(imported.occupied[0].births, 0);
});

test('bank counts and returns ignore open water as a destination but preserve it as an origin', () => {
  assert.equal(bankRecolonization({}), undefined);
  assert.equal(bankRecolonization({ referenceBanks: { count: 0 } }), undefined);
  const { w, step, advance, report, snapshot, restore } = fixture(0, true);
  assert.deepEqual(report().occupied, [{ region: 2, id: 1, since: 0, x: 125, y: 20, births: 0, population: 1 }]);
  step([0, 0], [1, 0]);
  advance(EMPTY_TICKS);
  assert.deepEqual(report().occupied, []);
  restore();
  step([0, 1], [1, 2]);
  step([0, 1], [2, 1, 0], [1, 2], [3, 2, 1]);
  restore();
  advance(RESIDENT_TICKS);
  assert.equal(report().total, 1);
  assert.equal(report().recent[0].from, 0);
  assert.equal(report().recent[0].region, 2);
  assert.equal(report().recent[0].via, 'migrant');
  assert.deepEqual(report().occupied.map(r => [r.region, r.population, r.births]), [[1,2,1], [2,2,1]]);
  assert.equal(validBankRecolonization(report(), w.tick, 2, 300, 100), true);
  const invalid = report();
  invalid.recent[0].region = 0;
  invalid.recent[0].from = 1;
  assert.equal(validBankRecolonization(invalid, w.tick, 2, 300, 100), false);
  const forged = snapshot();
  forged.rows[0] = forged.rows[1];
  assert.throws(() => bankRecolonization(w, forged), /Invalid/);
  for (const patch of [{ region: 0 }, { region: 3 }, { population: 0 }, { population: 1.5 }]) {
    const bad = report();
    Object.assign(bad.occupied[0], patch);
    assert.equal(validBankRecolonization(bad, w.tick, 2, 300, 100), false);
  }
  restore();
});

test('a cross-bank seed establishes a family only after local reproduction in the receiving bank', () => {
  const { w, step, advance, report, restore } = fixture(0, true);
  step([0, 2]);
  advance(EMPTY_TICKS);
  restore();
  const returned = w.tick + 1;
  step([0, 2], [2, 1, 0, journey(1, 225, returned)]);
  step([0, 2], [2, 1], [3, 1, 0]);
  advance(RESIDENT_TICKS);
  assert.equal(report().total, 0);
  step([2, 1], [4, 1, 2, journey(returned + 10, 125, w.tick + 1)]);
  assert.deepEqual(report().recent, [{
    region: 2, id: 2, x: 125, y: 20, via: 'seed', from: 1, landed: 2, empty: 1,
    returned, births: 1, localAt: w.tick, confirmed: w.tick,
  }]);
  assert.equal(validBankRecolonization(report(), w.tick, 2, 300, 100), true);
  restore();
});

test('simultaneous arrivals resolve by ID and continuous occupation survives a mid-return checkpoint', () => {
  const { step, advance, restore, w, report } = fixture();
  step([0, 0]);
  advance(EMPTY_TICKS - 1);
  restore();
  step([2, 1, 0], [0, 1]);
  // A child placed over the border on the same tick cannot confirm a local birth.
  assert.equal(report().occupied[0].births, 0);
  const returned = w.tick;
  restore();
  step([3, 1, 2], [2, 1], [0, 0]);
  advance(RESIDENT_TICKS - 2);
  restore();
  assert.equal(report().total, 0);
  advance(1);
  assert.deepEqual(report().recent, [{
    id: 0, x: 125, y: 20, region: 1, empty: 1, returned, via: 'migrant', from: 0, landed: null,
    localAt: returned + 1, births: 1, confirmed: returned + RESIDENT_TICKS,
  }]);
  assert.deepEqual(report().occupied[1], { region: 1, since: returned, births: 1, x: 125, y: 20, id: 2 });
  assert.equal(validRecolonization(report(), w.tick, 3, 300, 100), true);
  advance(120);
  assert.equal(report().total, 1);
  restore();
});

test('a seed can end the vacancy, but a second dormant seed or an import cannot confirm local reproduction', () => {
  const { step, advance, restore, w, report } = fixture();
  step([0, 0]);
  advance(EMPTY_TICKS);
  const returned = w.tick + 1;
  step([0, 0], [2, 1, 1, journey(1, 25, returned)]);
  step([0, 0], [2, 1], [3, 1, 1, journey(1, 125, returned + 1)]);
  advance(RESIDENT_TICKS);
  step([0, 0], [2, 1], [4, 1, 0, journey(returned + 40, 25, w.tick + 1)]);
  step([0, 0], [2, 1], [5, 1, 0]);
  assert.equal(report().total, 0);
  restore();
  step([0, 0], [2, 1], [6, 1, 2, journey(returned + 40, 125, w.tick + 1)]);
  const event = report().recent[0];
  assert.equal(event.via, 'seed');
  assert.equal(event.from, 0);
  assert.equal(event.landed, 2);
  assert.equal(event.localAt, w.tick);
  assert.equal(event.confirmed, w.tick);
  assert.equal(event.births, 1);
  restore();
});

test('a failed return leaves no record and resets the vacancy clock. Direct births across a border are separate', () => {
  const { step, advance, w, report } = fixture();
  step([0, 0]);
  advance(EMPTY_TICKS);
  step([0, 1]);
  step([0, 1], [2, 1, 0]);
  advance(RESIDENT_TICKS - 2);
  step([0, 0]);
  const empty = w.tick;
  advance(EMPTY_TICKS);
  step([0, 0], [3, 1, 0]);
  advance(RESIDENT_TICKS);
  assert.equal(report().total, 0);
  step([0, 0], [3, 1], [4, 1, 3]);
  const event = report().recent[0];
  assert.equal(event.via, 'birth');
  assert.equal(event.from, 0);
  assert.equal(event.empty, empty);
  assert.equal(event.confirmed, w.tick);
});

test('history is bounded and rejects forged origin, position, confirmation and pending records', () => {
  const { step, advance, w, report, snapshot, restore } = fixture();
  for (let i = 0; i < 10; i++) {
    step([0, 0]);
    advance(EMPTY_TICKS);
    step([0, 1]);
    step([0, 1], [2 + i, 1, 0]);
    const pending = snapshot();
    pending.rows[1].pending.localAt = w.tick + 1;
    assert.throws(() => recolonization(w, pending), /Invalid/);
    advance(RESIDENT_TICKS);
    restore();
  }
  assert.equal(report().total, 10);
  assert.equal(report().recent.length, 8);
  assert.ok(report().recent[0].confirmed > report().recent[1].confirmed);
  report().recent[0].id = -1;
  assert.equal(report().recent[0].id, 0);
  const misplaced = snapshot();
  misplaced.recent[0].x = 25;
  assert.throws(() => recolonization(w, misplaced), /Invalid/);
  const unknown = snapshot();
  unknown.recent[0].id = w.state.nextSoftBodyId;
  assert.throws(() => recolonization(w, unknown), /Invalid/);
  for (const patch of [{ id: -1 }, { confirmed: w.tick + 1 }, { via: 'other' }, { births: 0 },
    { x: w.width }, { from: 1 }, { landed: 20 }, { empty: w.tick }]) {
    const data = snapshot();
    Object.assign(data.recent[0], patch);
    assert.throws(() => recolonization(w, data), /Invalid/);
    assert.equal(validRecolonization({ ...report(), recent: data.recent }, w.tick, 3, 300, 100), false);
  }
});

test('regional reports follow actual residents through a 4× save, a recording and a resumed step', async t => {
  const w = await createBasin({ gpu: false, scale: 4, seed: 1321,
    rules: 176, habitat: 'archipelago', controller: 'adaptive' });
  t.after(() => w.dispose());
  for (let i = 0; i < 3; i++) w.step();
  const report = w.recolonization;
  assert.ok(report.occupied.length > 1);
  assert.deepEqual(report.occupied.map(row => row.region), w.regions.areas.filter(a => a.population).map(a => a.id));
  for (const { region, id, x, y } of report.occupied) {
    assert.equal(w.living.get(id).observation.regionId, region);
    assert.equal(w.regions.regionAt(x, y).id, region);
  }
  const bankReport = w.bankRecolonization, { bankAt, count } = w.referenceBanks;
  const census = Array(count + 1).fill(0);
  for (const b of w.population) {
    const { x, y } = b.observation.path;
    census[bankAt(x, y)]++;
  }
  assert.ok(bankReport.occupied.length > 1 && census[0] > 0);
  for (const { region, x, y, population } of bankReport.occupied) {
    assert.equal(bankAt(x, y), region);
    assert.equal(population, census[region]);
    census[region] = 0;
  }
  assert.ok(census.slice(1).every(n => !n));
  const reports = world => [world.recolonization, world.bankRecolonization];
  const { packet } = packView(w);
  assert.deepEqual(reports(unpackDisplay(packet)), [report, bankReport]);
  packet.bankRecolonization.occupied[0].population = -1;
  assert.throws(() => unpackDisplay(packet), /Invalid regional/);
  const captured = await loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview: world =>
    reports(unpackRecording(packView(world, null, undefined, { exactGeometry: true }).packet)) });
  assert.deepEqual(captured, [report, bankReport]);
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.deepEqual(reports(copy), [report, bankReport]);
  w.step();
  copy.step();
  assert.deepEqual(reports(copy), reports(w));
  assert.equal(await digest(copy), await digest(w));
});
