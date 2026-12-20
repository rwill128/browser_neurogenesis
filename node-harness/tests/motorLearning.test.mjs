import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { NodeType, RLRewardStrategy } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createTemporal, LIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { recurrentInputKernel } from '../../sim-server/public/full-sim/js/classes/recurrentInput.mjs';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { motorChoice } from '../../sim-server/public/observatory/motorChoice.mjs';

function configure(t) {
  const keys = ['EVOLUTION_RULES', 'EXPLORATION_SEED', 'TRANSMIT_LEARNING', 'SENSORY_CONTROL', 'LEARNING_RATE'];
  const saved = new Map(keys.filter(k => Object.hasOwn(config, k)).map(k => [k, config[k]]));
  t.after(() => {
    for (const key of keys) {
      if (saved.has(key)) config[key] = saved.get(key);
      else delete config[key];
    }
  });
  Object.assign(config, { TRANSMIT_LEARNING: true, SENSORY_CONTROL: true, LEARNING_RATE: .01 });
}

// One actual Gaussian decision on the last tick of a two-tick batch.
// The next batch has no new decisions. A delayed payment can reach
// learning only through the two traces saved by the first batch.
function trial(role, seed, rules, delayed, boundary = false) {
  Object.assign(config, { EVOLUTION_RULES: rules, EXPLORATION_SEED: seed });
  const grip = role === 'GRABBER_TOGGLE';
  const motor = {
    nodeType: grip ? NodeType.PHOTOSYNTHETIC : NodeType[role],
    policyOrigin: 'locus/1/0', canBeGrabber: grip, jetData: {},
  };
  const inputs = ['organ/a/Local light', 'organ/b/Local light'];
  const outputs = Array.from({ length: grip ? 2 : 4 }, (_, i) =>
    [motor.policyOrigin, motor.nodeType, role, i].join('/'));
  const policyLayout = { inputs, outputs };
  const weightsHO = outputs.map((_, i) => i % 2 ? [0, 0] : [.2, -.1]);
  const biasesO = outputs.map((_, i) => i % 2 ? -.25 : .15);
  if (boundary) {
    // Anchor the first draw at exactly zero without rewriting a sample.
    weightsHO[0].fill(0);
    biasesO[0] = -motorNoise(2, 1, 1, motorKeys(outputs)[0]) * (Math.exp(-.25) + 1e-6);
  }
  const d = {
    restingThrust: true, policyLayout, hiddenLayerSize: 2, inputVectorSize: 2, outputVectorSize: outputs.length,
    weightsIH: [[.2, .1], [-.2, .3]], weightsHH: [[.2, .1], [0, .1]], biasesH: [0, .1],
    weightsHO, biasesO, hiddenState: [0, 0], innatePolicy: structuredClone({ weightsHO, biasesO }),
    temporal: createTemporal(policyLayout, { mask: LIGHT, halfLife: 4, rate: .1, mix: 2, creditDecay: .96 }),
    commandFeedback: new Float64Array(outputs.length / 2),
    experienceBuffer: [], maxExperienceBufferSize: 2, framesSinceLastTrain: 0,
    learningUpdates: 0, temporalUpdates: 0, rewardBaseline: 0, returnPower: 1,
  };
  const brainNode = { nodeType: NodeType.NEURON, neuronData: d };
  const body = {
    id: 1, absoluteAgeTicks: 0, massPoints: [motor, brainNode],
    rewardStrategy: RLRewardStrategy.ENERGY_CHANGE, creatureEnergy: 10, currentMaxEnergy: 20,
    _shouldEvaluatePointActuation() { return this.absoluteAgeTicks === 1; },
  };
  const brain = body.brain = Object.assign(Object.create(Brain.prototype), {
    softBody: body, brainNode, heading: .2, _gatherBrainInputs: () => body.absoluteAgeTicks ? [.8, .1] : [.2, .5],
  });
  function step() {
    brain.process(1 / 60);
    body.absoluteAgeTicks++;
  }
  step();
  step();
  const log = d.currentFrameActionDetails;
  assert.equal(log.length, grip ? 1 : 2);
  const draw = log[0].sampledAction, command = grip ? motor.isGrabbing : motor.currentExertionLevel;
  if (!grip) {
    const choice = motorChoice(body, motor);
    assert.equal(choice[0], command);
    assert.equal(choice[2], log[1].sampledAction + brain.heading);
  }
  // Keep the exact inspector samples intact through settlement and training.
  log.forEach(Object.freeze);
  Object.freeze(log);
  if (!delayed) body.creatureEnergy++;
  step();
  assert.equal(d.lastReward, delayed ? 0 : 1);
  assert.equal(d.currentFrameActionDetails.length, 0);
  assert.ok(d.eligibility[2] && d.eligibility[3] && d.temporal.trace[0]);
  if (delayed) {
    assert.equal(d.learningUpdates, 0);
    assert.equal(d.temporalUpdates, 0);
    body.creatureEnergy++;
    step();
    step();
  }
  assert.equal(d.learningUpdates, 1);
  assert.equal(d.temporalUpdates, 1);
  return { d, command, draw };
}

