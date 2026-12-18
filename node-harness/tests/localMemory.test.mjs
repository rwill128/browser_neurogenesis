import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { RLRewardStrategy } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { localFields, localWidth, projectLocal } from '../../sim-server/public/full-sim/js/classes/localMemory.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

const H = 4, I = 36, O = 4;
const values = (rng, n, scale = 0.18) => Array.from({ length: n }, () => (rng() - 0.5) * scale);
const parameters = nd => [
  ...nd.weightsIH, nd.biasesH, ...nd.weightsHH, ...nd.weightsHO, nd.biasesO,
  ...nd.localMemory.rows.map(row => row.theta),
];

function fixture(t) {
  const settings = { LEARNING_RATE: 0.01, DISCOUNT_FACTOR_GAMMA: 0.99, TRANSMIT_LEARNING: true };
  const saved = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => Object.assign(config, saved));
  const rng = mulberry32(1122);
  const matrix = (m, n) => Array.from({ length: m }, () => values(rng, n));
  const rows = [2, 18].map((offset, j) => {
    const theta = values(rng, localWidth(H), 0.04);
    theta[1] = 0.4;
    return { origin: 'locus/1/' + j, offset, theta, innate: theta.slice() };
  });
  return {
    inputVectorSize: I, hiddenLayerSize: H, outputVectorSize: O,
    weightsIH: matrix(H, I), weightsHH: matrix(H, H), weightsHO: matrix(O, H),
    biasesH: values(rng, H), biasesO: values(rng, O), hiddenState: [0.125, -0.12, 0.33, 0.01],
    localMemory: { rows, now: [0.08, 0], prior: null }, maxExperienceBufferSize: 10,
    learningUpdates: 0, rewardBaseline: 0, previousEnergyForReward: 0, previousTransfer: 0,
    experienceBuffer: [],
  };
}

function controller(nd) {
  const brain = Object.create(Brain.prototype);
  brain.brainNode = { neuronData: nd };
  brain.softBody = { rewardStrategy: RLRewardStrategy.ENERGY_CHANGE, creatureEnergy: 0 };
  return brain;
}

test('the local state reads its own tissue, exchanges signals with the core and retains its sampled trace', t => {
  const nd = fixture(t), brain = controller(nd);
  assert.deepEqual(localFields, [0, 1, 2, 6, 7, 8, 9, 10, 14]);
  assert.equal(localWidth(H), 11 + 2 * H);
  for (const row of parameters(nd)) row.fill(0);
  const local = nd.localMemory;
  local.now.fill(0);
  const { theta, offset } = local.rows[1];
  theta[2] = 1; // Local red
  theta[11] = 0.5; // Previous core unit 0
  theta[11 + H + 1] = 0.6; // Current core unit 1
  const x = Array(I).fill(0);
  x[local.rows[0].offset] = 1;
  x[offset + 3] = 1; // An eye-only channel
  brain._propagateBrainOutputs(x);
  const expected = 0.35 * Math.tanh(0.5 * 0.125);
  assert.equal(local.now[1], expected);
  assert.equal(nd.hiddenState[1], 0.65 * -0.12 + 0.35 * Math.tanh(0.6 * expected));
  nd.currentFrameActionDetails = [];
  brain._updateBrainTrainingBuffer(x);
  const past = nd.experienceBuffer[0];
  assert.deepEqual(past.before, [0, 0]);
  const next = x.slice();
  next[offset] = 1;
  brain._propagateBrainOutputs(next);
  assert.equal(past.local[1], expected);
  assert.ok(local.now[1] > 0.25);
  assert.notEqual(past.local, local.now);
});

