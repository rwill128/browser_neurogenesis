import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceCredit as advance,
  compactCredit as pack,
  expandCredit as unpack,
  validCredit,
  remapCredit,
} from '../../sim-server/public/full-sim/js/classes/eligibility.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import {
  checkpointBlocks,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { createHash } from 'node:crypto';
import { mulberry32 } from '../../js/engine/random.mjs';
test('never drop a real column after dormancy, a lone high-index signal, sizes above the window and partial capacity growth', () => {
  const rng = mulberry32(482);
  for (const [H, I, O, count] of [
    [1, 1, 0, 0],
    [9, 90, 24, 2],
    [3, 0, 4, 0],
    [29, 288, 50, 0],
  ]) {
    const end = H * (I + H + O + 1) + O + count * (11 + 2 * H);
    const dense = new Float64Array(end);
    let e = null;
    for (let t = 0; t < 100; t++) {
      const score =
        t % 7 === 3 ? null : Float64Array.from({ length: end }, () => (rng() < 0.998 ? 0 : 2 * rng() - 1));
      if (score) {
        if (I) score[H + O + (H - 1) * I + ((t * 17) % I)] = t === 48 ? Number.MIN_VALUE : 0.01;
      }
      const factor = t % 2 ? 0.7 : -0.4,
        decay = 0.99 ** 10;
      const paid = Float64Array.from({ length: end }, () => rng() * 2 - 1),
        baseline = paid.slice();
      e = advance(e, H, I, O, end, paid, score, factor, decay);
      for (let i = 0; i < end; i++) {
        baseline[i] += factor * dense[i];
        dense[i] = dense[i] * decay + (score?.[i] ?? 0);
      }
      assert.deepEqual(paid, baseline);
      assert.deepEqual(unpack(e, H, I, O, end), dense);
      assert.deepEqual(unpack(pack(dense, H, I, O), H, I, O, end), dense);
      if (t === 58) e = Array.from(e);
    }
  }
});

test('credit follows matched organs through reordering and new inputs and local units start empty', () => {
  const H = 2,
    I = 3,
    O = 4,
    width = 11 + 2 * H;
  const oldRows = [{ theta: [] }, { theta: [] }],
    rows = [{ theta: [] }, { ...oldRows[0] }];
  const old = { inputs: ['a', 'b', 'c'], outputs: ['a0', 'a1', 'b0', 'b1'] };
  const dense = Float64Array.from({ length: H * (I + H + O + 1) + O + 2 * width }, (_, i) => i + 0.25);
  const nd = {
    hiddenLayerSize: H,
    inputVectorSize: 4,
    outputVectorSize: 4,
    localMemory: { rows },
    eligibility: pack(dense, H, I, O),
  };
  remapCredit(nd, old, oldRows, [2, 0, undefined, 1], [2, 3, undefined, undefined]);
  assert(validCredit(nd));
  const x = unpack(nd.eligibility, H, 4, 4, dense.length + H);
  const range = (i, j) => Array.from(dense.slice(i, j));
  assert.deepEqual(Array.from(x), [
    ...range(0, 2),
    ...range(4, 6),
    0,
    0,
    dense[8],
    dense[6],
    0,
    dense[7],
    dense[11],
    dense[9],
    0,
    dense[10],
    ...range(12, 16),
    ...range(20, 24),
    0,
    0,
    0,
    0,
    ...Array(width).fill(0),
    ...range(24, 24 + width),
  ]);
});

test('a restored world keeps outstanding credit, including the partial batch, down to every checkpoint byte', async (t) => {
  const w = await createBasin({ rules: 27, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 36; i++) w.step();
  const body = w.population.find((b) => b.brain.brainNode?.neuronData.eligibility);
  const nd = body.brain.brainNode.neuronData;
  assert.ok(nd.returnPower > 0 && nd.experienceBuffer.length > 0 && validCredit(nd));
  const snapshot = await new Response(saveStream(w)).blob();
  async function future(world) {
    for (let i = 0; i < 85; i++) world.step();
    const hash = createHash('sha256');
    for await (const block of checkpointBlocks(world)) hash.update(block);
    return hash.digest('hex');
  }
  const expected = await future(w);
  const copy = await loadStream(snapshot.stream(), undefined, { gpu: false });
  t.after(() => copy.dispose());
  const b = copy.population.find((b) => b.id === body.id);
  const restored = b.brain.brainNode.neuronData;
  assert.ok(restored.eligibility instanceof Float64Array);
  assert.equal(await future(copy), expected);
});

test('a corrupt sparse index or a nonfinite normalization history fails at load', async (t) => {
  const w = await createBasin({ rules: 27, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 15; i++) w.step();
  const b = w.population.find((b) => b.brain.brainNode?.neuronData.eligibility);
  const nd = b.brain.brainNode.neuronData;
  const { hiddenLayerSize: H, outputVectorSize: O, eligibility: e } = nd;
  const start = H * (H + O + 1) + O + (nd.localMemory?.rows.length ?? 0) * (11 + 2 * H);
  assert.ok(e[start] > 0 && e[start + H + 1] > 0);
  const src = e[start];
  for (const bad of [nd.inputVectorSize + 1, -1, 1.5, e[start + H + 1], 0]) {
    e[start] = bad;
    assert.throws(() => decodeBody(encodeBody(b), w.state), /specimen frame/);
  }
  e[start] = src;
  assert.ok(validCredit(nd));
  nd.returnPower = NaN;
  assert.throws(() => decodeBody(encodeBody(b), w.state), /specimen frame/);
});
