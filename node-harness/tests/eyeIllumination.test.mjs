import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { FluidField } from '../../js/classes/FluidField.js';
import { Particle } from '../../js/classes/Particle.js';
import { NodeType as N, EyeTargetType as Eye, MovementType, RLRewardStrategy } from '../../js/classes/constants.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + ' != ' + y);

// The first cell defines the forward axis (+x). The target starts half a
// detection radius to the eye's left (+y). The brain records actual inputs.
class Observer extends SoftBody {
  createShape(x, y) {
    this.blueprintPoints = [N.NEURON, N.EYE, N.EATER].map((nodeType, i) => ({
      nodeType, relX: [8, -4, -4][i], relY: [0, 4, -4][i], mass: 1, radius: 1,
      neuronDataBlueprint: i ? null : { hiddenLayerSize: 6 }, movementType: MovementType.NEUTRAL,
      dyeColor: [0, 0, 0], eyeTargetType: Eye.PARTICLE, activationIntervalGene: 1,
    }));
    this.blueprintSprings = [];
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
    this.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
  }
}

function scene(t, rules = 5) {
  const settings = {
    EVOLUTION_RULES: rules, TRANSMIT_LEARNING: true, RECURRENT_LEARNING: true,
    NUMERIC_POLICY_INPUTS: true, SENSORY_CONTROL: true, globalLightMultiplier: 1,
    GRID_COLS: 1, GRID_ROWS: 1, GRID_CELL_SIZE: 96, EYE_DETECTION_RADIUS: 30,
  };
  const saved = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => Object.assign(config, saved));
  const rng = mulberry32(1321);
  const fluid = new FluidField(24, 0, 0, 1 / 60, 4, 4);
  const body = withRandomSource(rng, () => new Observer(1, 40, 40));
  const eye = body.massPoints[1], nd = body.brain.brainNode.neuronData;
  const target = withRandomSource(rng, () => new Particle(36, 59, fluid));
  const cell = point => fluid.IX(Math.floor(point.pos.x / 4), Math.floor(point.pos.y / 4));
  const light = new Float32Array(24 * 24).fill(1);
  body.setSpatialGrid([[{ type: 'particle', particleRef: target }]]);
  body.setLightField(light);
  function sample() {
    body._updateSensoryInputsAndDefaultActivations(fluid, null, light, { applyDefaultActivations: false });
    withRandomSource(rng, () => body.brain.process(1 / 60, fluid, null, light));
    const keys = nd.policyLayout.inputs;
    const first = keys.findIndex(key => key.startsWith('seen/'));
    const start = keys.findIndex(key => key.endsWith('/Eye forward') && key.includes(eye.policyOrigin)) - 11;
    assert.ok(first >= 0 && start >= 0);
    return { triple: nd.pendingState.slice(first, first + 3), organ: nd.pendingState.slice(start, start + 16) };
  }
  return { body, eye, target, light, fluid, cell, sample, nd };
}

function blind({ triple, organ }) {
  assert.deepEqual(triple, [0, 0, 0]);
  for (const i of [3, 4, 5, 11, 12, 13, 15]) close(organ[i], 0);
}

test('target light, eye age and intervening dye attenuate every visual channel together', t => {
  const { light, eye, fluid, target, cell, sample } = scene(t);
  config.globalLightMultiplier = 0.5;
  light[cell(target)] = 0.5;
  eye.senescenceScale = 0.8;
  fluid.densityR.fill(51);
  const signal = 0.5 * 0.5 * 0.8 * Math.exp(-0.135 * 15 * 0.2);
  const { triple, organ } = sample();
  triple.forEach((x, i) => close(x, [signal, signal / 2, signal / 2][i]));
  close(organ[0], 0.2); // Local chemistry is independent of the optical path.
  close(organ[3], 0.2 * signal);
  close(organ[10], 0.5);
  close(organ[11], 0);
  close(organ[12], signal);
  close(organ[13], signal);
  close(organ[15], signal / 2);
  eye.senescenceScale = 0.2;
  light[cell(target)] = 0.25; // Fewer than 3% reach this aging eye.
  blind(sample());
  eye.senescenceScale = 1;
  assert.ok(sample().triple[0] > 0);
  light[cell(target)] = 0;
  const darkTarget = sample();
  blind(darkTarget);
  assert.equal(darkTarget.organ[10], 0.5);
  light[cell(target)] = 1;
  config.globalLightMultiplier = 0;
  blind(sample());
  assert.equal(eye.eyeDyeIndex, -1);
});

test('joint rotation preserves range and bearing, including wrap across the absolute angle seam', t => {
  const { body, target, eye, sample } = scene(t);
  assert.deepEqual(sample().triple, [1, 0.5, 0.5]);
  // Rotate the entire scene by 180 degrees. The raw direction is now -π/2.
  for (const p of [...body.massPoints, target]) {
    p.pos.x = 80 - p.pos.x;
    p.pos.y = 80 - p.pos.y;
  }
  assert.deepEqual(sample().triple, [1, 0.5, 0.5]);
  assert.equal(eye.nearestTargetDirection, -Math.PI / 2);
  target.pos.y = eye.pos.y + 6;
  assert.deepEqual(sample().triple, [1, 0.2, -0.5]);
});

test('an unlit nearer body cannot hide a farther illuminated one, and a rock can', t => {
  const { body, eye, target, light, fluid, cell, sample } = scene(t);
  eye.eyeTargetType = Eye.FOREIGN_BODY_POINT;
  body.initializeBrain();
  const near = { pos: { x: 40, y: 44 } };
  body.spatialGrid[0] = [target, near].map(pointRef => ({ type: 'softbody_point', pointRef, bodyRef: {} }));
  light[cell(near)] = 0;
  assert.deepEqual(sample().triple, [1, 0.5, 0.5]);
  assert.equal(eye.eyeDyeIndex, cell(target));
  fluid.reefs = { visible: () => [{ x: 36, y: 50, radius: 1 }] };
  blind(sample());
  light[cell(near)] = 0.5;
  assert.deepEqual(sample().triple, [0.5, 0.5 * 4 / 30, 0]);
});

test('rules 1–4 retain the previous eye triple, layout and weights even without illumination', t => {
  const { light, eye, fluid, sample, nd } = scene(t, 1);
  const layout = nd.policyLayout, weights = nd.weightsIH;
  light.fill(0);
  eye.senescenceScale = 0.2;
  fluid.densityR.fill(51);
  for (const rules of [1, 2, 3, 4]) {
    config.EVOLUTION_RULES = rules;
    const { triple, organ } = sample();
    assert.deepEqual(triple, [1, 0.5, 0.75]);
    close(organ[13], Math.exp(-0.135 * 15 * 0.2));
  }
  config.EVOLUTION_RULES = 5;
  blind(sample());
  assert.equal(nd.policyLayout, layout);
  assert.equal(nd.weightsIH, weights);
});
