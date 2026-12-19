import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, MovementType, RLRewardStrategy } from '../../js/classes/constants.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

import { CONTACT, createTemporal, temporalUnits } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';

class Triangle extends SoftBody {
  createShape(x, y) {
    this.blueprintPoints = [N.NEURON, N.SWIMMER, N.EATER].map((nodeType, i) => ({
      nodeType, relX: [0, 6, 3][i], relY: i === 2 ? 5 : 0, mass: 1, radius: 1,
      neuronDataBlueprint: i === 0 ? { hiddenLayerSize: 5 } : null,
      movementType: MovementType.NEUTRAL, canBeGrabber: i === 2, dyeColor: [0, 0, 0],
      activationIntervalGene: 1, predatorRadiusGene: 2,
    }));
    this.blueprintSprings = [0, 1, 2].map(i => ({
      p1Index: i, p2Index: (i + 1) % 3, restLength: 6, activationIntervalGene: 1,
    }));
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
  }
}

function trial(t, run, overrides = {}) {
  const settings = {
    TRANSMIT_LEARNING: true, RECURRENT_LEARNING: true, SENSORY_CONTROL: true,
    GLOBAL_MUTATION_RATE_MODIFIER: 0, VARY_ANATOMY: false, RLRewardStrategy_MUTATION_CHANCE: 0,
    TRAINING_INTERVAL_FRAMES: 4, LEARNING_RATE: 0.01, DISCOUNT_FACTOR_GAMMA: 0.95, ...overrides,
  };
  const saved = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => Object.assign(config, saved));
  withRandomSource(mulberry32(971), () => {
    const b = new Triangle(1, 100, 100);
    b.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
    run(b, b.brain.brainNode.neuronData, () => b.brain.process(1 / 60, null, null, null));
  });
}

test('an organ observation affects a later decision after the stimulus has disappeared', t => {
  trial(t, (body, nd, step) => {
    const tip = body.massPoints[2];
    tip.reefContact = { id: 1, pressure: 0.9, nx: 1, ny: 0, fixed: true, gripped: false };
    step();
    assert.equal(nd.pendingState.length, nd.policyLayout.inputs.length);
    assert.equal(nd.pendingState.length, config.NEURAL_INPUT_SIZE_BASE + 3 + 2 + 3 * ORGAN_INPUTS);
    const contact = nd.policyLayout.inputs.findLastIndex(key => key.endsWith('/Contact'));
    assert.ok(nd.pendingState[contact] > 0);
    const withContact = nd.pendingState.slice();
    tip.reefContact = null;
    step();
    assert.equal(nd.pendingState[contact], 0);
    const result = nd.rawOutputs.slice();
    // Replay the same inputs without the earlier contact, using identical weights.
    nd.hiddenState.fill(0);
    withContact[contact] = 0;
    body.brain._propagateBrainOutputs(withContact);
    body.brain._propagateBrainOutputs(nd.pendingState);
    assert.ok(result.some((v, i) => Math.abs(v - nd.rawOutputs[i]) > 1e-7));
    assert.ok(nd.memoryStrength > 0 && nd.memoryStrength <= 1);
  });
});

