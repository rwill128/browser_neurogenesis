import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { NodeType, RLRewardStrategy } from '../../js/classes/constants.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { remapExperience } from '../../sim-server/public/full-sim/js/classes/remodelMemory.mjs';

const seed = (fn) => withRandomSource(mulberry32(14), fn);
async function prepared(t, rules = 21) {
  const w = await createBasin({ gpu: false, scale: 1, rules, seed: 1321 });
  t.after(() => w.dispose());
  const b = w.population[0];
  for (let i = 0; i < 5; i++) w.step();
  const nd = b.brain.brainNode.neuronData;
  assert.equal(nd.experienceBuffer.length, 4);
  assert.ok(nd.memoryStrength > 0 && nd.currentFrameActionDetails.length > 0);
  // An emitter inserts four motor pairs ahead of all existing effectors and a grip pair after them.
  Object.assign(b.growthGenome, {
    growthStages: [],
    growthProgram: [{ op: 'GROW' }],
    growthChancePerTick: 1,
    growthPlan: {
      symmetryMode: 'none',
      appendageBias: 1,
      branchDepthCap: 3,
      bend: 0,
      extension: 1,
      taper: 0.94,
      continuation: 1,
    },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    distanceRangeWeights: [{ min: 6, max: 9, key: 'near', weight: 1 }],
    edgeTypeWeights: [{ weight: 1, type: 'soft' }],
    newNodeTypeWeights: [{ nodeType: NodeType.EMITTER, weight: 1 }],
  });
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  const grow = () => assert.ok(seed(() => b._attemptGrowthStep(DT)));
  return { w, b, nd, grow };
}

test('a living brain keeps recent observations, hidden activity and its outstanding action as a bud opens', async (t) => {
  const { b, nd, grow } = await prepared(t);
  const {
    policyLayout: old,
    pendingState,
    currentFrameActionDetails,
    experienceBuffer,
    hiddenState,
    previousHiddenState,
    previousEnergyForReward,
  } = nd;
  nd.rewardBaseline = 0.125;
  grow();
  assert.equal(b.rlBufferRemapsDueToTopology, 1);
  assert.equal(b.rlBufferResetsDueToTopology, 0);
  assert.equal(nd.hiddenState, hiddenState);
  assert.equal(nd.previousHiddenState, previousHiddenState);
  assert.equal(nd.rewardBaseline, 0.125);
  assert.equal(nd.previousEnergyForReward, previousEnergyForReward);
  const { inputs, outputs } = nd.policyLayout;
  assert.deepEqual(outputs.slice(8, -2), old.outputs);
  assert.ok(inputs.length > old.inputs.length);
  const remapped = (state) => inputs.map((label) => state[old.inputs.indexOf(label)] ?? 0);
  const shifted = (a) => a && { ...a, outputIndex: a.outputIndex + 8 };
  assert.deepEqual(nd.pendingState, remapped(pendingState));
  assert.deepEqual(nd.currentFrameActionDetails, currentFrameActionDetails.map(shifted));
  assert.deepEqual(
    nd.experienceBuffer,
    experienceBuffer.map((s) => ({
      ...s,
      state: remapped(s.state),
      actionDetails: [null, null, null, null, ...s.actionDetails.map(shifted), null],
    })),
  );
  b.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
  b.creatureEnergy = previousEnergyForReward + 3;
  seed(() => b.brain.process(DT, null, null, null));
  const latest = nd.experienceBuffer.at(-1);
  assert.equal(latest.reward, 3);
  assert.deepEqual(latest.hidden, hiddenState);
  assert.deepEqual(latest.actionDetails.filter(Boolean), currentFrameActionDetails.map(shifted));
  assert.deepEqual(latest.actionDetails.slice(0, 4), [null, null, null, null]);
});

