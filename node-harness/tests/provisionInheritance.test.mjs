import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { packMeal } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorForCross } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { dormantDonors } from '../../sim-server/public/observatory/donor-state.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const empty = { held: 0, particles: 0, seeds: 0, prey: 0, spent: 0, births: 0, fromParent: 0 };
const capacity = .28 * 62;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' differs from ' + b);
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function digest(w) {
  const h = createHash('sha256');
  for await (const frame of checkpointFrames(w)) h.update(frame);
  return h.digest('hex');
}

async function basin(t, rules = 107) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('packing draws leave existing founder, membrane and reproductive draws alone', async t => {
  const old = await basin(t, 106), w = await basin(t);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const p of w.population) {
    const prior = old.living.get(p.id);
    const { packing, ...genes } = p.surfaceGenes;
    assert.ok(packing >= 0 && packing <= 1);
    assert.deepEqual(genes, prior.surfaceGenes);
    assert.deepEqual(p.dispersalGenes, prior.dispersalGenes);
    assert.equal(prior.provisions, undefined);
    assert.deepEqual(p.provisions, empty);
  }
  const sources = organismDraws(w.seed);
  const other = d => [d(), d.membrane(), d.surface(), d.seedDiet(), d.seedTravel(), d.coreInputs()];
  const [mother, father] = w.population;
  mother.surfaceGenes.packing = .2;
  father.surfaceGenes.packing = .8;
  const rate = w.controls.mutation / 100;
  assert.ok(rate > 0);
  const parents = new Set();
  for (const next of [sources.reproduce, sources.fertilize]) {
    const donor = next === sources.fertilize ? father : null;
    for (let tick = 1; tick <= 12; tick++) {
      const draw = next(7, tick), d = draw.packing;
      const source = donor && d() < .5 ? donor : mother;
      if (donor) parents.add(source.id);
      const expected = source.surfaceGenes.packing + (d() - d()) * .09 * rate;
      assert.deepEqual(other(draw), other(next(7, tick)));
      const child = {};
      w.dispersal.inherit(child, mother, donor, next(7, tick));
      assert.equal(child.surfaceGenes.packing, expected);
      assert.deepEqual(child.provisions, empty);
    }
  }
  assert.equal(parents.size, 2);
});

// Start at settlement of a 100-unit meal, after the source has paid.
function provision(b) {
  const before = b.currentMaxEnergy - 100;
  b.creatureEnergy = before + 100;
  b.energyGainedFromEating = 100;
  packMeal(b, 'particles', 100);
  assert.equal(b.provisions.held, capacity);
  near(b.creatureEnergy - before + b.provisions.held, 100);
  near(b.autonomousInvestment, capacity);
}

// At .25 there is only enough material for one sibling. At .5 it covers
// both. In rich water the parent's store is not needed at all.
for (const nutrient of [.25, .5, 1]) test('each direct birth pays its own shortfall at N=' + nutrient, async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(nutrient);
  for (const p of w.population) {
    p.surfaceGenes.packing = 1;
    provision(p);
    p.ticksSinceBirth = p.effectiveReproductionCooldown + 1;
    p.canReproduce = true;
    p.numOffspring = 2;
  }
  w.step();
  const children = w.population.filter(b => b.generation === 1);
  assert.ok(children.length);
  const charge = Math.max(0, 1 - nutrient / .58) * capacity;
  const births = new Map();
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.equal(child.pollenParentId, undefined);
    assert.equal(child.surfaceGenes.packing, 1);
    assert.notEqual(child.provisions, parent.provisions);
    near(child.provisions.fromParent, charge);
    assert.deepEqual({ ...child.provisions, fromParent: 0 }, empty);
    births.set(parent.id, (births.get(parent.id) ?? 0) + 1);
  }
  assert.equal(Math.max(...births.values()), nutrient === .25 ? 1 : 2);
  for (const parent of w.population.filter(b => !b.generation)) {
    const p = parent.provisions, n = births.get(parent.id) ?? 0;
    assert.equal(p.births, charge ? n : 0);
    near(p.spent, n * charge);
    near(p.held, capacity - n * charge);
    near(p.held + p.spent, p.particles + p.seeds + p.prey);
  }
  if (nutrient !== .5) return;
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  for (const world of [w, copy]) world.step();
  assert.equal(await digest(copy), await digest(w));
});