test('backpropagation through idle context agrees with finite differences of the final action likelihood', t => {
  trial(t, (body, nd) => {
    const brain = body.brain;
    const states = Array.from({ length: 4 }, () => Array(nd.inputVectorSize).fill(0));
    states[0][0] = 0.8; // Only the first tick carries this cue. Only the last takes an action.
    const steps = states.map(state => {
      brain._propagateBrainOutputs(state);
      return { state, prior: nd.previousHiddenState, hidden: nd.hiddenState, actionDetails: [], reward: 0 };
    });
    const mean = nd.rawOutputs[0], stdDev = Math.exp(nd.rawOutputs[1]) + 1e-6;
    const sampledAction = mean + 0.42 * stdDev;
    steps[3].reward = 1;
    steps[3].actionDetails[0] = { mean, stdDev, sampledAction };
    const objective = () => {
      nd.hiddenState = Array(nd.hiddenLayerSize).fill(0);
      for (const x of states) brain._propagateBrainOutputs(x);
      const sigma = Math.exp(nd.rawOutputs[1]) + 1e-6;
      const z = (sampledAction - nd.rawOutputs[0]) / sigma;
      return (-Math.log(sigma) - z * z / 2) / (4 * (0.5 + 1e-6));
    };
    const checks = [[nd.weightsIH[0], 0], [nd.weightsHH[0], 1], [nd.weightsHO[0], 0], [nd.biasesO, 1]];
    const expected = checks.map(([row, i]) => {
      const initial = row[i], eps = 1e-5;
      row[i] = initial + eps;
      const plus = objective();
      row[i] = initial - eps;
      const minus = objective();
      row[i] = initial;
      return { initial, slope: (plus - minus) / (2 * eps) };
    });
    nd.experienceBuffer = steps;
    brain.updateBrainPolicy();
    assert.equal(nd.learningUpdates, 1);
    checks.forEach(([row, i], j) => {
      const { initial, slope } = expected[j];
      assert.ok(Math.abs(slope) > 1e-8);
      assert.ok(Math.abs((row[i] - initial) / config.LEARNING_RATE - slope) < 1e-7);
    });
  }, { DISCOUNT_FACTOR_GAMMA: 0 });
});

test('a later energy gain reinforces the preceding decision through cooldown and ignores a transfer to offspring', t => {
  trial(t, (body, nd, step) => {
    step();
    const decision = nd.currentFrameActionDetails[0], before = nd.biasesO[decision.outputIndex];
    for (const p of body.massPoints) p.actuationCooldownByChannel = { node: 20, grabber: 20 };
    body.energyTransferredToOffspring = 20;
    body.creatureEnergy -= 20;
    step();
    assert.equal(nd.lastReward, 0);
    step();
    step();
    body.energyGainedFromPhotosynthesisThisTick = 3;
    body.creatureEnergy += 3;
    step();
    assert.equal(nd.lastReward, 3);
    assert.equal(nd.currentFrameActionDetails.length, 0);
    assert.ok((nd.biasesO[decision.outputIndex] - before) * (decision.sampledAction - decision.mean) > 0);
  });
});

test('recurrent weights transfer partially while memory and reward history reset at birth and after organ loss', t => {
  trial(t, (body, nd, step) => {
    for (let i = 0; i < 101; i++) {
      body.creatureEnergy += Math.sin(i);
      step();
      assert.ok(nd.hiddenState.every(h => Number.isFinite(h) && Math.abs(h) <= 1));
    }
    assert.ok(nd.learningUpdates >= 20);
    assert.ok(nd.weightsHH.every(row => row.reduce((s, w) => s + Math.abs(w), 0) <= 0.9800001));
    const child = new SoftBody(2, 120, 150, body);
    const cn = child.brain.brainNode.neuronData;
    assert.notDeepEqual(nd.weightsHH, nd.innatePolicy.weightsHH);
    for (let h = 0; h < nd.hiddenLayerSize; h++) {
      nd.weightsHH[h].forEach((value, j) => {
        const initial = nd.innatePolicy.weightsHH[h][j];
        assert.equal(cn.weightsHH[h][j], initial + (value - initial) * 0.25);
      });
    }
    assert.ok(cn.hiddenState.every(h => h === 0));
    assert.equal(cn.previousHiddenState, null);
    assert.equal(cn.rewardBaseline, 0);
    assert.equal(cn.pendingState, null);
    const end = nd.weightsIH[0].slice(-ORGAN_INPUTS);
    body.massPoints[1].maxAgeTicks = 1;
    body._applyNodeAgingAndSenescence();
    body._recountNodeTypeCaches();
    body.initializeBrain();
    assert.deepEqual(nd.weightsIH[0].slice(-ORGAN_INPUTS), end);
    assert.equal(nd.pendingState, null);
    assert.equal(nd.memoryStrength, 0);
    assert.ok(nd.hiddenState.every(h => h === 0));
  });
});

