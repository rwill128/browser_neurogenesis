import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { productNames } from '../../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import {
  createTemporal,
  driveTemporal,
  settleTemporal,
  trainTemporal,
  FLOW,
  clearTemporalCredit,
  restoreTemporal,
  temporalImprint,
  temporalUnits,
  initialGene,
  varyGene,
} from '../../sim-server/public/full-sim/js/classes/temporal.mjs';

const plain = { mask: FLOW, halfLife: 5, rate: 0.12 };
const mixed = { ...plain, mix: 0 };
const layout = (n) => ({
  inputs: Array.from({ length: n }, (_, i) => 'organ/locus/7/' + i + '/3/Forward flow'),
  outputs: ['mouth/0', 'mouth/1', 'muscle/mean', 'muscle/scale'],
});
const step = (s, x) => {
  const out = [0, 0.5, 0, 1];
  driveTemporal(s, x, out);
  assert.equal(out[1], 0.5);
  assert.equal(out[3], 1);
  return out;
};

test('wiring can appear, disappear and change at conception without changing legacy draws', () => {
  let draws = 0;
  const zero = () => {
    draws++;
    return 0;
  };
  assert.equal(initialGene(zero, 38).mix, undefined);
  assert.equal(draws, 3);
  assert.equal(initialGene(zero, 39).mix, 0);
  assert.equal(varyGene(plain, 1, zero, 39).mix, 0);
  assert.equal(varyGene(mixed, 1, zero, 39).mix, undefined);
  assert.ok(varyGene(mixed, 1, () => 0.9, 39).mix > 0);
  assert.deepEqual(
    varyGene(mixed, 0, () => assert.fail(), 39),
    mixed,
  );
  const cost = (temporal) =>
    temporalUnits({ temporal, inputVectorSize: 20, hiddenLayerSize: 10, outputVectorSize: 4 });
  assert.equal(cost(createTemporal(layout(1), mixed)), cost(createTemporal(layout(1), plain)));
  assert.ok(cost(createTemporal(layout(2), mixed)) > cost(createTemporal(layout(2), plain)));
  for (const mix of [NaN, -1, 3.5, 2 ** 32, null, '1'])
    assert.throws(() => createTemporal(layout(6), { ...plain, mix }));
});

test('an earlier response can change the sign of a later effect after delayed reward', () => {
  const t = layout(2),
    s = createTemporal(t, mixed);
  step(s, [0, 0]);
  step(s, [0.2, 0]);
  assert.equal(s.senses[6], 0);
  assert.deepEqual(step(s, [0, 0.3]), [0, 0.5, 0, 1]);
  const z = s.senses[6];
  assert.ok(z < 0);
  settleTemporal(s, [{ outputIndex: 2, sampledAction: 0.75, mean: 0.25 }], 0, 0.5);
  assert.equal(s.trace[5], z * 0.5);
  assert.equal(s.trace[4], 0);
  assert.ok(!trainTemporal(s, 1));
  settleTemporal(s, [], 2, 0.5);
  assert.equal(s.gradient[5], z * 0.5);
  assert.ok(trainTemporal(s, 1));
  assert.ok(s.weights[5] < 0);
  const child = () => createTemporal(t, mixed, { previous: t, source: temporalImprint(s) });
  const c = child();
  assert.equal(c.weights[5], s.weights[5] / 4);
  assert.ok(c.trace.every((v) => !v));
  assert.deepEqual(c.senses, createTemporal(t, mixed).senses);
  function decision(sign) {
    const newborn = child();
    newborn.weights.fill(0, 0, 4);
    step(newborn, [0, 0]);
    step(newborn, [sign * 0.2, 0]);
    return step(newborn, [0, 0.3])[2];
  }
  assert.ok(decision(1) > 0);
  assert.equal(decision(-1), -decision(1));
  clearTemporalCredit(s);
  assert.ok(s.trace.every((v) => !v));
});

