import test from 'node:test';
import assert from 'node:assert/strict';
import { visitSweeps } from '../../sim-server/public/full-sim/js/engine/bodyPairs.mjs';

const width = 253, height = 193;
function pairs(rows, work, periodic = true, w = width, h = height, pitch = 24) {
  const out = [];
  visitSweeps(Float64Array.from(rows.flat()), rows.length, w, h, work,
    (...args) => out.push(args), pitch, periodic);
  return out;
}

// A giant appended after the tested slots forces the ordinary grid scan.
// It cannot change any earlier row, even at a seam or an exact tie.
function compare(rows, work, periodic = true, w = width, h = height, pitch = 24) {
  const direct = pairs([...rows, [0, w, 0, h]], {}, periodic, w, h, pitch);
  const actual = pairs(rows, work, periodic, w, h, pitch);
  assert.deepEqual(actual, direct.filter(([i]) => i < rows.length));
  return actual;
}

test('cached rows follow the live first shared bin, including a reversed tie', () => {
  for (const periodic of [false, true]) {
    const work = {};
    const rows = [[21, 31, 11, 15], [25, 32, 12, 16], [20, 32, 10, 20]];
    assert.deepEqual(compare(rows, work, periodic), [[1, 0], [2, 0], [2, 1]]);
    rows[0][0] = 25;
    assert.deepEqual(compare(rows, work, periodic), [[1, 0], [2, 1], [2, 0]]);
    [rows[0], rows[1]] = [rows[1], rows[0]];
    rows[1][0] = 23;
    rows[1][1] = 24;
    // The new slot left its guard. The boxes are still touching row 2.
    assert.deepEqual(compare(rows, work, periodic), [[2, 1], [2, 0]]);
  }
});

test('live seam offsets and partial corner bins can change without rebuilding', () => {
  const work = {};
  const rows = [[249, 261, 184, 200], [1, 8, 1, 8], [-3, 8, -3, 7]];
  const first = compare(rows, work);
  assert.deepEqual(first.slice(1), [[2, 0, -width, -height], [2, 1, 0, 0]]);
  rows[2] = [1, 8, 1, 7];
  assert.deepEqual(compare(rows, work).slice(1), [[2, 1], [2, 0, -width, -height]]);
  rows[1] = [3, 4, 8, 9];
  compare(rows, work);
  assert.equal(work.sweeps.age, 3);
});

test('newly overlapping and absent slots preserve exact pairs through turnover and giant fallback', () => {
  const work = {};
  const rows = [[0, 10, 0, 10], [12, 20, 0, 10], [Infinity, -Infinity, 0, 10]];
  assert.deepEqual(compare(rows, work), []);
  rows[1][0] = 10;
  assert.deepEqual(compare(rows, work), [[1, 0]]);
  rows[1] = [15, 14, 0, 10];
  assert.deepEqual(compare(rows, work), []);
  rows[2] = [9, 16, 0, 10];
  assert.deepEqual(compare(rows, work), [[2, 0]]);
  rows.push([1, 252, -180, 203]);
  compare(rows, work);
  rows.reverse();
  compare(rows, work);
  rows.pop();
  compare(rows, work, false);
  compare(rows, work, true, 261, 200, 21);
  compare([], work);
});

test('repeated wrapped and bounded sweeps match the direct callback stream during motion', () => {
  let seed = 54126;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (const periodic of [true, false]) {
    const work = {};
    const rows = Array.from({ length: 80 }, (_, i) => {
      const x = random() * 802 - 8, y = random() * 530 - 10;
      return i < 6 ? [x % 12 - 10, x % 12 + 5, y % 10 - 8, y % 10 + 7] :
        [x, x + random() * 34, y, y + random() * 28];
    });
    let reused = 0;
    for (let k = 0; k < 120; k++) {
      for (const r of rows) {
        const dx = random() - .5, dy = random() - .5;
        r[0] += dx;
        r[1] += dx;
        r[2] += dy;
        r[3] += dy;
      }
      if (k === 48) rows.reverse();
      compare(rows, work, periodic, 801, 529, 21);
      if (work.sweeps.age > 1) reused++;
    }
    assert.ok(reused > 80);
  }
});
