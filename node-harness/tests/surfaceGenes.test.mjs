import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { grow } from '../fixtures/developmentFamily.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { donorForCross } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { dormantDonors } from '../../sim-server/public/observatory/donor-state.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { inheritSurface, validSurface } from '../../sim-server/public/full-sim/js/classes/surfaceGenes.mjs';

const world = (rules = 104) => createBasin({ seed: 11, rules, scale: 1, habitat: 'archipelago', gpu: false });
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
const bare = p => p.shell === undefined && p.shellHit === undefined;
const a = { coat: 0.14, bias: 0.26, hardness: 0.32 }, b = { coat: 0.84, bias: 0.76, hardness: 0.92 };

async function digest(w) {
  const h = createHash('sha256');
  for await (const part of checkpointFrames(w)) h.update(part);
  return h.digest('hex');
}

test('surface alleles segregate independently, without consuming diet, anatomy or controller draws', () => {
  assert.deepEqual(inheritSurface(a, a, 0, () => assert.fail('unexpected mutation draw')), a);
  for (let mask = 0; mask < 8; mask++) {
    let i = 0;
    const child = inheritSurface(a, b, 0, () => mask & (1 << i++) ? 0.25 : 0.75);
    Object.keys(a).forEach((key, j) => assert.equal(child[key], (mask & (1 << j) ? b : a)[key]));
  }
  const rng = organismDraws(369);
  for (const at of [rng.reproduce, rng.fertilize]) {
    const x = at(7, 15);
    const other = d => [d(), d.seedDiet(), d.seedTravel(), d.growthShape(), d.creditTime(), d.motorReadouts()];
    const first = inheritSurface(a, a, 1, x.surface);
    assert.ok(validSurface(first));
    assert.notDeepEqual(first, a);
    assert.notDeepEqual(inheritSurface(a, a, 1, x.surface), first);
    assert.deepEqual(other(x), other(at(7, 15)));
    assert.deepEqual(inheritSurface(a, a, 1, at(7, 15).surface), first);
  }
});

test('R104 changes no founding draws and direct children start bare, even from covered parents', async t => {
  const old = await world(103);
  t.after(() => old.dispose());
  const w = await world();
  t.after(() => w.dispose());
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const parent of w.population) {
    const prior = old.living.get(parent.id);
    assert.equal(prior.surfaceGenes, undefined);
    assert.ok(validSurface(parent.surfaceGenes) && parent.massPoints.every(bare));
    assert.deepEqual(parent.dispersalGenes, prior.dispersalGenes);
    assert.deepEqual(parent.blueprintPoints, prior.blueprintPoints);
    assert.deepEqual(parent.brain.brainNode.neuronData.innatePolicy, prior.brain.brainNode.neuronData.innatePolicy);
    parent.ticksSinceBirth = parent.effectiveReproductionCooldown + 1;
    parent.creatureEnergy = parent.currentMaxEnergy;
    parent.canReproduce = true;
  }
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.step();
  const children = w.population.filter(p => p.generation === 1);
  assert.ok(children.length);
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.ok(parent.massPoints.some(p => p.shell > 0));
    assert.equal(child.pollenParentId, undefined);
    assert.deepEqual(child.surfaceGenes, parent.surfaceGenes);
    assert.notEqual(child.surfaceGenes, parent.surfaceGenes);
    assert.ok(child.massPoints.every(bare));
  }
  const resumed = await restore(w);
  t.after(() => resumed.dispose());
  w.step();
  resumed.step();
  assert.ok(children[0].massPoints.some(p => p.shell > 0));
  assert.equal(await digest(resumed), await digest(w));
});

test('a developing branch starts bare and its pending cells cannot store material or hits', async t => {
  const w = await world();
  t.after(() => w.dispose());
  w.step();
  const parent = w.living.get(1);
  assert.ok(parent.massPoints.every(p => p.shell > 0));
  const bud = grow(parent, 457);
  assert.ok(bare(bud));
  const resume = () => decodeBody(encodeBody(parent), w.state, 104);
  const copy = resume();
  assert.deepEqual(encodeBody(copy), encodeBody(parent));
  assert.deepEqual(copy.surfaceGenes, parent.surfaceGenes);
  const point = parent.maturation.pending[0].point;
  assert.ok(bare(point));
  point.shell = 0.25;
  assert.throws(resume, /Invalid/);
  point.shell = undefined;
  point.shellHit = w.tick;
  assert.throws(resume, /Invalid/);
});

