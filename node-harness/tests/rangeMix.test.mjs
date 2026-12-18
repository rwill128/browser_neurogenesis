import test from 'node:test';
import assert from 'node:assert/strict';
import { compareMix } from '../../sim-server/public/observatory/rangeMix.mjs';

function body(id, [light, food, prey], cells = []) {
  return {
    id,
    energyGainedFromPhotosynthesis: light,
    energyGainedFromEating: food,
    energyGainedFromPredation: prey,
    massPoints: cells.map((nodeType) => ({ nodeType })),
  };
}

function measure(a, b, cells = 0) {
  const living = new Map([...a, ...b].map((x) => [x.id, x]));
  const refs = (group) => group.map(({ id }) => ({ id }));
  return compareMix(living, refs(a), refs(b), cells);
}

test('energy shares give each living contributor equal weight and omit zero intake', () => {
  const a = [body(0, [90, 0, 0]), body(1, [0, 1, 0]), body(2, [0, 0, 0])];
  const b = [body(2 ** 43 + 1, [1, 1, 0])];
  const result = measure(a, b);
  // Identical mean shares can hide completely different individual diets.
  assert.deepEqual(result.a, { n: 2, mean: [0.5, 0.5, 0], within: 1 });
  assert.deepEqual(result.b, { n: 1, mean: [0.5, 0.5, 0], within: null });
  assert.equal(result.across, 0.5);
});

test('unobserved and identical differ, including when the other side is empty', () => {
  const a = [body(1, [0, 0, 0]), body(2, [0, 0, 0])];
  const b = [body(3, [0, 0, 50]), body(4, [0, 0, 3])];
  assert.deepEqual(measure(a, b), {
    a: { n: 0, mean: null, within: null },
    b: { n: 2, mean: [0, 0, 1], within: 0 },
    across: null,
  });
  assert.deepEqual(measure([], []), measure(a, []));
  assert.equal(measure([body(9, [0, 1, 0])], b).across, 1);
});

test('cell mix reads the current cells, weighted by body, independently of intake', () => {
  const a = [body(1, [0, 0, 0], [0, 0, 1, 1]), body(2, [2, 0, 0], [1])];
  const b = [body(3, [0, 0, 0], [9])];
  const result = measure(a, b, 10);
  assert.deepEqual(result.a.mean, [0.25, 0.75, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(result.a.within, 0.5);
  assert.equal(result.b.n, 1);
  assert.equal(result.across, 1);
  b[0].massPoints[0].nodeType = 1;
  assert.equal(measure(a, b, 10).across, 0.25);
});

test('sorted gaps match explicit pair distances with skew, ties and unequal counts', () => {
  function brute(a, b) {
    let sum = 0,
      n = 0;
    for (const x of a)
      for (const y of b) {
        if (x === y) continue;
        for (let i = 0; i < 3; i++) sum += Math.abs(x[i] - y[i]) / 2;
        n++;
      }
    return sum / n;
  }
  let id = 0;
  const group = (n) =>
    Array.from({ length: n }, () => {
      const i = ++id;
      const x = i % 3,
        y = (i * i) % 7,
        z = 1 + (i ** 3 % 19);
      return [x, y, z].map((v) => v / (x + y + z));
    });
  for (const size of [2, 5, 23, 119]) {
    const a = group(size),
      b = group(7);
    const pack = (g) => g.map((v) => body(++id, v));
    const result = measure(pack(a), pack(b));
    assert.ok(Math.abs(result.a.within - brute(a, a)) < 1e-12);
    assert.ok(Math.abs(result.b.within - brute(b, b)) < 1e-12);
    assert.ok(Math.abs(result.across - brute(a, b)) < 1e-12);
  }
});

test('repeated fractions count every body, including matching values in both forms', () => {
  const a = [body(1, [0, 0, 0], [0, 1]), body(2, [0, 0, 0], [0, 0, 1, 1]), body(3, [0, 0, 0], [1])];
  const b = [body(4, [0, 0, 0], [0, 1]), body(5, [0, 0, 0], [0])];
  const result = measure(a, b, 2);
  assert.equal(result.a.within, 1 / 3);
  assert.equal(result.b.within, 0.5);
  assert.equal(result.across, 2.5 / 6);
  assert.deepEqual(measure([], [], 2), measure([], []));
});

test('absent bodies and empty cells never contribute spurious zero shares', () => {
  const only = body(4, [0, 0, 3]);
  const living = new Map([[4, only]]);
  const ids = [{ id: 2 }, { id: 4 }],
    missing = [{ id: 5 }];
  assert.deepEqual(compareMix(living, ids, missing), measure([only], []));
  assert.deepEqual(compareMix(living, ids, missing, 10), measure([], []));
});
