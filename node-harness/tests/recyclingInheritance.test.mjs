import assert from 'node:assert/strict';
import test from 'node:test';
import { grow } from '../fixtures/developmentFamily.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { RECYCLING_RULES, reclaimCapacity } from '../../sim-server/public/full-sim/js/classes/recycling.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorForCross } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const empty = p => p.reclaim === undefined;
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });

async function basin(t, rules = RECYCLING_RULES) {
  const w = await createBasin({ rules, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('recycling has independent uniform founder draws and keyed copying, assortment and mutation', async t => {
  const old = await basin(t, 118), w = await basin(t);
  const founder = mulberry32(w.seed ^ 0x52454359);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const { recycling, ...previous } = b.surfaceGenes;
    assert.equal(recycling, founder());
    assert.deepEqual(previous, old.living.get(b.id).surfaceGenes);
    assert.deepEqual(b.dispersalGenes, old.living.get(b.id).dispersalGenes);
    assert.ok(b.massPoints.every(empty));
  }
  const [a, b] = w.population, draws = organismDraws(w.seed);
  a.surfaceGenes.recycling = 0.25;
  b.surfaceGenes.recycling = 0.75;
  const otherDraws = d => [d(), d.growthStroke(), d.directionality(), d.sensitivity(), d.surface()];
  const pairs = new Set();
  for (const [channel, donor] of [[draws.reproduce, null], [draws.fertilize, b]]) {
    for (let tick = 1; tick <= 24; tick++) {
      const draw = channel(a.id, tick);
      const origin = donor && draw.recycling() < 0.5 ? donor : a;
      const mutation = (draw.recycling() - draw.recycling()) * 0.09 * (w.controls.mutation / 100);
      assert.deepEqual(otherDraws(draw), otherDraws(channel(a.id, tick)));
      if (donor) pairs.add([origin.id, channel(a.id, tick).directionality() < 0.5].join('/'));
      const child = {};
      w.dispersal.inherit(child, a, donor, channel(a.id, tick));
      assert.equal(child.surfaceGenes.recycling, origin.surfaceGenes.recycling + mutation);
    }
  }
  assert.equal(pairs.size, 4);
});

test('direct offspring inherit the recipe alone and restart at the first metabolic step', async t => {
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
    assert.equal(child.surfaceGenes.recycling, parent.surfaceGenes.recycling);
    assert.notEqual(child.surfaceGenes, parent.surfaceGenes);
    assert.ok(parent.massPoints.some(p => p.reclaim > 0));
    assert.ok(child.massPoints.every(empty));
  }
  const saved = await restore(w);
  t.after(() => saved.dispose());
  assert.equal(await digest(saved), await digest(w));
  for (let i = 0; i < 5; i++) { w.step(); saved.step(); }
  assert.ok(children.some(b => b.massPoints.some(p => p.reclaim > 0)));
  assert.equal(await digest(saved), await digest(w));
});

// Arrange one pollination. The real tick-one draw selects #7, despite
// the receiving parent #3 having no capacity to collect material.
async function release(t) {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.surfaceGenes.recycling = Number(id === 7);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(0.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = 0.3;
    b.dispersalGenes.allocation = Number(id === 7);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  assert.ok(w.living.get(3).massPoints.every(p => p.reclaim === 0));
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  return w;
}

test('cold pollen and seed preserve assortment without sharing material, even across a legacy load', async t => {
  const w = await release(t), pollen = await restore(w);
  t.after(() => pollen.dispose());
  const { genome } = donorForCross(pollen.dispersal.motes[0].donor);
  assert.equal(genome.surfaceGenes.recycling, 1);
  assert.ok(genome.blueprintPoints.every(empty));
  w.step();
  pollen.step();
  assert.equal(await digest(w), await digest(pollen));
  const saved = await restore(pollen);
  t.after(() => saved.dispose());
  await basin(t, 118);
  const embryo = w.dispersal.motes[0].embryo;
  assert.equal(embryo.surfaceGenes.recycling, 1);
  assert.ok(embryo.massPoints.every(empty));
  for (const v of [w, saved]) {
    const [m] = v.dispersal.motes;
    assert.equal(m.kind, 'seed');
    Object.assign(m, { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    v.state.lightField.fill(1);
    v.state.nutrientField.fill(1);
    v.step();
    const child = v.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
    assert.equal(child.surfaceGenes.recycling, 1);
    assert.ok(child.massPoints.every(empty));
    v.step();
    assert.ok(child.massPoints.every(p => p.reclaim > 0));
  }
  assert.equal(await digest(w), await digest(saved));
});

test('old worlds, new tissue, pending points and blueprints cannot carry stock, even zero', async t => {
  const old = await basin(t, 118);
  old.step();
  const legacy = old.population[0];
  assert.deepEqual(encodeBody(decodeBody(encodeBody(legacy), old.state, 118)), encodeBody(legacy));
  assert.throws(() => decodeBody(encodeBody(legacy), old.state, 119), /Invalid/);
  assert.ok(!Object.hasOwn(legacy.massPoints[0], 'reclaim'));
  legacy.massPoints[0].reclaim = 0;
  await assert.rejects(restore(old), /Invalid/);
  delete legacy.massPoints[0].reclaim;
  legacy.surfaceGenes.recycling = 0;
  await assert.rejects(restore(old), /Invalid/);

  const w = await basin(t), b = w.living.get(1);
  w.step();
  const bud = grow(b, 457);
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.ok(b.massPoints[0].reclaim > 0);
  assert.deepEqual(encodeBody(read(119)), encodeBody(b));
  const pending = b.maturation.pending[0], later = pending.point;
  pending.point = bud;
  assert.throws(() => read(119), /Invalid/);
  pending.point = later;
  b.massPoints.push(bud);
  assert.throws(() => read(119), /Invalid/);
  b.massPoints.pop();
  for (const p of [bud, b.maturation.pending[0].point, b.blueprintPoints[0]]) {
    assert.ok(empty(p));
    p.reclaim = 0;
    for (const rules of [119, undefined]) assert.throws(() => read(rules), /Invalid/);
    delete p.reclaim;
  }
  w.step();
  assert.ok(bud.reclaim > 0);
});

test('a charged point has a finite stock bounded by its own recipe, including zero capacity', async t => {
  const w = await basin(t), b = w.population[0], p = b.massPoints[0];
  w.step();
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  const trait = b.surfaceGenes.recycling, cap = reclaimCapacity(b.surfaceGenes.recycling);
  for (const bad of [undefined, null, '0', NaN, Infinity, -0.01, 1.01]) {
    b.surfaceGenes.recycling = bad;
    assert.throws(() => read(119), /Invalid/);
  }
  b.surfaceGenes.recycling = trait;
  for (const value of [0, Number.MIN_VALUE, cap]) {
    p.reclaim = value;
    assert.equal(read(119).massPoints[0].reclaim, value);
  }
  for (const bad of [undefined, null, '0', NaN, Infinity, -Number.MIN_VALUE, cap + Number.EPSILON]) {
    p.reclaim = bad;
    for (const rules of [119, undefined]) assert.throws(() => read(rules), /Invalid/);
  }
  b.surfaceGenes.recycling = 0;
  for (const cell of b.massPoints) cell.reclaim = 0;
  assert.equal(read(119).massPoints[0].reclaim, 0);
  p.reclaim = Number.MIN_VALUE;
  assert.throws(() => read(119), /Invalid/);
});

test('resume and review reject mismatched donors and any material smuggled into pollen or seed', async t => {
  const w = await release(t);
  async function invalid(obj, key = 'reclaim', value = 0) {
    const original = obj[key];
    obj[key] = value;
    for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
    if (original === undefined) delete obj[key];
    else obj[key] = original;
  }
  const [m] = w.dispersal.motes;
  const { genome, genes, record } = m.donor;
  await invalid(genome.surfaceGenes, 'recycling', 0.5);
  for (const obj of [m, genome, genome.surfaceGenes, genes, genome.blueprintPoints[0], record.blueprintPoints[0]])
    await invalid(obj);
  w.step();
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  await invalid(seed);
  await invalid(seed.embryo.massPoints[0]);
  await invalid(seed.embryo.surfaceGenes);
});
