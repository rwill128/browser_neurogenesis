import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { FILTER_RULES, MIN_MUCUS } from '../../sim-server/public/full-sim/js/classes/filterGenes.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { ATE, TOUCH, atTick, validMeals } from '../../sim-server/public/observatory/firstMeals.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = FILTER_RULES) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}
async function restore(t, w) {
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  return copy;
}
const strand = () => ({
  a: 1, b: 3, rest: 9, bow: -.45, integrity: .8, load: 3,
  caught: 2, meals: 1.15, tears: 0, cost: .1, spilled: 0, tornAt: -1,
});

test('secretion varies without rerolling earlier founder traits or changing archived basins', async t => {
  const old = await basin(t, 151), w = await basin(t), draw = mulberry32(w.seed ^ 0x4d554355);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const { mucus, ...other } = b.surfaceGenes;
    assert.equal(mucus, draw());
    assert.deepEqual(other, old.living.get(b.id).surfaceGenes);
    assert.equal(b.exportBlueprint().surfaceGenes.mucus, mucus);
  }
  const b = w.living.get(5), read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.throws(() => read(151), /Invalid/);
  for (const misplaced of [b, b.massPoints[0], b.blueprintPoints[0], b.dispersalGenes]) {
    misplaced.mucus = 0;
    assert.throws(() => read(), /Invalid/);
    delete misplaced.mucus;
  }
  for (const value of [-.1, 1.01, NaN, Infinity, '1', null]) {
    b.surfaceGenes.mucus = value;
    assert.throws(() => read(), /Invalid/);
  }
  delete b.surfaceGenes.mucus;
  assert.throws(() => read(FILTER_RULES), /Invalid/);
  old.step();
  const copy = await restore(t, old);
  old.step(); copy.step();
  assert.ok(copy.population.every(p => p.surfaceGenes.mucus === undefined && !p.filterWeb));
  assert.equal(await digest(copy), await digest(old));
  const fang = old.living.get(4);
  fang.massPoints[2].fouling = .1;
  for (const rules of [151, undefined]) assert.throws(() => decodeBody(encodeBody(fang), old.state, rules), /Invalid/);
});

test('direct mutation and pollen assortment have independent draws for mucus and mouth fringe', async t => {
  const w = await basin(t), [a, b] = w.population, d = organismDraws(w.seed), pairs = new Set();
  a.surfaceGenes.mucus = 0;
  b.surfaceGenes.mucus = 1;
  for (const [channel, donor] of [[d.reproduce, null], [d.fertilize, b]]) {
    for (let tick = 1; tick <= 32; tick++) {
      const r = channel(7, tick), side = donor && r.mucus() < .5 ? 1 : 0;
      const value = side + (r.mucus() - r.mucus()) * .09 * (w.controls.mutation / 100);
      if (donor) pairs.add(side + '/' + (r.fringe() < .5));
      const child = {};
      w.dispersal.inherit(child, a, donor, channel(7, tick));
      assert.equal(child.surfaceGenes.mucus, Math.max(0, Math.min(1, value)));
    }
  }
  assert.equal(pairs.size, 4);
});

test('a loaded strand and fouled fangs resume exactly but direct offspring start clean', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.living.get(5).filterWeb = strand();
  w.living.get(4).massPoints[2].fouling = .4;
  const copy = await restore(t, w);
  assert.deepEqual(copy.living.get(5).filterWeb, strand());
  assert.equal(copy.living.get(4).massPoints[2].fouling, .4);
  w.step(); copy.step();
  assert.equal(await digest(copy), await digest(w));
  for (const id of [4, 5]) {
    const child = w.population.find(b => b.parentBodyId === id && b.pollenParentId == null);
    assert.ok(child);
    assert.equal(child.surfaceGenes.mucus, w.living.get(id).surfaceGenes.mucus);
    assert.equal(child.filterWeb, undefined);
    assert.ok(child.massPoints.every(p => p.fouling === undefined));
  }
});

