import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, MovementType as M } from '../../js/classes/constants.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import {
  activateMuscles,
  debitMuscleWork,
  varyMuscles,
  capacity,
} from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { duplicateBranch } from '../../sim-server/public/full-sim/js/engine/branches.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { chamber, data, leaf, hinge, motion, prepare } from '../muscleAssay.mjs';

const near = (a, b, tol = 1e-11) => assert.ok(Math.abs(a - b) <= tol, a + ' != ' + b);
const seeded = (f) => withRandomSource(mulberry32(514), f);

test('contraction is an internal force, respects static loads, hard limits and endpoint aging', async () => {
  await prepare();
  const b = hinge(34),
    s = b.muscles[0];
  assert.equal(b.muscles.length, 1);
  const length = s.restLength;
  s.excitation = 1;
  const hold = activateMuscles(b, DT);
  near(s.activation, 1 - Math.exp(-DT / 0.045));
  assert.ok(s.muscleTension > 0 && hold > 0);
  s.applyForce();
  const a = s.p1.force,
    c = s.p2.force;
  near(a.x, -c.x);
  near(a.y, -c.y);
  near(a.x, s.muscleTension);
  const dx = s.p2.pos.x - s.p1.pos.x,
    dy = s.p2.pos.y - s.p1.pos.y;
  near(a.x * dy - a.y * dx, 0);
  assert.equal(s.restLength, length);
  const before = b.creatureEnergy;
  debitMuscleWork(b);
  assert.equal(b.creatureEnergy, before);
  assert.equal(b.energyCostFromMuscleWork, 0);
  s.p2.pos.x -= 1;
  debitMuscleWork(b);
  near(before - b.creatureEnergy, s.muscleTension * 0.0007);
  s.p2.pos.x += 2;
  const after = b.creatureEnergy;
  debitMuscleWork(b);
  assert.equal(b.creatureEnergy, after);
  s.activation = s.excitation = 1;
  activateMuscles(b, DT);
  const full = s.muscleTension;
  s.p1.senescenceScale = 0.2;
  activateMuscles(b, DT);
  near(s.muscleTension, full * 0.2);
  s.p1.senescenceScale = 1;
  s.stiffness = 1e8;
  activateMuscles(b, DT);
  assert.ok(s.muscleTension * Math.max(s.p1.invMass, s.p2.invMass) <= 1200);
  s.isRigid = true;
  activateMuscles(b, DT);
  assert.equal(s.muscleTension, 0);
  assert.equal(s.restLength, length);
});

test('full energy ledger charges isometric holds on skipped decisions and relaxes on neural loss', async () => {
  await prepare();
  const b = leaf(89),
    s = b.muscles[0],
    { fluid } = chamber(b, 1, 0.7);
  s.p2.movementType = M.FIXED;
  s.activationIntervalGene = 4;
  const nd = data(b);
  nd.weightsHO.forEach((row) => row.fill(0));
  nd.biasesO[0] = 10;
  nd.biasesO[1] = -3;
  const start = b.creatureEnergy;
  const rng = mulberry32(442);
  for (let i = 0; i < 4; i++) {
    const previous = b.energyCostFromMuscleTension || 0;
    withRandomSource(rng, () => b.updateSelf(DT, fluid));
    assert.ok(b.energyCostFromMuscleTension > previous);
    assert.equal(nd.currentFrameActionDetails.length, i === 0 ? 1 : 0);
  }
  assert.equal(nd.experienceBuffer[0].actionDetails[0].outputIndex, 0);
  assert.deepEqual(nd.experienceBuffer[1].actionDetails, [null]);
  assert.equal(b.energyCostFromMuscleWork, 0);
  assert.equal(b.energyGainedFromPhotosynthesis, 0);
  near(
    start - b.creatureEnergy,
    b.energyCostFromBaseNodes +
      b.energyCostFromNeuronNodes +
      b.energyCostFromEyeNodes +
      b.energyCostFromMuscleTension,
  );
  const held = s.activation;
  b.massPoints[0].nodeType = N.EYE;
  b.massPoints[0].neuronData = null;
  b._recountNodeTypeCaches();
  b.initializeBrain();
  assert.equal(s.excitation, 0);
  withRandomSource(rng, () => b.updateSelf(DT, fluid));
  near(s.activation, held * Math.exp(-DT / 0.075));
  assert.equal(b.brain.brainNode, null);
});

