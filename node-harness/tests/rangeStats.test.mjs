import test from 'node:test';
import assert from 'node:assert/strict';
import { NEIGHBOR_RADIUS, compareRanges } from '../../sim-server/public/observatory/rangeStats.mjs';

const p = (id, x, y, region = 0) => ({ id, x, y, region });

function brute(a, b) {
  if (!a.length || !b.length) return null;
  let nearest = null,
    min = Infinity,
    nearA = 0;
  const touched = new Set();
  for (const u of a) {
    let any = false;
    for (let j = 0; j < b.length; j++) {
      const v = b[j];
      const d2 = (u.x - v.x) ** 2 + (u.y - v.y) ** 2;
      if (d2 > 100 ** 2) continue;
      any = true;
      touched.add(j);
      if (d2 < min || (d2 === min && (u.id < nearest.a || (u.id === nearest.a && v.id < nearest.b)))) {
        nearest = { a: u.id, b: v.id, distance: Math.sqrt(d2) };
        min = d2;
      }
    }
    if (any) nearA++;
  }
  let overlap = 0,
    greatest = 0,
    sharedRegion = null;
  for (const region of [...new Set(a.map((x) => x.region))].sort((x, y) => x - y)) {
    const proportion = (group) => group.filter((z) => z.region === region).length / group.length;
    const weight = Math.min(proportion(a), proportion(b));
    overlap += weight;
    if (weight > greatest) {
      greatest = weight;
      sharedRegion = region;
    }
  }
  return { overlap, sharedRegion, nearA: nearA / a.length, nearB: touched.size / b.length, nearest };
}

function check(a, b) {
  const expected = brute(a, b),
    actual = compareRanges(a, b);
  if (!expected) return assert.equal(actual, null);
  assert.ok(actual.overlap >= 0 && actual.overlap <= 1);
  assert.ok(Math.abs(actual.overlap - expected.overlap) < 1e-12);
  assert.deepEqual(actual, { ...expected, overlap: actual.overlap });
  const { neighbors, ...rest } = compareRanges(a, b, true);
  assert.deepEqual(rest, actual);
  const subset = (group, targets) =>
    group.filter((u) => targets.some((v) => (u.x - v.x) ** 2 + (u.y - v.y) ** 2 <= 100 ** 2));
  assert.deepEqual(neighbors.a, subset(a, b));
  assert.deepEqual(neighbors.b, subset(b, a));
}

test('empty groups have no comparison, and separation differs from missing data', () => {
  assert.equal(NEIGHBOR_RADIUS, 100);
  check([], []);
  check([p(1, 5, 1)], []);
  check([], [p(1, 5, 1)]);
  const a = [p(1, 0, 0)],
    b = [p(2, 0, 100.0000001)];
  assert.deepEqual(compareRanges(a, b), { overlap: 1, sharedRegion: 0, nearA: 0, nearB: 0, nearest: null });
  assert.deepEqual(compareRanges(a, [p(2, -60, 80, 1)]), {
    overlap: 0,
    sharedRegion: null,
    nearA: 1,
    nearB: 1,
    nearest: { a: 1, b: 2, distance: 100 },
  });
});

test('regional proportions include unmatched residents and ties prefer the lowest region ID', () => {
  const a = [p(1, 0, 0, 99), p(2, 2, 3, 99), p(3, 400, 0, 2), p(4, 900, 900, 0)];
  const b = [p(6, 8, 9, 99), p(7, 7, 7, 2), p(8, 4, 4, 2), p(9, 3, 3, 100000)];
  const r = compareRanges(a, b);
  assert.equal(r.sharedRegion, 2);
  assert.equal(r.overlap, 0.5);
  assert.equal(r.nearA, 0.5);
  assert.equal(r.nearB, 1);
  check(a, b);
  check(b, a);
});

test('duplicate coordinates and equal distances across subtrees retain exact ID ties without mutating inputs', () => {
  const a = Object.freeze(Array.from({ length: 90 }, (_, i) => Object.freeze(p(89 - i, 0, i % 3, i % 9))));
  const b = Object.freeze(
    Array.from({ length: 90 }, (_, i) => Object.freeze(p(201 - i, i % 2 ? -1 : 1, i % 3, 0))),
  );
  check(a, b);
  check(b, a);
  const both = [...b, p(111, 0, 2), p(110, 0, 2)];
  assert.deepEqual(compareRanges(a, both).nearest, { a: 0, b: 110, distance: 0 });
  check(a, both.reverse());
});

test('skew, grids, thin curves, repeated points and mixed densities match all-pairs counts', () => {
  let state = 2791;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let trial = 0; trial < 170; trial++) {
    const scale = [4, 100, 2000, 20000][trial % 4];
    function group(n, offset) {
      return Array.from({ length: n }, (_, i) => {
        let x = (random() - 0.5) * scale,
          y = (random() - 0.5) * scale;
        switch (trial % 7) {
          case 0:
            y = 3;
            break;
          case 1:
            x = 1;
            break;
          case 2:
            x = Math.round(x / 20) * 20;
            y = Math.round(y / 20) * 20;
            break;
          case 3:
            if (i < n - 1) {
              x = 0;
              y = 0;
            }
            break;
          case 4:
            x = 0.001 * 1.5 ** (i % 40);
            y = x * 2;
            break;
          case 5:
            y = Math.sin(x) * 0.001;
            break;
        }
        return p(offset + n - i, x, y, Math.floor(random() * 19));
      });
    }
    const a = group(1 + Math.floor(random() * 115), 0);
    const b = group(1 + Math.floor(random() * 96), 1000);
    check(a, b);
    check(b, a);
  }
});

test('large coincident populations count everyone and choose the lowest pair', () => {
  const a = Array.from({ length: 20000 }, (_, i) => p(20000 - i, 7, -4));
  const b = Array.from({ length: 30000 }, (_, i) => p(50000 - i, 7, -4, 2));
  assert.deepEqual(compareRanges(a, b), {
    sharedRegion: null,
    overlap: 0,
    nearA: 1,
    nearB: 1,
    nearest: { a: 1, b: 20001, distance: 0 },
  });
});

test('one witness can establish coverage while a different pair sets the shortest distance', () => {
  const a = Array.from({ length: 101 }, (_, i) => p(1000 + i, i * 0.7, 0, i % 3));
  const b = [p(2000, 0, 70, 1), ...Array.from({ length: 80 }, (_, i) => p(2100 + i, i, 20))];
  b.push(p(2088, 35, 0.25, 2));
  check(a, b);
  check(b, a);
  assert.deepEqual(compareRanges(a, b).nearest, { a: 1050, b: 2088, distance: 0.25 });
});
