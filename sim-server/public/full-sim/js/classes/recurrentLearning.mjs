import config from '../config.js';
import { recurrentInputKernel, accumulateInputs } from './recurrentInput.mjs';
import { localWidth, projectLocal, reverseLocal } from './localMemory.mjs';

// A leaky tanh state keeps a bounded memory of recent sensory input.
export const UPDATE = 0.35;
let gradScratch = new Float64Array(0);
let returnScratch = new Float64Array(0);

function updateRow(row, gradient, offset, step) {
  for (let i = 0; i < row.length; i++) row[i] += step * gradient[offset + i];
}

function scalarInputs(g, batch, latest, history, ih, I, H) {
  for (let h = 0; h < H; h++) {
    const offset = ih + h * I;
    let t = latest;
    for (; t >= 4; t -= 5) {
      const s0 = batch[t].state,
        s1 = batch[t - 1].state,
        s2 = batch[t - 2].state;
      const s3 = batch[t - 3].state,
        s4 = batch[t - 4].state;
      const p = history + t * H + h;
      const d0 = g[p],
        d1 = g[p - H],
        d2 = g[p - 2 * H];
      const d3 = g[p - 3 * H],
        d4 = g[p - 4 * H];
      for (let i = 0; i < I; i++) {
        let sum = g[offset + i];
        sum += d0 * s0[i];
        sum += d1 * s1[i];
        sum += d2 * s2[i];
        sum += d3 * s3[i];
        sum += d4 * s4[i];
        g[offset + i] = sum;
      }
    }
    for (; t >= 0; t--) {
      const state = batch[t].state,
        dz = g[history + t * H + h];
      for (let i = 0; i < I; i++) g[offset + i] += dz * state[i];
    }
  }
}

// The scratch arena starts with the policy parameters in this order.
// Hidden and motor biases, sensory, recurrent, motor and local weights.
// All remaining slots hold temporary adjoints or staged observations.
function backward(nd, g, kernel, advantages, denominator, history, length) {
  const {
    experienceBuffer: batch,
    hiddenLayerSize: H,
    inputVectorSize: I,
    outputVectorSize: O,
    localMemory: local,
  } = nd;
  const n = batch.length;
  const bo = H,
    ih = bo + O,
    hh = ih + H * I,
    ho = hh + H * H,
    localStart = ho + H * O;
  g.fill(0, 0, history);
  let dh = history - 2 * H,
    earlier = dh + H;
  let latest = -1;
  for (let t = n - 1; t >= 0; t--) {
    const { prior, hidden, actionDetails } = batch[t];
    const advantage = advantages[t] / denominator;
    for (let a = 0; a < actionDetails.length; a++) {
      const action = actionDetails[a];
      if (!action) continue;
      if (latest < 0) latest = t;
      const { mean, sampledAction, stdDev, scaleClamped } = action;
      const z = (sampledAction - mean) / stdDev;
      const dm = (advantage * z) / stdDev;
      const ds = scaleClamped ? 0 : (advantage * (z * z - 1) * (stdDev - 1e-6)) / stdDev;
      const j = 2 * a;
      g[bo + j] += dm;
      g[bo + j + 1] += ds;
      const meanRow = nd.weightsHO[j],
        scaleRow = nd.weightsHO[j + 1];
      const offset = ho + j * H;
      for (let h = 0; h < H; h++) {
        g[offset + h] += dm * hidden[h];
        g[offset + H + h] += ds * hidden[h];
        g[dh + h] += dm * meanRow[h] + ds * scaleRow[h];
      }
    }
    // Trailing idle ticks already contributed their rewards above.
    // Earlier idle ticks propagate gradients from later decisions.
    if (latest < 0) continue;
    g.fill(0, earlier, earlier + H);
    for (let h = 0; h < H; h++) {
      const candidate = (hidden[h] - (1 - UPDATE) * prior[h]) / UPDATE;
      const dz = g[dh + h] * UPDATE * Math.max(0, 1 - candidate * candidate);
      g[h] += dz;
      g[history + t * H + h] = dz;
      const recurrent = hh + h * H;
      const row = nd.weightsHH[h];
      g[earlier + h] += (1 - UPDATE) * g[dh + h];
      for (let k = 0; k < H; k++) {
        g[recurrent + k] += dz * prior[k];
        g[earlier + k] += dz * row[k];
      }
    }
    if (local) reverseLocal(local, batch[t], g, localStart, history + t * H, earlier, UPDATE);
    const tmp = dh;
    dh = earlier;
    earlier = tmp;
  }

  if (latest < 0) return false;
  // The wide input gradient is independent of the hidden-state recursion.
  // Use the shared SIMD arena when the entire history fits. The
  // scalar path handles older engines and unusually large windows.
  if (!kernel || !accumulateInputs(kernel, batch, latest, length, history, ih, I, H)) {
    scalarInputs(g, batch, latest, history, ih, I, H);
  }
  return true;
}

