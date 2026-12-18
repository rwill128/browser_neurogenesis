import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTissue,
  attachTissue,
  createTissueTrace,
} from '../../sim-server/public/observatory/recordedTissue.mjs';

import { retainedRoles, traceRecordedDescent } from '../../sim-server/public/observatory/recordedDescent.mjs';

function body(id, loci, parent = -1, donor = -1) {
  const blueprintPoints = loci.map(([creator, index = 0, nodeType = 6]) => ({
    policyLocus: 'locus/' + creator + '/' + index,
    nodeType,
  }));
  const massPoints = blueprintPoints.flatMap(({ policyLocus, nodeType }, i) =>
    loci[i][3] === false ? [] : [{ policyOrigin: policyLocus, nodeType }],
  );
  return { id, parent, donor, region: 0, blueprintPoints, massPoints };
}
function pack(...bodies) {
  const rows = bodies.map(({ id, parent, donor, region }) => ({ id, parent, donor, region }));
  return attachTissue(rows, extractTissue(bodies));
}
function survey(trace, tick, rows) {
  const reports = [];
  const summary = trace.sample(tick, rows, ({ id }, d) => reports.push([id, d.present, d.depth, d.both]));
  assert.equal(reports.length, summary.living);
  assert.equal(summary.present, reports.filter((q) => q[1]).length);
  return reports;
}

test('53-bit IDs, large slots, occurrence, record boundaries and untouched source', () => {
  const id = Number.MAX_SAFE_INTEGER;
  const a = body(id, [
    [0, 0, 0, false],
    [id, 511, 9],
  ]);
  a.massPoints.unshift({ policyOrigin: 'dev/site-0-0/0', nodeType: 0 });
  const b = body(0, [[0, 1, 1]]);
  const expected = structuredClone([a, b]);
  const bytes = extractTissue([a, b]);
  const copy = new Uint8Array(bytes.length + 2);
  copy.set(bytes, 1);
  const rows = attachTissue([{ id }, { id: 0 }], copy.subarray(1, -1));
  copy.fill(0);
  assert.deepEqual(rows[0].cells, [0, 0, id, 511 * 32 + 19]);
  assert.deepEqual(rows[1].cells, [0, 35]);
  assert.deepEqual([a, b], expected);
  const full = body(
    id,
    Array.from({ length: 512 }, (_, k) => [id, k, 9]),
  );
  assert.equal(pack(full)[0].cells.length, 1024);
});

test('old names disambiguate the pollen frame even when a diagnostic organ has been lost', () => {
  const t = createTissueTrace(1);
  const a = body(1, [[0], [1, 0, 2]], 0);
  const b = body(2, [[0]], 0);
  const c = body(3, [[0], [1, 0, 2, false], [3, 2, 5]], 2, 1);
  const reversed = pack(c, b, a);
  assert.deepEqual(survey(t, 600, reversed), [[3, true, 1, false]]);
  assert.equal(reversed[0].id, 3);
  c.massPoints = [{ policyOrigin: 'dev/site-1-0', nodeType: 6 }];
  const d = body(4, [[0]], 3);
  assert.deepEqual(survey(t, 1200, pack(d, c)), [
    [3, false, 1, false],
    [4, true, 2, false],
  ]);
  assert.equal(t.found, true);
});

test('a changing tissue role breaks proof permanently, even if a later child changes back', () => {
  const t = createTissueTrace(0);
  const a = body(0, [[0, 0, 2]]);
  const b = body(2, [[0, 0, 1]], 0);
  const c = body(3, [[0, 0, 2]], 2);
  const d = body(4, [[4, 0, 2]], 0);
  assert.deepEqual(survey(t, 1, pack(a, b, c, d)), []);
  // Role mismatch cannot exclude #2. Its cell could have mutated again during this birth.
  assert.deepEqual(survey(t, 2, pack(body(5, [[0, 0, 2]], 0, 2))), []);
});

test('every plausible supplier needs the same continuously retained marker', () => {
  const t = createTissueTrace(1);
  const a = body(1, [[0]], 0),
    sibling = body(2, [[0]], 0);
  const fromEither = body(3, [[0]], 1, 2);
  const x = body(4, [[0]], 1),
    y = body(5, [[0]], 1);
  const proven = body(6, [[0]], 4, 5);
  const unknown = body(9, [[0]], 4, 8);
  const rows = pack(unknown, proven, y, x, fromEither, sibling, a);
  assert.deepEqual(survey(t, 1200, rows), [
    [4, true, 1, false],
    [5, true, 1, false],
    [6, true, 2, true],
  ]);
  const separate = createTissueTrace(0);
  const red = body(0, [
    [0, 0, 3],
    [0, 1, 6],
  ]);
  const one = body(
      1,
      [
        [0, 0, 3],
        [0, 1, 0],
      ],
      0,
    ),
    two = body(
      2,
      [
        [0, 0, 1],
        [0, 1, 6],
      ],
      0,
    );
  const zeroCommon = body(
    3,
    [
      [0, 0, 3],
      [0, 1, 6],
    ],
    1,
    2,
  );
  assert.deepEqual(survey(separate, 1, pack(red, one, two, zeroCommon)), [
    [1, true, 1, false],
    [2, true, 1, false],
  ]);
});

