import test from 'node:test';
import assert from 'node:assert/strict';
import { referenceBanks } from '../../sim-server/public/observatory/referenceBanks.mjs';
import { collectIslets, readIslets, islandShape } from '../../sim-server/public/observatory/islets.mjs';
import {
  frameIsland,
  islandResidents,
  isletSnapshot,
} from '../../sim-server/public/observatory/isletSurvey.mjs';
import { islandEdges } from '../../sim-server/public/observatory/isletOverlay.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

function fixture() {
  const fluid = { size: 10, scaleX: 100, scaleY: 100, periodic: true };
  const plane = new Float32Array(100);
  // A four-cell bank, the three-cell L across both seams, then
  // two equal-area patches and a singleton in raster order.
  for (const i of [43, 44, 53, 54, 0, 9, 90, 23, 24, 68, 78, 85]) plane[i] = 1;
  return { fluid, referenceBanks: referenceBanks(fluid, plane, plane), rules: 90, width: 1000, height: 1000 };
}

test('the large-bank prefix is unchanged while tiny and wrapped patches remain inspectable', () => {
  const w = fixture(),
    b = w.referenceBanks;
  assert.equal(b.count, 1);
  assert.equal(b.small, 4);
  for (const [x, y, id] of [
    [350, 450, 1],
    [50, 50, -1],
    [950, 50, -1],
    [50, -1, -1],
    [350, 250, -2],
    [850, 750, -3],
    [550, 850, -4],
    [550, 650, 0],
  ]) {
    assert.equal(b.bankAt(x, y), Math.max(0, id));
    assert.equal(b.patchAt(x, y), id);
  }
  const runs = b.outline(1, 50, -1);
  assert.equal(runs, b.outline(1, 950, 50));
  const shape = islandShape(w, { runs });
  assert.deepEqual([shape.width, shape.height, shape.area], [200, 200, 30000]);
  assert.deepEqual(shape.project({ x: 50, y: 50 }), { x: 150, y: 150 });
  assert.equal(islandEdges(shape, w.fluid).size, 8);
  const points = frameIsland(shape);
  assert.deepEqual([Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))], [900, 1100]);
});

test('a highly fragmented map promotes its grid without losing or merging small islands', () => {
  const size = 384,
    plane = new Float32Array(size * size);
  for (let i = 0; i < plane.length; i++) plane[i] = (i + Math.floor(i / size)) % 2;
  plane.fill(1, size * (size - 4));
  const b = referenceBanks({ size, scaleX: 6.25, scaleY: 440 / 96 }, plane, plane);
  assert.equal(b.count, 1);
  assert.ok(b.small > 65535);
  assert.equal(b.patchAt(6.3, 0), -1);
  assert.equal(b.patchAt(0, 1759), 1);
  const cell = (65535 - 1) * 2;
  const i = cell + 1 - (Math.floor(cell / size) % 2);
  // Check the stripe past the 16-bit promotion point as well.
  assert.equal(b.patchAt(6.25 * (i % size), (440 / 96) * Math.floor(i / size) + 0.1), -65535);
});

const body = (id, parentBodyId, pollenParentId, age, x = 50, y = 50) => ({
  id,
  parentBodyId,
  pollenParentId,
  absoluteAgeTicks: age,
  observation: {},
  getAveragePosition: () => ({ x, y }),
});
const path = (release, contact, launch, end) => [
  0,
  ...release,
  1,
  ...contact,
  ...launch,
  22,
  ...launch,
  1,
  23,
  ...end,
];
const major = [350, 450],
  here = [50, 50],
  other = [350, 250],
  sea = [550, 650];