test('recycled observations stay private and survive until their last training update', t => {
  trial(t, (body, nd, step) => {
    const other = new Triangle(2, 112, 120);
    other.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
    const owners = new Map();
    const observed = new Map();
    let reused = 0;
    const d = other.brain.brainNode.neuronData;
    const diagnostic = body.brain._gatherBrainInputs(null, null, null);
    const saved = diagnostic.slice();
    const train = body.brain._trainRecurrentPolicy.bind(body.brain);
    body.brain._trainRecurrentPolicy = data => {
      for (const entry of data.experienceBuffer) assert.deepEqual(entry.state, observed.get(entry.state));
      train(data);
    };
    for (let i = 1; i <= 25; i++) {
      body.creatureEnergy = i + 10;
      other.creatureEnergy = i + 80;
      step();
      other.brain.process(1 / 60, null, null, null);
      for (const state of [nd, d]) {
        const current = state.pendingState;
        assert.notEqual(current, diagnostic);
        if (owners.has(current)) {
          assert.equal(owners.get(current), state);
          reused++;
        }
        owners.set(current, state);
        assert.equal(new Set([current, ...state.experienceBuffer.map(e => e.state)]).size,
          state.experienceBuffer.length + 1);
        for (const entry of state.experienceBuffer) assert.deepEqual(entry.state, observed.get(entry.state));
        observed.set(current, current.slice());
      }
    }
    assert.ok(reused > 20);
    assert.deepEqual(diagnostic, saved);
  }, { NUMERIC_POLICY_INPUTS: true });
});

test('a settled contact learns from an earlier sample and survives birth but its sensory history does not', t => {
  trial(t, (body, nd, step) => {
    const gene = { mask: CONTACT, rate: 0.12, halfLife: 2 };
    assert.ok(nd.temporal && nd.temporal.weights.every(v => v === 0));
    body.temporalGene = { ...gene };
    nd.temporal = createTemporal(nd.policyLayout, gene);
    const { slots, senses, weights, trace } = nd.temporal;
    const where = slots.findLastIndex(i => nd.policyLayout.inputs[i].endsWith('/Contact'));
    assert.ok(where >= 0 && temporalUnits(nd) > 0);
    const tip = body.massPoints[2];
    step();
    tip.reefContact = { id: 1, pressure: 0.9, nx: 1, ny: 0, fixed: true, gripped: false };
    step();
    const choice = nd.currentFrameActionDetails[0], offset = choice.outputIndex / 2 * slots.length + where;
    const residual = choice.sampledAction - choice.mean;
    const response = senses[2 * slots.length + where];
    assert.ok(response > 0 && residual !== 0);
    tip.reefContact = null;
    for (const p of body.massPoints) p.actuationCooldownByChannel = { node: 20, grabber: 20 };
    step();
    assert.ok(senses[2 * slots.length + where] < 0);
    assert.equal(trace[offset], residual * response);
    assert.equal(nd.temporalUpdates, 0);
    step();
    body.creatureEnergy += 1;
    step();
    assert.equal(nd.temporalUpdates, 1);
    assert.ok(weights[offset] * residual > 0);
    assert.equal(nd.currentFrameActionDetails.length, 0);
    const release = snapshotPolicy(nd);
    for (const [i, donor] of [undefined, unpackPolicy(release)].entries()) {
      const child = new SoftBody(2 + i, 120, 150, body, false, donor);
      const cn = child.brain.brainNode.neuronData, copy = cn.temporal;
      assert.deepEqual(copy.gene, gene);
      assert.deepEqual(copy.weights, weights.map(v => v * 0.25));
      assert.equal(cn.inheritedTemporalChanges, weights.filter(Boolean).length);
      assert.equal(cn.temporalUpdates, 0);
      assert.ok(copy.trace.every(v => v === 0) && copy.gradient.every(v => v === 0));
      assert.deepEqual(copy.senses, createTemporal(cn.policyLayout, gene).senses);
      assert.equal(cn.pendingState, null);
    }
    const learned = weights.slice();
    config.LEARNING_RATE = 0;
    for (let i = 0; i < 8; i++) {
      body.creatureEnergy -= 0.1;
      step();
    }
    assert.deepEqual(nd.temporal.weights, learned);
    assert.ok(trace.every(x => x === 0));
  }, { EVOLUTION_RULES: 33 });
});