test('all local and core gradients agree with a fixed action likelihood across idle ticks and new tissue', t => {
  const seed = fixture(t), rng = mulberry32(439);
  const rewards = [-0.02, 0.08, 0.025, 0.2, -0.1, 0.7, -0.25];
  const inputs = rewards.map(() => values(rng, I, 1.6));
  const returns = [];
  let future = 0;
  for (let i = rewards.length - 1; i >= 0; i--) {
    returns[i] = future = rewards[i] + config.DISCOUNT_FACTOR_GAMMA * future;
  }
  const rms = Math.sqrt(returns.reduce((sum, x) => sum + x * x, 0) / rewards.length) + 1e-6;
  function likelihood(nd, birth, train) {
    const brain = controller(nd), local = nd.localMemory;
    const newRow = local.rows.pop();
    local.now.pop();
    let total = 0;
    for (let i = 0; i < inputs.length; i++) {
      if (i === birth) {
        local.rows.push(newRow);
        local.now = [...local.now, null];
        for (const step of nd.experienceBuffer) {
          step.local = [...step.local, null];
          step.before = [...step.before, null];
        }
      }
      brain._propagateBrainOutputs(inputs[i]);
      nd.currentFrameActionDetails = [];
      if (i === 1 || i === 4 || i === 5) {
        const j = i === 1 ? 0 : 2;
        const mean = nd.rawOutputs[j], stdDev = Math.exp(nd.rawOutputs[j + 1]) + 1e-6;
        const sampledAction = i === 1 ? 0.32 : i === 4 ? -0.35 : 0.56;
        nd.currentFrameActionDetails.push({ outputIndex: j, mean, stdDev, sampledAction });
        const z = (sampledAction - mean) / stdDev;
        total += returns[i] / rms * (-Math.log(stdDev) - z * z / 2);
      }
      brain.softBody.creatureEnergy += rewards[i];
      brain._updateBrainTrainingBuffer(inputs[i]);
    }
    if (train) brain._trainRecurrentPolicy(nd);
    return total;
  }
  for (const birth of [0, 3, 6]) {
    const updated = structuredClone(seed);
    likelihood(updated, birth, true);
    assert.equal(updated.learningUpdates, 1);
    const original = parameters(seed), actual = parameters(updated);
    const step = config.LEARNING_RATE / rewards.length;
    for (let r = 0; r < original.length; r++) {
      for (let j = 0; j < original[r].length; j++) {
        const x = original[r][j], eps = 1e-5;
        original[r][j] = x + eps;
        const plus = likelihood(structuredClone(seed), birth, false);
        original[r][j] = x - eps;
        const minus = likelihood(structuredClone(seed), birth, false);
        original[r][j] = x;
        const numerical = (plus - minus) / (2 * eps);
        const observed = (actual[r][j] - x) / step;
        assert.ok(Math.abs(numerical - observed) < 1e-8, `birth ${birth}, row ${r}, column ${j}`);
      }
    }
    // A new cell receives no credit for a decision that predated it.
    if (birth === 6) assert.deepEqual(actual.at(-1), original.at(-1));
    else assert.notDeepEqual(actual.at(-1), original.at(-1));
    assert.deepEqual(updated.localMemory.rows.map(r => r.innate), seed.localMemory.rows.map(r => r.innate));
  }
});

test('one gradient cap includes both directions of local coupling', t => {
  const nd = fixture(t), brain = controller(nd);
  nd.biasesO[1] = -2.7;
  nd.weightsHO[0][0] = 0.4;
  nd.localMemory.rows[0].theta[11 + H] = 0.6;
  const x = Array(I).fill(0.7);
  brain._propagateBrainOutputs(x);
  const mean = nd.rawOutputs[0], stdDev = Math.exp(nd.rawOutputs[1]) + 1e-6;
  nd.currentFrameActionDetails = [{ outputIndex: 0, mean, stdDev, sampledAction: mean + 0.9 }];
  brain.softBody.creatureEnergy = 1;
  brain._updateBrainTrainingBuffer(x);
  const old = parameters(nd).flat();
  brain._trainRecurrentPolicy(nd);
  const diff = parameters(nd).flat().map((v, i) => v - old[i]);
  assert.ok(diff.slice(-2 * localWidth(H)).some(x => x !== 0));
  assert.ok(Math.abs(Math.hypot(...diff) - 5 * config.LEARNING_RATE) < 1e-12);
});

test('feedback projection limits total incoming recurrent weight while preserving sensors and bias', t => {
  const nd = fixture(t), local = nd.localMemory;
  for (const { theta } of local.rows) theta.fill(-2);
  for (const row of nd.weightsHH) row.fill(3);
  projectLocal(local, H, nd.weightsHH);
  const l1 = row => row.reduce((sum, value) => sum + Math.abs(value), 0);
  for (const { theta } of local.rows) {
    assert.equal(theta[0], -2);
    assert.deepEqual(theta.slice(2, 11), Array(9).fill(-2));
    assert.ok(Math.abs(l1([theta[1], ...theta.slice(11, 11 + H)]) - 0.98) < 1e-12);
  }
  for (let h = 0; h < H; h++) {
    const sum = l1(nd.weightsHH[h]) + l1(local.rows.map(row => row.theta[11 + H + h]));
    assert.ok(Math.abs(sum - 0.98) < 1e-12);
  }
});
