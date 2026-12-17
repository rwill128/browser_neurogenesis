import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';

function fixture(changed) {
  const original = new Float64Array([1, 2, -0, 4, 5, 6, 7, 8, 9]);
  const current = changed ? new Float64Array([0, 1, 0, 3, 4, 5, 6, 7, 8]) : original.slice();
  const nd = { weightsIH: [current], innatePolicy: { weightsIH: [original] } };
  const point = { x: 1, y: 2, label: 'reef · λ 🪸' };
  const data = {
    record: { id: 0 },
    genome: { blueprintPoints: [point, { y: 4, x: 3, label: 'α' }, point] },
    brain: { brainNode: { neuronData: nd } },
    aliases: new Map([[point, new Set([current, original])]]),
  };
  data.self = data;
  return data;
}

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('version-one schema bytes, patched rows, aliases and retained frames survive scratch reuse', () => {
  // Captured with the original version-one writer. Every patch bit is set
  // in the first row. The identical layout in the next frame needs none.
  const modified = encodeGamete(fixture(true));
  const original = encodeGamete(fixture(false));
  assert.equal(hash(modified), 'd7d804e55d652e35c2d0aefcfb8a5efb23adaafd818a373b5dba87acccdaf345');
  assert.equal(hash(original), '59741cffaaed964ebd338a61142724a4847ca545497e8b59e56d63feeef21a63');
  assert.notEqual(modified.buffer, original.buffer);
  for (const frame of [modified, original]) {
    const data = decodeGamete(frame);
    const [a, b, c] = data.genome.blueprintPoints;
    const nd = data.brain.brainNode.neuronData;
    assert.equal(a, c);
    assert.equal(data.self, data);
    assert.deepEqual(Object.keys(b), ['y', 'x', 'label']);
    assert.ok(data.aliases.get(a).has(nd.weightsIH[0]));
    assert.ok(data.aliases.get(a).has(nd.innatePolicy.weightsIH[0]));
    assert.notEqual(nd.weightsIH[0], nd.innatePolicy.weightsIH[0]);
    assert.ok(Object.is(nd.innatePolicy.weightsIH[0][2], -0));
    assert.deepEqual(encodeGamete(data), frame);
  }
});

test('header eviction and a nested encode preserve the enclosing frame’s schema numbering', () => {
  const value = fixture(true);
  const late = { x: 3, y: 2, label: 'late' };
  const expected = encodeGamete({ ...value, last: late });
  const many = fixture(false);
  many.extra = Array.from({ length: 520 }, (_, i) => ({ [i + 'x'.repeat(1050)]: i }));
  const actual = encodeGamete({
    ...value,
    get last() {
      encodeGamete(many);
      return late;
    },
  });
  assert.deepEqual(actual, expected);
  assert.deepEqual(decodeGamete(actual).last, late);
});

test('cached field names still reject unsafe names and newly shadowed prototype members', (t) => {
  const data = fixture(false);
  const body = Object.create(SoftBody.prototype);
  body.futureMethod = 17;
  data.body = body;
  encodeGamete(data);
  t.after(() => {
    delete SoftBody.prototype.futureMethod;
  });
  SoftBody.prototype.futureMethod = () => {};
  assert.throws(() => encodeGamete(data), /Invalid/);
  for (const name of ['constructor', '__proto__', 'bad\0key'])
    assert.throws(() => encodeGamete({ ...fixture(true), [name]: 1 }), /Invalid/);
});
