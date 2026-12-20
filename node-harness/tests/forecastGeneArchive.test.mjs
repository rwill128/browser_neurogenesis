import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { snapshotPolicy, unpackPolicy, policyTable } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { donorState } from '../../sim-server/public/observatory/donor-state.mjs';
import { blendForecast } from '../../sim-server/public/full-sim/js/classes/expectation.mjs';
import { followExpectation } from '../../scripts/replay-expectation.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const nd = b => b.brain.brainNode?.neuronData;
const circuit = b => nd(b).temporal.gene;
const load = (w, review = false) => loadFrames(checkpointFrames(w), undefined, {
  gpu: false, ...(review && { captureReview: v => v.tick }),
});

async function fixture(t, rules = 122, seed = 1321) {
  const w = await createBasin({ seed, rules, scale: 1, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('the recipe and the active circuit both require a bounded weight, even with no temporal links', async t => {
  const w = await fixture(t);
  const b = w.population.find(b => b.temporalGene.mask === 0 && nd(b)?.temporal);
  assert.ok(b);
  assert.equal(nd(b).temporal.weights.length, 0);
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  for (const value of [0, 1]) {
    circuit(b).anticipation = b.temporalGene.anticipation = value;
    assert.equal(circuit(read(122)).anticipation, value);
    assert.equal(read().temporalGene.anticipation, value);
    assert.throws(() => read(121));
  }
  for (const bad of [null, -0.01, 1.01, '0.3', Infinity, NaN]) {
    b.temporalGene.anticipation = bad;
    assert.throws(() => read(122));
    assert.throws(() => read());
  }
  b.temporalGene.anticipation = 0;
  assert.throws(() => read(122));
  assert.throws(() => read());
  delete circuit(b).anticipation;
  assert.throws(() => read(122));
  delete b.temporalGene.anticipation;
  assert.throws(() => read(122));
});

test('earlier worlds keep the original byte layout and reject a future allele', async t => {
  const w = await fixture(t, 121);
  for (let i = 0; i < 4; ++i) w.step();
  const saved = await load(w);
  t.after(() => saved.dispose());
  assert.equal(await digest(saved), await digest(w));
  for (const b of saved.population) {
    assert.ok(!('anticipation' in b.temporalGene));
    if (nd(b)?.temporal) assert.ok(!('anticipation' in circuit(b)));
  }
  const b = w.living.get(33);
  circuit(b).anticipation = b.temporalGene.anticipation = 1;
  await assert.rejects(load(w));
});

test('changing just this allele splits the pollen template and preserves each release', async t => {
  const w = await fixture(t);
  const b = w.population.find(b => b.temporalGene.mask === 0 && nd(b)?.temporal);
  const donor = { record: { id: b.id } };
  const release = weight => {
    b.temporalGene.anticipation = circuit(b).anticipation = weight;
    return { donor, policy: snapshotPolicy(nd(b)) };
  };
  const a = release(0), b1 = release(1), again = release(0);
  assert.notEqual(a.policy.template, b1.policy.template);
  assert.equal(unpackPolicy(a.policy).temporal.gene.anticipation, 0);
  assert.equal(unpackPolicy(b1.policy).temporal.gene.anticipation, 1);
  const { rows, ids } = policyTable([a, b1, again]);
  assert.equal(rows.length, 2);
  assert.equal(ids.get(again.policy.template), ids.get(a.policy.template));
  b1.policy.template.temporal.anticipation = -1;
  assert.throws(() => unpackPolicy(b1.policy));
});

test('real dormant seed, donor and template agree internally across restore and review', async t => {
  const w = await fixture(t, 122, 7319);
  // This basin has already made pollen and a dormant cross at tick 496.
  while (w.tick < 496) w.step();
  const grain = w.dispersal.motes.find(m => m.policy && w.living.has(donorState(m.donor).record.id));
  const seed = w.dispersal.motes.find(m => m.kind === 'seed');
  assert.ok(grain && seed);
  const seedWeight = seed.embryo.temporalGene.anticipation;
  assert.equal(circuit(seed.embryo).anticipation, seedWeight);
  const donor = grain.donor.genome.temporalGene, template = grain.policy.template.temporal;
  const weight = donor.anticipation;
  assert.equal(weight, template.anticipation);
  assert.equal(weight, w.living.get(grain.donor.record.id).temporalGene.anticipation);
  const restored = await load(w);
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), await digest(w));
  assert.equal(await load(w, true), w.tick);
  // Exercise lazy decoding with no rules argument as well as the full loader.
  const child = restored.dispersal.motes.find(m => m.kind === 'seed').embryo;
  assert.equal(child.temporalGene.anticipation, seedWeight);
  assert.equal(circuit(child).anticipation, seedWeight);
  const changed = weight === 0 ? 1 : 0;
  for (const [received, expressed] of [[weight, changed], [changed, weight], [changed, changed]]) {
    donor.anticipation = received;
    template.anticipation = expressed;
    await assert.rejects(load(w));
    await assert.rejects(load(w, true));
  }
  donor.anticipation = weight;
  // Keep property order for the subsequent byte-for-byte continuation.
  template.anticipation = undefined;
  await assert.rejects(load(w));
  template.anticipation = weight;
  donor.anticipation = undefined;
  assert.throws(() => decodeGamete(encodeGamete(grain.donor), 122));
  donor.anticipation = 1.1;
  assert.throws(() => decodeGamete(encodeGamete(grain.donor)));
  donor.anticipation = weight;
  seed.embryo.temporalGene.anticipation = undefined;
  await assert.rejects(load(w, true));
  seed.embryo.temporalGene.anticipation = seedWeight;
  for (const x of [w, restored]) for (let i = 0; i < 10; i++) x.step();
  assert.equal(await digest(restored), await digest(w));
});

test('partial batches restore on both arms and a zero weight makes bypass exactly inert', async t => {
  for (const weight of [0, 0.35]) {
    const w = await fixture(t), id = 33, b = w.living.get(id);
    b.temporalGene.anticipation = circuit(b).anticipation = weight;
    for (let i = 0; i < 4; ++i) w.step();
    const copy = await load(w);
    t.after(() => copy.dispose());
    const ends = [];
    for (const x of [w, copy]) {
      const bypass = x === copy;
      const { arm } = await followExpectation(x, { id, ticks: 12, bypass });
      const { base, prediction, weighted } = arm.forecast.first;
      assert.notEqual(prediction, base);
      assert.equal(weighted, blendForecast(base, prediction, weight));
      assert.equal(arm.forecast.correctedFresh > 0, weight > 0);
      const last = nd(x.living.get(id)).experienceBuffer.at(-1);
      assert.ok(last);
      assert.equal(last.immediateForecast, bypass ? last.forecast :
        blendForecast(last.forecast, nd(x.living.get(id)).expectation.last, weight));
      const restored = await load(x);
      try { assert.equal(await digest(restored), arm.end); } finally { restored.dispose(); }
      ends.push(arm.end);
    }
    assert.equal(ends[0] === ends[1], weight === 0);
  }
});
