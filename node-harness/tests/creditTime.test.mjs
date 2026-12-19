import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { creditPanel } from '../../sim-server/public/observatory/experience.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorState } from '../../sim-server/public/observatory/donor-state.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { varyGene, checkedTemporalGene } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import {
  creditTicks,
  creditPowerRatio,
  discountFromTicks,
  validDiscount,
} from '../../sim-server/public/full-sim/js/classes/creditTime.mjs';

const world = (rules) => createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
const gene = (b) => b.brain.brainNode?.neuronData.temporal?.gene;
const base = { mask: 0, rate: 0, halfLife: 1, creditDecay: 0.98 };

test('the time scale mutates independently of sensor adaptation and unrelated birth channels', () => {
  const draw = organismDraws(1321);
  for (const channel of [draw.reproduce, draw.fertilize]) {
    const x = channel(23, 1041);
    const fresh = varyGene(base, 1, x, 102);
    assert.notEqual(fresh.creditDecay, base.creditDecay);
    const stream = [x(), x.motorReadouts(), x.seedDiet(), x.growthStroke()];
    const y = channel(23, 1041);
    const prior = varyGene(base, 1, y, 101);
    assert.deepEqual([y(), y.motorReadouts(), y.seedDiet(), y.growthStroke()], stream);
    const { creditDecay, ...other } = fresh;
    assert.deepEqual(other, prior);
    assert.equal(varyGene(base, 1, channel(23, 1041), 102).creditDecay, creditDecay);
    assert.equal(varyGene(base, 0, () => assert.fail('Unexpected draw'), 102).creditDecay, 0.98);
  }
  for (const bad of [null, 0, 1, NaN, Infinity, -0.5, '0.98', discountFromTicks(257)]) {
    assert.throws(() => checkedTemporalGene({ ...base, creditDecay: bad }));
    assert.equal(creditPanel(bad), '');
  }
  assert.equal(creditPowerRatio(0.98), 1);
  for (const t of [2, 10, 34.3, 70, 140, 256]) {
    const g = discountFromTicks(t);
    assert.ok(validDiscount(g));
    assert.ok(Math.abs(creditTicks(g) - t) < 1e-10);
    // Compare with direct squared coefficients. Include the extra immediate term.
    let energy = 4,
      reference = 4;
    for (let i = 1; i < 10000; i++) {
      energy += g ** (2 * i);
      reference += 0.98 ** (2 * i);
    }
    assert.ok(Math.abs(creditPowerRatio(g) - energy / reference) < 1e-11);
  }
  assert.match(creditPanel(discountFromTicks(60)), /retains 50%/);
});

test('only the credit gene changes at founding and the same seed reproduces it', async () => {
  async function sample(rules) {
    const w = await world(rules);
    try {
      const shape = w.population.map((b) => {
        const { creditDecay, ...old } = b.temporalGene;
        if (gene(b)) assert.equal(gene(b).creditDecay, creditDecay);
        return [
          old,
          b.blueprintPoints,
          b.massPoints.map((p) => [p.pos.x, p.pos.y]),
          b.brain.brainNode?.neuronData.innatePolicy,
        ];
      });
      return {
        shape,
        clock: w.population.map((b) => inspectDevelopment(b, rules).creditDecay),
        cursor: w.checkpoint.rng.getSeed(),
      };
    } finally {
      w.dispose();
    }
  }
  const before = await sample(101),
    after = await sample(102);
  assert.deepEqual(before.shape, after.shape);
  assert.equal(before.cursor, after.cursor);
  assert.ok(before.clock.every((v) => v === undefined));
  assert.ok(after.clock.every(validDiscount));
  assert.ok(new Set(after.clock).size > 1);
  assert.deepEqual(after.clock, (await sample(102)).clock);
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const part of checkpointFrames(w)) h.update(part);
  return h.digest('hex');
}

test('seeds, pollen and partial learning windows survive a save and disagreeing donors fail on replay', async (t) => {
  const w = await world(102);
  t.after(() => w.dispose());
  while (w.tick < 1002) w.step();
  const m = w.dispersal.motes.find((m) => m.policy && w.living.has(donorState(m.donor).record.id));
  const seed = w.dispersal.motes.find((m) => m.kind === 'seed');
  assert.ok(validDiscount(seed.embryo.temporalGene.creditDecay));
  const donor = m.donor.genome.temporalGene;
  const template = m.policy.template.temporal;
  const original = template.creditDecay;
  assert.equal(original, donor.creditDecay);
  const load = (review = false) =>
    loadFrames(checkpointFrames(w), undefined, {
      gpu: false,
      ...(review && { captureReview: (view) => view.tick }),
    });
  const saved = await load();
  t.after(() => saved.dispose());
  assert.equal(await digest(w), await digest(saved));
  assert.equal(await load(true), 1002);
  const other = original === 0.95 ? 0.97 : 0.95;
  for (const [germ, expressed] of [
    [original, other],
    [other, original],
    [other, other],
  ]) {
    donor.creditDecay = germ;
    template.creditDecay = expressed;
    for (const review of [false, true]) await assert.rejects(load(review));
  }
  donor.creditDecay = template.creditDecay = original;
  const nd = seed.embryo.brain.brainNode.neuronData;
  assert.ok(nd.inheritedLearning > 0);
  nd.returnPower = 200;
  await assert.rejects(load());
  delete nd.returnPower;
  nd.hiddenState[0] = 0.5;
  await assert.rejects(load(true));
  nd.hiddenState[0] = 0;
  for (const s of [w, saved]) while (s.tick < 1100) s.step();
  assert.equal(await digest(w), await digest(saved));
});