test('digesting retained cargo preserves uptake without inventing a new contact', async t => {
  const w = await basin(t), b = w.living.get(5);
  b.filterWeb = { ...strand(), meals: 0 };
  b.creatureEnergy *= .5;
  w.step();
  const log = b.observation.firstMeals;
  assert.equal(atTick(log.own, 0) & (ATE | TOUCH), ATE);
  for (const i of [1, 3]) {
    const p = b.massPoints[i];
    assert.equal(p.feedingContact, false);
    assert.ok(p.fedLastTick && p.intakeLastTick > 0);
  }
  assert.equal(validMeals(log, 151, 1, 1, null, null, false, undefined, true), false);
  const copy = await restore(t, w);
  const meals = b.filterWeb.meals;
  b.filterWeb.meals = 0;
  await assert.rejects(restore(t, w), /Invalid/);
  b.filterWeb.meals = meals;
  w.step(); copy.step();
  assert.equal(await digest(copy), await digest(w));
});

test('save validation distinguishes a torn or detached strand from a corrupt attachment', async t => {
  const w = await basin(t), b = w.living.get(5), read = () => decodeBody(encodeBody(b), w.state, FILTER_RULES);
  const detached = { ...strand(), a: -1, b: -1, rest: 0, bow: 0, integrity: 0, load: 0 };
  b.surfaceGenes.mucus = MIN_MUCUS;
  for (const web of [detached, { ...strand(), integrity: .1, load: 0, tears: 1, tornAt: 0 }]) {
    b.filterWeb = web;
    assert.deepEqual(read().filterWeb, web);
  }
  for (const bad of [{ a: 3 }, { a: -1 }, { b: 2 }, { b: 999 }, { rest: 0 }, { rest: 129 },
      { integrity: 1.01 }, { load: 241 }, { load: NaN }, { caught: .5 }, { tears: -1 }, { tornAt: 1 },
      { bow: -129 }, { meals: -1 }, { cost: Infinity }, { spilled: -1 }, { extra: true }, { ...detached, load: 1 }]) {
    b.filterWeb = { ...strand(), ...bad };
    assert.throws(read, /Invalid/);
  }
  b.filterWeb = strand();
  b.surfaceGenes.mucus = MIN_MUCUS / 2;
  assert.throws(read, /Invalid/);
  b.surfaceGenes.mucus = 1;
  b.massPoints[1].fouling = 0;
  assert.throws(read, /Invalid/);
  const f = w.living.get(4);
  for (const bad of [-.01, 1.01, NaN, '0']) {
    f.massPoints[2].fouling = bad;
    assert.throws(() => decodeBody(encodeBody(f), w.state, FILTER_RULES), /Invalid/);
  }
});

test('the donor allele crosses through a cold pollen archive and dormant seed without donor cargo', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.surfaceGenes.mucus = Number(id === 7);
    Object.assign(b.dispersalGenes, { affinity: .3, allocation: Number(id === 7), mobilization: 1 });
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
  }
  w.living.get(7).filterWeb = { ...strand(), b: 9 };
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  const genes = m.donor.genome.surfaceGenes;
  const unpack = rules => decodeGamete(encodeGamete(m.donor), rules);
  assert.equal(unpack().genome.surfaceGenes.mucus, 1);
  assert.equal(unpack().genome.filterWeb, undefined);
  assert.throws(() => unpack(151), /Invalid/);
  genes.mucus = .5;
  await assert.rejects(restore(t, w), /Invalid/);
  genes.mucus = 1;
  const copy = await restore(t, w);
  w.step(); copy.step();
  assert.equal(await digest(copy), await digest(w));
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  assert.equal(seed.embryo.surfaceGenes.mucus, 1);
  assert.equal(seed.embryo.filterWeb, undefined);
  seed.embryo.filterWeb = strand();
  await assert.rejects(restore(t, w), /Invalid/);
  delete seed.embryo.filterWeb;
  const saved = await restore(t, copy);
  for (const v of [w, saved]) {
    Object.assign(v.dispersal.motes[0], { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    v.state.lightField.fill(1);
    v.state.nutrientField.fill(1);
    v.step();
    const child = v.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId, child.surfaceGenes.mucus], [3, 7, 1]);
    assert.equal(child.filterWeb, undefined);
  }
  assert.equal(await digest(saved), await digest(w));
});
