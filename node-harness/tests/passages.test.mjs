import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { passageSurvey, validPassages } from '../../sim-server/public/observatory/passages.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

function fixture() {
  // Three stable islands, two named regions. A boundary also bisects
  // one of the islands. Surface conditions can move without moving either.
  const n = 12,
    L = new Float32Array(n * n),
    N = new Float32Array(n * n).fill(1);
  for (let i = 0; i < L.length; i++) if (i % 4 < 2) L[i] = 1;
  return {
    tick: 900,
    fluid: { size: n, scaleX: 100, scaleY: 100 },
    checkpoint: { baseLight: L, baseNutrients: N },
    regions: { areas: [{ id: 0 }, { id: 1 }], regionAt: (x, y) => ({ id: Number(x >= 500) }) },
    living: new Map(),
    state: { nextSoftBodyId: 101 },
    dispersal: { stats: { pollinated: 100, germinated: 30 }, motes: [] },
  };
}
const path = (release, contact, launch, land, end = land) => [
  101,
  release,
  90,
  130,
  contact,
  90,
  launch,
  90,
  210,
  land,
  90,
  1,
  320,
  end,
  90,
];
const child = (id, journey, parentBodyId = 1, pollenParentId = 0) => ({
  id,
  observation: { journey },
  parentBodyId,
  pollenParentId,
});
const direct = (id, from, x) => ({
  ...child(id, null, from, null),
  getAveragePosition: () => ({ x, y: 90 }),
});

test('first landings, pollinations and sprouting have independent denominators and no handoff crossing', () => {
  const w = fixture(),
    a = passageSurvey(w),
    { regions: r, bank: b } = a.report;
  assert.equal(a.report.banks, 3);
  // Grain crosses from the first to the second island but the seed
  // returns to the first. Only the seed transported a parent to a new site.
  const returned = path(40, 420, 420, 40);
  a.pollination(returned);
  a.landing(returned);
  a.birth(child(3, returned));
  assert.equal(b.pollenCross, 1);
  assert.equal(b.flightCross, 1);
  assert.deepEqual([b.viaPollen, b.viaSeed, b.both, b.sproutCross], [0, 1, 0, 1]);
  assert.equal(r.sproutCross, 0);
  // Contact and launch straddle the named border, on the same island.
  const seam = path(425, 499, 501, 550);
  a.pollination(seam);
  a.landing(seam);
  a.birth(child(4, seam));
  assert.equal(r.sproutCross, 0);
  // A seed shifts after it has landed in its parents' home.
  const late = path(40, 40, 40, 40, 825);
  a.landing(late);
  a.birth(child(5, late));
  assert.equal(b.flightCross, 1);
  assert.equal(b.sproutCross, 2);
  // A grain and a seed both carry genes to a third bank, one child counted.
  const both = path(40, 550, 550, 850);
  a.birth(child(6, both));
  assert.deepEqual([b.viaPollen, b.viaSeed, b.both, b.sproutCross], [1, 3, 1, 3]);
  assert.deepEqual([r.viaPollen, r.viaSeed, r.both, r.sproutCross], [1, 1, 0, 2]);
  // Off-bank endpoints are missing comparisons, never a fourth island.
  const unknown = path(260, 330, 240, 670);
  a.pollination(unknown);
  a.landing(unknown);
  a.birth(child(7, unknown));
  a.pollination(undefined);
  a.landing(undefined);
  a.birth(child(8, null));
  assert.deepEqual(
    [b.pollinations, b.pollenKnown, b.landings, b.flightKnown, b.sprouts, b.sproutKnown],
    [4, 2, 5, 3, 6, 4],
  );
  assert.deepEqual(
    [r.pollinations, r.pollenKnown, r.landings, r.flightKnown, r.sprouts, r.sproutKnown],
    [4, 3, 5, 4, 6, 5],
  );
  assert.ok(validPassages(a.report, w.tick, w.dispersal.stats));
});

test('reproduction follows the destination once, independently by area, including posthumous pollen and dormant seeds', () => {
  const w = fixture(),
    a = passageSurvey(w);
  for (const id of [3, 4, 5, 6, 7]) a.birth(child(id, path(40, 540, 540, 540)));
  // A child outside both destinations qualifies for neither.
  a.birth(direct(11, 3, 100));
  a.birth(direct(12, 3, 420)); // same bank, wrong region
  a.birth(direct(13, 3, 420));
  assert.equal(a.report.bank.reproduced, 1);
  assert.equal(a.report.regions.reproduced, 0);
  w.living.set(3, {});
  w.dispersal.motes.push({ kind: 'pollen', donor: { record: { id: 4 } } });
  w.dispersal.motes.push({ kind: 'seed', embryo: { parentBodyId: 5, pollenParentId: 6 } });
  w.tick = 1200;
  a.retire();
  assert.deepEqual(
    a.snapshot().pending.map((r) => r[0]),
    [3, 4, 5, 6],
  );
  const restored = passageSurvey(w, structuredClone(a.snapshot()));
  restored.birth(direct(14, 3, 540));
  restored.birth(child(15, path(540, 540, 540, 540), 2, 4));
  restored.birth(child(16, path(540, 540, 540, 540), 5, 6));
  restored.birth(child(17, path(540, 540, 540, 540), 5, 6));
  assert.equal(restored.report.bank.reproduced, 4);
  assert.equal(restored.report.regions.reproduced, 4);
  assert.equal(restored.snapshot().pending.length, 0);
  const forged = structuredClone(a.snapshot());
  forged.pending.push(forged.pending[0]);
  assert.throws(() => passageSurvey(w, forged), /Invalid/);
  for (const [key, value] of [
    ['viaPollen', 0],
    ['sprouts', -1],
    ['reproduced', 7],
    ['sproutCross', 8],
    ['landings', 1.1],
    ['flightKnown', 2],
  ]) {
    const invalid = structuredClone(a.snapshot());
    invalid.report.bank[key] = value;
    assert.throws(() => passageSurvey(w, invalid), /Invalid/);
  }
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const part of checkpointFrames(w)) h.update(part);
  return h.digest('hex');
}

