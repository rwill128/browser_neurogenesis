import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, MovementType, RLRewardStrategy } from '../../js/classes/constants.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

// A real SoftBody with a dormant swimmer before the active mouth in output order.
class Forager extends SoftBody {
  createShape(x, y) {
    this.blueprintPoints = [N.NEURON, N.SWIMMER, N.EATER, N.EYE].map((nodeType, i) => ({
      nodeType, relX: 6 * (i % 2), relY: 6 * Math.floor(i / 2), mass: 1, radius: 1,
      movementType: MovementType.NEUTRAL, dyeColor: [0, 0, 0], canBeGrabber: false,
      neuronDataBlueprint: nodeType === N.NEURON ? { hiddenLayerSize: 6 } : null,
      activationIntervalGene: 1, predatorRadiusGene: 2,
    }));
    this.blueprintSprings = [[0, 1], [1, 2], [2, 3], [3, 0], [1, 3]].map(([p1Index, p2Index]) => ({
      p1Index, p2Index, restLength: 6, isRigid: false, activationIntervalGene: 1,
    }));
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
  }
}

const data = body => body.brain.brainNode.neuronData;
const step = body => body.brain.process(1 / 60, null, null, null);

function experiment(t, run, enabled = true) {
  const settings = {
    TRANSMIT_LEARNING: enabled, GLOBAL_MUTATION_RATE_MODIFIER: 0, VARY_ANATOMY: false,
    ACTUATION_COOLDOWN_MULTIPLIER_EATER: 1, DISCOUNT_FACTOR_GAMMA: 0,
    RLRewardStrategy_MUTATION_CHANCE: 0,
  };
  const saved = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => Object.assign(config, saved));
  withRandomSource(mulberry32(341), () => {
    const body = new Forager(1, 100, 100);
    body.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
    body.massPoints[1].actuationCooldownByChannel.node = 100;
    run(body, data(body));
  });
}

// Rewards depend on the actual sampled mouth movement, with no mocked gradients.
function train(body, sign) {
  step(body);
  for (let i = 0; i < 10; i++) {
    body.creatureEnergy += sign * (body.massPoints[2].currentExertionLevel - 0.5);
    step(body);
  }
}

test('the next observation completes the previous action, including idle cooldown ticks', t => {
  experiment(t, (body, nd) => {
    step(body);
    assert.equal(nd.experienceBuffer.length, 0);
    const state = nd.pendingState.slice(), action = nd.currentFrameActionDetails[0];
    body.creatureEnergy += 7;
    body.energyGainedFromPhotosynthesisThisTick = 2;
    body.massPoints[2].actuationCooldownByChannel.node = 1;
    step(body);
    assert.deepEqual(nd.experienceBuffer[0], { state, actionDetails: [null, null, action], reward: 5 });
    assert.equal(nd.currentFrameActionDetails.length, 0);
    body.creatureEnergy -= 3;
    body.energyGainedFromPhotosynthesisThisTick = 0;
    step(body);
    assert.deepEqual(nd.experienceBuffer[1].actionDetails, [null, null, null]);
    assert.equal(nd.lastReward, -3);
  });
});

for (const sign of [1, -1]) {
  test(`reward sign ${sign} moves the mouth policy in its rewarded direction, leaving skipped rows intact`, t => {
    experiment(t, (body, nd) => {
      const before = structuredClone(nd.weightsHO), bias = nd.biasesO.slice();
      const probe = body.brain._gatherBrainInputs(null, null, null);
      body.brain._propagateBrainOutputs(probe);
      const mean = nd.rawOutputs[4];
      train(body, sign);
      body.brain._propagateBrainOutputs(probe);
      assert.equal(nd.learningUpdates, 1);
      assert.ok(sign * (nd.biasesO[4] - bias[4]) > 0);
      assert.ok(sign * (nd.rawOutputs[4] - mean) > 0);
      assert.deepEqual(nd.biasesO.slice(0, 4), bias.slice(0, 4));
      assert.deepEqual(nd.weightsHO.slice(0, 4), before.slice(0, 4));
      assert.notDeepEqual(nd.weightsIH, nd.innatePolicy.weightsIH);
    });
  });
}

test('a new emitter shifts the mouth and eye channels without inheriting swimmer weights or experience', t => {
  experiment(t, (parent, nd) => {
    train(parent, 1);
    step(parent);
    assert.ok(nd.experienceBuffer.length && nd.pendingState);
    // Change the heritable plan, leaving the adult phenotype alone.
    parent.blueprintPoints[1].nodeType = N.EMITTER;
    const child = new SoftBody(2, 125, 140, parent);
    const cn = data(child);
    const baseline = nd.innatePolicy.biasesO[4];
    const learned = nd.biasesO[4] - baseline;
    assert.ok(learned > 0 && cn.inheritedLearning > 0 && cn.inheritedParameters > 0);
    assert.equal(cn.biasesO[8], baseline + 0.25 * learned);
    assert.deepEqual(cn.biasesO.slice(0, 8), cn.innatePolicy.biasesO.slice(0, 8));
    assert.deepEqual(cn.weightsHO.slice(0, 8), cn.innatePolicy.weightsHO.slice(0, 8));
    assert.notDeepEqual(cn.weightsHO.slice(0, 4), nd.weightsHO.slice(0, 4));
    assert.equal(cn.inputVectorSize, nd.inputVectorSize - 2);
    assert.deepEqual(cn.innatePolicy.weightsIH[0].slice(-3), nd.innatePolicy.weightsIH[0].slice(-3));
    assert.equal(cn.learningUpdates, 0);
    assert.equal(cn.lastReward, 0);
    assert.equal(cn.pendingState, null);
    assert.deepEqual(cn.experienceBuffer, []);
    assert.deepEqual(cn.currentFrameActionDetails, []);
    assert.notEqual(cn.innatePolicy.weightsIH[0], nd.innatePolicy.weightsIH[0]);
    const grandchild = data(new SoftBody(3, 170, 155, child));
    assert.equal(grandchild.biasesO[8], baseline + 0.25 * (cn.biasesO[8] - baseline));
  });
});

test('a same-size actuator replacement clears pending experience and preserves only matching channels', t => {
  experiment(t, (body, nd) => {
    train(body, 1);
    step(body);
    const before = nd.biasesO.slice();
    body.massPoints[1].nodeType = N.JET;
    body._recountNodeTypeCaches();
    body.initializeBrain();
    assert.equal(nd.biasesO.length, before.length);
    assert.deepEqual(nd.biasesO.slice(0, 2), before.slice(4));
    assert.deepEqual(nd.biasesO.slice(2), nd.innatePolicy.biasesO.slice(2));
    assert.equal(nd.pendingState, null);
    assert.deepEqual(nd.experienceBuffer, []);
    assert.equal(nd.learningUpdates, 1);
  });
});

test('classic worlds keep immediate training samples and independent newborn weights', t => {
  experiment(t, (body, nd) => {
    step(body);
    assert.equal(nd.experienceBuffer.length, 1);
    assert.equal(nd.experienceBuffer[0].actionDetails.length, 1);
    assert.equal(nd.innatePolicy, undefined);
    const child = data(new SoftBody(2, 125, 140, body));
    assert.equal(child.inheritedLearning, undefined);
    assert.notDeepEqual(child.weightsIH, nd.weightsIH);
  }, false);
});
