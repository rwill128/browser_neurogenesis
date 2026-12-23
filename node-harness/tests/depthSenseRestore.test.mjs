import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { DEPTH_SENSE_RULES as rules } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { inspectorAt, recordingJSON } from '../../sim-server/public/observatory/reviewTrail.mjs';
import { inspectView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const options = { seed: 1321, scale: 1, habitat: 'tidelands', gpu: false };
const loci = ['trendDrive', 'trendTurn', 'gradientDrive', 'gradientTurn', 'depthMemory'];
const restore = w => loadFrames(checkpointFrames(w), undefined, { gpu: false });

async function open(t, controller, version = rules) {
  const w = await createBasin({ ...options, rules: version, controller });
  t.after(() => w.dispose());
  return w;
}

async function replay(t, w, steps) {
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  for (let i = 0; i < steps; i++) { w.step(); copy.step(); }
  if (steps) assert.equal(await digest(copy), await digest(w));
  return copy;
}

for (const controller of ['genetic', 'adaptive']) {
  test(`${controller} founders preserve old genes and resume independent depth histories`, async t => {
    const old = await open(t, controller, rules - 1);
    const w = await open(t, controller);
    for (const b of w.population) {
      const previous = old.living.get(b.id);
      const gene = { ...b.motionGene };
      for (const k of loci) {
        assert.ok(Number.isFinite(gene[k]) && gene[k] >= 0 && gene[k] <= 1);
        delete gene[k];
      }
      assert.deepEqual(gene, previous.motionGene);
      assert.deepEqual(b.modulation, previous.modulation);
      assert.deepEqual(b.getAveragePosition(), previous.getAveragePosition());
      assert.equal(b.depthSense, undefined);
    }
    await replay(t, old, 3);
    assert.ok(old.population.every(b => b.depthSense === undefined));
    w.step();
    assert.ok(w.population.some(b => b.depthSense?.age === 0 && b.depthSense.trend === 0));
    for (let i = 1; i < 13; i++) w.step();
    const b = w.population.find(b => b.depthSense?.trend && (b.depthSense.x || b.depthSense.y));
    assert.ok(b);
    const age = b.depthSense.age;
    const copy = await replay(t, w, 16);
    assert.ok(b.depthSense.age > age);
    assert.notEqual(b.depthSense, copy.living.get(b.id).depthSense);
    old.population[0].depthSense = { ...b.depthSense, age: 0, baseline: b.depthSense.mean, trend: 0 };
    await assert.rejects(restore(old), /Invalid/);
  });
}

test('review imports preserve the sampled reading and leave earlier recordings without a history', async t => {
  for (const version of [rules - 1, rules]) {
    const w = await open(t, 'adaptive', version);
    for (let i = 0; i < 13; i++) w.step();
    const i = version === rules ? w.population.findIndex(b => b.depthSense?.trend) : 0;
    assert.ok(i >= 0);
    const body = w.population[i];
    const live = inspectView(w, body.id).development;
    const json = await loadFrames(checkpointFrames(w), undefined, {
      gpu: false,
      captureReview: world => recordingJSON(world.population.map(b => inspectView(world, b.id)), Infinity),
    });
    const recorded = inspectorAt(JSON.parse(json), i, w.population.length, version).development;
    assert.deepEqual(recorded.rhythm, live.rhythm);
    assert.deepEqual(recorded.depthSense, body.depthSense);
    w.step();
    assert.deepEqual(live.depthSense, recorded.depthSense);
  }
});

test('a checkpoint rejects inconsistent depth history, invalid motion alleles and a neural-only transplant', async t => {
  const w = await open(t, 'adaptive');
  for (let i = 0; i < 12; i++) w.step();
  const b = w.population.find(b => b.depthSense?.trend);
  const s = b.depthSense;
  for (const change of [{ age: -1 }, { age: b.absoluteAgeTicks }, { mean: 1.01 },
    { baseline: NaN }, { trend: -s.trend }, { x: .8, y: .8 }, { extra: true }]) {
    b.depthSense = { ...s, ...change };
    await assert.rejects(restore(w), /Invalid/);
  }
  b.depthSense = s;
  const gene = b.motionGene;
  for (const key of loci) {
    b.motionGene = { ...gene, [key]: 1.001 };
    await assert.rejects(restore(w), /Invalid/);
  }
  b.motionGene = gene;
  await replay(t, w, 0);
  const neural = await open(t, 'neural');
  await replay(t, neural, 12);
  assert.ok(neural.population.every(p => p.depthSense === undefined));
  neural.population[0].depthSense = { ...s };
  await assert.rejects(restore(neural), /Invalid/);
});

test('direct offspring inherit the response genes and start with no parent depth reading', async t => {
  const w = await open(t, 'genetic');
  w.controls.mutation = 0;
  for (let i = 0; i < 13; i++) w.step();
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
    assert.ok(parent.depthSense);
    assert.deepEqual(child.motionGene, parent.motionGene);
    assert.notEqual(child.motionGene, parent.motionGene);
    assert.equal(child.depthSense, undefined);
  }
  await replay(t, w, 1);
  const first = children.find(b => b.depthSense)?.depthSense;
  assert.ok(first && first.age === 0 && first.baseline === first.mean && first.trend === 0);
});

test('pollen and dormant seeds preserve depth alleles but cannot carry a live sensory sample', async t => {
  const w = await open(t, 'adaptive');
  w.controls.mutation = 0;
  for (let i = 0; i < 10; i++) w.step();
  for (const b of w.population) {
    b.ticksSinceBirth = Math.round(.7 * b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
  }
  const motes = w.dispersal.motes;
  while (w.tick < 160 && motes.length < 2) w.step();
  // Arrange one compatible contact on the shelf. Leave a second grain afloat.
  const grain = motes.find(m => m.kind === 'pollen');
  const father = w.living.get(grain.donor.record.id);
  const f = w.fluid;
  const shelf = ({ pos }) => f.depthField[f.IX(Math.floor(pos.x / f.scaleX), Math.floor(pos.y / f.scaleY))] < .82;
  const mother = w.population.find(b => b !== father && b.massPoints.some(shelf));
  mother.ticksSinceBirth = Math.ceil(.9 * mother.effectiveReproductionCooldown);
  mother.creatureEnergy = mother.currentMaxEnergy;
  const { x, y } = mother.massPoints.find(shelf).pos;
  Object.assign(grain, { x, y, vx: 0, vy: 0, threshold: 0 });
  w.step();
  assert.ok(mother.depthSense && father.depthSense);
  const copy = await replay(t, w, 0);
  const child = copy.dispersal.motes.find(m => m.kind === 'seed').embryo;
  assert.equal(child.parentBodyId, mother.id);
  assert.equal(child.pollenParentId, father.id);
  assert.equal(child.depthSense, undefined);
  const sources = new Set();
  for (const key of loci) {
    const source = [father, mother].find(p => p.motionGene[key] === child.motionGene[key]);
    assert.ok(source);
    sources.add(source.id);
  }
  assert.equal(sources.size, 2);
  child.depthSense = { ...mother.depthSense, age: 0 };
  await assert.rejects(restore(copy), /Invalid/);
  const genome = motes.find(m => m.kind === 'pollen').donor.genome;
  assert.equal(genome.depthSense, undefined);
  genome.depthSense = { ...father.depthSense };
  await assert.rejects(restore(w), /Invalid/);
  delete genome.depthSense;
  genome.motionGene.depthMemory = genome.motionGene.depthMemory === 0 ? 1 : 0;
  await assert.rejects(restore(w), /Invalid/);
});
