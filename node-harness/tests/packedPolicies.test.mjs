import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../js/config.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';

test('wide live and innate policy rows have disjoint storage and ordinary JSON representation', async t => {
  const world = await createBasin({ gpu: false, seed: 1321 });
  t.after(() => world.dispose());
  const b = world.population[0];
  const d = b.brain.brainNode.neuronData;
  const rows = [...d.weightsIH, ...d.innatePolicy.weightsIH];
  const stride = d.inputVectorSize * Float64Array.BYTES_PER_ELEMENT;
  for (const [index, row] of rows.entries()) {
    assert.ok(row instanceof Float64Array);
    assert.equal(row.buffer, rows[0].buffer);
    assert.equal(row.byteOffset, index * stride);
    assert.equal(row.byteLength, stride);
    assert.deepEqual(JSON.parse(JSON.stringify(row)), Array.from(row));
  }
  const original = d.innatePolicy.weightsIH[0][0];
  d.weightsIH[0][0] = -0;
  assert.equal(d.innatePolicy.weightsIH[0][0], original);
  const resized = b.brain._resizeMatrixPreserve(d.weightsIH, 1, d.inputVectorSize);
  assert.deepEqual(resized[0], Array.from(d.weightsIH[0]));
  b.savedRow = d.weightsIH[0];
  const restored = decodeBody(encodeBody(b), world.state);
  assert.equal(restored.savedRow, restored.brain.brainNode.neuronData.weightsIH[0]);
  assert.ok(Object.is(restored.savedRow[0], -0));
});

async function trajectory(packed, rules) {
  const w = await createBasin({ seed: 1321, gpu: false, rules });
  try {
    for (let i = 0; i < 16; i++) w.step();
    for (const [index, b] of w.population.entries()) {
      const bytes = encodeBody(b);
      // Exercise both representations against the very same version-one frames.
      config.NUMERIC_POLICY_INPUTS = packed;
      const copy = decodeBody(bytes, w.state);
      config.NUMERIC_POLICY_INPUTS = true;
      const d = copy.brain.brainNode?.neuronData;
      if (d) assert.equal(d.weightsIH[0] instanceof Float64Array, packed);
      assert.deepEqual(encodeBody(copy), bytes);
      w.population[index] = copy;
      w.living.set(copy.id, copy);
    }
    rebuildSpatialGrid(w.state, config);
    const births = w.births;
    for (let i = 0; i < 25; i++) w.step();
    if (rules === 95) assert.ok(w.births > births, 'expected reproduction after the restore');
    const hash = createHash('sha256');
    for (const body of w.population) hash.update(encodeBody(body));
    return hash.digest('hex');
  } finally {
    config.NUMERIC_POLICY_INPUTS = true;
    w.dispose();
  }
}

test('legacy array rows and packed rows train and reproduce identically after a mid-window restore', async () => {
  // The R95 window includes births within 25 ticks of the restore.
  assert.equal(await trajectory(false, 95), await trajectory(true, 95));
  assert.equal(await trajectory(false), await trajectory(true));
});
