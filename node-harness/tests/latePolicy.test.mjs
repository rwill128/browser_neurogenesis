import assert from 'node:assert/strict';
import test from 'node:test';
import { grow } from '../fixtures/developmentFamily.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { validPendingTemporal } from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import { assignOrigin } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { compactOrigin } from '../../sim-server/public/full-sim/js/engine/materialIdentity.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const policy = b => b.brain.brainNode?.neuronData;

// Use a real direct birth, supplying room and nutrients at the landing site.
// Replace just the neural locus in the germline for the second child. The
// parent's live policy, physical organs and other birth loci stay in place.
async function family(t, rules = 146, prepare, parentIndex = 0) {
  const w = await createBasin({ rules, habitat: 'archipelago', scale: 1, seed: 11, gpu: false });
  const rate = config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(() => { config.GLOBAL_MUTATION_RATE_MODIFIER = rate; w.dispose(); });
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  function birth(parent, id) {
    parent.canReproduce = true;
    parent.creatureEnergy = parent.currentMaxEnergy;
    w.state.nutrientField.fill(1);
    const birthSpace = { canPlace: () => true, reserve() {} };
    const [b] = withRandomSource(mulberry32(138), () => parent.reproduce({ maxOffspring: 1, birthSpace }));
    assert.ok(b);
    b.provisions ??= emptyProvisions();
    b.id = id;
    setOrganLoci(b, true);
    return b;
  }
  const parent = w.population[parentIndex];
  prepare?.(parent);
  const donor = policy(parent);
  donor.weightsHO[0][0] += 0.25;
  donor.biasesO[0] -= 0.125;
  donor.hiddenState[0] = 0.7;
  donor.commandFeedback[0] = 0.6;
  donor.learningUpdates = 11;
  const early = birth(parent, 1000);
  const locus = parent.blueprintPoints.find(p => p.nodeType === N.NEURON);
  locus.nodeType = N.EATER;
  locus.neuronDataBlueprint = null;
  const late = birth(parent, 1001);
  assert.ok(policy(early));
  assert.equal(early.latePolicy, undefined);
  assert.equal(late.brain.brainNode, null);
  return { parent, donor, early, late, birth };
}

function express(b, seed = 811, growthProgram = [{ op: 'GROW' }]) {
  Object.assign(b.growthGenome, {
    growthChancePerTick: 1, growthStages: [], growthProgram,
    growthPlan: { symmetryMode: 'none', branchDepthCap: 8 },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    newNodeTypeWeights: [{ nodeType: N.NEURON, weight: 1 }],
  });
  const neuron = grow(b, seed);
  assert.equal(neuron?.nodeType, N.NEURON);
  assert.equal(b.brain.brainNode, neuron);
  return policy(b);
}

for (const rules of [153, 154]) {
  test(`a headerless R${rules} embryo can wake with inherited fang motor rows before growing a brain`, async t => {
    const { parent, late } = await family(t, rules, undefined, 2);
    // Supply the surface and resting depth normally installed by dispersal.
    late.surfaceGenes = { ...parent.surfaceGenes };
    late.id = -1;
    late.tunedDepth = late.surfaceGenes.optimum;
    const outputs = late.latePolicy.template.outputs;
    assert.ok(outputs.some(key => key.includes('/PREDATOR/')));
    const frame = encodeBody(late);
    const restored = decodeBody(frame, {});
    assert.equal(restored.brain.brainNode, null);
    assert.deepEqual(restored.latePolicy.template.outputs, outputs);
    assert.throws(() => decodeBody(frame, {}, 152), /Invalid or oversized specimen/);
  });
}

test('a late first controller receives the same birth motor weights and no activity or memories', async t => {
  const { donor, early, late } = await family(t);
  assert.ok(late.latePolicy);
  assert.equal(late.policyParentId, 0);
  const base = donor.innatePolicy.weightsHO[0][0];
  const expected = base + early.temporalGene.keepCore * (donor.weightsHO[0][0] - base);
  assert.notEqual(expected, base);
  donor.weightsHO[0][0] += 10;
  donor.biasesO[0] += 20;
  const after = express(late);
  const key = donor.policyLayout.outputs[0];
  for (const nd of [policy(early), after]) {
    const i = nd.policyLayout.outputs.indexOf(key);
    assert.equal(nd.innatePolicy.weightsHO[i][0], base);
    assert.equal(nd.weightsHO[i][0], expected);
    assert.equal(nd.biasesO[i], donor.innatePolicy.biasesO[0] - early.temporalGene.keepCore * 0.125);
    assert.ok(nd.inheritedLearning > 0);
    assert.ok(nd.hiddenState.every(x => !x) && nd.commandFeedback.every(x => !x));
    assert.equal(nd.learningUpdates, 0);
    assert.equal(nd.pendingState, null);
    assert.deepEqual(nd.experienceBuffer, []);
    assert.deepEqual(nd.currentFrameActionDetails, []);
  }
  assert.equal(late.latePolicy, undefined);
  assert.equal(after.latePolicyAge, late.absoluteAgeTicks);
  assert.equal(policy(early).latePolicyAge, undefined);
});

