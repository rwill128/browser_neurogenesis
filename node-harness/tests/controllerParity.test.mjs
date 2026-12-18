import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import config from '../../js/config.js';
import { Brain } from '../../js/classes/Brain.js';
import { NodeType as N } from '../../js/classes/constants.js';
import { addVectors, multiplyMatrixVector, sampleGaussian, sigmoid, logPdfGaussian } from '../../js/utils.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

test('dense observations and fused recurrent layers preserve every sensor and the original reduction order', async t => {
  const original = config.NUMERIC_POLICY_INPUTS;
  const w = await createBasin({ scale: 1, gpu: false, seed: 1321 });
  t.after(() => { config.NUMERIC_POLICY_INPUTS = original; w.dispose(); });
  for (let i = 0; i < 12; i++) w.step();
  const actors = w.population.filter(b => b.brain.brainNode);
  assert.ok(actors.length > 0);
  for (const { brain } of actors) {
    const d = brain.brainNode.neuronData;
    const change = d.previousEnergyChangeForNN;
    const read = () => brain._gatherBrainInputs(w.fluid, w.state.nutrientField, w.state.lightField);
    config.NUMERIC_POLICY_INPUTS = false;
    const labeled = read();
    assert.deepEqual(d.currentFrameInputVectorWithLabels.map(x => x.value), labeled);
    config.NUMERIC_POLICY_INPUTS = true;
    d.previousEnergyChangeForNN = change;
    const input = read();
    assert.deepEqual(input, labeled);
    assert.equal(d.currentFrameInputVectorWithLabels.length, 0);
    const previous = d.hiddenState;
    const linear = addVectors(multiplyMatrixVector(d.weightsIH, input), d.biasesH);
    const recurrent = multiplyMatrixVector(d.weightsHH, previous);
    const hidden = linear.map((v, i) => 0.65 * previous[i] + 0.35 * Math.tanh(v + recurrent[i]));
    const outputs = addVectors(multiplyMatrixVector(d.weightsHO, hidden), d.biasesO);
    brain._propagateBrainOutputs(input);
    assert.equal(d.previousHiddenState, previous);
    assert.deepEqual(d.hiddenState, hidden);
    // Adapted receptor changes contribute independently to means. Scales
    // and the core's inputs, hidden state and reduction order stay unchanged.
    if (d.temporal) {
      const { senses, slots, weights, products } = d.temporal;
      const width = slots.length;
      // Independent scalar expansion, including group normalization.
      const features = products?.map(([id, ...signed]) => {
        const sums = [0, 0];
        signed.forEach((key, j) => {
          sums[j % 2] += Math.sign(key) * senses[2 * width + Math.abs(key) - 1];
        });
        return sums[0] * sums[1] * (id < 0 ? 1 : Math.sqrt(15 / 72));
      });
      if (features && outputs.length) {
        const gain = Math.max(1, Math.sqrt(features.reduce((sum, v) => sum + v * v, 0)));
        for (let j = 0; j < features.length; j++) {
          features[j] /= gain;
          assert.equal(senses[3 * width + j], features[j]);
        }
      }
      for (let i = 0; i < outputs.length; i += 2) {
        let change = 0;
        for (let j = 0; j < width; j++) change += senses[2 * width + j] * weights[i / 2 * width + j];
        outputs[i] += change;
        if (features) {
          const row = outputs.length / 2 * width + i / 2 * features.length;
          outputs[i] += features.reduce((sum, value, j) => sum + value * weights[row+j], 0);
        }
      }
    }
    assert.deepEqual(d.rawOutputs, outputs);
    assert.equal(d.memoryStrength, Math.sqrt(hidden.reduce((s, h) => s + h * h, 0) / hidden.length));
  }
});