/**
 * Truncated backpropagation through the complete recent on-policy window.
 * Carry the hidden value across windows but detach its gradient at the
 * oldest observation. No action is inferred on an actuator's idle ticks.
 */
export function trainRecurrentPolicy(nd) {
  const batch = nd.experienceBuffer;
  const n = batch.length,
    H = nd.hiddenLayerSize;
  // Use only prior windows for the baseline. Centering the current
  // trajectory can punish the early action that produced a late gain.
  const baseline = nd.rewardBaseline;
  if (returnScratch.length < n) returnScratch = new Float64Array(n);
  const returns = returnScratch;
  let running = 0;
  for (let t = n - 1; t >= 0; t--) {
    running = batch[t].reward - baseline + config.DISCOUNT_FACTOR_GAMMA * running;
    returns[t] = running;
  }
  let sumSquares = 0,
    sumRewards = 0,
    sumReturns = 0;
  for (let t = 0; t < n; t++) {
    sumSquares += returns[t] * returns[t];
    sumRewards += batch[t].reward;
    sumReturns += returns[t];
  }
  const rms = Math.sqrt(sumSquares / n);
  nd.rewardBaseline += 0.1 * (sumRewards / n - baseline);
  nd.lastAvgNormalizedReward = sumReturns / n;
  if (!(rms > 0 && config.LEARNING_RATE > 0)) return;

  // One synchronous update at a time can borrow this scratch arena.
  const I = nd.inputVectorSize,
    O = nd.outputVectorSize;
  // A contiguous arena for local gradients and one temporal adjoint
  // per scalar. Keep both outside the SIMD input-gradient staging area.
  const local = nd.localMemory;
  const localStart = H * (I + H + O + 1) + O;
  const localEnd = local ? localStart + local.rows.length * localWidth(H) : localStart;
  const history = localEnd + (local?.rows.length ?? 0) + 2 * H;
  const length = history + n * H;
  const kernel = recurrentInputKernel();
  const packed = kernel && H > 0 && I > 0 && length + n * I <= kernel.scratch.length;
  if (!packed && gradScratch.length < length) gradScratch = new Float64Array(length * 2);
  const g = packed ? kernel.scratch : gradScratch;
  const bo = H,
    ih = bo + O,
    hh = ih + H * I,
    ho = hh + H * H;
  if (!backward(nd, g, packed ? kernel : null, returns, rms + 1e-6, history, length)) return;

  // Clip the whole averaged gradient, preserving its direction. Project
  // recurrent rows into a contractive range to bound long-run sensitivity.
  let norm2 = 0;
  for (let i = 0; i < localEnd; i++) norm2 += g[i] * g[i];
  if (!(norm2 > 0 && Number.isFinite(norm2))) return;
  const step = config.LEARNING_RATE / Math.max(n, Math.sqrt(norm2) / 5);
  updateRow(nd.biasesH, g, 0, step);
  updateRow(nd.biasesO, g, bo, step);
  for (let h = 0; h < H; h++) {
    const row = nd.weightsIH[h],
      start = ih + h * I;
    for (let i = 0; i < row.length; i++) row[i] += step * g[start + i];
  }
  for (let h = 0; h < H; h++) updateRow(nd.weightsHH[h], g, hh + h * H, step);
  for (let j = 0; j < O; j++) updateRow(nd.weightsHO[j], g, ho + j * H, step);
  if (local) {
    const width = localWidth(H);
    for (let j = 0; j < local.rows.length; j++) {
      updateRow(local.rows[j].theta, g, localStart + j * width, step);
    }
    projectLocal(local, H, nd.weightsHH);
  } else {
    for (const row of nd.weightsHH) {
      let sum = 0;
      for (const w of row) sum += Math.abs(w);
      if (sum > 0.98) for (let j = 0; j < H; j++) row[j] *= 0.98 / sum;
    }
  }
  nd.learningUpdates++;
}
