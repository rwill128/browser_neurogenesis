import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { createBasin, DT, habitatDefaults } from '../../sim-server/public/observatory/world.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { checkpointFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const tissue = (b) => b.brain?.brainNode?.neuronData;
const spawn = (parent, id, rng = mulberry32(id)) =>
  withRandomSource(rng, () => new SoftBody(id, 300, 220, parent));
const genes = (b) => ({ ...b.exportBlueprint(), shapeType: b.shapeType, dispersalGenes: b.dispersalGenes });

test('all new habitats start at 10% mutation strength and historical launches keep their own presets', async () => {
  for (const habitat of ['basin', 'tidelands', 'archipelago', 'twilight', 'rapids']) {
    const previous = habitat === 'rapids' ? 125 : 80;
    for (const rules of [184, 185, 222, 223, undefined]) {
      const expected = rules === 184 ? previous : rules < 223 ? previous - 5 : 10;
      const w = await createBasin({ habitat, rules, gpu: false });
      try {
        assert.equal(w.controls.mutation, expected);
        assert.equal(config.GLOBAL_MUTATION_RATE_MODIFIER, expected / 100);
        w.controls.mutation = 12;
        assert.equal(habitatDefaults(habitat, rules).mutation, expected);
      } finally {
        w.dispose();
      }
    }
  }
});

test('a saved mutation setting including zero overrides the preset on load and the next step', async () => {
  for (const [rules, mutation] of [[184, 80], [184, 0], [185, 91], [222, 75], [223, 0], [223, 10], [223, 75]]) {
    const w = await createBasin({ habitat: 'tidelands', controller: 'adaptive', rules, gpu: false });
    let restored;
    try {
      w.controls.mutation = mutation;
      restored = await loadStream(saveStream(w));
      assert.equal(restored.controls.mutation, mutation);
      assert.equal(config.GLOBAL_MUTATION_RATE_MODIFIER, mutation / 100);
      restored.step();
      assert.equal(config.GLOBAL_MUTATION_RATE_MODIFIER, mutation / 100);
    } finally {
      restored?.dispose();
      w.dispose();
    }
  }
});

test('zero preserves direct germlines and naive matched policies across two generations', async (t) => {
  const w = await createBasin({ rules: 32, gpu: false });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  let lifeVaried = false;
  for (const founder of w.population) {
    let parent = founder;
    for (let i = 1; i <= 2; i++) {
      const b = spawn(parent, i * 1000 + founder.id);
      w.dispersal.inherit(b, parent);
      assert.deepEqual(genes(b), genes(parent));
      assert.notEqual(b.growthGenome, parent.growthGenome);
      assert.notEqual(b.dispersalGenes, parent.dispersalGenes);
      assert.equal(b.planChange, null);
      assert.deepEqual(tissue(b).innatePolicy, tissue(parent).innatePolicy);
      assert.equal(tissue(b).inheritedLearning, 0);
      assert.ok(tissue(b).hiddenState.every((v) => v === 0));
      lifeVaried ||= b.massPoints[0].maxAgeTicks !== parent.massPoints[0].maxAgeTicks;
      parent = b;
    }
  }
  assert.ok(lifeVaried, 'lifetimes are sampled independently of inherited variation');
});

test('a lost controller leaves the same germline but no parameters to transmit', async (t) => {
  const w = await createBasin({ rules: 32, gpu: false });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const p = w.population[0];
  const old = p.brain.brainNode;
  old.ageTicks = old.maxAgeTicks - 1;
  p._applyNodeAgingAndSenescence();
  p._recountNodeTypeCaches();
  p.initializeBrain();
  assert.equal(p.brain.brainNode, null);
  const a = spawn(p, 991),
    b = spawn(p, 992);
  for (const child of [a, b]) {
    w.dispersal.inherit(child, p);
    assert.deepEqual(genes(child), genes(p));
    assert.equal(tissue(child).inheritedParameters, 0);
    assert.equal(tissue(child).learningUpdates, 0);
  }
  assert.notDeepEqual(tissue(a).innatePolicy.biasesH, tissue(b).innatePolicy.biasesH);
});