test('the inherited integration time survives loss of the last neural cell, with no surviving learned links', t => {
  trial(t, (body, nd) => {
    const original = { ...body.temporalGene };
    nd.temporal.weights.fill(0.3);
    const lost = body.brain.brainNode;
    lost.ageTicks = lost.maxAgeTicks - 1;
    body._applyNodeAgingAndSenescence();
    body._recountNodeTypeCaches();
    body.initializeBrain();
    assert.equal(body.brain.brainNode, null);
    assert.deepEqual(body.exportBlueprint().temporalGene, original);
    for (let id = 1; id <= 2; id++) {
      const copy = new SoftBody(id, 100, 100, body);
      const fresh = copy.brain.brainNode.neuronData;
      assert.deepEqual(copy.temporalGene, original);
      assert.notEqual(copy.temporalGene, body.temporalGene);
      assert.deepEqual(fresh.temporal.gene, original);
      assert.equal(fresh.inheritedParameters, 0);
      assert.ok(fresh.temporal.weights.every(w => w === 0));
    }
  }, { EVOLUTION_RULES: 33 });
});

test('the energy sensor sees the full charge and the preceding action keeps just its own cost', t => {
  trial(t, (body, nd, step) => {
    body.autonomousInvestment = 12;
    body.energyTransferredToOffspring = 10;
    step(); // No feedback for expenditure before the first observation.
    assert.equal(nd.lastInvestment, undefined);
    body.creatureEnergy -= 27;
    body.autonomousInvestment += 5;
    body.energyTransferredToOffspring += 20;
    const reserves = body.creatureEnergy;
    step();
    assert.equal(body.creatureEnergy, reserves);
    assert.equal(nd.previousEnergyChangeForNN, -27);
    assert.equal(nd.lastReward, -2);
    assert.equal(nd.experienceBuffer.at(-1).reward, -2);
    assert.deepEqual(nd.lastInvestment, {age: body.absoluteAgeTicks, change:-27, gift:20, cost:5, feedback:-2});
    const paid = nd.lastInvestment;
    body.creatureEnergy += 1;
    step();
    assert.equal(nd.lastReward, 1);
    assert.equal(nd.lastInvestment, paid);
  }, { EVOLUTION_RULES: 98 });
});

