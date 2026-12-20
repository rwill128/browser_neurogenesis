import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorForCross } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { dormantDonors } from '../../sim-server/public/observatory/donor-state.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const mother = { optimum: .2, breadth: .1, plasticity: .75, affinity: 0 };
const father = { optimum: .8, breadth: .9, plasticity: .55, affinity: 1 };
const keys = Object.keys(mother);
const membrane = b => Object.fromEntries(keys.map(key => [key, b.surfaceGenes[key]]));
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function digest(w) {
  const h = createHash('sha256');
  for await (const part of checkpointFrames(w)) h.update(part);
  return h.digest('hex');
}
async function basin(t, rules = 106) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('membrane assortment and mutation have their own repeatable direct and pollen draws', async t => {
  const w = await basin(t), parent = w.population[0];
  const sources = organismDraws(w.seed);
  const other = d => [d(), d.surface(), d.seedDiet(), d.seedTravel(), d.coreInputs(), d.growthShape()];
  for (const next of [sources.reproduce, sources.fertilize]) {
    const draw = next(7, 1), sample = Array.from({ length: 12 }, () => draw.membrane());
    assert.deepEqual(other(draw), other(next(7, 1)));
    const repeated = next(7, 1);
    assert.deepEqual(Array.from({ length: 12 }, () => repeated.membrane()), sample);
    // One triangular perturbation per allele, after optional assortment.
    const donor = next === sources.fertilize ? w.population[1] : null;
    const child = {}, expected = {};
    const rate = w.controls.mutation / 100;
    for (const key of keys) {
      const from = donor && sample.shift() < .5 ? donor : parent;
      const delta = .09 * rate * (sample.shift() - sample.shift());
      expected[key] = Math.max(0, Math.min(1, from.surfaceGenes[key] + delta));
    }
    w.dispersal.inherit(child, parent, donor, next(7, 1));
    assert.deepEqual(membrane(child), expected);
    assert.equal(child.tunedDepth, expected.optimum);
  }
});

test('founder draws preserve R105 shell and diet, direct offspring start at their own optimum', async t => {
  const old = await basin(t, 105), w = await basin(t);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  assert.equal(w.fluid.depthField, w.state.depthField);
  for (const p of w.population) {
    const prior = old.living.get(p.id);
    assert.equal(prior.tunedDepth, undefined);
    assert.equal(p.tunedDepth, p.surfaceGenes.optimum);
    for (const k of keys) {
      assert.equal(prior.surfaceGenes[k], undefined);
      assert.ok(p.surfaceGenes[k] >= 0 && p.surfaceGenes[k] <= 1);
    }
    const { coat, bias, hardness } = p.surfaceGenes;
    assert.deepEqual({ coat, bias, hardness }, prior.surfaceGenes);
    assert.deepEqual(p.dispersalGenes, prior.dispersalGenes);
    // Start a real clone event with the adult already acclimated.
    Object.assign(p.surfaceGenes, mother);
    p.tunedDepth = .44;
    p.ticksSinceBirth = p.effectiveReproductionCooldown + 1;
    p.creatureEnergy = p.currentMaxEnergy;
    p.canReproduce = true;
  }
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.step();
  const children = w.population.filter(b => b.generation === 1);
  assert.ok(children.length);
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.equal(child.pollenParentId, undefined);
    assert.deepEqual(child.surfaceGenes, parent.surfaceGenes);
    assert.notEqual(child.surfaceGenes, parent.surfaceGenes);
    assert.equal(child.tunedDepth, mother.optimum);
    assert.notEqual(child.tunedDepth, parent.tunedDepth);
  }
  const prior = old.population[0];
  const decode = () => decodeBody(encodeBody(prior), old.state, 105);
  assert.equal(decode().tunedDepth, undefined);
  prior.tunedDepth = .4;
  assert.throws(decode, /Invalid/);
  delete prior.tunedDepth;
  Object.assign(prior.surfaceGenes, mother);
  assert.throws(decode, /Invalid/);
});