test('zero allows paid pollen recombination and a fraction of matching learned deviations', async (t) => {
  const w = await createBasin({ rules: 32, gpu: false });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const [father, mother] = w.population;
  const state = { ...w.state, softBodyPopulation: [father, mother] };
  for (const b of state.softBodyPopulation) {
    b.ticksSinceBirth = Math.ceil(0.65 * b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.dispersalGenes = { allocation: +(b === father), affinity: 0.3, tolerance: 0.2, dormancy: 0.5 };
  }
  const nd = tissue(father);
  nd.biasesH[0] = nd.innatePolicy.biasesH[0] + 0.5;
  nd.hiddenState[0] = 0.9;
  // Send the pollen controller. Use the seed parent's scaffold and the
  // pollen parent's growth schedule, with independent continuous blending.
  const draws = [0, 0.2, 0.2, 0.3, 0.1, 0.2, 0.5];
  const rng = mulberry32(88);
  const sys = createDispersal({ state, config, rng: () => (draws.length ? draws.shift() : rng()) });
  sys.step(DT, 1);
  const [grain] = sys.motes;
  assert.ok(grain.passesPolicy && father.creatureEnergy < father.currentMaxEnergy);
  state.softBodyPopulation.shift();
  Object.assign(grain, { ...mother.massPoints[0].pos, vx: 0, vy: 0 });
  draws.push(0.25);
  sys.step(DT, 1);
  const child = sys.motes[0].embryo;
  assert.deepEqual(child.blueprintPoints, mother.blueprintPoints);
  assert.deepEqual(child.blueprintSprings, mother.blueprintSprings);
  assert.equal(child.dyePreferredHue, mother.dyePreferredHue);
  assert.deepEqual(child.growthGenome, father.growthGenome);
  assert.ok(child.dispersalGenes.allocation > 0 && child.dispersalGenes.allocation < 1);
  assert.equal(child.policyParentId, father.id);
  const c = tissue(child);
  assert.equal(c.innatePolicy.biasesH[0], nd.innatePolicy.biasesH[0]);
  assert.ok(Math.abs(c.biasesH[0] - c.innatePolicy.biasesH[0] - 0.125) < 1e-12);
  assert.ok(c.hiddenState.every((v) => v === 0));
  assert.deepEqual(c.experienceBuffer, []);
});

test('one calibration applies to dye receptor and sign probabilities across the range', async (t) => {
  const w = await createBasin({ rules: 32, gpu: false });
  t.after(() => w.dispose());
  const [p, b] = w.population;
  for (const [rate, chance] of [[0, 0], [1, 0.0015], [40, 0.06], [80, 0.12], [125, 0.1875], [200, 0.3]]) {
    config.GLOBAL_MUTATION_RATE_MODIFIER = rate / 100;
    for (const draw of [0, chance / 2, chance]) {
      withRandomSource(() => draw, () => b._inheritAndMutateDyeEcologyGenes(p));
      assert.equal(b.dyePreferredHue !== p.dyePreferredHue, draw < chance);
      assert.equal(b.dyeResponseSign !== p.dyeResponseSign, draw < chance / 2);
    }
  }
});

test('a very low setting does not round half of all integer periods down by one tick', async (t) => {
  const w = await createBasin({ rules: 32, gpu: false });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0.01;
  const rng = mulberry32(11981);
  let motor = 0,
    period = 0;
  for (let i = 0; i < 176; i++) {
    const p = w.population[i % w.population.length];
    const b = spawn(p, 2000 + i, rng);
    motor += +(b.motorImpulseInterval !== p.motorImpulseInterval);
    period += +(b.defaultActivationPeriod !== p.defaultActivationPeriod);
  }
  assert.ok(motor > 0 && motor < 12 && period > 0 && period < 12);
});

test('the reference rate retains old newborns and random cursors with one setting for all habitats', async () => {
  async function capture(rules, habitat) {
    const w = await createBasin({ rules, habitat, gpu: false });
    try {
      config.GLOBAL_MUTATION_RATE_MODIFIER = 0.8;
      const rng = mulberry32(8),
        digest = createHash('sha256');
      for (const p of w.population) {
        const b = spawn(p, 2000 + p.id, rng);
        w.dispersal.inherit(b, p);
        digest.update(encodeBody(b));
      }
      return [digest.digest('hex'), rng.getState(), w.checkpoint.rng.getState()];
    } finally {
      w.dispose();
    }
  }
  const reference = await capture(31, 'basin');
  for (const habitat of ['basin', 'twilight', 'rapids'])
    assert.deepEqual(await capture(32, habitat), reference);
});

test('restoring a zero setting before actual direct admissions respects the saved rules', async (t) => {
  for (const rules of [31, 32]) {
    const w = await createBasin({ rules, gpu: false });
    t.after(() => w.dispose());
    w.controls.mutation = 0;
    w.state.nutrientField.fill(1);
    for (const b of w.population) {
      b.creatureEnergy = b.currentMaxEnergy;
      b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
      b.canReproduce = true;
    }
    const save = await new Response(saveStream(w)).blob();
    async function births(world) {
      world.step();
      const children = world.population.filter(b => b.generation === 1);
      assert.ok(children.length > 0);
      for (const b of children) {
        const p = world.living.get(b.parentBodyId);
        if (rules >= 32) assert.deepEqual(genes(b), genes(p));
        else assert.notEqual(b.defaultActivationLevel, p.defaultActivationLevel);
      }
      const h = createHash('sha256');
      for await (const frame of checkpointFrames(world)) h.update(frame);
      return h.digest('hex');
    }
    const first = await births(w);
    const copy = await loadStream(save.stream());
    t.after(() => copy.dispose());
    assert.equal(copy.rules, rules);
    assert.equal(copy.controls.mutation, 0);
    assert.equal(await births(copy), first);
  }
});
