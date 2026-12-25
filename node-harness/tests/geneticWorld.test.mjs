import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import { parseOptions } from '../../scripts/run-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { browserLaunch } from '../../sim-server/public/observatory/browserLaunch.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { activateMuscles } from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';

async function world(t, controller = 'genetic', rules) {
  const w = await createBasin({ seed: 1321, gpu: false, controller, rules });
  t.after(() => w.dispose());
  return w;
}

test('legacy controller choice preserves stocking and bypasses inference, learning and policy reconstruction', async t => {
  const w = await world(t, 'genetic', 220), neural = await world(t, 'neural', 220);
  assert.equal(w.checkpoint.rng.getState(), neural.checkpoint.rng.getState());
  assert.deepEqual(w.state.nutrientField, neural.state.nutrientField);
  assert.deepEqual(w.state.lightField, neural.state.lightField);
  assert.ok(new Set(w.population.map(b => b.motionGene.pace)).size > 1);
  for (const b of w.population) {
    const original = neural.living.get(b.id);
    assert.deepEqual(b.blueprintPoints, original.blueprintPoints);
    assert.deepEqual(b.blueprintSprings, original.blueprintSprings);
    assert.deepEqual(b.surfaceGenes, original.surfaceGenes);
    assert.deepEqual(b.dispersalGenes, original.dispersalGenes);
    assert.equal(original.motionGene, undefined);
    assert.ok(validMotion(b.motionGene));
    assert.equal(b.brain.brainNode, null);
    assert.equal(b.massPoints.some(p => p.neuronData?.isBrain || p.neuronData?.weightsIH), false);
  }
  neural.step();
  assert.ok(neural.population.some(b => b.brain.brainNode?.neuronData.pendingState));
  t.mock.method(Brain.prototype, 'process', () => assert.fail('Genetic mode ran the brain'));
  t.mock.method(Brain.prototype, '_initializeBrainWeightsAndBiases', () => assert.fail('Unexpected policy construction'));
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
    assert.deepEqual(child.motionGene, parent.motionGene);
    assert.notEqual(child.motionGene, parent.motionGene);
    child.brain.initialize();
    assert.equal(child.brain.brainNode, null);
  }
  for (let i = 0; i < 30; i++) w.step();
  assert.ok(w.population.some(b => b.observation.experience.choices > 0));
  assert.ok(w.population.every(b => b.observation.experience.updates === 0 && !b.brain.brainNode));
  await assert.rejects(runArm(w, w.population[0].id, 10, 'learning'), /neural controller/);
});

for (const spawnEyes of [false,true]) {
  test('fresh Genetic rhythms allocate no neural tissue or learning work, eyes=' + spawnEyes, async t => {
    const launch = browserLaunch(new URLSearchParams(spawnEyes ? 'eyes=1' : ''));
    assert.equal(launch.controller,'genetic');
    assert.equal(launch.spawnEyes,spawnEyes);
    t.mock.method(Brain.prototype, 'process', () => assert.fail('Unexpected inference'));
    t.mock.method(Brain.prototype, '_initializeBrainWeightsAndBiases', () => assert.fail('Unexpected neural policy'));
    const w = await createBasin({...launch, habitat:'tidelands', seed:1321, scale:1, gpu:false});
    t.after(()=>w.dispose());
    const check = world => {
      assert.equal(world.controller,'genetic');
      assert.equal(world.fluid.config.SPAWN_NEURONS,false);
      assert.equal(world.spawnEyes,spawnEyes);
      for (const b of world.population) {
        assert.ok(b.motionGene && !b.modulation && !b.brain.brainNode);
        assert.equal(b.energyCostFromNeuronNodes,0);
        assert.equal(b.observation.experience.updates,0);
        for (const p of [...b.blueprintPoints,...b.massPoints]) {
          assert.notEqual(p.nodeType,N.NEURON);
          if (!spawnEyes) assert.notEqual(p.nodeType,N.EYE);
        }
      }
    };
    check(w);
    assert.equal(w.population.some(b => b.numEyeNodes > 0),spawnEyes);
    w.setPlanFloor(true,50);
    w.controls.mutation = 1;
    w.state.lightField.fill(1);
    w.state.nutrientField.fill(1);
    w.state.depthField.fill(0);
    for (const b of w.population) {
      b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
      b.creatureEnergy = b.currentMaxEnergy;
      b.canReproduce = true;
    }
    let growth = false;
    while (w.tick < 180) {
      w.step();
      if (w.tick === 13) w.setPlanFloor(false,10);
      if (w.population.some(b=>b.maturation?.active)) growth = true;
      check(w);
    }
    assert.ok(growth && w.births && w.planFloor.introduced);
    const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
    t.after(()=>copy.dispose());
    copy.step();
    check(copy);
    copy.population[0].blueprintPoints[0].nodeType = N.NEURON;
    await assert.rejects(loadFrames(checkpointFrames(copy)),/Invalid/);
  });
}