test('training across growth has the same gradient on old channels and no gradient on the new organ', async (t) => {
  const { b, nd, grow } = await prepared(t);
  // Use the real training kernel on two copies of the same pre-growth decisions.
  const prior = structuredClone(nd);
  b.brain._trainRecurrentPolicy(prior);
  assert.notDeepEqual(prior.biasesO, nd.biasesO);
  grow();
  const fresh = structuredClone(nd);
  b.brain._trainRecurrentPolicy(nd);
  assert.deepEqual(nd.weightsHH, prior.weightsHH);
  assert.deepEqual(nd.biasesH, prior.biasesH);
  assert.deepEqual(nd.weightsHO, [
    ...fresh.weightsHO.slice(0, 8),
    ...prior.weightsHO,
    ...fresh.weightsHO.slice(-2),
  ]);
  assert.deepEqual(nd.biasesO, [...fresh.biasesO.slice(0, 8), ...prior.biasesO, ...fresh.biasesO.slice(-2)]);
  const indices = nd.policyLayout.inputs.map((label) => prior.policyLayout.inputs.indexOf(label));
  nd.weightsIH.forEach((row, h) =>
    assert.deepEqual(
      [...row],
      indices.map((j, i) => (j < 0 ? fresh.weightsIH[h][i] : prior.weightsIH[h][j])),
    ),
  );
});

test('a lost effector is removed from every decision while surviving actions keep their original identities', async (t) => {
  const { b, nd } = await prepared(t);
  const { policyLayout: old, currentFrameActionDetails: actions, hiddenState, experienceBuffer } = nd;
  const lost = b.massPoints[1];
  assert.equal(lost.nodeType, NodeType.SWIMMER);
  assert.ok(actions.some((a) => a.outputIndex === 0));
  lost.maxAgeTicks = lost.ageTicks + 1;
  seed(() => {
    b._applyNodeAgingAndSenescence();
    b._recountNodeTypeCaches();
    b.initializeBrain();
  });
  assert.ok(!b.massPoints.includes(lost));
  assert.equal(nd.hiddenState, hiddenState);
  assert.equal(nd.experienceBuffer.length, experienceBuffer.length);
  const next = nd.policyLayout.outputs;
  assert.ok(next.length < old.outputs.length);
  const keep = (a) => a && next.includes(old.outputs[a.outputIndex]);
  const move = (a) => ({ ...a, outputIndex: next.indexOf(old.outputs[a.outputIndex]) });
  assert.deepEqual(nd.currentFrameActionDetails, actions.filter(keep).map(move));
  for (let i = 0; i < experienceBuffer.length; i++) {
    assert.deepEqual(
      nd.experienceBuffer[i].actionDetails.filter(Boolean),
      experienceBuffer[i].actionDetails.filter(keep).map(move),
    );
  }
});

test('offspring can inherit a trained recurrent weight but never the parent’s recent experiences', async (t) => {
  const { b, nd, grow } = await prepared(t);
  grow();
  const initial = nd.innatePolicy.weightsHH[0][0];
  nd.weightsHH[0][0] = initial + 0.2;
  const child = seed(() => new SoftBody(101, 100, 100, b));
  const cn = child.brain.brainNode.neuronData;
  assert.equal(cn.weightsHH[0][0], initial + 0.25 * (nd.weightsHH[0][0] - initial));
  assert.ok(cn.hiddenState.every((h) => h === 0));
  assert.equal(cn.pendingState, null);
  assert.equal(cn.previousHiddenState, null);
  assert.deepEqual(cn.experienceBuffer, []);
  assert.deepEqual(cn.currentFrameActionDetails, []);
  assert.equal(cn.rewardBaseline, 0);
});

test('incompatible history resets safely and ambiguous partial output pairs are rejected atomically', async (t) => {
  const { b, nd, grow } = await prepared(t);
  const prior = nd.experienceBuffer;
  assert.equal(remapExperience(nd, nd.policyLayout, [0], [0, 3]), false);
  assert.equal(nd.experienceBuffer, prior);
  prior.at(-1).state.pop();
  grow();
  assert.equal(b.rlBufferResetsDueToTopology, 1);
  assert.equal(nd.pendingState, null);
  assert.deepEqual(nd.experienceBuffer, []);
  assert.ok(nd.hiddenState.every((h) => h === 0));
});

