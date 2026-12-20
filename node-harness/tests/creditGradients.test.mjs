import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { RLRewardStrategy } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { expandCredit } from '../../sim-server/public/full-sim/js/classes/eligibility.mjs';
import { localWidth } from '../../sim-server/public/full-sim/js/classes/localMemory.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

// Odd sensory width exercises the scalar tail of the SIMD calculation.
const H = 3,
  I = 37,
  O = 8,
  gamma = 0.93,
  rate = 0.01;
const rows = (d) => [
  d.biasesH,
  d.biasesO,
  ...d.weightsIH,
  ...d.weightsHH,
  ...d.weightsHO,
  ...d.localMemory.rows.map((r) => r.theta),
];
const sigma = (raw) => Math.exp(Math.max(-3, Math.min(1, raw))) + 1e-6;

function fixture(t) {
  const settings = {
    EVOLUTION_RULES: 27,
    TRANSMIT_LEARNING: true,
    DISCOUNT_FACTOR_GAMMA: gamma,
    LEARNING_RATE: rate,
  };
  const saved = Object.fromEntries(Object.keys(settings).map((k) => [k, config[k]]));
  t.after(() => Object.assign(config, saved));
  Object.assign(config, settings);
  const rng = mulberry32(1122);
  const vector = (n) => Array.from({ length: n }, () => 0.14 * (rng() - 0.5));
  const matrix = (m, n) => Array.from({ length: m }, () => vector(n));
  const d = {
    hiddenLayerSize: H,
    inputVectorSize: I,
    outputVectorSize: O,
    weightsIH: matrix(H, I),
    weightsHH: matrix(H, H),
    weightsHO: matrix(O, H),
    biasesH: vector(H),
    biasesO: [0.1, -2.3, 0.2, 0, -0.1, 1.2, 0, 0.35],
    hiddenState: [0.1, -0.2, 0.3],
    localMemory: {
      rows: [3, 19].map((offset) => ({ offset, theta: vector(localWidth(H)) })),
      now: [0.13, 0.07],
      prior: null,
    },
    experienceBuffer: [],
    previousEnergyForReward: 0,
    previousTransfer: 0,
    rewardBaseline: 0,
    learningUpdates: 0,
  };
  const brain = Object.create(Brain.prototype);
  brain.brainNode = { neuronData: d };
  brain.softBody = { rewardStrategy: RLRewardStrategy.ENERGY_CHANGE, creatureEnergy: 0 };
  return { d, brain };
}

// The preconditioned score need not be the gradient of a global likelihood.
// Use two log likelihoods per sample, varying only one output coordinate in
// each. Freeze the action, the other coordinate and both preconditioning factors
// at sampling. Replaying from the initial state detaches the previous window.
function surrogate(initial, batch) {
  const d = structuredClone(initial);
  const probe = { brainNode: { neuronData: d } };
  return batch.map(({ state, actionDetails }) => {
    Brain.prototype._propagateBrainOutputs.call(probe, state);
    let total = 0;
    for (const a of actionDetails) {
      if (!a) continue;
      const { sampledAction: x, mean, stdDev: s, outputIndex: j } = a;
      const mu = d.rawOutputs[j],
        sd = sigma(d.rawOutputs[j + 1]);
      const meanLog = -0.5 * ((x - mu) / s) ** 2;
      const scaleLog = -Math.log(sd) - 0.5 * ((x - mean) / sd) ** 2;
      total += s ** 2 * meanLog + 0.25 * (s / (s - 1e-6)) ** 2 * scaleLog;
    }
    return total;
  });
}

function differentiate(initial, batch) {
  const derivatives = [],
    eps = 1e-5;
  for (const row of rows(initial)) {
    for (let j = 0; j < row.length; j++) {
      const value = row[j];
      row[j] = value + eps;
      const plus = surrogate(initial, batch);
      row[j] = value - eps;
      const minus = surrogate(initial, batch);
      row[j] = value;
      derivatives.push(plus.map((x, t) => (x - minus[t]) / (2 * eps)));
    }
  }
  return derivatives;
}

