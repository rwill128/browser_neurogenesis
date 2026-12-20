import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { FRINGE_RULES } from '../../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function basin(t, rules = FRINGE_RULES) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('fringe has an independent founder draw and belongs only to the versioned surface recipe', async t => {
  const old = await basin(t, 134), w = await basin(t), draw = mulberry32(w.seed ^ 0x46524e47);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const { fringe, ...rest } = b.surfaceGenes;
    assert.equal(fringe, draw());
    assert.deepEqual(rest, old.living.get(b.id).surfaceGenes);
    assert.equal(b.exportBlueprint().surfaceGenes.fringe, fringe);
  }
  const b = w.living.get(1), read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.throws(() => read(134), /Invalid/);
  for (const misplaced of [b, b.dispersalGenes, b.massPoints[0], b.blueprintPoints[0]]) {
    misplaced.fringe = 0;
    assert.throws(() => read(), /Invalid/);
    delete misplaced.fringe;
  }
  for (const bad of [-Number.MIN_VALUE, 1.01, NaN, Infinity, '0', null]) {
    b.surfaceGenes.fringe = bad;
    assert.throws(() => read(), /Invalid/);
    assert.throws(() => read(FRINGE_RULES), /Invalid/);
  }
  delete b.surfaceGenes.fringe;
  assert.throws(() => read(FRINGE_RULES), /Invalid/);
  old.step();
  const copy = await restore(old);
  t.after(() => copy.dispose());
  old.step(); copy.step();
  assert.ok(copy.population.every(p => !Object.hasOwn(p.surfaceGenes, 'fringe')));
  assert.equal(await digest(copy), await digest(old));
});

test('fringe mutates on its own per-birth address, independent of the temporal trace allele', async t => {
  const w = await basin(t), [a,b] = w.population, d = organismDraws(w.seed), pairs = new Set();
  a.surfaceGenes.fringe = 0;
  b.surfaceGenes.fringe = 1;
  const others = r => [r(), ...Object.keys(r).filter(k => k !== 'fringe').map(k => r[k]())];
  for (const [channel, donor] of [[d.reproduce, null], [d.fertilize, b]]) {
    for (let tick = 1; tick <= 32; tick++) {
      const r = channel(7, tick), side = donor && r.fringe() < .5 ? 1 : 0;
      const value = side + (r.fringe() - r.fringe()) * .09 * (w.controls.mutation / 100);
      assert.deepEqual(others(r), others(channel(7, tick)));
      if (donor) pairs.add(side + '/' + (channel(7, tick).traceMemory() < .5));
      const child = {};
      w.dispersal.inherit(child, a, donor, channel(7, tick));
      assert.equal(child.surfaceGenes.fringe, Math.max(0, Math.min(1, value)));
    }
  }
  assert.equal(pairs.size, 4);
});

test('ordinary direct births copy fringe into independent recipes without mutation', async t => {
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
    assert.equal(child.surfaceGenes.fringe, parent.surfaceGenes.fringe);
  }
});

test('a donor fringe survives cold pollen, dormant storage and germination, with exact continuation', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  while (w.tick < 9) w.step();
  // At this release address #7 supplies the allele and #3 provisions the seed.
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.surfaceGenes.fringe = Number(id === 7);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 7);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  const genes = m.donor.genome.surfaceGenes;
  const unpack = rules => decodeGamete(encodeGamete(m.donor), rules);
  assert.equal(unpack().genome.surfaceGenes.fringe, 1);
  assert.throws(() => unpack(134), /Invalid/);
  const reject = async () => {
    for (const capture of [undefined, v => v.tick]) await assert.rejects(restore(w, capture), /Invalid/);
  };
  genes.fringe = .5;
  await reject();
  delete genes.fringe;
  await reject();
  genes.fringe = 1;
  const pollen = await restore(w);
  t.after(() => pollen.dispose());
  w.step(); pollen.step();
  assert.equal(await digest(w), await digest(pollen));
  const saved = await restore(pollen);
  t.after(() => saved.dispose());
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  seed.fringe = 0;
  await reject();
  delete seed.fringe;
  const embryo = seed.embryo, recipe = embryo.surfaceGenes;
  assert.equal(recipe.fringe, 1);
  // Test a missing gene without reordering keys in the replay branch.
  embryo.surfaceGenes = { ...recipe };
  delete embryo.surfaceGenes.fringe;
  await reject();
  embryo.surfaceGenes = recipe;
  for (const v of [w, saved]) {
    Object.assign(v.dispersal.motes[0], { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    v.state.lightField.fill(1);
    v.state.nutrientField.fill(1);
    v.step();
    const child = v.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId, child.surfaceGenes.fringe], [3, 7, 1]);
    assert.equal(v.living.get(3).surfaceGenes.fringe, 0);
  }
  for (let i = 0; i < 5; i++) { w.step(); saved.step(); }
  assert.equal(await digest(w), await digest(saved));
});
