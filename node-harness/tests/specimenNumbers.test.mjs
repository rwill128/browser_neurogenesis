import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';

const frame = rows => encodeGamete({ record: { id: 0 }, genome: { blueprintPoints: [] }, rows });

test('short and dense numeric rows retain values, aliases and mixed reference order', () => {
  const values = [-0, 0, 239, 240, 1e-262, -Infinity, Infinity, NaN, -0.37];
  const rows = Array.from({ length: values.length + 1 }, (_, n) => values.slice(0, n));
  const mixed = [1, -2, false, null, 'cell', rows[7]];
  mixed.push(mixed);
  const bytes = frame([...rows, mixed, rows[7], rows[8]]);
  const saved = decodeGamete(bytes);
  assert.deepEqual(saved.rows.slice(0, rows.length), rows);
  assert.equal(saved.rows.at(-1), saved.rows[8]);
  assert.equal(saved.rows.at(-2), saved.rows[7]);
  assert.equal(saved.rows.at(-3)[5], saved.rows[7]);
  assert.equal(saved.rows.at(-3)[6], saved.rows.at(-3));
  assert.deepEqual(encodeGamete(saved), bytes);
});

test('numeric lookahead never accepts a truncated value or skips the depth limit', () => {
  const bytes = frame([239, -0, 0.125]);
  for (let n = 1; n <= 9; n++) assert.throws(() => decodeGamete(bytes.subarray(0, -n)), /Invalid/);
  // An empty list at depth 96 is valid. Give it one small integer at depth 97.
  let deep = [];
  for (let i = 1; i < 96; i++) deep = [deep];
  const limit = frame(deep);
  assert.deepEqual(encodeGamete(decodeGamete(limit)), limit);
  assert.equal(limit.at(-1), 0);
  const excess = Uint8Array.from([...limit.subarray(0, -1), 1, 16]);
  assert.throws(() => decodeGamete(excess), /Invalid/);
});

test('long, sparse or mixed lists stay out of the dense number encoding', () => {
  const sparse = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  delete sparse[7];
  const mixed = [1, 2, 3, 4, 5, 6, 7, null];
  const dense = [1, 2, 3, 4, 5, 6, 7, 8];
  dense.findIndex = null;
  const saved = decodeGamete(frame([sparse, mixed, dense, sparse]));
  assert.deepEqual(saved.rows.slice(0, 3), [[...sparse], mixed, [...dense]]);
  assert.equal(saved.rows[0], saved.rows[3]);
});
