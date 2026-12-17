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
    assert.deepEqual(d.rawOutputs, outputs);
    assert.equal(d.memoryStrength, Math.sqrt(hidden.reduce((s, h) => s + h * h, 0) / hidden.length));
  }
});

test('all effectors keep their labeled Gaussian draws and rows across skipped node and grabber commands', t => {
  const { TRANSMIT_LEARNING, SENSORY_CONTROL } = config;
  t.after(() => Object.assign(config, { TRANSMIT_LEARNING, SENSORY_CONTROL }));
  Object.assign(config, { TRANSMIT_LEARNING: true, SENSORY_CONTROL: true });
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