test('mixed projections keep exact credit across reordering and lose only changed material', () => {
  const old = layout(24),
    s = createTemporal(old, mixed);
  const inputs = old.inputs.map((_, i) => i + 0.1);
  step(s, inputs);
  step(
    s,
    inputs.map((x) => Math.sin(x)),
  );
  const start = 48;
  assert.equal(s.products.length, 8);
  assert.equal(s.weights.length, start + 16);
  assert.ok(Math.hypot(...s.senses.slice(72)) <= 1 + 1e-14);
  for (let i = start; i < s.weights.length; i++) {
    s.weights[i] = (i - start + 1) / 10;
    s.trace[i] = i + 2;
    s.gradient[i] = -i - 3;
  }
  const reverse = {
    inputs: old.inputs.slice().reverse(),
    outputs: [...old.outputs.slice(2), ...old.outputs.slice(0, 2)],
  };
  const grow = (l, g = mixed) =>
    createTemporal(l, g, { source: s, previous: old, living: true, keepWindow: true });
  const r = grow(reverse);
  for (const field of ['weights', 'trace', 'gradient']) {
    assert.deepEqual(
      r[field].slice(start),
      Float64Array.from([...s[field].slice(start + 8), ...s[field].slice(start, start + 8)]),
    );
  }
  assert.deepEqual(s.senses.slice(72), r.senses.slice(72));
  assert.ok(grow(reverse, { ...mixed, mix: 1 }).weights.every((v) => !v));
  const names = productNames(s.products, s.slots, old);
  const lost = names[0][1];
  const changed = grow({
    ...old,
    inputs: old.inputs.map((v) => (v === lost ? v.replace('locus/7', 'locus/99') : v)),
  });
  assert.equal(changed.weights[start], 0);
  assert.ok(changed.weights.slice(start).some(Boolean));
  const duplicate = grow({ ...old, inputs: [...old.inputs, lost] });
  assert.equal(duplicate.weights[50], 0);
  assert.ok(!Object.keys(s).includes('products'));
  const restored = restoreTemporal(old, structuredClone(s));
  assert.deepEqual(restored.products, s.products);
  assert.deepEqual(step(restored, inputs), step(s, inputs));
  for (const field of ['weights', 'senses', 'trace', 'gradient']) {
    const saved = structuredClone(s);
    saved[field] = saved[field].slice(0, -1);
    assert.throws(() => restoreTemporal(old, saved));
  }
  const bad = structuredClone(s);
  bad.senses[72] = 2;
  assert.throws(() => restoreTemporal(old, bad));
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const part of checkpointFrames(w)) h.update(part);
  return h.digest('hex');
}

test('mixed brains, pollen and unexpressed products resume through actual births without drift', async (t) => {
  const w = await createBasin({ scale: 1, rules: 39, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 460; i++) w.step();
  assert.ok(w.dispersal.motes.some((m) => m.policy?.template.temporal?.mix !== undefined));
  const delayed = w.population.find((b) => b.brain.brainNode?.neuronData?.pendingGrowth?.temporal?.groups);
  assert.ok(delayed);
  const before = await digest(w);
  const bytes = await new Response(saveStream(w)).arrayBuffer();
  for (let i = 0; i < 90; i++) w.step();
  const after = await digest(w);
  const restored = await loadStream(new Response(bytes).body);
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), before);
  const original = restored.living.get(delayed.id);
  assert.ok(original.brain.brainNode.neuronData.pendingGrowth.temporal.groups.length);
  for (let i = 0; i < 90; i++) restored.step();
  assert.equal(await digest(restored), after);
  const active = restored.population.find((b) => b.brain.brainNode?.neuronData?.temporal?.products);
  active.temporalGene.mix = (active.temporalGene.mix + 1) >>> 0;
  await assert.rejects(loadStream(saveStream(restored)), /checkpoint/);
});