const pairs = [
  ['JET', 2, 6, 0],
  ['SWIMMER', 7, 8, 0],
  ['GRABBER_TOGGLE', 1, 5, false],
  ['GRABBER_TOGGLE', 2, 14, true],
];

for (const delayed of [false, true]) {
  test('equal idle thrust and grip states learn alike from ' + (delayed ? 'delayed' : 'immediate') + ' feedback', t => {
    configure(t);
    for (const [role, i, j, command] of pairs) {
      const a = trial(role, i, 112, delayed), b = trial(role, j, 112, delayed);
      assert.equal(a.command, command);
      assert.equal(b.command, command);
      assert.notEqual(a.draw, b.draw);
      assert.deepEqual(a.d, b.d);
      // The mean is positive. A paid off/rest choice lowers it and
      // increases spread. A paid grip-on choice has the opposite sign.
      const sign = command ? 1 : -1;
      assert.equal(Math.sign(a.d.biasesO[0] - .15), sign);
      assert.equal(Math.sign(a.d.biasesO[1] + .25), -sign);
      assert.equal(Math.sign(a.d.temporal.weights[0]), sign);
      if (command === 0) {
        assert.equal(a.d.biasesO[2], .15);
        assert.equal(a.d.biasesO[3], -.25);
        assert.equal(a.d.temporal.trace[2], 0);
      }
      const old = trial(role, i, 111, delayed), other = trial(role, j, 111, delayed);
      assert.equal(old.draw, a.draw);
      assert.equal(other.draw, b.draw);
      assert.notDeepEqual(old.d.biasesO, other.d.biasesO);
      assert.notDeepEqual(old.d.temporal.weights, other.d.temporal.weights);
    }
  });
}

test('zero effort shares the resting score while positive thrust retains both original draws', t => {
  configure(t);
  const zero = trial('JET', 2, 112, false, true), idle = trial('JET', 6, 112, false, true);
  assert.equal(zero.draw, 0);
  assert.ok(idle.draw < 0);
  assert.deepEqual(zero.d, idle.d);
  const a = trial('JET', 0, 112, false), b = trial('JET', 4, 112, false);
  assert.ok(a.command > 0 && b.command > 0 && a.command !== b.command);
  assert.notDeepEqual(a.d.biasesO, b.d.biasesO);
  assert.notDeepEqual(a.d.temporal.weights, b.d.temporal.weights);
  assert.deepEqual(a, trial('JET', 0, 111, false));
});

test('paired SIMD and scalar training agree on censored scores and subsequent silent batches', t => {
  const kernel = recurrentInputKernel();
  if (!kernel) return t.skip('WebAssembly SIMD unavailable');
  configure(t);
  const { scratch, paired } = kernel;
  t.after(() => Object.assign(kernel, { scratch, paired }));
  let calls = 0;
  kernel.paired = (...args) => { calls++; return paired(...args); };
  for (const [role, seed] of pairs) {
    for (const delayed of [false, true]) {
      const before = calls;
      const observed = trial(role, seed, 112, delayed);
      assert.ok(calls > before);
      kernel.scratch = new Float64Array(0);
      assert.deepEqual(trial(role, seed, 112, delayed), observed);
      kernel.scratch = scratch;
    }
  }
});
