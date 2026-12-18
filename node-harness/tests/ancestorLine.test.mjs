import test from 'node:test';
import assert from 'node:assert/strict';
import { ancestorLine } from '../../sim-server/public/observatory/ancestorLine.mjs';
import { mapWindow, portrait } from '../../sim-server/public/observatory/ancestorMap.mjs';
import { geometryBytes, recordedLineage } from '../../sim-server/public/observatory/viewPacket.mjs';
import { routeProfile } from '../../sim-server/public/observatory/recordedRoutes.mjs';

const row = (id, parent = -1, donor = -1, region = 0) => ({ id, parent, donor, region, generation: id });
const source = (frames) => ({
  ticks: frames.map((_, i) => i ** 2 + 2),
  async lineage(index) {
    const map = new Map(frames[index].map((r) => [r.id, r]));
    return (id) => map.get(id);
  },
});
const sample = source([
  [row(0), row(4, 1, 2, 3), row(1, 0), row(2, 0)],
  [row(4, 1, 2, 1), row(6, 3, 4, 3)],
  [row(7, 4, 6, 1), row(4, 1, 2, 1)],
  [row(8, 7, -1, 2), row(7, 4, 6, 0)],
  [row(8, 7, -1, 3)],
]);
const ids = (line) => line.members.map((m) => m.id);

test('read a continuous parent line backward through unsorted samples and overlapping lives', async () => {
  const progress = [];
  const result = await ancestorLine(sample, 3, 8, { progress: (n, total) => progress.push([n, total]) });
  assert.deepEqual(progress, [
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ]);
  assert.deepEqual(ids(result), [0, 1, 4, 7, 8]);
  assert.equal(result.missing, -1);
  assert.equal(result.regions, 4);
  assert.equal(result.shifts, 2);
  assert.deepEqual(
    result.members.map((m) => m.sightings.map((s) => s.tick)),
    [[2], [2], [2, 3, 6], [6, 11], [11]],
  );
  assert.equal(result.members.at(-1).sightings[0].region, 2);
  assert.equal((await ancestorLine(sample, 4, 8)).shifts, 3);
});
test('a pollen parent may have vanished. Stop at a missing parent and never infer a shortcut', async () => {
  const partial = await ancestorLine(sample, 3, 8, { pollen: new Set([7]) });
  assert.deepEqual(ids(partial), [6, 7, 8]);
  assert.equal(partial.missing, 3);
  const switched = await ancestorLine(sample, 3, 8, { pollen: new Set([7, 6, 4]) });
  assert.deepEqual(ids(switched), [0, 2, 4, 6, 7, 8]);
  assert.deepEqual(
    switched.members.filter((m) => m.viaPollen).map((m) => m.id),
    [4, 6, 7],
  );
  assert.deepEqual(ids(await ancestorLine(sample, 0, 0)), [0]);
});
test('missing target, cyclic parent, identity changes and cancellation cannot yield a partial history', async () => {
  await assert.rejects(ancestorLine(sample, 0, 8), /missing/);
  await assert.rejects(ancestorLine(sample, 5, 0), /Invalid/);
  await assert.rejects(ancestorLine(source([[row(3, 3)]]), 0, 3), /parent/);
  await assert.rejects(ancestorLine(source([[row(3, 0)], [row(3, 2)]]), 1, 3), /Conflicting/);
  const controller = new AbortController();
  await assert.rejects(
    ancestorLine(sample, 3, 8, { signal: controller.signal, progress: () => controller.abort() }),
    { name: 'AbortError' },
  );
});

test('select one detached portrait by exact ID, preserving local endpoints, roles, centroid and zero parent', () => {
  const counts = { bodies: 2, points: 3, springs: 1, rocks: 0, motes: 0, particles: 0 };
  const packet = { counts, mixes: ['a'], areas: [{}, {}] };
  const buffer = new ArrayBuffer(geometryBytes(counts));
  const bodies = new Float64Array(buffer, 0, 44),
    points = new Float32Array(buffer, bodies.byteLength, 18);
  const links = new Uint32Array(buffer, bodies.byteLength + points.byteLength);
  const id = 2 ** 35 + 17;
  bodies.set([0, 0, -1, -1, 0, 7, 1, 0, 0, 0]);
  bodies.set([id, 0, 0, -1, 1, 2, 2, 1, 1, 0], 22);
  points.set([1, 2, 4, 8, 0, 0, 70, 51, 2, 7 * 4 + 1, 0, 0, 10, 31, 3, 3 * 4 + 2, 0, 0]);
  links.set([1, 0]);
  const get = recordedLineage(buffer, packet);
  assert.equal(get(17), undefined);
  const cell = get(id);
  assert.equal(cell.x, 40);
  assert.equal(cell.y, 41);
  assert.equal(cell.parent, 0);
  assert.deepEqual([...cell.cells], [70, 51, 2, 7, 10, 31, 3, 3]);
  points.fill(0);
  links.fill(1);
  assert.deepEqual([...cell.links], [1, 0]);
  assert.match(portrait(cell), /Jet × 1, Neuron × 1/);
  assert.ok(!portrait(cell).includes('NaN'));
  links[0] = 2;
  assert.throws(() => recordedLineage(buffer, packet), /spring/);
  links[0] = 0;
  bodies[22] = 0;
  assert.throws(() => recordedLineage(buffer, packet), /pedigree/);
});
test('family extent always fits the observations at their physical aspect ratio', () => {
  const spots = [
    { x: 0, y: 3400 },
    { x: 4, y: 20 },
    { x: 800, y: 150 },
  ];
  for (const full of [true, false]) {
    const view = mapWindow(spots, 4800, 3520, 1.93, full);
    assert.ok(Math.abs(view.w / view.h - 1.93) < 1e-10);
    for (const { x, y } of spots)
      assert.ok(view.x <= x && view.y <= y && view.x + view.w >= x && view.y + view.h >= y);
  }
  const tight = mapWindow([{ x: 150, y: 70 }], 14400, 10560, 2, false);
  assert.ok(tight.w <= 200 && tight.h > 0);
});
test('scan and return controls only exist in a recording, including target ID zero', () => {
  assert.equal(routeProfile({}, 0), '');
  const panel = routeProfile({ recorded: true, albumTarget: 0 }, 8);
  assert.match(panel, /data-line-start="8"/);
  assert.match(panel, /data-line-return>Back to line · #0/);
  assert.match(panel, /data-descendants="8"/);
});