test('rules 60 effectors keep their labeled Gaussian draws and rows across skipped node and grabber commands', t => {
  const { TRANSMIT_LEARNING, SENSORY_CONTROL, EVOLUTION_RULES } = config;
  t.after(() => Object.assign(config, { TRANSMIT_LEARNING, SENSORY_CONTROL, EVOLUTION_RULES }));
  Object.assign(config, { TRANSMIT_LEARNING: true, SENSORY_CONTROL: true, EVOLUTION_RULES: 60 });
  const points = [N.PREDATOR, N.EATER, N.EMITTER, N.JET, N.SWIMMER, N.REPULSOR, N.ATTRACTOR, N.EATER, N.EMITTER]
    .map((nodeType, i) => ({ nodeType, i, canBeGrabber: i === 0 || i === 3, dyeColor: [], jetData: {} }));
  const d = { rawOutputs: Array.from({ length: 38 }, (_, i) => (i % 9) - 4.125) };
  const brain = Object.create(Brain.prototype);
  brain.heading = 0.426;
  brain.brainNode = { neuronData: d };
  brain.softBody = {
    massPoints: points,
    _shouldEvaluatePointActuation: (p, channel) => channel === 'grabber' ? p.i !== 0 : p.i !== 1 && p.i !== 8,
  };
  const draws = [
    [0, 'Emitter @P2 Red'], [2, 'Emitter @P2 Green'], [4, 'Emitter @P2 Blue'], [6, 'Emitter @P2 Exertion'],
    [16, 'Swimmer @P4 Magnitude'], [18, 'Swimmer @P4 Direction'], [22, 'Eater @P7 Exertion'],
    [24, 'Predator @P0 Exertion'], [26, 'Jet @P3 Magnitude'], [28, 'Jet @P3 Direction'],
    [30, 'Attractor @P6 Exertion'], [32, 'Repulsor @P5 Exertion'], [36, 'Grabber @P3 Toggle'],
  ];
  const expected = withRandomSource(mulberry32(97), () => draws.map(([outputIndex, label]) => {
    const mean = d.rawOutputs[outputIndex], raw = d.rawOutputs[outputIndex + 1];
    const logScale = Math.max(-3, Math.min(1, raw));
    const stdDev = Math.exp(logScale) + 1e-6;
    const sampledAction = sampleGaussian(mean, stdDev);
    return { mean, stdDev, sampledAction, logProb: logPdfGaussian(sampledAction, mean, stdDev),
      outputIndex, scaleClamped: logScale !== raw, label };
  }));
  withRandomSource(mulberry32(97), () => brain._applyBrainActionsToPoints(1 / 60));
  assert.deepEqual(d.currentFrameActionDetails, expected);
  const value = i => expected[i].sampledAction;
  assert.deepEqual(points[2].dyeColor, [0, 1, 2].map(i => sigmoid(value(i)) * 255));
  assert.equal(points[4].swimmerActuation.angle, value(5) + brain.heading);
  assert.equal(points[3].jetData.currentAngle, value(9) + brain.heading);
  assert.equal(points[3].isGrabbing, sigmoid(value(12)) > 0.5);
  assert.equal(points[0].isGrabbing, undefined);
  assert.equal(points[1].currentExertionLevel, undefined);
});

for (const rules of [26, 27]) test('blocked input gradients match scalar accumulation with idle tails, rules ' + rules, t => {
  const { LEARNING_RATE, DISCOUNT_FACTOR_GAMMA, EVOLUTION_RULES } = config;
  t.after(() => Object.assign(config, { LEARNING_RATE, DISCOUNT_FACTOR_GAMMA, EVOLUTION_RULES }));
  Object.assign(config, { LEARNING_RATE: 0.01, DISCOUNT_FACTOR_GAMMA: 0.81, EVOLUTION_RULES: rules });
  const brain = Object.create(Brain.prototype);
  const H = 5, I = 17, means = [0.3, -0.5, 0.125, 0.4, -0.37];
  const zeros = n => Array(n).fill(0);
  for (const n of [2, 4, 5, 9, 10, 11, 17, 32]) for (const idle of [0, 1, n]) {
    // Zero hidden states and a zero recurrence matrix isolate the leaky
    // derivative. Small actions keep the global norm below the clipping limit.
    const batch = Array.from({ length: n }, (_, i) => ({
      state: Array.from({ length: I }, (_, j) => Math.sin(i * 2.25 + j)),
      reward: i % 4 - 1.125,
      prior: zeros(H), hidden: zeros(H),
      actionDetails: [i >= n - idle || (i % 3 === 1 && i !== n - idle - 1) ? null :
        { mean: 0, stdDev: 1, sampledAction: (i % 7 - 2.5) * 0.05, scaleClamped: true }],
    }));
    const d = {
      hiddenLayerSize: H, inputVectorSize: I, outputVectorSize: 2, experienceBuffer: batch,
      weightsHH: Array.from({ length: H }, () => zeros(H)), weightsHO: [means.slice(), zeros(H)],
      weightsIH: Array.from({ length: H }, () => new Float64Array(I)),
      biasesH: zeros(H), biasesO: zeros(2), rewardBaseline: 0, learningUpdates: 0,
    };
    const returns = brain.calculateDiscountedRewards(batch.map(step => step.reward), config.DISCOUNT_FACTOR_GAMMA);
    const rms = Math.sqrt(returns.reduce((s, g) => s + g * g, 0) / n);
    const expected = Array.from({ length: H }, () => new Float64Array(I));
    const carry = zeros(H);
    for (let i = n - 1; i >= 0; i--) {
      const { state, actionDetails: [action] } = batch[i];
      const target = rules >= 27 ? returns[i] + batch[i].reward : returns[i];
      const dMean = action ? target / (rms + 1e-6) * action.sampledAction : 0;
      for (let h = 0; h < H; h++) {
        const gradient = carry[h] + dMean * means[h];
        for (let j = 0; j < I; j++) expected[h][j] += gradient * 0.35 * state[j];
        carry[h] = 0.65 * gradient;
      }
    }
    const active = batch.filter(x => x.actionDetails[0]).length;
    const divisor = rules >= 27 ? Math.min(n/4, Math.max(1, active)) : n;
    for (const row of expected) for (let j = 0; j < I; j++) row[j] *= config.LEARNING_RATE / divisor;
    brain._trainRecurrentPolicy(d);
    assert.deepEqual(d.weightsIH, expected, 'window ' + n + ' idle tail ' + idle);
    assert.equal(d.learningUpdates, idle === n ? 0 : 1);
  }
});