// Control the compatibility and location, then let the real grain, seed,
// placement and birth stages run. The two adults have distinct tuned depths.
async function release(t) {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const [id, genes, tuned] of [[7, father, .6], [3, mother, .4]]) {
    const p = w.living.get(id);
    Object.assign(p.surfaceGenes, genes);
    p.tunedDepth = tuned;
    p.creatureEnergy = p.currentMaxEnergy;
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

test('cold pollen and seed preserve the cross, adult acclimation stays out of the embryo', async t => {
  const w = await release(t);
  const grainCopy = await restore(w);
  t.after(() => grainCopy.dispose());
  assert.equal(await digest(grainCopy), await digest(w));
  for (const copy of [w, grainCopy]) {
    assert.equal(copy.fluid.depthField, copy.state.depthField);
    const { donor } = copy.dispersal.motes[0];
    assert.ok(dormantDonors.has(donor));
    const { record, genome } = donorForCross(donor);
    assert.equal(record.id, 7);
    assert.deepEqual(membrane(genome), father);
    assert.equal(genome.tunedDepth, undefined);
    assert.notEqual(copy.living.get(7).tunedDepth, father.optimum);
    copy.step();
  }
  assert.equal(await digest(grainCopy), await digest(w));
  const seedCopy = await restore(grainCopy);
  t.after(() => seedCopy.dispose());
  assert.equal(await digest(seedCopy), await digest(w));
  const draw = organismDraws(w.seed).fertilize(7, 1).membrane;
  const expected = Object.fromEntries(keys.map(k => [k, draw() < .5 ? father[k] : mother[k]]));
  assert.notDeepEqual(expected, mother);
  assert.notDeepEqual(expected, father);
  for (const copy of [w, seedCopy]) {
    assert.equal(copy.fluid.depthField, copy.state.depthField);
    const m = copy.dispersal.motes[0];
    assert.equal(m.kind, 'seed');
    const embryo = decodeBody(seedFrame(m, encodeBody), {}, 106);
    assert.ok(dormantSeeds.has(m));
    assert.deepEqual(membrane(embryo), expected);
    assert.equal(embryo.tunedDepth, expected.optimum);
    assert.equal(m.coat, copy.living.get(3).dispersalGenes.coat);
    Object.assign(m, { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    copy.state.lightField.fill(1);
    copy.state.nutrientField.fill(1);
    copy.step();
    assert.equal(copy.dispersal.stats.germinated, 1);
    const child = copy.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
    assert.deepEqual(membrane(child), expected);
    assert.equal(child.tunedDepth, expected.optimum);
    for (let i = 0; i < 8; i++) copy.step();
    assert.notEqual(child.tunedDepth, expected.optimum);
  }
  assert.equal(await digest(seedCopy), await digest(w));
});

test('resume and review reject malformed alleles, discordant pollen and a pre-acclimated seed', async t => {
  const w = await release(t);
  async function invalid(object, key, bad) {
    const prior = object[key];
    object[key] = bad;
    try {
      for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
    } finally {
      if (prior === undefined) delete object[key];
      else object[key] = prior;
    }
  }
  const adult = w.living.get(3), donor = w.dispersal.motes[0].donor.genome;
  for (const k of keys) await invalid(adult.surfaceGenes, k, undefined);
  await invalid(adult, 'tunedDepth', undefined);
  await invalid(adult, 'tunedDepth', .05); // Below the achievable range, still in [0, 1].
  await invalid(adult, 'tunedDepth', .65); // Above the achievable range.
  await invalid(donor, 'tunedDepth', father.optimum);
  await invalid(donor.surfaceGenes, 'breadth', .3);
  await invalid(donor.surfaceGenes, 'affinity', 1.1);
  w.step();
  const embryo = w.dispersal.motes[0].embryo;
  await invalid(embryo.surfaceGenes, 'plasticity', '0.5');
  await invalid(embryo, 'tunedDepth', embryo.surfaceGenes.optimum + .01);
  assert.equal(await restore(w, v => v.tick), 2);
});