// A controlled contact. Set maturity and mating compatibility, then move
// the real grain to a recipient. The normal release and cross run unmodified.
async function release(t) {
  const w = await world();
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  for (const [id, genes] of [[7, b], [3, a]]) {
    const p = w.living.get(id);
    p.creatureEnergy = p.currentMaxEnergy;
    p.ticksSinceBirth = Math.floor(0.65 * p.effectiveReproductionCooldown);
    p.dispersalGenes.affinity = 0.3;
    p.dispersalGenes.allocation = Number(id === 7);
    p.surfaceGenes = { ...genes };
  }
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind, 'pollen');
  Object.assign(grain, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  return w;
}

test('the recipe crosses through cold pollen and embryo frames, with exact wear and germination replay', async t => {
  const w = await release(t);
  // A broken plate still carries the repair delay.
  const p = w.living.get(7).massPoints[0];
  p.shell = 0;
  p.shellHit = w.tick;
  const v = await restore(w);
  t.after(() => v.dispose());
  assert.equal(await digest(v), await digest(w));
  for (const copy of [w, v]) {
    const { donor } = copy.dispersal.motes[0];
    const parent = copy.living.get(7);
    assert.equal(sampleOrganSenses(parent, parent.massPoints[0], copy.fluid, copy.state.lightField)[6], 1);
    assert.ok(dormantDonors.has(donor));
    const { record, genome } = donorForCross(donor);
    assert.equal(record.id, 7);
    assert.deepEqual(genome.surfaceGenes, b);
    assert.notEqual(genome.surfaceGenes, copy.living.get(7).surfaceGenes);
    assert.ok(genome.blueprintPoints.every(bare));
    copy.step();
    assert.equal(copy.living.get(7).massPoints[0].shell, 0);
  }
  assert.equal(await digest(v), await digest(w));
  const u = await restore(v);
  t.after(() => u.dispose());
  assert.equal(await digest(u), await digest(w));
  const recipe = { coat: b.coat, bias: a.bias, hardness: b.hardness };
  for (const copy of [w, u]) {
    const m = copy.dispersal.motes[0];
    const embryo = decodeBody(seedFrame(m, encodeBody), {}, 104);
    assert.deepEqual(embryo.surfaceGenes, recipe);
    assert.ok(embryo.massPoints.every(bare) && dormantSeeds.has(m));
    assert.equal(m.coat, copy.living.get(3).dispersalGenes.coat);
    // Offer open substrate, without skipping the actual admission step.
    Object.assign(m, { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    copy.state.lightField.fill(1);
    copy.state.nutrientField.fill(1);
    copy.step();
    const child = copy.population.at(-1);
    assert.equal(copy.dispersal.stats.germinated, 1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
    assert.ok(child.massPoints.every(bare));
    assert.deepEqual(child.surfaceGenes, recipe);
    for (let i = 0; i < 28; i++) copy.step();
    assert.ok(child.massPoints.some(p => p.shell > 0));
    assert.ok(copy.living.get(7).massPoints[0].shell > 0);
  }
  assert.equal(await digest(u), await digest(w));
});

test('reject invalid recipes, future hits, covered embryos and conflicting pollen, including review imports', async t => {
  const w = await release(t);
  const live = w.living.get(7), grain = w.dispersal.motes[0];
  const donor = grain.donor.genome;
  const invalid = async (object, key, value) => {
    const prior = object[key];
    object[key] = value;
    try {
      for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
    } finally {
      object[key] = prior;
    }
  };
  await invalid(live, 'surfaceGenes', undefined);
  await invalid(live.surfaceGenes, 'coat', 1.01);
  await invalid(live.massPoints[0], 'shell', -0.02);
  await invalid(live.massPoints[0], 'shellHit', w.tick + 1);
  await invalid(donor.surfaceGenes, 'bias', 0.5);
  await invalid(donor.surfaceGenes, 'hardness', null);
  w.step();
  const embryo = w.dispersal.motes[0].embryo;
  await invalid(embryo.massPoints[0], 'shell', 0.5);
  await invalid(embryo.massPoints[0], 'shellHit', 1);
  await invalid(embryo.surfaceGenes, 'bias', '0.4');
  assert.equal(await restore(w, v => v.tick), 2);
  const old = await world(103);
  t.after(() => old.dispose());
  const prior = old.population[0];
  assert.throws(() => decodeBody(encodeBody(prior), {}, 104));
  prior.massPoints[0].shell = 0;
  assert.throws(() => decodeBody(encodeBody(prior), {}, 103));
  delete prior.massPoints[0].shell;
  prior.surfaceGenes = a;
  assert.throws(() => decodeBody(encodeBody(prior), {}, 103));
});