test('full reserves quiet both learners without discarding a score that can still earn a later loss', t => {
  trial(t, (body, nd, step) => {
    body.creatureEnergy = body.currentMaxEnergy;
    nd.rewardBaseline = 2;
    nd.returnPower = 1;
    const tip = body.massPoints[2];
    nd.temporal = createTemporal(nd.policyLayout, { mask: CONTACT, rate: 0.12, halfLife: 2 });
    const before = nd.biasesO.slice();
    step();
    tip.reefContact = { id: 1, pressure: 0.9, nx: 1, ny: 0, fixed: true, gripped: false };
    step();
    assert.equal(nd.lastForecast, 0);
    assert.equal(nd.lastReward, 0);
    const chosen = nd.currentFrameActionDetails[0];
    assert.ok(chosen);
    for (const p of body.massPoints) p.actuationCooldownByChannel = { node: 20, grabber: 20 };
    step();
    step();
    step();
    assert.equal(nd.learningUpdates, 0);
    assert.deepEqual(nd.biasesO, before);
    assert.ok(nd.temporal.weights.every(v => v === 0));
    assert.ok(nd.eligibility.some(v => v !== 0));
    assert.ok(nd.temporal.trace.some(v => v !== 0));
    assert.equal(nd.rewardBaseline, 1.96);
    // The learner keeps its usual scale even as all signed errors vanish.
    let raw = 0;
    const returns = [];
    for (let i = 0; i < 4; i++) returns.unshift(raw = -2 + 0.95 * raw);
    assert.equal(nd.returnPower, 0.9 + 0.1 * (returns.reduce((s, v) => s + v * v, 0) / 4));
    assert.equal(nd.lastAvgNormalizedReward, 0);
    body.creatureEnergy -= 1;
    step();
    assert.equal(nd.lastReward, -1);
    assert.equal(nd.lastForecast, 0);
    assert.equal(nd.pendingForecast, 1);
    step();
    step();
    step();
    assert.equal(nd.currentFrameActionDetails.length, 0);
    assert.equal(nd.learningUpdates, 1);
    assert.notDeepEqual(nd.biasesO, before);
    assert.ok(nd.temporal.weights.some(v => v !== 0));
  }, { EVOLUTION_RULES: 101 });
});

test('a changing storage limit, a newly paid investment and a negative baseline cannot rewrite an issued forecast', t => {
  trial(t, (body, nd, step) => {
    body.creatureEnergy = body.currentMaxEnergy - 0.25;
    nd.rewardBaseline = 1;
    step();
    assert.equal(nd.pendingForecast, 0.25);
    body.currentMaxEnergy += 100;
    body.creatureEnergy -= 5;
    body.autonomousInvestment = 7;
    step();
    assert.equal(nd.lastForecast, 0.25);
    assert.equal(nd.lastReward, 2);
    assert.equal(nd.experienceBuffer[0].forecast, 0.25);
    assert.equal(nd.pendingForecast, 1);
    body.creatureEnergy = body.currentMaxEnergy;
    nd.rewardBaseline = -0.4;
    step();
    assert.equal(nd.lastForecast, 1);
    assert.equal(nd.pendingForecast, -0.4);
    step();
    assert.equal(nd.experienceBuffer.at(-1).forecast, -0.4);
  }, { EVOLUTION_RULES: 101 });
});

test('one inherited decay governs both sensory and recurrent credit while all commands are held', t => {
  trial(t, (body, nd, step) => {
    const g = 2 ** (-1 / 8);
    nd.temporal = createTemporal(nd.policyLayout, { mask: CONTACT, rate: 0.12, halfLife: 2, creditDecay: g });
    step();
    body.massPoints[2].reefContact = { id: 1, pressure: 0.9, nx: 1, ny: 0, fixed: true, gripped: false };
    step();
    for (const p of body.massPoints) p.actuationCooldownByChannel = { node: 30, grabber: 30 };
    step();
    step();
    step();
    assert.equal(nd.temporal.adaptation, 1 - 2 ** (-1 / 2));
    const prior = nd.eligibility.slice(0, nd.hiddenLayerSize + nd.outputVectorSize);
    const sensory = nd.temporal.trace.slice();
    for (const row of [prior, sensory]) assert.ok(row.some(x => x !== 0));
    for (let i = 0; i < 4; i++) step();
    assert.equal(nd.currentFrameActionDetails.length, 0);
    assert.equal(nd.learningUpdates, 0);
    for (const [before, after] of [[prior, nd.eligibility], [sensory, nd.temporal.trace]]) {
      before.forEach((x, i) => assert.ok(Math.abs(after[i] - x * g ** 4) < 1e-12));
    }
  }, { EVOLUTION_RULES: 102 });
});
