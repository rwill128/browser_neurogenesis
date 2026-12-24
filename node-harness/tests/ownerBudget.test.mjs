import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetSize, initBudget, packBudget, runBudget, commitBudget }
  from '../../sim-server/public/observatory/ownerBudget.mjs';

const dt = 1 / 60, start = 3;
const water = { lightField:[], depthField:[], nutrientField:[] };
const costs = ['BaseNodes','EmitterNodes','EaterNodes','PredatorNodes','NeuronNodes',
  'SwimmerNodes','PhotosyntheticNodes','GrabbingNodes','EyeNodes','JetNodes',
  'AttractorNodes','RepulsorNodes','ActuationUpkeep','ActuationEvents'];

function account() {
  const live = {
    spatialGrid:{surfaceTick:1}, massPoints:[{}], currentMaxEnergy:100, creatureEnergy:91,
    tunedDepth:.3, energyGainedFromPhotosynthesis:7, energyGainedFromPhotosynthesisThisTick:2,
  };
  costs.forEach((key,i) => live['energyCostFrom'+key] = i+.5);
  const data = new Float64Array(new SharedArrayBuffer(8 * (start+budgetSize(live)+1))).fill(-71);
  const draft = { massPoints:[{}] };
  initBudget(draft, {});
  function proposal(carry, assess) {
    draft._updateEnergyBudget = assess;
    assert.ok(packBudget(live, data, start, carry));
    return runBudget(draft, data, start, water, null, dt);
  }
  function settle() {
    commitBudget(live, data, start, dt);
    assert.equal(data[start-1], -71);
    assert.equal(data.at(-1), -71);
  }
  return { live, draft, proposal, settle };
}

test('a carried account reads post-bite and shell charges and only republishes altered costs', () => {
  const { live, draft, proposal, settle } = account();
  let eyeWrites = 0;
  const eye = live.energyCostFromEyeNodes;
  Object.defineProperty(live, 'energyCostFromEyeNodes', {
    get: () => eye, set: () => { eyeWrites++; },
  });
  assert.ok(proposal(false, function () {
    for (const key of costs) assert.equal(this['energyCostFrom'+key], live['energyCostFrom'+key]);
    this.energyCostFromActuationEvents += .25;
    this.energyCostFromMuscleTension = .5;
    this.energyGainedFromPhotosynthesisThisTick = 0;
  }));
  settle();
  assert.equal(live.energyCostFromActuationEvents, 13.75);
  assert.equal(live.energyCostFromMuscleTension, .5);
  assert.equal(live.energyGainedFromPhotosynthesisThisTick, 0);
  assert.equal(live.energyCostFromRenewal, undefined);
  // The motion draft spent on a pivot, while the host also paid a
  // shell charge and struck another body before this turn opened.
  draft.creatureEnergy -= 3;
  draft.energyCostFromBaseNodes += 2;
  live.creatureEnergy -= 4;
  live.energyCostFromBaseNodes += 3;
  live.energyCostFromPredatorNodes += .125;
  live.energyCostFromMuscleWork = .75;
  live.tunedDepth = .4;
  assert.ok(proposal(true, function () {
    assert.equal(this.creatureEnergy, 87);
    assert.equal(this.energyCostFromBaseNodes, 3.5);
    assert.equal(this.energyCostFromPredatorNodes, 3.625);
    assert.equal(this.energyCostFromMuscleWork, .75);
    assert.equal(this.energyCostFromMuscleTension, .5);
    assert.equal(this.tunedDepth, .4);
    this.energyCostFromMuscleTension += .125;
    this.energyCostFromPredatorNodes += .25;
    this.energyCostFromRenewal = .25;
    this.energyCostFromFootNodes = 0;
  }));
  settle();
  assert.equal(eyeWrites, 0);
  assert.equal(live.energyCostFromMuscleTension, .625);
  assert.equal(live.energyCostFromPredatorNodes, 3.875);
  assert.equal(live.energyCostFromRenewal, .25);
  assert.equal(live.energyCostFromFootNodes, 0);
});

test('a rejected balance cannot overwrite local charges or leak into a restarted draft', () => {
  const { live, proposal, settle } = account();
  assert.ok(proposal(false, () => {}));
  settle();
  assert.equal(proposal(true, function () {
    this.energyCostFromEyeNodes = NaN;
    this.energyCostFromRenewal = .75;
  }), false);
  live.energyCostFromEyeNodes += 2;
  assert.equal(live.energyCostFromRenewal, undefined);
  assert.ok(proposal(false, function () {
    assert.equal(this.energyCostFromEyeNodes, 10.5);
    assert.equal(this.energyCostFromRenewal, undefined);
    this.energyCostFromEyeNodes += .125;
  }));
  settle();
  assert.equal(live.energyCostFromEyeNodes, 10.625);
  assert.equal(Object.hasOwn(live, 'energyCostFromRenewal'), false);
});
