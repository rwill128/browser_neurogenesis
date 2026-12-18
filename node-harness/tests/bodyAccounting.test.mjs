import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { NodeType } from '../../js/classes/constants.js';

test('a restored accounting header preserves the values, field order and ordinary data properties', async (t) => {
  const w = await createBasin({ seed: 7319, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const counters = {
    energyGainedFromPhotosynthesis: 1 / 3,
    energyCostFromBaseNodes: Number.MIN_VALUE,
    energyCostFromActuationUpkeep: -0,
    fluidCouplingCarryDisplacement: 0,
    fluidCouplingSoftFeedbackImpulse: 2 ** 42 + 0.25,
    motionGuardMaxVelocityBefore: 0.5,
  };
  Object.assign(body, counters);
  const bytes = encodeBody(body);
  const restored = decodeBody(bytes, w.state);
  for (const key of Object.keys(counters)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(restored, key), Object.getOwnPropertyDescriptor(body, key));
  }
  assert.deepEqual(encodeBody(restored), bytes);
  restored.energyCostFromBaseNodes += 0.375;
  assert.equal(restored.energyCostFromBaseNodes, 0.375);
});

test('each dye response is computed once when used, then refreshed for the next sample', async (t) => {
  const w = await createBasin({ seed: 7319, gpu: false });
  t.after(() => w.dispose());
  const b = w.population.find(x => x.massPoints.length > 1);
  for (const p of b.massPoints) p.nodeType = NodeType.PHOTOSYNTHETIC;
  const calls = [];
  const resolve = b._resolveDyeEffectScale;
  b._resolveDyeEffectScale = function (sample, options) {
    calls.push([options.affinityKey, sample.r]);
    return resolve.call(this, sample, options);
  };
  w.fluid.densityR.fill(0);
  const state = b._updateEnergyBudget(DT, w.fluid, b.nutrientField, b.lightField);
  b._performPhysicalUpdates(DT, w.fluid, state);
  w.fluid.densityR.fill(64);
  b._updateEnergyBudget(DT, w.fluid, b.nutrientField, b.lightField);
  assert.deepEqual(calls, [['PHOTOSYNTHETIC', 0], ['PHOTOSYNTHETIC', 64]]);
});