test('arrivals require germination on the current island, and living ties include both parents', () => {
  const w = fixture(),
    base = 2 ** 34;
  w.population = [
    body(base + 4, base + 2, base + 3, 1),
    body(base + 3, 1, base + 1, 28),
    body(base + 1, null, null, 700),
    body(base + 2, base + 1, null, 200),
    body(base + 5, base + 1, null, 8, ...other),
  ];
  w.population[0].observation.journey = path(major, other, other, here);
  w.population[1].observation.journey = path(here, other, other, here);
  w.population[2].observation.journey = path(sea, sea, sea, here);
  w.population[4].observation.journey = path(major, major, major, here);
  const report = isletSnapshot(w);
  assert.deepEqual(
    report.rows.map((r) => r.id),
    [1, 2],
  );
  assert.deepEqual(report.rows[0].members, [0, -2, 1, 1, -2, 0, 2, 0, 0, 3, 0, 0]);
  assert.deepEqual(report.rows[1].members, [4, 0, 0]);
  const r = islandResidents(w, report.rows[0]);
  assert.equal(r.arrivals, 2);
  assert.equal(r.median, 114);
  assert.equal(r.ties.length, 4);
  assert.deepEqual(r.family, [base + 1, base + 3, base + 4]);
  w.population.splice(1, 1);
  assert.deepEqual(islandResidents(w, isletSnapshot(w).rows[0]).family, [base + 1, base + 2, base + 4]);
  w.population.splice(2, 1);
  assert.deepEqual(islandResidents(w, isletSnapshot(w).rows[0]).family, []);
});

test('cannot forge a census by duplicating a slot, inventing a source, or crossing a row boundary', () => {
  const { fluid, referenceBanks } = fixture();
  const c = collectIslets(referenceBanks);
  c.locate(0, body(1), 50, 50);
  c.locate(1, body(2), 350, 250);
  const packet = { fluid, counts: { bodies: 2 }, passages: { banks: 1 }, islets: c.finish() };
  assert.equal(readIslets(packet), packet.islets);
  assert.equal(readIslets({}), null);
  for (const mutate of [
    (p) => delete p.passages,
    (p) => (p.islets.total = 1),
    (p) => p.islets.rows.reverse(),
    (p) => (p.islets.rows[1].members[0] = 0),
    (p) => (p.islets.rows[0].members[1] = 2),
    (p) => (p.islets.rows[0].members[2] = -1),
    (p) => p.islets.rows[0].members.push(0),
    (p) => (p.islets.rows[0].runs = [91]),
    (p) => (p.islets.rows[0].runs = [3]),
    (p) => (p.islets.rows[0].runs = [0, 0]),
    (p) => (p.islets.rows[0].runs = [1000]),
    (p) => (p.islets.rows[0].runs = []),
  ]) {
    const f = structuredClone(packet);
    mutate(f);
    assert.throws(() => readIslets(f), /Invalid small island/);
  }
});

test('worker, review and restore agree with the original map without loading any recorded meshes', async (t) => {
  const w = await createBasin({ gpu: false, scale: 4, rules: 88, habitat: 'archipelago', seed: 7319 });
  t.after(() => w.dispose());
  const bank = w.referenceBanks;
  assert.ok(bank.small > 0);
  // Position one test resident on an actual minor patch in this seed.
  const { size: n, scaleX, scaleY } = w.fluid;
  let loc;
  for (let i = 0; i < n * n && !loc; i++) {
    const x = ((i % n) + 0.5) * scaleX,
      y = (Math.floor(i / n) + 0.5) * scaleY;
    if (bank.patchAt(x, y) === -1) loc = { x, y };
  }
  const b = w.population[0],
    src = b.getAveragePosition();
  for (const p of b.massPoints)
    for (const pos of [p.pos, p.prevPos]) {
      pos.x += loc.x - src.x;
      pos.y += loc.y - src.y;
    }
  const expected = isletSnapshot(w);
  assert.equal(expected.rows[0].members[0], 0);
  const packet = packView(w).packet;
  const live = unpackView(packet),
    movie = unpackRecording(packet);
  for (const view of [live, movie]) {
    assert.deepEqual(isletSnapshot(view), expected);
    const r = islandResidents(view, view.islets.rows[0]);
    assert.equal(r.residents[0].id, b.id);
  }
  assert.ok(movie.population.every((v) => !v.shape));
  const old = { ...packet };
  delete old.islets;
  unpackView(old, live);
  assert.equal(isletSnapshot(live), null);
  const restored = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.deepEqual(isletSnapshot(restored), expected);
});
