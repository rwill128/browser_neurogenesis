import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mapColumns } from '../../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import {
  IMAGE, POSE, SIGHT, initialGene, varyGene, coreColumns, createTemporal, restoreTemporal,
} from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';

test('map histories share the founder draw and mutate one reversible bit at a time', () => {
  const choices = [0, 1, 2, 4, 8, 16, 32, 64, 128];
  // Test the middle of every subinterval of the seven original choices.
  for (let i = 0; i < 63; i++) {
    function founder(rules) {
      let calls = 0;
      const gene = initialGene(() => calls++ ? 0.25 : (i + 0.5) / 63, rules);
      return { ...gene, calls };
    }
    const { mask: before, ...old } = founder(113);
    const { mask: after, ...fresh } = founder(114);
    assert.equal(before, choices[Math.floor(i / 9)]);
    assert.equal(after, i % 9 < 7 ? before : choices[i % 9]);
    assert.deepEqual(fresh, old);
  }
  const base = initialGene(() => 0, 113);
  for (const [rules, n] of [[113, 6], [114, 8]]) {
    for (let j = 0; j < n; j++) {
      function flip(gene) {
        const draws = [0, (j + 0.5) / n];
        return varyGene(gene, 0.5, () => draws.shift() ?? 0.75, rules);
      }
      const on = flip(base);
      assert.deepEqual(on, { ...base, mask: 1 << j });
      assert.deepEqual(flip(on), base);
    }
  }
});

const eye = (origin, target = 0) => ({ nodeType: NodeType.EYE, policyOrigin: origin, eyeTargetType: target });
const layout = points => ({ inputs: mapColumns(points), outputs: ['motor/0', 'motor/1'] });