test('rules 27 match every finite-difference score across silent, paid, overlapping and clipped windows', (t) => {
  const { d, brain } = fixture(t),
    rng = mulberry32(348);
  const sparse = new Set([0, 3, 11, 19, 36]);
  let trace = rows(d).flat().fill(0),
    baseline = 0,
    power = 0;
  function window(rewards, actions, expected) {
    const n = rewards.length;
    d.maxExperienceBufferSize = n;
    const initial = structuredClone(d);
    for (let i = 0; i < n; i++) {
      const state = Array.from({ length: I }, (_, k) =>
        (expected === 'unpaid' ? sparse.has(k) : k !== 32) ? rng() - 0.5 : 0,
      );
      brain._propagateBrainOutputs(state);
      d.currentFrameActionDetails = (actions[i] ?? []).map(([j, z]) => {
        const mean = d.rawOutputs[j],
          raw = d.rawOutputs[j + 1],
          stdDev = sigma(raw);
        return {
          outputIndex: j,
          mean,
          stdDev,
          sampledAction: mean + z * stdDev,
          scaleClamped: raw < -3 || raw > 1,
        };
      });
      brain.softBody.creatureEnergy += rewards[i];
      brain._updateBrainTrainingBuffer(state);
      const parsed = d.experienceBuffer.at(-1).actionDetails;
      for (const action of d.currentFrameActionDetails)
        assert.deepEqual(parsed[action.outputIndex / 2], action);
    }
    const jacobian = differentiate(initial, d.experienceBuffer);
    const returns = rewards.map((_, i) =>
      rewards.slice(i).reduce((sum, r, j) => sum + gamma ** j * (r - baseline), 0),
    );
    const moment = returns.reduce((sum, x) => sum + x * x, 0) / n;
    power = power ? 0.9 * power + 0.1 * moment : moment;
    const immediate = rewards.map((r) => r - baseline);
    baseline += 0.02 * (rewards.reduce((a, b) => a + b) / n - baseline);
    const gradient = jacobian.map(
      (scores, k) =>
        scores.reduce((sum, x, i) => sum + x * (returns[i] + immediate[i]), trace[k] * returns[0]) /
        (Math.sqrt(power) + 1e-6),
    );
    trace = jacobian.map((scores, k) =>
      scores.reduce((sum, x, i) => sum + x * gamma ** (n - i), trace[k] * gamma ** n),
    );
    const norm = Math.hypot(...gradient);
    const divisor = Math.min(n / 4, Math.max(1, Object.keys(actions).length));
    assert.equal(norm > 5 * divisor, expected === 'clipped');
    const step = rate / Math.max(divisor, norm / 5);
    brain.updateBrainPolicy();
    assert.ok(Math.abs(d.rewardBaseline - baseline) < 1e-14);
    assert.ok(Math.abs(d.returnPower - power) < 1e-14);
    const before = rows(initial).flat(),
      after = rows(d).flat();
    const credit = expandCredit(d.eligibility, H, I, O, trace.length);
    for (let k = 0; k < trace.length; k++) {
      const where = expected + ', coefficient ' + k;
      assert.ok(Math.abs(credit[k] - trace[k]) < 2e-8, 'eligibility ' + where);
      assert.ok(Math.abs((after[k] - before[k]) / step - gradient[k]) < 2e-8, 'update ' + where);
    }
    // No sample ever uses pair 2/3. Pair 4/5 hits the upper scale clamp.
    for (const j of [2, 3, 5]) {
      assert.deepEqual(d.weightsHO[j], initial.weightsHO[j]);
      assert.equal(d.biasesO[j], initial.biasesO[j]);
    }
    for (let h = 0; h < H; h++) assert.equal(d.weightsIH[h][32], initial.weightsIH[h][32]);
  }

  window(
    [0, 0, 0, 0, 0],
    {
      1: [[4, -0.2]],
      3: [
        [6, 0.5],
        [0, -0.7],
      ],
    },
    'unpaid',
  );
  assert.equal(d.learningUpdates, 0);
  assert.ok(d.eligibility.length < trace.length);
  // Changing the readout now must not change the earlier action's derivative.
  d.weightsHO[0][1] += 0.2;
  window([0, 0, 0.5, 0], {}, 'idle');
  window([0.25, 0, -0.5, 0, 0.25, 0.5], { 0: [[6, 0.3]], 4: [[0, 1.2]] }, 'overlap');
  window([0, 0, 0, 0, 2], { 4: [[0, 9]] }, 'clipped');
  assert.equal(d.learningUpdates, 3);
});