test('tracking is optional for old Archipelagos, stable in recordings and independent of simulation draws', async (t) => {
  const options = { seed: 1321, scale: 4, habitat: 'archipelago', gpu: false, rules: 78 };
  const w = await createBasin(options);
  t.after(() => w.dispose());
  while (w.tick < 27) w.step();
  const old = packView(w).packet;
  assert.equal(old.passages, undefined);
  const r = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.equal(w.startPassages(), 27);
  assert.throws(() => w.startPassages());
  const capture = unpackRecording(packView(w).packet);
  const before = JSON.stringify(capture.passages);
  while (w.tick < 1100 && !w.dispersal.stats.pollinated) w.step();
  while (r.tick < w.tick) r.step();
  assert.equal(JSON.stringify(capture.passages), before);
  assert.equal(w.passages.start, 27);
  assert.ok(w.passages.regions.pollinations > 0);
  const hash = (x) => createHash('sha256').update(x).digest('hex');
  const packed = (x) =>
    packView(x, null, undefined, { exactGeometry: true }).packet.buffers.map((b) => hash(new Uint8Array(b)));
  assert.deepEqual(packed(w), packed(r));
  assert.deepEqual(w.dispersal.stats, r.dispersal.stats);
  const resumed = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => resumed.dispose());
  assert.deepEqual(resumed.passages, w.passages);
  assert.equal(await digest(resumed), await digest(w));
  const live = unpackView(packView(resumed).packet);
  assert.deepEqual(live.passages, w.passages);
  unpackView(old, live);
  assert.equal(live.passages, undefined);
  const now = await createBasin({ ...options, rules: 81 });
  t.after(() => now.dispose());
  assert.equal(now.passages.start, 0);
  assert.equal(now.passages.banks, 4);
  const basin = await createBasin({ rules: 81, gpu: false });
  t.after(() => basin.dispose());
  assert.equal(basin.passages, undefined);
  assert.throws(() => basin.startPassages());
});

test('individual routes are counted from sprouting and distinguish both legs and handoffs', () => {
  const w = fixture();
  w.tick = 210;
  const survey = passageSurvey(w);
  w.tick = 320;
  function add(id, row) {
    const b = child(id, row);
    w.living.set(id, b);
    if (row[12] > survey.report.start) survey.birth(b);
    return b;
  }
  const prior = path(40, 40, 40, 540);
  prior[12] = 210;
  assert.equal(survey.bankArrival(add(2, prior)), undefined);
  const rows = [
    path(40, 420, 420, 40),  // seed returns, no pollen credit
    path(40, 40, 40, 40, 825), // movement after landing
    path(40, 550, 550, 550),
    path(40, 550, 550, 850),
    path(40, 40, 550, 550), // only the handoff changed
    path(260, 330, 240, 670), // neither endpoint on a bank
  ].map((r, i) => add(3 + i, r));
  w.checkpoint = null; // the recording-only converter drops the restart fields
  const routes = rows.map((b) => survey.bankArrival(b).route);
  assert.deepEqual(routes, [2, 2, 1, 3, 0, 0]);
  assert.equal(survey.report.bank.sproutCross, 4);
  assert.deepEqual(survey.bankArrival(rows[1]).sites, [1, 1, 1, 1, 3]);
  assert.equal(survey.bankArrival({ ...rows[0] }), undefined);
});

test('a local child through either parent updates the bank even when the regional record remains open', () => {
  const w = fixture();
  w.tick = 0;
  const survey = passageSurvey(w);
  w.tick = 320;
  const arrivals = [3, 4, 5].map((id) => child(id, path(40, 540, 540, 540)));
  for (const b of arrivals) {
    w.living.set(b.id, b);
    survey.birth(b);
    assert.equal(survey.bankArrival(b).route, 1);
  }
  for (const b of arrivals) b.observation.offspring = 1;
  survey.birth(direct(9, 3, 420)); // bank 2, wrong region
  survey.birth(child(10, path(420, 420, 420, 420), 2, 4));
  survey.birth(direct(11, 5, 850)); // right region, wrong bank
  const restored = passageSurvey(w, structuredClone(survey.snapshot()));
  for (const a of [survey, restored]) {
    assert.deepEqual(arrivals.map((b) => a.bankArrival(b).route), [5, 5, 1]);
    assert.deepEqual(a.snapshot().pending, [[3, 2, 0], [4, 2, 0], [5, 0, 2]]);
  }
  w.living.delete(5);
  w.tick = 600;
  survey.retire();
  assert.equal(survey.bankArrival(arrivals[2]), undefined);
  assert.equal(survey.report.bank.reproduced, 2);
});
