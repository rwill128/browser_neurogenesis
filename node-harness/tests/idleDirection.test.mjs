import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { Brain } from '../../js/classes/Brain.js';
import { RLRewardStrategy } from '../../js/classes/constants.js';
import { createTemporal, LIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { recurrentInputKernel } from '../../sim-server/public/full-sim/js/classes/recurrentInput.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { inspectMotors } from '../../sim-server/public/observatory/motorView.mjs';

function setup(t) {
  const { EVOLUTION_RULES, TRANSMIT_LEARNING, LEARNING_RATE, DISCOUNT_FACTOR_GAMMA } = config;
  t.after(() => Object.assign(config, { EVOLUTION_RULES, TRANSMIT_LEARNING, LEARNING_RATE, DISCOUNT_FACTOR_GAMMA }));
  Object.assign(config, { EVOLUTION_RULES: 64, TRANSMIT_LEARNING: true, LEARNING_RATE: 0.01, DISCOUNT_FACTOR_GAMMA: 0.98 });
}

function fixture() {
  const outputs = ['7/JET', '5/SWIMMER'].flatMap((name) => [0, 1, 2, 3].map((i) => name + '/' + i));
  outputs.push('3/GRABBER_TOGGLE/0', '3/GRABBER_TOGGLE/1');
  const policyLayout = { inputs: ['organ/a/Local light', 'organ/b/Local light'], outputs };
  const temporal = createTemporal(policyLayout, { mask: LIGHT, halfLife: 4, rate: 0.1, mix: 1 });
  temporal.senses.fill(0.5);
  const d = {
    policyLayout, temporal, restingThrust: true, hiddenLayerSize: 1, inputVectorSize: 2, outputVectorSize: 10,
    weightsIH: [[0.25, 0.5]], weightsHH: [[0]], weightsHO: outputs.map((_, i) => [i % 2 ? 0 : 0.5]),
    biasesH: [0], biasesO: outputs.map(() => 0), hiddenState: [0.25], previousHiddenState: [0],
    experienceBuffer: [], maxExperienceBufferSize: 10, learningUpdates: 0, temporalUpdates: 0,
    rewardBaseline: 0, previousTransfer: 0, previousEnergyForReward: 0,
  };
  const brain = Object.assign(Object.create(Brain.prototype), {
    brainNode: { neuronData: d },
    softBody: { rewardStrategy: RLRewardStrategy.ENERGY_CHANGE, creatureEnergy: 0 },
  });
  function settle(reward, draws) {
    brain.softBody.creatureEnergy += reward;
    const log = draws.flatMap((v, i) => v === null ? [] :
      [Object.freeze({ outputIndex: i * 2, sampledAction: v, mean: 0.125, stdDev: 1.000001 })]);
    d.currentFrameActionDetails = Object.freeze(log);
    brain._updateBrainTrainingBuffer([0.5, 0.25]);
    assert.equal(d.currentFrameActionDetails, log);
    return d.experienceBuffer.at(-1).actionDetails;
  }
  return { d, brain, settle };
}

test('only the directions of idle thrust lose credit in both learners, including mixed cues', (t) => {
  setup(t);
  const { d, brain, settle } = fixture();
  const stored = settle(1, [0, 3, -1, -2, -0.5]);
  assert.deepEqual(stored.map((a) => a?.outputIndex), [0, undefined, 4, undefined, 8]);
  assert.equal(d.currentFrameActionDetails.length, 5);
  assert.equal(stored[0], d.currentFrameActionDetails[0]);
  for (const i of [0, 1, 2, 3, 4]) {
    const yaw = i === 1 || i === 3;
    for (const k of [2 * i, 2 * i + 1, 10 + i]) {
      assert.equal(d.temporal.trace[k] === 0, yaw);
      assert.equal(d.temporal.gradient[k] === 0, yaw);
    }
  }
  brain._trainRecurrentPolicy(d);
  for (const i of [0, 1, 2, 3, 4]) {
    const yaw = i === 1 || i === 3;
    for (const j of [2 * i, 2 * i + 1]) {
      assert.equal(d.biasesO[j] === 0, yaw);
      assert.equal(d.eligibility[1 + j] === 0, yaw);
    }
    assert.equal(d.temporal.weights[2 * i] === 0, yaw);
  }
});

test('idle direction cannot add noise to a late payout for a previous stroke', (t) => {
  setup(t);
  function run(yaw) {
    const { d, brain, settle } = fixture();
    const first = settle(0, [0.25, 0.875, null, null, null]);
    assert.ok(first[1]);
    brain._trainRecurrentPolicy(d);
    const credit = d.eligibility[3], trace = d.temporal.trace[2];
    assert.notEqual(credit, 0);
    assert.notEqual(trace, 0);
    d.experienceBuffer = [];
    settle(1, [-0.125, yaw, null, null, null]);
    brain._trainRecurrentPolicy(d);
    assert.equal(d.eligibility[3], 0.98 * credit);
    assert.equal(d.temporal.trace[2], 0.98 * trace);
    assert.notEqual(d.biasesO[2], 0);
    assert.notEqual(d.temporal.weights[2], 0);
    const { currentFrameActionDetails, ...learned } = d;
    return learned;
  }
  const normal = run(2);
  assert.deepEqual(run(-1.75), normal);
  const kernel = recurrentInputKernel();
  if (!kernel) return;
  const { scratch } = kernel;
  t.after(() => { kernel.scratch = scratch; });
  kernel.scratch = new Float64Array(0);
  assert.deepEqual(run(-1.75), normal);
});

test('legacy signed draws and positive thrust keep direction scores', (t) => {
  setup(t);
  const { d, settle } = fixture();
  assert.ok(settle(1, [1e-15, 1])[1]);
  config.EVOLUTION_RULES = 63;
  assert.ok(settle(1, [-0.5, 1])[1]);
  config.EVOLUTION_RULES = 64;
  delete d.restingThrust;
  assert.ok(settle(1, [-0.5, 1])[1]);
});

test('a real idle sample survives inspection, a mid-window save and subsequent training', async (t) => {
  // The opening command and its stored representation are shared by 63 and 64.
  const w = await createBasin({ seed: 7319, gpu: false, rules: 63, scale: 1 });
  t.after(() => w.dispose());
  await w.step();
  const prior = config.EVOLUTION_RULES;
  t.after(() => { config.EVOLUTION_RULES = prior; });
  const body = w.population.find((b) => inspectMotors(b).some((r) => r.choice && r.command === 0));
  const read = (bytes) => decodeBody(bytes, w.state, 64);
  const b = read(encodeBody(body));
  config.EVOLUTION_RULES = 64;
  const commands = (subject) => inspectMotors(subject).map(({ choice, command }) => ({ choice, command }));
  assert.deepEqual(commands(b), commands(body));
  const data = (subject) => subject.brain.brainNode.neuronData;
  const idle = data(b).currentFrameActionDetails.find((a) =>
    a.sampledAction <= 0 && /\/(SWIMMER|JET)\/0$/.test(data(b).policyLayout.outputs[a.outputIndex]));
  function advance(subject) {
    subject.creatureEnergy -= 0.01;
    subject.brain.process(DT, w.state.fluidField, w.state.nutrientField, w.state.lightField);
    subject.absoluteAgeTicks++;
  }
  advance(b);
  const batch = data(b).experienceBuffer[0].actionDetails;
  assert.ok(batch[idle.outputIndex / 2]);
  assert.equal(batch[idle.outputIndex / 2 + 1], null);
  const restored = read(encodeBody(b));
  for (let i = 0; i < 10; i++) {
    advance(b);
    advance(restored);
  }
  assert.ok(data(b).learningUpdates && data(b).eligibility);
  assert.deepEqual(encodeBody(restored), encodeBody(b));
});