test('reversible mutations are independent of tissue role and never charge rigid or disabled edges', async () => {
  await prepare();
  const edges = [{ isRigid: false }, { isRigid: true }];
  const cfg = { GLOBAL_MUTATION_RATE_MODIFIER: 1, MUTATION_CHANCE_BOOL: 1 };
  varyMuscles(edges, cfg, () => 0.9);
  assert.ok(edges[0].contractility > 0);
  assert.equal(edges[1].contractility, undefined);
  varyMuscles(edges, cfg, () => 0);
  assert.equal(edges[0].contractility, 0);
  varyMuscles(edges, { ...cfg, GLOBAL_MUTATION_RATE_MODIFIER: 0 }, () => assert.fail('no draw'));
  assert.equal(capacity(Infinity), 0);
  assert.equal(capacity(2), 0.3);
  config.CONTRACTILE_SPRINGS = false;
  const disabled = leaf(52);
  assert.equal(data(disabled).outputVectorSize, 0);
  assert.equal(disabled.muscles, undefined);
  assert.equal(disabled.springs[1].muscleTension, undefined);
});

test('a real growth event moves the muscle rows but preserves the matching strain input, learned weights and pollen mapping', async () => {
  await prepare();
  const b = hinge(12),
    nd = data(b);
  const key = nd.policyLayout.outputs[0],
    sensor = nd.policyLayout.inputs.find((k) => k.startsWith('strain/') && key.includes(k.slice(7)));
  assert.ok(sensor && key.startsWith('muscle/'));
  nd.biasesO[0] = 4;
  nd.innatePolicy.biasesO[0] = 0;
  nd.weightsIH[0][nd.policyLayout.inputs.indexOf(sensor)] = 0.75;
  nd.pendingState = [1];
  b.creatureEnergy = b.currentMaxEnergy;
  config.GROWTH_ENABLED = true;
  config.GROWTH_PLACEMENT_ATTEMPTS_PER_NODE = 24;
  b.growthCooldownRemaining = 0;
  Object.assign(b.growthGenome, {
    growthChancePerTick: 1,
    growthStages: [],
    growthProgram: [{ op: 'GROW' }],
    growthPlan: { branchDepthCap: 8, symmetryMode: 'none' },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    newNodeTypeWeights: [{ nodeType: N.EMITTER, weight: 1 }],
    distanceRangeWeights: [{ key: 'near', min: 1, max: 10, weight: 1 }],
  });
  assert.equal(
    seeded(() => b._attemptGrowthStep(DT)),
    true,
  );
  const j = nd.policyLayout.outputs.indexOf(key);
  assert.ok(j >= 8);
  assert.equal(nd.biasesO[j], 4);
  assert.equal(nd.pendingState, null);
  assert.equal(nd.weightsIH[0][nd.policyLayout.inputs.indexOf(sensor)], 0.75);
  const mark = snapshotPolicy(nd);
  nd.biasesO[j] = 999;
  const link = b.blueprintSprings[2];
  [link.p1Index, link.p2Index] = [link.p2Index, link.p1Index];
  const offspring = seeded(() => new SoftBody(22, 33, 27, b, false, unpackPolicy(mark)));
  const next = data(offspring);
  assert.equal(offspring.muscles.length, 1);
  assert.equal(offspring.muscles[0].contractility, 0.3);
  assert.equal(offspring.muscles[0].activation, 0);
  assert.equal(next.policyLayout.outputs.indexOf(key), 0);
  assert.equal(next.biasesO[0], 1);
  assert.equal(next.pendingState, null);
  assert.ok(next.hiddenState.every((x) => x === 0));
  const active = offspring.muscles[0];
  active.p1.maxAgeTicks = 1;
  offspring.setSpatialGrid([]);
  seeded(() => offspring._finalizeUpdateAndCheckStability(DT));
  assert.equal(offspring.muscles, null);
  assert.equal(data(offspring).outputVectorSize, 0);
});

test('a free, unfixed hinge changes angle and pushes water only with active axial force', async () => {
  await prepare();
  const free = motion(922, 360),
    passive = motion(922, 360, true);
  assert.ok(free.rmsDeformation > 0.5 && free.peakStrain > 0.1);
  assert.ok(free.peakRigidError < 0.002 && free.impulse > 0 && free.peakSpeed > 0);
  assert.ok(free.drift < 0.05 && free.workEnergy > 0);
  assert.equal(free.accelerationClamps + free.edgeClamps, 0);
  assert.equal(passive.rmsDeformation + passive.peakSpeed + passive.impulse + passive.workEnergy, 0);
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const b of checkpointBlocks(w)) h.update(b);
  return h.digest('hex');
}