// Seed 11 supplies a real grain from #7. Arrange contact with #3, then
// let the normal fertilization, cold storage and admission paths run.
async function release(t) {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const p = w.living.get(id);
    p.surfaceGenes.packing = Number(id === 7);
    if (id === 7) provision(p);
    else p.creatureEnergy = p.currentMaxEnergy;
    p.ticksSinceBirth = Math.floor(.65 * p.effectiveReproductionCooldown);
    p.dispersalGenes.affinity = .3;
    p.dispersalGenes.allocation = Number(id === 7);
  }
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind, 'pollen');
  Object.assign(grain, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  return w;
}

test('pollen transmits the packing recipe alone, with exact cold restart through germination', async t => {
  const w = await release(t), pollen = await restore(w);
  t.after(() => pollen.dispose());
  assert.equal(await digest(pollen), await digest(w));
  for (const copy of [w, pollen]) {
    const { donor } = copy.dispersal.motes[0];
    assert.ok(dormantDonors.has(donor));
    const { record, genome } = donorForCross(donor);
    assert.equal(record.id, 7);
    assert.equal(genome.surfaceGenes.packing, 1);
    assert.equal(genome.provisions, undefined);
    assert.equal(copy.living.get(7).provisions.held, capacity);
    copy.step();
  }
  assert.equal(await digest(pollen), await digest(w));
  const seed = await restore(pollen);
  t.after(() => seed.dispose());
  assert.equal(await digest(seed), await digest(w));
  const expected = Number(organismDraws(w.seed).fertilize(7, 1).packing() < .5);
  assert.equal(expected, 1, 'this fixture transmits the pollen allele');
  for (const copy of [w, seed]) {
    const m = copy.dispersal.motes[0];
    assert.equal(m.kind, 'seed');
    const embryo = decodeBody(seedFrame(m, encodeBody), {}, 107);
    assert.ok(dormantSeeds.has(m));
    assert.equal(embryo.surfaceGenes.packing, expected);
    assert.deepEqual(embryo.provisions, empty);
    Object.assign(m, { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    copy.state.lightField.fill(1);
    copy.state.nutrientField.fill(1);
    copy.step();
    assert.equal(copy.dispersal.stats.germinated, 1);
    const child = copy.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
    assert.equal(child.surfaceGenes.packing, expected);
    assert.deepEqual(child.provisions, empty);
    for (let i = 0; i < 4; i++) copy.step();
  }
  assert.equal(await digest(seed), await digest(w));
});

test('archives reject invented stores, mismatched or funded donors, and funded embryos', async t => {
  const old = await basin(t, 106), prior = old.population[0];
  const legacy = () => decodeBody(encodeBody(prior), old.state, 106);
  assert.equal(legacy().provisions, undefined);
  prior.surfaceGenes.packing = 0;
  assert.throws(legacy, /Invalid/);
  delete prior.surfaceGenes.packing;
  prior.provisions = { ...empty };
  assert.throws(legacy, /Invalid/);

  const w = await release(t);
  async function invalid(obj, key, value) {
    const original = obj[key];
    obj[key] = value;
    try {
      for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
    } finally {
      if (original === undefined) delete obj[key];
      else obj[key] = original;
    }
  }
  const adult = w.living.get(7), p = adult.provisions, donor = w.dispersal.motes[0].donor.genome;
  await invalid(adult.surfaceGenes, 'packing', undefined);
  await invalid(adult.surfaceGenes, 'packing', 1.01);
  await invalid(adult, 'provisions', undefined);
  await invalid(p, 'held', capacity - 1);
  await invalid(p, 'births', 1);
  await invalid(adult, 'provisions', { ...p, held: capacity + 1, particles: capacity + 1 });
  await invalid(adult, 'provisions', { ...p, particles: 0, prey: capacity });
  await invalid(p, 'fromParent', capacity + 1);
  await invalid(adult, 'autonomousInvestment', 0);
  await invalid(donor, 'provisions', { ...empty });
  await invalid(donor.surfaceGenes, 'packing', .5);
  w.step();
  const embryo = w.dispersal.motes[0].embryo;
  await invalid(embryo.surfaceGenes, 'packing', '0.5');
  await invalid(embryo.provisions, 'fromParent', .1);
  assert.equal(await restore(w, v => v.tick), 2);
  // Even a balanced ledger with plausible matching receipts cannot belong
  // to a seed that has never had a living mouth.
  embryo.energyGainedFromEating = 1;
  embryo.autonomousInvestment = .1;
  await invalid(embryo, 'provisions', { ...empty, held: .1, particles: .1 });
});
