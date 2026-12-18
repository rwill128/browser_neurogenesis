import test from 'node:test';
import assert from 'node:assert/strict';
import { recordedRoute, traceRecordedDescent } from '../../sim-server/public/observatory/recordedDescent.mjs';
import { routeColors, routeTint } from '../../sim-server/public/observatory/recordedRoutes.mjs';
import { recordedParents, geometryBytes } from '../../sim-server/public/observatory/viewPacket.mjs';

const row = (id, parent = -1, donor = -1, region = 0) => ({ id, parent, donor, region });
const series = {
  ticks: [50, 90, 120, 711],
  async parents(i) {
    return [
      [row(0), row(1)],
      // Reverse order. Two new descendants via one-parent and pollen paths.
      [row(4, 1, 0, 2), row(3, 0), row(1)],
      // The shared descendant can reach 0 twice. The other route goes
      // via parent 2, missing throughout the recording.
      [row(5, 3, 4), row(6, 2), row(7, 5), row(8, 2, 3, 2)],
      [row(10, 6), row(11, 7, 0, 1)],
    ][i];
  },
};

test('recorded descent counts living members once through either parent and retains vanished ancestors', async () => {
  const progress = [];
  const r = await traceRecordedDescent(series, 0, null, (i, n) => progress.push([i, n]));
  assert.deepEqual(progress, [
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ]);
  assert.deepEqual(
    r.samples.map(({ living, crossed, regions }) => [living, crossed, regions]),
    [
      [0, 0, 0],
      [2, 1, 2],
      [3, 3, 2],
      [1, 1, 1],
    ],
  );
  assert.equal(r.paths.get(5).both, true);
  assert.equal(r.paths.get(5).viaPollen, true);
  assert.deepEqual(
    recordedRoute(r, 7).map((n) => n.id),
    [0, 3, 5, 7],
  );
  assert.deepEqual(
    recordedRoute(r, 11).map((n) => n.id),
    [0, 11],
  );
  assert.equal(r.paths.get(11).via, 'Pollen');
  assert.equal(r.paths.get(11).first, 3);
  assert.equal(r.paths.get(8).region, 2);
  assert.deepEqual(recordedRoute(r, 10), []);
  assert.equal(routeTint(r, 0), routeColors.source);
  assert.equal(routeTint(r, 11), routeColors.descendant);
  assert.equal(routeTint(r, 10), routeColors.other);
  assert.equal(r.samples[2].deepest, 7);
  assert.equal(r.samples[3].deepest, 11);
});

test('no shared origin is inferred for unseen intermediates, missing source or canceled scans', async () => {
  const r = await traceRecordedDescent(series, 3);
  assert.equal(r.paths.has(4), false);
  assert.deepEqual(
    r.samples.map((s) => s.living),
    [0, 0, 3, 1],
  );
  await assert.rejects(traceRecordedDescent(series, 2), /missing/);
  const controller = new AbortController();
  await assert.rejects(
    traceRecordedDescent(series, 0, controller.signal, () => controller.abort()),
    { name: 'AbortError' },
  );
});

test('a file cannot introduce self-parents, duplicate IDs or a future parent in a scan', () => {
  const counts = { bodies: 2, points: 0, springs: 0, rocks: 0, motes: 0, particles: 0 };
  const block = new ArrayBuffer(geometryBytes(counts));
  const f = new Float64Array(block);
  f[0] = 0;
  f[2] = f[3] = -1;
  f[22] = 3;
  f[24] = 0;
  f[25] = -1;
  assert.deepEqual(recordedParents(block, counts, 1), [row(0), row(3, 0)]);
  for (const [offset, next] of [
    [22, 0],
    [24, 3],
    [25, 4],
    [24, 0.5],
    [30, 1],
  ]) {
    const copy = block.slice(0);
    new Float64Array(copy)[offset] = next;
    assert.throws(() => recordedParents(copy, counts, 1), /pedigree/);
  }
});