test('rules 20 still clears context when channels change', async (t) => {
  const { b, nd, grow } = await prepared(t, 20);
  grow();
  assert.equal(b.rlBufferResetsDueToTopology, 1);
  assert.equal(nd.pendingState, null);
  assert.equal(nd.memoryStrength, 0);
  assert.deepEqual(nd.experienceBuffer, []);
});

test('checkpoint during growth resumes remapped decisions through the next training window exactly', async (t) => {
  const { w, b, nd, grow } = await prepared(t);
  grow();
  const snapshot = await new Response(saveStream(w)).blob();
  async function run(world) {
    for (let i = 0; i < 22; i++) world.step();
    const hash = createHash('sha256');
    for await (const block of checkpointBlocks(world)) hash.update(block);
    return hash.digest('hex');
  }
  const expected = await run(w);
  assert.ok(nd.learningUpdates > 0);
  const copy = await loadStream(snapshot.stream(), undefined, { gpu: false });
  t.after(() => copy.dispose());
  const restored = copy.population.find((o) => o.id === b.id);
  assert.equal(restored.rlBufferRemapsDueToTopology, 1);
  assert.equal(restored.brain.brainNode.neuronData.experienceBuffer.length, 4);
  assert.equal(await run(copy), expected);
});

test('a replacement neuron starts without the lost controller’s hidden state or experience', async (t) => {
  const { b: body, grow } = await prepared(t);
  body.growthGenome.newNodeTypeWeights = [{ nodeType: NodeType.NEURON, weight: 1 }];
  grow();
  assert.equal(body.massPoints.at(-1).nodeType, NodeType.NEURON);
  const old = body.brain.brainNode;
  assert.ok(old.neuronData.hiddenState.some((h) => h !== 0));
  old.maxAgeTicks = old.ageTicks + 1;
  seed(() => {
    body._applyNodeAgingAndSenescence();
    body._recountNodeTypeCaches();
    body.initializeBrain();
  });
  assert.ok(!body.massPoints.includes(old));
  const fresh = body.brain.brainNode.neuronData;
  assert.ok(fresh.hiddenState.every((h) => h === 0));
  assert.equal(fresh.pendingState, null);
  assert.deepEqual(fresh.experienceBuffer, []);
});

test('delayed credit moves with an existing organ during growth but never into a new effector or an embryo', async (t) => {
  const { w, b, nd, grow } = await prepared(t, 27);
  // Finish one real training window before forcing an emitter to bud.
  b.growthGenome.growthChancePerTick = 0;
  for (let i = 0; i < 7; i++) w.step();
  assert.ok(nd.eligibility && nd.returnPower > 0);
  const power = nd.returnPower;
  const O = nd.outputVectorSize,
    H = nd.hiddenLayerSize;
  const oldLayout = nd.policyLayout,
    e = nd.eligibility;
  const motorStart = H + O + H * H;
  const scores = e.slice(motorStart, motorStart + O * H);
  assert.ok(scores.some((x) => x !== 0));
  b.growthGenome.growthChancePerTick = 1;
  b.growthCooldownRemaining = 0;
  b.creatureEnergy = b.currentMaxEnergy;
  grow();
  assert.equal(b.rlBufferRemapsDueToTopology, 1);
  assert.deepEqual(nd.policyLayout.outputs.slice(8, -2), oldLayout.outputs);
  assert.equal(nd.returnPower, power);
  assert.deepEqual(nd.eligibility.slice(H, H + 8), new Float64Array(8));
  assert.deepEqual(nd.eligibility.slice(H + 8, H + 8 + O), e.slice(H, H + O));
  const first = H + nd.outputVectorSize + H * H;
  assert.deepEqual(nd.eligibility.slice(first, first + 8 * H), new Float64Array(8 * H));
  assert.deepEqual(nd.eligibility.slice(first + 8 * H, first + (O + 8) * H), scores);
  const child = seed(() => new SoftBody(101, 100, 100, b));
  const cn = child.brain.brainNode.neuronData;
  assert.ok(cn.inheritedLearning > 0);
  assert.equal(cn.eligibility, undefined);
  assert.equal(cn.returnPower, undefined);
  assert.equal(cn.rewardBaseline, 0);
  assert.equal(cn.learningUpdates, 0);
});