test('a pre-switch genetic save keeps its inactive neurons on reopening', async t => {
  const w = await world(t,'genetic',220);
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.ok(copy.fluid.config.SPAWN_NEURONS);
  assert.equal(copy.controller,'genetic');
  copy.step();
  assert.ok(copy.population.some(b=>b.energyCostFromNeuronNodes > 0 && !b.brain.brainNode));
});

test('genetic motion mutates on an independent reproducible channel, with cyclic phase and bounded drive', async t => {
  const w = await world(t), [a, b] = w.population;
  const chance = 0.1 * (w.controls.mutation / 100);
  const { reproduce, fertilize } = organismDraws(w.seed);
  const differences = new Set();
  for (const channel of [reproduce, fertilize]) {
    // At 10% strength each motion parameter has a 1% chance per draw.
    // Exercise the full range of keys without raising the simulated rate.
    for (let tick = 1; tick <= 1024; tick++) {
      const draw = channel(a.id, tick);
      const donor = channel === fertilize ? b : null;
      const child = {};
      w.dispersal.inherit(child, a, donor, draw);
      assert.ok(validMotion(child.motionGene));
      const after = [draw.recycling(), draw.growthStroke()];
      const repeat = channel(a.id, tick);
      assert.deepEqual(child.motionGene, inheritMotion(a.motionGene, donor?.motionGene, chance, repeat.motion));
      const control = {};
      w.dispersal.inherit(control, a, donor, repeat);
      assert.deepEqual(after, [repeat.recycling(), repeat.growthStroke()]);
      if (!donor) for (const key of Object.keys(a.motionGene))
        if (child.motionGene[key] !== a.motionGene[key]) differences.add(key);
    }
  }
  assert.deepEqual(differences, new Set(Object.keys(a.motionGene)));
  let i = 0;
  const changed = inheritMotion({ ...a.motionGene, phase: 0.99, drive: 0.99 }, null, 1, () => [0, 0.9, 0][i++ % 3]);
  assert.ok(changed.phase > 0 && changed.phase < 0.18);
  assert.equal(changed.drive, 1);
});

test('genetic worlds retain moving bodies, pollen and dormant embryos at an exact continuation', async t => {
  const w = await world(t);
  // Independent steering changes the first pollination time in this seed.
  while (w.tick < 1200 && !w.dispersal.motes.some(m => m.kind === 'seed')) w.step();
  assert.ok(w.dispersal.motes.some(m => m.kind === 'seed'));
  assert.ok(w.dispersal.motes.some(m => m.kind === 'pollen'));
  const file = await new Response(saveStream(w)).blob();
  const copy = await loadStream(file.stream());
  t.after(() => copy.dispose());
  assert.equal(copy.controller, 'genetic');
  assert.equal(await digest(copy), await digest(w));
  for (let i = 0; i < 24; i++) { w.step(); copy.step(); }
  assert.equal(await digest(copy), await digest(w));
  const invalid = () => loadFrames(checkpointFrames(w));
  const pollen = w.dispersal.motes.find(m => m.kind === 'pollen' && w.living.has(m.donor.record.id));
  const donor = pollen.donor.genome.motionGene;
  const pace = donor.pace;
  donor.pace = pace === 0 ? 1 : 0;
  await assert.rejects(invalid, /Invalid/);
  donor.pace = pace;
  const seed = w.dispersal.motes.find(m => m.kind === 'seed');
  const gene = seed.embryo.motionGene;
  seed.embryo.motionGene = undefined;
  await assert.rejects(invalid, /Invalid/);
  seed.embryo.motionGene = gene;
  const b = w.population[0], saved = b.motionGene;
  for (const bad of [undefined, { ...saved, pace: 1.1 }, { ...saved, pace: NaN }, { ...saved, extra: 0 }]) {
    b.motionGene = bad;
    await assert.rejects(invalid, /Invalid/);
  }
  b.motionGene = saved;
  w.controller = 'neural';
  await assert.rejects(invalid, /Invalid/);
});

test('binding of active muscle tension survives the absence of a neural core', () => {
  const point = { radius: 1, invMass: 1, senescenceScale: 1 };
  const edge = { p1: point, p2: point, isRigid: false, stiffness: 5, restLength: 10,
    contractility: .2, activation: 0, excitation: 1 };
  const b = { muscles: [edge], brain: { brainNode: null } };
  assert.equal(activateMuscles(b, 1/60), 0);
  b.motionGene = {};
  assert.ok(activateMuscles(b, 1/60) > 0);
  assert.ok(edge.muscleTension > 0 && b.energyCostFromMuscleTension > 0);
});

test('only new worlds can select a controller', async () => {
  const args = ['--out', 'ignored', '--ticks', '10', '--controller', 'genetic'];
  assert.equal(parseOptions(args).controller, 'genetic');
  assert.throws(() => parseOptions([...args, '--resume', 'old.ngz']), /resume/);
  assert.throws(() => parseOptions([...args.slice(0, -1), 'unknown']), /controller/);
  await assert.rejects(createBasin({ controller: 'unknown' }), /controller/);
  await assert.rejects(createBasin({ rules: 146, controller: 'genetic' }), /controller/);
});