test('inverse Gaussian Fisher scales the mean by variance and suppresses both saturated scale scores', (t) => {
  const { d, brain } = fixture(t);
  for (const row of rows(d)) row.fill(0);
  d.hiddenState.fill(0);
  d.localMemory.now.fill(0);
  const logits = [-4, -2.8, 1.1, 0.3],
    residuals = [1.25, 0.55, -0.5, -0.25];
  const n = 10;
  d.maxExperienceBufferSize = n;
  logits.forEach((x, j) => {
    d.biasesO[2 * j + 1] = x;
  });
  const state = Array(I).fill(0);
  for (let i = 0; i < n; i++) {
    brain._propagateBrainOutputs(state);
    d.currentFrameActionDetails = [];
    if (i === n - 1) {
      brain.softBody.creatureEnergy = 1;
      for (let j = logits.length - 1; j >= 0; j--) {
        const stdDev = sigma(logits[j]);
        d.currentFrameActionDetails.push({
          outputIndex: 2 * j,
          mean: 0,
          stdDev,
          sampledAction: residuals[j] * stdDev,
          scaleClamped: j === 0 || j === 2,
        });
      }
    }
    brain._updateBrainTrainingBuffer(state);
  }
  brain.updateBrainPolicy();
  const rms = Math.sqrt((1 - gamma ** (2 * n)) / (n * (1 - gamma ** 2)));
  // A single sampled frame receives both immediate and discounted feedback.
  const step = (2 * rate) / (rms + 1e-6);
  for (let j = 0; j < logits.length; j++) {
    const s = sigma(logits[j]),
      z = residuals[j];
    const scaleScore = j === 0 || j === 2 ? 0 : (z * z - 1) / (4 * (1 - 1e-6 / s));
    assert.ok(Math.abs(d.biasesO[j * 2] - step * z * s) < 1e-14);
    assert.ok(Math.abs(d.biasesO[j * 2 + 1] - logits[j] - step * scaleScore) < 1e-14);
  }
});

test('a learned forecast affects both copies of this reward and no past choice or future eligibility', t => {
  const { d, brain } = fixture(t);
  for (const row of rows(d)) row.fill(0);
  d.hiddenState.fill(0);
  d.localMemory.now.fill(0);
  d.maxExperienceBufferSize = 4;
  function sample(index, reward, forecast) {
    const state = Array(I).fill(0);
    brain._propagateBrainOutputs(state);
    d.currentFrameActionDetails = index === null ? [] : [{
      outputIndex: index, mean: 0, stdDev: 1.000001, sampledAction: .05, scaleClamped: true,
    }];
    brain.softBody.creatureEnergy += reward;
    brain._updateBrainTrainingBuffer(state);
    d.experienceBuffer.at(-1).immediateForecast = forecast;
  }
  for (const i of [0,null,null,null]) sample(i, 0, 0);
  brain.updateBrainPolicy();
  sample(2, 0, 0);
  sample(4, 1, .75);
  sample(null, 0, 0);
  sample(null, 0, 0);
  const stock = structuredClone(d);
  stock.experienceBuffer[1].immediateForecast = 0;
  brain.updateBrainPolicy();
  brain.brainNode.neuronData = stock;
  brain.updateBrainPolicy();
  assert.equal(d.rewardBaseline, stock.rewardBaseline);
  assert.equal(d.returnPower, stock.returnPower);
  assert.deepEqual(d.eligibility, stock.eligibility);
  for (const i of [0,2]) {
    assert.ok(d.biasesO[i] > 0);
    assert.equal(d.biasesO[i], stock.biasesO[i]);
  }
  assert.ok(stock.biasesO[4] > 0);
  assert.ok(Math.abs(d.biasesO[4] / stock.biasesO[4] - .25) < 1e-12);
});

test('turn-equivalent directions give identical updates and future credit in both recurrent paths', t => {
  const { d, brain } = fixture(t);
  d.policyLayout = { outputs:Array.from({length:O},(_,i)=>'locus/13/1/7/JET/'+i) };
  const train = (rules,angle,local) => {
    config.EVOLUTION_RULES = rules;
    const trial = structuredClone(d);
    if (!local) delete trial.localMemory;
    const state = Array(I).fill(.1);
    brain.brainNode.neuronData = trial;
    brain._propagateBrainOutputs(state);
    const action = {outputIndex:2,mean:0,stdDev:2.4,sampledAction:angle,scaleClamped:false};
    trial.experienceBuffer = [{prior:trial.previousHiddenState,hidden:trial.hiddenState,state,
      reward:1,forecast:0,immediateForecast:0,actionDetails:[null,action,null,null]}];
    brain.updateBrainPolicy();
    assert.equal(trial.learningUpdates,1);
    return trial;
  };
  for (const local of [false,true]) {
    const a=train(123,.25,local), b=train(123,.25+2*Math.PI,local);
    assert.deepEqual(a.biasesO,b.biasesO);
    assert.deepEqual(a.weightsHO,b.weightsHO);
    assert.deepEqual(a.weightsHH,b.weightsHH);
    assert.deepEqual(a.localMemory,b.localMemory);
    assert.deepEqual(a.eligibility,b.eligibility);
    assert.ok(a.biasesO[2]>d.biasesO[2] && a.biasesO[3]<d.biasesO[3]);
    assert.notDeepEqual(train(122,.25,local).biasesO,train(122,.25+2*Math.PI,local).biasesO);
    assert.equal(train(123,Math.PI,local).biasesO[2],d.biasesO[2]);
  }
});
