import { conditionalZ } from './motorScore.mjs';

// Generated from native-core/wasm/recurrent_input.wat. The small module
// travels with the offline edition. It never reads live weights or RNG state.
const bytecode =
  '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';

let cached;
export function recurrentInputKernel() {
  if (cached !== undefined) return cached;
  // A host may disable dynamic Wasm or lack SIMD. Keep the original
  // Float64 implementation in those environments.
  try {
    const bytes = Uint8Array.from(atob(bytecode), (c) => c.charCodeAt(0));
    const { memory, grad, grad2, paired, settle, norm } = new WebAssembly.Instance(
      new WebAssembly.Module(bytes),
    ).exports;
    cached = { scratch: new Float64Array(memory.buffer), grad, grad2, paired, settle, norm };
  } catch {
    cached = null;
  }
  return cached;
}

// Stage complete sensor rows once, newest first. Each SIMD lane updates a
// different column and keeps the original sequence of products and sums.
export function accumulateInputs(kernel, batch, latest, start, history, target, width, hidden) {
  const { scratch, grad } = kernel;
  let cursor = start;
  for (let t = latest; t >= 0; t--) {
    const row = batch[t].state;
    if (row.length !== width) return false;
    scratch.set(row, cursor);
    cursor += width;
  }
  grad(start * 8, (history + latest * hidden) * 8, target * 8, width * 8, hidden * 8, latest + 1);
  return true;
}

// One lane carries the immediately rewarded gradient, the other the score
// to store. Both see each sampled action and sensor row in the original order.
// Return null if the caller should use the original two backward passes,
// otherwise return the number of frames that actually sampled a decision.
export function pairedBackward(nd, kernel, discounts, returns, denominator, history, second, update, ports) {
  const { experienceBuffer: batch, hiddenLayerSize: H, inputVectorSize: I, outputVectorSize: O } = nd;
  const n = batch.length,
    g = kernel.scratch;
  const ih = H + O,
    hh = ih + H * I;
  // Reserve both ordinary gradient layouts, observations, HH and HO, frames
  // and finally the SIMD adjoints. Only the Wasm entry points count bytes.
  const source = 2 * second,
    weights = source + n * I;
  const frames = weights + H * (H + O);
  const pairs = frames + n * (2 * H + 1 + 5 * (O / 2));
  const end = pairs + 2 * (ih + H * (H + O) + 2 * H);
  if (end > g.length || !O || O % 2) return null;
  let cursor = frames,
    input = source,
    latest = -1,
    decisions = 0;
  for (let t = n - 1; t >= 0; t--) {
    const { prior, hidden, state, actionDetails } = batch[t];
    if (actionDetails.length !== O / 2 || prior.length !== H || hidden.length !== H || state.length !== I)
      return null;
    const a0 = returns[t] / denominator,
      a1 = discounts[t];
    const position = cursor + 2 * H;
    let count = 0;
    for (let a = 0; a < actionDetails.length; a++) {
      const action = actionDetails[a];
      if (!action) continue;
      if (latest < 0) latest = t;
      const { mean, sampledAction, stdDev, scaleClamped } = action;
      const conditional = ports && conditionalZ(action, ports[2 * a]);
      const z = conditional ?? (sampledAction - mean) / stdDev;
      const q = conditional === undefined ? z * z - 1 : (-mean / stdDev) * z,
        s = 4 * (stdDev - 1e-6);
      const p = position + 1 + 5 * count++;
      g[p] = 2 * a;
      g[p + 1] = a0 * z * stdDev;
      g[p + 2] = a1 * z * stdDev;
      g[p + 3] = scaleClamped ? 0 : (a0 * q * stdDev) / s;
      g[p + 4] = scaleClamped ? 0 : (a1 * q * stdDev) / s;
    }
    if (latest < 0) continue;
    for (let h = 0; h < H; h++) {
      g[cursor + h] = hidden[h];
      g[cursor + H + h] = prior[h];
    }
    if (count) decisions++;
    g[position] = count;
    cursor = position + 1 + 5 * count;
    g.set(state, input);
    input += I;
  }
  if (latest < 0) {
    g.fill(0, 0, history);
    return 0;
  }
  cursor = weights;
  for (let h = 0; h < H; h++) {
    const row = nd.weightsHH[h];
    if (row.length !== H) return null;
    for (let k = 0; k < H; k++) g[cursor++] = row[k];
  }
  for (let j = 0; j < O; j++) {
    const row = nd.weightsHO[j];
    if (row.length !== H) return null;
    for (let k = 0; k < H; k++) g[cursor++] = row[k];
  }
  const dz = history + latest * H;
  kernel.paired(weights * 8, frames * 8, pairs * 8, second * 8, hh * 8, dz * 8, H, O, latest + 1, update);
  kernel.grad2(source * 8, dz * 8, ih * 8, I * 8, H * 8, latest + 1, second * 8);
  return decisions;
}

// Reuse the now-dead observation workspace for the compact trace and one
// occupancy byte per column. No persistent state ever lives in Wasm memory.
export function settleCredit(nd, kernel, end, second, payoff, decay) {
  const { hiddenLayerSize: H, inputVectorSize: I, outputVectorSize: O } = nd;
  const start = 2 * second,
    base = end - I * H,
    width = H + 1;
  const g = kernel.scratch;
  let e = nd.eligibility;
  if (start + end + I + Math.ceil(I / 8) > g.length) return false;
  if (e && (!(e instanceof Float64Array) || e.length < base || e.length > base + width * I)) return false;
  if (e) g.set(e, start);
  else g.fill(0, start, start + base);
  const oldEnd = start + (e?.length ?? base);
  const count = kernel.settle(start * 8, oldEnd * 8, second * 8, end * 8, (H + O) * 8, H, I, payoff, decay);
  if (count < 0) throw new Error('Invalid stored credit');
  const used = base + width * count;
  if (!e || e.length < used) {
    const capacity = Math.min(Math.ceil(count / 8) * 8, I);
    e = nd.eligibility = new Float64Array(base + width * capacity);
  }
  e.set(g.subarray(start, start + used));
  return true;
}