test('a live world saves tension, held actions, endpoint aliases and active learning for exact continuation', async (t) => {
  config.CONTRACTILE_SPRINGS = true;
  const w = await createBasin({ scale: 1, gpu: false, seed: 1321 });
  t.after(() => w.dispose());
  const source = w.population[0];
  const e = source.blueprintSprings.findIndex((s) => !s.isRigid);
  source.blueprintSprings[e].contractility = 0.25;
  source.springs[e].contractility = 0.25;
  seeded(() => source.initializeBrain());
  for (let i = 0; i < 12; i++) w.step();
  const file = await new Response(saveStream(w)).blob();
  const before = await digest(w);
  for (let i = 0; i < 12; i++) w.step();
  const after = await digest(w);
  const restored = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), before);
  assert.equal(restored.population[0].muscles[0], restored.population[0].springs[e]);
  for (let i = 0; i < 12; i++) restored.step();
  assert.equal(await digest(restored), after);
});

test('a duplicated articulated branch develops separate motor pairs and drops just the senescent tip', async () => {
  await prepare();
  config.LEARNING_RATE = 0;
  const donor = hinge(583);
  const arm = Object.assign(
    Object.create(donor),
    structuredClone({
      blueprintPoints: donor.blueprintPoints,
      blueprintSprings: donor.blueprintSprings,
      growthGenome: donor.growthGenome,
    }),
  );
  Object.assign(arm.growthGenome.growthPlan, {
    branchDepthCap: 1,
    bend: 0,
    taper: 1,
    extension: 1,
    continuation: 0,
  });
  assert.equal(
    duplicateBranch(arm, config, () => 0.94),
    1,
  );
  const parent = data(donor);
  parent.innatePolicy.biasesO[0] = 0;
  parent.biasesO[0] = 4;
  const b = seeded(() => new SoftBody(712, 32, 26, arm)),
    nd = data(b);
  assert.equal(b.muscles.length, 2);
  const [original, tip] = b.muscles;
  const [first, , second] = nd.policyLayout.outputs;
  assert.notEqual(first, second);
  assert.equal(nd.biasesO[0], 1);
  assert.equal(nd.biasesO[2], nd.innatePolicy.biasesO[2]);
  assert.equal(tip.contractility, original.contractility);
  const { fluid } = chamber(b);
  original.actuationCooldownByChannel.edge = 1;
  const rng = mulberry32(317);
  let shortest = Infinity;
  for (let i = 0; i < 36; i++) {
    fluid.step(i + 1);
    withRandomSource(rng, () => b.updateSelf(DT, fluid));
    if (!i)
      assert.deepEqual(
        nd.currentFrameActionDetails.map((x) => x.outputIndex),
        [2],
      );
    if (i === 1) assert.equal(nd.experienceBuffer[0].actionDetails[0], null);
    shortest = Math.min(shortest, Math.hypot(tip.p1.pos.x - tip.p2.pos.x, tip.p1.pos.y - tip.p2.pos.y));
  }
  assert.ok(shortest < tip.restLength - 0.1 && !b.isUnstable);
  b.massPoints.at(-1).maxAgeTicks = b.massPoints.at(-1).ageTicks + 1;
  withRandomSource(rng, () => b.updateSelf(DT, fluid));
  assert.equal(b.massPoints.length, 3);
  assert.deepEqual(b.muscles, [original]);
  assert.equal(nd.policyLayout.outputs[0], first);
  assert.equal(nd.biasesO[0], 1);
  assert.equal(nd.pendingState, null);
  assert.equal(nd.outputVectorSize, 2);
});

test('loading older rules after a contractile world switches off the new mutation and motor path', async (t) => {
  for (const [rules, enabled] of [
    [14, true],
    [13, false],
    [12, false],
  ]) {
    const w = await createBasin({ scale: 1, gpu: false, seed: 1321, rules });
    assert.equal(config.CONTRACTILE_SPRINGS, enabled);
    if (!enabled) assert.ok(w.population.every((b) => !Object.hasOwn(b, 'muscles')));
    w.dispose();
  }
});