test('inherited image weights track the target type, pose weights track the tissue, and state resets', () => {
  const previous = layout([eye('locus/4/0'), eye('locus/4/1')]);
  const next = layout([eye('locus/4/1', 1), eye('locus/4/0')]);
  const gene = { mask: IMAGE | POSE, rate: 0.1, halfLife: 4 };
  const source = createTemporal(previous, gene);
  assert.deepEqual(coreColumns(previous), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(source.slots, coreColumns(previous));
  source.weights.set([1, 2, 3, 4, 5, 6, 7, 8].map(x => x / 8));
  for (const row of [source.trace, source.gradient, source.senses]) row.fill(0.75);
  const child = createTemporal(next, gene, { previous, source, recordReceipt: true });
  assert.deepEqual([...child.weights], [5, 6, 0, 0, 1, 2, 3, 4].map(x => x / 32));
  assert.deepEqual(child.received, child.weights);
  const blank = createTemporal(next, gene);
  for (const key of ['trace', 'gradient', 'senses']) assert.deepEqual(child[key], blank[key]);
  assert.throws(() => restoreTemporal(next, child, false, 113), /Invalid temporal/);
});

test('both map families defer mixed projections until new tissue gets a permanent address', () => {
  const eyes = [0, 1, 2, 3].map(i => eye('locus/4/' + i));
  const previous = layout(eyes), provisional = layout([...eyes, eye('embryo/4')]);
  const actual = layout([...eyes, eye('locus/17/4')]);
  for (const mask of [IMAGE, POSE]) {
    const gene = { mask, rate: 0.1, halfLife: 4, mix: 7 };
    const source = createTemporal(previous, gene);
    assert.equal(source.slots.length, 8);
    assert.ok(source.slots.every(i => previous.inputs[i].startsWith(mask === POSE ? 'pose/' : 'image/')));
    source.weights.fill(0.5);
    const options = { source, previous, recordReceipt: true };
    const embryo = createTemporal(provisional, gene, { ...options, awaitLoci: true });
    assert.ok(embryo.admission);
    const born = createTemporal(actual, gene, {
      source: restoreTemporal(provisional, embryo, false, 114),
      previous: provisional, living: true, keepWindow: true,
    });
    const expected = createTemporal(actual, gene, options);
    assert.deepEqual(born, expected);
    assert.deepEqual(born.products, expected.products);
  }
});

const data = b => b.brain.brainNode.neuronData;
async function release(t, rules, { seed = 134, emitter = 6, mutation = 0 } = {}) {
  // These seeds emit the father's policy on tick 1. Put that grain in reach
  // of a compatible recipient so tick 2 exercises real fertilization.
  const w = await createBasin({ seed, habitat: 'archipelago', scale: 1, rules, gpu: false });
  t.after(() => w.dispose());
  w.controls.mutation = mutation;
  for (const id of [emitter, 3]) {
    const b = w.living.get(id);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(0.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = 0.3;
    b.dispersalGenes.allocation = Number(id === emitter);
  }
  if (rules === 114 && !mutation) {
    const b = w.living.get(emitter), nd = data(b);
    Object.assign(b.temporalGene, { mask: IMAGE | POSE | SIGHT, mix: 7 });
    const s = nd.temporal = createTemporal(nd.policyLayout, b.temporalGene, { recordReceipt: true });
    const first = family => s.slots.findIndex(i => nd.policyLayout.inputs[i].startsWith(family));
    s.weights[first('pose/')] = 0.5;
    s.weights[first('image/')] = 0.375;
    s.weights[s.weights.length - 1] = -0.25;
    nd.weightsIH[0][s.slots[first('pose/')]] = 0.25;
    nd.weightsIH[0][s.slots[first('image/')]] = -0.5;
  }
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.donor.record.id, emitter);
  assert.ok(grain.policy);
  Object.assign(grain, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  return w;
}
async function resume(t, w) {
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  return copy;
}

test('a mixed pollen policy survives fusion, cold storage and a partial learning window', async t => {
  const w = await release(t, 114);
  const copy = await resume(t, w);
  const gene = w.living.get(6).temporalGene;
  const pollen = unpackPolicy(copy.dispersal.motes[0].policy).temporal;
  assert.deepEqual(pollen.gene, gene);
  assert.deepEqual([...pollen.weights.filter(Boolean)], [0.5, 0.375, -0.25]);
  w.step();
  copy.step();
  const child = copy.dispersal.motes[0].embryo;
  assert.deepEqual([child.parentBodyId, child.pollenParentId, child.policyParentId], [3, 6, 6]);
  assert.deepEqual(child.temporalGene, gene);
  const nd = data(child), inherited = nd.temporal;
  for (const [family, value] of [['pose/', 0.25], ['image/', -0.5]]) {
    const col = nd.policyLayout.inputs.findIndex(name => name.startsWith(family));
    assert.equal(nd.innatePolicy.weightsIH[0][col], 0);
    assert.equal(nd.weightsIH[0][col], gene.keepCore * value);
  }
  assert.deepEqual([...inherited.weights.filter(Boolean)],
    [0.5 * gene.keepDirect, 0.375 * gene.keepDirect, -0.25 * gene.keepMixed]);
  assert.deepEqual(inherited.received, inherited.weights);
  assert.equal(await digest(w), await digest(copy));
  while (w.tick < 7) w.step();
  const donor = data(w.living.get(6));
  assert.ok(donor.temporal.trace.some(Boolean) && donor.temporal.gradient.some(Boolean));
  const continued = await resume(t, w);
  while (w.tick < 13) {
    w.step();
    continued.step();
  }
  assert.equal(donor.temporalUpdates, 1);
  assert.equal(await digest(w), await digest(continued));
});

test('a seed may inherit the other frame and mutate its policy after release', async t => {
  const w = await release(t, 114, { seed: 11, emitter: 7, mutation: 125 });
  const donor = w.dispersal.motes[0].policy.template.temporal;
  assert.notEqual(donor.mask, w.living.get(3).temporalGene.mask);
  w.step();
  const child = w.dispersal.motes[0].embryo;
  assert.equal(child.alleleSource.frame, 3);
  assert.equal(child.policyParentId, 7);
  assert.equal(child.temporalGene.mask, donor.mask);
  assert.notEqual(child.temporalGene.rate, donor.rate);
  await resume(t, w);
});

test('resume and review enforce the mask ceiling and the R114 grain’s own captured genotype', async t => {
  for (const rules of [113, 114]) {
    const w = await release(t, rules);
    const b = w.living.get(6), [grain] = w.dispersal.motes;
    const donor = grain.donor.genome.temporalGene, template = grain.policy.template.temporal;
    const review = view => view.tick;
    const load = captureReview => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
    await resume(t, w);
    assert.equal(await load(review), w.tick);
    async function reject(gene, key, value, pattern) {
      const original = gene[key];
      try {
        gene[key] = value;
        for (const capture of [undefined, review]) await assert.rejects(load(capture), pattern);
      } finally {
        gene[key] = original;
      }
    }
    for (const gene of [b.temporalGene, data(b).temporal.gene, donor, template]) {
      for (const bit of rules === 113 ? [IMAGE, POSE] : [256])
        await reject(gene, 'mask', gene.mask | bit, /Invalid temporal/);
    }
    if (rules === 114) {
      // Each edited value is legal by itself. The two snapshots disagree.
      await reject(donor, 'mask', donor.mask ^ IMAGE, /Invalid or incompatible/);
      await reject(template, 'mask', template.mask ^ POSE, /Invalid or incompatible/);
      await reject(template, 'mix', template.mix + 1, /Invalid or incompatible/);
    }
  }
});
