import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, EyeTargetType as Eye, MovementType } from '../../js/classes/constants.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';

// Two adjacent eyes have the same function but occupy different birth slots.
// The first dies before growth creates the animal's first controller.
function lateController(t, rules) {
  const settings = {
    EVOLUTION_RULES: rules, TRANSMIT_LEARNING: true, RECURRENT_LEARNING: true, SENSORY_CONTROL: true,
    GROWTH_ENABLED: true, GROWTH_PLACEMENT_ATTEMPTS_PER_NODE: 24, DYE_ECOLOGY_ENABLED: false,
  };
  const saved = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => Object.assign(config, saved));
  const body = new SoftBody(7, 100, 100);
  body.blueprintPoints = [N.EYE, N.EYE, N.PHOTOSYNTHETIC, N.SWIMMER].map((nodeType, i) => ({
    nodeType, relX: (i % 2) * 6, relY: Math.floor(i / 2) * 6, mass: 1, radius: 1,
    movementType: MovementType.NEUTRAL, dyeColor: [0, 0, 0], canBeGrabber: false,
    eyeTargetType: Eye.PARTICLE, activationIntervalGene: 1, predatorRadiusGene: 2,
  }));
  body.blueprintSprings = [[0, 1], [1, 3], [3, 2], [2, 0], [1, 2]].map(([p1Index, p2Index]) => ({
    p1Index, p2Index, restLength: 6, isRigid: false, activationIntervalGene: 1,
  }));
  body._instantiatePhenotypeFromBlueprint(100, 100);
  body.initializeBrain();
  assert.equal(body.brain.brainNode, null);
  assert.ok(body.massPoints.every(p => p.policyOrigin === undefined));
  body.absoluteAgeTicks = 1200;
  body.massPoints[0].maxAgeTicks = 1;
  assert.equal(body._applyNodeAgingAndSenescence(), 1);
  body._recountNodeTypeCaches();
  body.initializeBrain();

  // Cross a real archive boundary while the surviving points have no brain.
  const restored = decodeBody(encodeBody(body), {});
  assert.equal(restored.brain.brainNode, null);
  restored.calculateCurrentMaxEnergy();
  restored.creatureEnergy = restored.currentMaxEnergy;
  restored.growthCooldownRemaining = 0;
  Object.assign(restored.growthGenome, {
    growthChancePerTick: 1, growthStages: [], growthProgram: [{ op: 'GROW' }],
    growthPlan: { branchDepthCap: 8, symmetryMode: 'none' },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    newNodeTypeWeights: [{ nodeType: N.NEURON, weight: 1 }],
    distanceRangeWeights: [{ key: 'near', min: 1, max: 10, weight: 1 }],
  });
  assert.equal(restored._attemptGrowthStep(1 / 60), true);
  assert.equal(restored.brain.brainNode, restored.massPoints[3]);
  return restored;
}

test('late neural growth preserves surviving birth slots and keeps new tissue out of the blueprint', t => {
  withRandomSource(mulberry32(1321), () => {
    const b = lateController(t, 4);
    const [eye] = b.massPoints;
    assert.deepEqual(b.massPoints.map(p => p.policyOrigin), ['born/6/0', 'born/0/6', 'born/6/6', 'grown/1200/3']);
    const nd = b.brain.brainNode.neuronData;
    const key = 'seen/born/6/0/' + N.EYE + '/';
    assert.ok(nd.policyLayout.inputs.includes(key + Eye.PARTICLE));
    assert.equal(nd.policyLayout.inputs.some(s => s.includes('born/0/0/')), false);
    const old = nd.policyLayout.inputs.indexOf(key + Eye.PARTICLE);
    nd.weightsIH[0][old] = 123;
    eye.eyeTargetType = Eye.FOREIGN_BODY_POINT;
    b.initializeBrain();
    assert.equal(eye.policyOrigin, 'born/6/0');
    assert.equal(nd.policyLayout.inputs[old], key + Eye.FOREIGN_BODY_POINT);
    assert.notEqual(nd.weightsIH[0][old], 123);
  });
});

for (const rules of [1, 2, 3]) {
  test(`rules ${rules} retain the original index-based first activation`, t => {
    withRandomSource(mulberry32(1321), () => {
      const b = lateController(t, rules);
      assert.deepEqual(b.massPoints.map(p => p.policyOrigin), ['born/0/0', 'born/6/0', 'born/0/6', 'born/6/6']);
    });
  });
}
