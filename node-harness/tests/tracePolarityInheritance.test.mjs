import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { POLARITY_RULES, TRACE_RULES } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { grow } from '../fixtures/developmentFamily.mjs';

const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function basin(t, rules = POLARITY_RULES) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('polarity adds just one uniform founder draw and leaves every R131 specimen otherwise byte-identical', async t => {
  const old = await basin(t, TRACE_RULES), w = await basin(t);
  const founder = mulberry32(w.seed ^ 0x504f4c52);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const prior = old.living.get(b.id), bytes = encodeBody(b);
    const { tracePolarity } = b.surfaceGenes;
    assert.equal(tracePolarity, founder());
    assert.equal(b.exportBlueprint().surfaceGenes.tracePolarity, tracePolarity);
    assert.throws(() => decodeBody(bytes, w.state, TRACE_RULES), /Invalid/);
    delete b.surfaceGenes.tracePolarity;
    assert.deepEqual(encodeBody(b), encodeBody(prior));
    assert.throws(() => decodeBody(encodeBody(b), w.state, POLARITY_RULES), /Invalid/);
    b.surfaceGenes.tracePolarity = tracePolarity;
  }
  old.step();
  const copy = await restore(old);
  t.after(() => copy.dispose());
  old.step();
  copy.step();
  assert.equal(await digest(old), await digest(copy));
  assert.ok(copy.population.every(b => !Object.hasOwn(b.surfaceGenes, 'tracePolarity')));
});

test('polarity assorts and mutates independently from trace density and every existing birth stream', async t => {
  const w = await basin(t), [a, b] = w.population, draws = organismDraws(w.seed);
  a.surfaceGenes.tracePolarity = 0;
  b.surfaceGenes.tracePolarity = 1;
  const pairs = new Set();
  const others = d => [d(), ...Object.keys(d).filter(k => k !== 'tracePolarity').map(k => d[k]())];
  for (const [channel, donor] of [[draws.reproduce, null], [draws.fertilize, b]]) {
    for (let tick = 1; tick <= 32; tick++) {
      const d = channel(7, tick), side = donor && d.tracePolarity() < .5 ? 1 : 0;
      const expected = side + (d.tracePolarity() - d.tracePolarity()) * .09 * (w.controls.mutation / 100);
      assert.deepEqual(others(d), others(channel(7, tick)));
      if (donor) pairs.add(side + '/' + (channel(7, tick).trace() < .5));
      const child = {};
      w.dispersal.inherit(child, a, donor, channel(7, tick));
      assert.equal(child.surfaceGenes.tracePolarity, Math.max(0, Math.min(1, expected)));
    }
  }
  assert.equal(pairs.size, 4);
});

test('direct children own the parental allele, with exact continuation through an ordinary restart', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const children = w.population.filter(b => b.generation === 1 && b.pollenParentId == null);
  assert.ok(children.length);
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.notEqual(child.surfaceGenes, parent.surfaceGenes);
    assert.equal(child.surfaceGenes.tracePolarity, parent.surfaceGenes.tracePolarity);
  }
  const copy = await restore(w);
  t.after(() => copy.dispose());
  for (let i = 0; i < 8; i++) { w.step(); copy.step(); }
  assert.equal(await digest(copy), await digest(w));
});

test('a single recipe survives growth and validates the range and material address, including dormant buds', async t => {
  const w = await basin(t), b = w.living.get(1), value = b.surfaceGenes.tracePolarity;
  w.step();
  const bud = grow(b, 457), pending = b.maturation.pending[0].point;
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.equal(read(POLARITY_RULES).surfaceGenes.tracePolarity, value);
  for (const p of [b, b.dispersalGenes, b.massPoints[0], b.blueprintPoints[0], bud, pending]) {
    assert.ok(!Object.hasOwn(p, 'tracePolarity'));
    p.tracePolarity = 0;
    assert.throws(() => read(), /Invalid/);
    assert.throws(() => read(POLARITY_RULES), /Invalid/);
    delete p.tracePolarity;
  }
  for (const bad of [-Number.MIN_VALUE, 1.001, null, '0', Infinity, NaN]) {
    b.surfaceGenes.tracePolarity = bad;
    assert.throws(() => read(), /Invalid/);
    assert.throws(() => read(POLARITY_RULES), /Invalid/);
  }
  for (const x of [0, 1]) {
    b.surfaceGenes.tracePolarity = x;
    assert.equal(read(POLARITY_RULES).surfaceGenes.tracePolarity, x);
  }
  delete b.surfaceGenes.chemoreception;
  assert.throws(() => read(), /Invalid/);
});

async function release(t) {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.surfaceGenes.tracePolarity = Number(id === 7);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 7);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  return w;
}

test('a real pollen donor transmits its allele across cold pollen, seed storage and germination', async t => {
  const w = await release(t), pollen = await restore(w);
  t.after(() => pollen.dispose());
  w.step();
  pollen.step();
  assert.equal(await digest(w), await digest(pollen));
  const saved = await restore(pollen);
  t.after(() => saved.dispose());
  for (const v of [w, saved]) {
    const [seed] = v.dispersal.motes;
    assert.equal(seed.kind, 'seed');
    assert.equal(seed.embryo.surfaceGenes.tracePolarity, 1);
    Object.assign(seed, { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    v.state.lightField.fill(1);
    v.state.nutrientField.fill(1);
    v.step();
    const child = v.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
    assert.equal(child.surfaceGenes.tracePolarity, 1);
    assert.equal(v.living.get(3).surfaceGenes.tracePolarity, 0);
  }
  assert.equal(await digest(w), await digest(saved));
});

test('resume and review reject a stale donor, malformed pollen and misplaced or incomplete seed genes', async t => {
  const w = await release(t), [m] = w.dispersal.motes;
  const donor = m.donor, g = donor.genome.surfaceGenes;
  const unpack = rules => decodeGamete(encodeGamete(donor), rules);
  assert.equal(unpack().genome.surfaceGenes.tracePolarity, 1);
  assert.throws(() => unpack(TRACE_RULES), /Invalid/);
  for (const wrong of [donor.record.blueprintPoints[0], donor.genes, donor.genome, donor.genome.blueprintPoints[0]]) {
    wrong.tracePolarity = 0;
    assert.throws(() => unpack(), /Invalid/);
    delete wrong.tracePolarity;
  }
  const reject = async () => {
    for (const capture of [undefined, v => v.tick]) await assert.rejects(restore(w, capture), /Invalid/);
  };
  g.tracePolarity = .5;
  await reject();
  delete g.tracePolarity;
  await reject();
  g.tracePolarity = 1;
  w.step();
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  seed.tracePolarity = 0;
  await reject();
  delete seed.tracePolarity;
  delete seed.embryo.surfaceGenes.tracePolarity;
  await reject();
});