test('a child cannot relay an unused policy or recover it after losing its controller', async t => {
  const { late, birth } = await family(t);
  const child = birth(late, 1002);
  assert.equal(child.latePolicy, undefined);
  assert.equal(express(child).inheritedParameters, 0);
  assert.ok(express(late).inheritedParameters > 0);
  late.brain.brainNode.maxAgeTicks = 1;
  late._finalizeUpdateAndCheckStability(1 / 60);
  assert.equal(late.brain.brainNode, null);
  late.growthProgramState = {};
  const replacement = express(late, 813);
  assert.equal(replacement.inheritedParameters, 0);
  assert.equal(replacement.latePolicyAge, undefined);
});

test('rules 145 leave the late first controller independent of the direct parent', async t => {
  const { late, early } = await family(t, 145);
  assert.ok(policy(early).inheritedParameters > 0);
  assert.equal(late.latePolicy, undefined);
  assert.equal(express(late).inheritedParameters, 0);
});

test('late core and direct temporal links require matching material on both ends', async t => {
  // Give two swimmers compact origins, one jet a coincidental age/index,
  // and leave the other jet at its ordinary birth locus as a control.
  function mark({ massPoints: points }) {
    for (const i of [1, 9]) {
      const proof = `dev/site-0-1/0/${i}/0/tip/1/11_locus/0/0.7/11_locus/0/2.3`;
      assignOrigin(points[i], compactOrigin(points[i], points[0], points[2], proof));
    }
    assignOrigin(points[5], 'grown/1/5');
  }
  const { late } = await family(t, 146, parent => {
    mark(parent);
    withRandomSource(mulberry32(273), () => parent.initializeBrain());
    policy(parent).temporal.weights.fill(1);
    for (const row of policy(parent).weightsHO) row[0] += 0.5;
  });
  mark(late);
  delete late.massPoints[9].materialProof;
  const nd = express(late);
  const { inputs, outputs } = nd.policyLayout, { slots, weights } = nd.temporal;
  const channels = [1, 9, 5, 0].map(i => {
    const p = late.massPoints[i], key = p.policyOrigin + '/' + p.nodeType;
    const motor = outputs.findIndex(name => name.startsWith(key + '/'));
    const sense = slots.indexOf(inputs.indexOf('organ/' + key + '/Local R'));
    assert.ok(motor >= 0 && sense >= 0);
    return { motor, sense, exact: i === 1 || i === 0 };
  });
  for (const { motor, exact } of channels) {
    assert.equal(nd.weightsHO[motor][0] !== nd.innatePolicy.weightsHO[motor][0], exact);
    for (const input of channels) {
      const value = weights[motor / 2 * slots.length + input.sense];
      assert.equal(value, exact && input.exact ? late.temporalGene.keepDirect : 0);
    }
  }
});

test('a future organ cannot connect inherited links to unrelated tissue already present at first expression', async t => {
  const site = { id: 'site-0-1', seed: 1, fidelity: 0 };
  const future = 'dev/site-0-1/0/0/0/tip/1/11_locus/0/0.7/11_locus/0/4.1';
  const fallback = 'grown/1/5';
  const { late } = await family(t, 146, parent => {
    assignOrigin(parent.massPoints[1], future);
    assignOrigin(parent.massPoints[5], fallback);
    withRandomSource(mulberry32(273), () => parent.initializeBrain());
    policy(parent).temporal.weights.fill(1);
  });
  assignOrigin(late.massPoints[5], fallback);
  const nd = express(late, 811, [{ op: 'GROW' }, { op: 'GROW', site }]);
  const saved = nd.pendingGrowth.temporal;
  assert.ok(validPendingTemporal(nd));
  assert.ok(saved.groups?.length, 'exercise projected receptors as well as direct links');
  for (const keys of [saved.inputs, saved.outputs]) {
    assert.ok(keys.some(k => k.includes(future)));
    assert.ok(keys.some(k => k.includes('locus/0/0') && !k.includes('dev/')));
    assert.ok(keys.every(k => !k.includes(fallback)));
  }
  // Deliver the missing address. Both directions must retain real links.
  assignOrigin(late.massPoints[1], future);
  withRandomSource(mulberry32(314), () => late.initializeBrain());
  assert.ok(nd.deferredTemporalChanges > 0);
  const { inputs, outputs } = nd.policyLayout, { slots, weights } = nd.temporal;
  for (const [sensor, motor] of [[1, 5], [5, 1], [1, 0], [0, 1]]) {
    const p = late.massPoints[sensor], q = late.massPoints[motor];
    const j = slots.indexOf(inputs.indexOf(`organ/${p.policyOrigin}/${p.nodeType}/Local R`));
    const i = outputs.findIndex(k => k.startsWith(q.policyOrigin + '/'));
    assert.ok(j >= 0 && i >= 0);
    assert.equal(weights[i / 2 * slots.length + j], sensor === 5 || motor === 5 ? 0 : late.temporalGene.keepDirect);
  }
});