test('dead pollen donors last through the seed window and the next irregular sample, then retire', () => {
  const t = createTissueTrace(0);
  survey(t, 0, pack(body(0, [[0]]), body(1, [[1]])));
  survey(t, 1, []);
  survey(t, 2100, []);
  assert.equal(t.size, 2);
  // A child may first be observed after the deadline but have been admitted before it.
  assert.deepEqual(survey(t, 3000, pack(body(2, [[0]], 1, 0))), [[2, true, 1, false]]);
  assert.equal(t.size, 1);
  survey(t, 3600, []);
  survey(t, 6000, []);
  assert.equal(t.size, 0);
  assert.equal(t.found, true);
});

test('invalid or missing material and inconsistent recordings cannot create evidence', () => {
  const parse = (...bytes) => attachTissue([{ id: 5 }], Uint8Array.from(bytes));
  assert.throws(() => parse(1, 0)); // truncated
  assert.throws(() => parse(1, 0, 20)); // invalid role
  assert.throws(() => parse(1, 6, 0)); // future origin
  assert.throws(() => parse(2, 0, 0, 0, 1)); // duplicate name
  assert.throws(() => parse(128, 0)); // noncanonical count
  assert.throws(() => parse(129, 128, 128, 128, 128, 128, 128, 128, 0)); // overflow
  assert.throws(() => parse(0, 0)); // trailing bytes
  assert.throws(() => extractTissue([body(5, [[5, 512]])]));
  assert.throws(() => extractTissue([body(5, [[0], [0]])]));
  assert.throws(() => createTissueTrace(0).sample(0, [{ id: 0, parent: -1, donor: -1 }]));
  assert.throws(() => createTissueTrace(0).sample(0, pack(body(0, [[0]]), body(2, [[1]], 0))));
  const t = createTissueTrace(0);
  t.sample(0, pack(body(0, [[0]])));
  assert.throws(() => t.sample(1, pack(body(0, [[0, 0, 3]]))));
});

test('a single scan separates parent links, intact roles and current tissue, including reverse seeks', async () => {
  const source = body(0, [
    [0, 0, 2],
    [0, 1, 3],
  ]);
  const other = body(1, [[1, 0, 1]]);
  const a = body(
    2,
    [
      [0, 0, 2],
      [0, 1, 3],
    ],
    1,
    0,
  );
  const sibling = body(3, [[1, 0, 1]], 1, 0);
  const damaged = body(
    2,
    [
      [0, 0, 2],
      [0, 1, 3, false],
    ],
    1,
    0,
  );
  const lost = body(
    2,
    [
      [0, 0, 2, false],
      [0, 1, 3, false],
    ],
    1,
    0,
  );
  const rows = [pack(other, source), pack(sibling, a), pack(damaged), pack(lost)];
  const series = { ticks: [100, 250, 320, 450], parents: async (i) => rows[i] };
  const progress = [];
  const r = await traceRecordedDescent(series, 0, null, (i, n) => progress.push([i, n]));
  assert.deepEqual(progress, [
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ]);
  assert.deepEqual(
    r.samples.map((s) => s.living),
    [0, 2, 1, 1],
  );
  assert.deepEqual(
    r.inheritance.map((s) => s.living),
    [0, 1, 1, 1],
  );
  assert.deepEqual(
    r.inheritance.map((s) => s.present),
    [0, 1, 1, 0],
  );
  assert.equal(r.paths.get(3).plan, undefined);
  const path = r.paths.get(2);
  assert.equal(path.plan, 12);
  assert.deepEqual(
    [3, 2, 1, 0].map((i) => retainedRoles(path, i)),
    [0, 4, 12, 0],
  );
  assert.equal(r.inheritance[1].deepest, 2);
  for (const row of rows[2]) delete row.cells;
  const mixed = await traceRecordedDescent(series, 0);
  assert.equal(mixed.inheritance, null);
  assert.equal(mixed.paths.get(2).plan, undefined);
  assert.deepEqual(mixed.samples, r.samples);
  await assert.rejects(traceRecordedDescent(series, 0, AbortSignal.abort()), { name: 'AbortError' });
});
