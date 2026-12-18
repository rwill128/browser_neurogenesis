import { localWidth } from './localMemory.mjs';

// Compact the always-dense region and keep one index plus H coefficients for
// each IH column that has ever received a non-zero score. Scratch is
// synchronous and stateless between bodies. No per-batch actor allocation.
let slots = new Uint32Array(0);
function allocate(old, base, used, I, H) {
  const capacity = used === I ? I : Math.min(I, Math.ceil(used / 8) * 8);
  const next = new Float64Array(base + capacity * (1 + H));
  if (old) next.set(old);
  return next;
}
function mix(e, start, g, next, from, to, pay, decay) {
  for (let i = from; i < to; i++, start++) {
    const prev = e[start];
    g[i] += pay * prev;
    e[start] = decay * prev + (next ? next[i] : 0);
  }
}
// Data begins [biasH,biasO,HH,HO,local]. Then [index + 1, H scores] per
// sensory column, with zero reserved for an unused slot. A reward pays
// the OLD score before we add decisions made in this window.
export function advanceCredit(e, H, I, O, localEnd, g, next, pay, decay) {
  const ih = H + O,
    hh = ih + I * H;
  const prefix = localEnd - I * H,
    width = H + 1;
  if (slots.length < I) slots = new Uint32Array(2 * I);
  slots.fill(0, 0, I);
  let cursor = prefix;
  if (e) {
    while (cursor < e.length && e[cursor]) {
      slots[e[cursor] - 1] = cursor + 1;
      cursor += width;
    }
  }
  const oldEnd = cursor;
  // A hidden row can have exactly zero sensitivity when another does not.
  // Never infer inactivity from a threshold, label or one chosen row.
  if (next)
    for (let i = 0; i < I; i++) {
      if (slots[i]) continue;
      for (let j = ih + i; j < hh; j += I) {
        if (next[j] === 0) continue;
        slots[i] = cursor + 1;
        cursor += width;
        break;
      }
    }
  if (!e || cursor > e.length) e = allocate(e, prefix, (cursor - prefix) / width, I, H);
  if (cursor > oldEnd)
    for (let i = 0; i < I; i++) {
      if (slots[i] > oldEnd) e[slots[i] - 1] = i + 1;
    }
  mix(e, 0, g, next, 0, ih, pay, decay);
  mix(e, ih, g, next, hh, localEnd, pay, decay);
  for (let p = prefix; p < cursor; p += width) {
    const i = e[p] - 1;
    let j = ih + i;
    for (let h = 0; h < H; h++, j += I) {
      const prev = e[p + h + 1];
      g[j] += pay * prev;
      e[p + h + 1] = decay * prev + (next ? next[j] : 0);
    }
  }
  return e;
}
// Cold path only, for topology changes and numerical verification.
export function expandCredit(e, H, I, O, end) {
  const g = new Float64Array(end);
  advanceCredit(e.slice(), H, I, O, end, g, null, 1, 0);
  return g;
}
export function compactCredit(dense, H, I, O) {
  const g = new Float64Array(dense.length);
  return advanceCredit(null, H, I, O, dense.length, g, dense, 0, 0);
}

function parameters(H, I, O, rows) {
  return H * (I + H + O + 1) + O + rows * localWidth(H);
}

export function validCredit(nd) {
  const { eligibility: trace, hiddenLayerSize: H, inputVectorSize: I, outputVectorSize: O } = nd;
  if (![H, I, O].every((x) => Number.isSafeInteger(x) && x >= 0) || H < 1 || !O) return false;
  const prefix = parameters(H, 0, O, nd.localMemory?.rows.length ?? 0);
  const stride = H + 1;
  if (trace.length < prefix || trace.length > prefix + I * stride || (trace.length - prefix) % stride)
    return false;
  const seen = new Set();
  for (let i = 0; i < trace.length; i++) if (!Number.isFinite(trace[i])) return false;
  for (let i = prefix; i < trace.length; i += stride) {
    const key = trace[i];
    if (key === 0) {
      for (let j = i; j < trace.length; j++) if (trace[j] !== 0) return false;
      break;
    }
    if (!Number.isSafeInteger(key) || key < 1 || key > I || seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

// Use the same channel matches already accepted for transferring weights.
// Local rows retain their own coefficient array across growth. An unmatched
// or newly expressed parameter starts without a claim on earlier decisions.
export function remapCredit(nd, oldLayout, oldRows, inputs, outputs) {
  const H = nd.hiddenLayerSize,
    I = nd.inputVectorSize,
    O = nd.outputVectorSize;
  const current = nd.localMemory?.rows ?? [];
  if (
    !inputs &&
    oldRows.length === current.length &&
    current.every((row, i) => row.theta === oldRows[i].theta)
  )
    return;
  const oldI = oldLayout.inputs.length,
    oldO = oldLayout.outputs.length;
  const src = expandCredit(nd.eligibility, H, oldI, oldO, parameters(H, oldI, oldO, oldRows.length));
  const dst = new Float64Array(parameters(H, I, O, current.length));
  const a = H + oldO,
    b = H + O;
  const oldHH = a + oldI * H,
    hh = b + I * H;
  const oldHO = oldHH + H * H,
    ho = hh + H * H;
  dst.set(src.subarray(0, H));
  dst.set(src.subarray(oldHH, oldHO), hh);
  for (let i = 0; i < I; i++) {
    const j = inputs ? inputs[i] : i;
    if (j == null) continue;
    for (let h = 0; h < H; h++) dst[b + h * I + i] = src[a + h * oldI + j];
  }
  for (let i = 0; i < O; i++) {
    const j = outputs ? outputs[i] : i;
    if (j == null) continue;
    dst[H + i] = src[H + j];
    dst.set(src.subarray(oldHO + j * H, oldHO + (j + 1) * H), ho + i * H);
  }
  const width = localWidth(H);
  for (let i = 0; i < current.length; i++) {
    const j = oldRows.findIndex((row) => row.theta === current[i].theta);
    if (j === -1) continue;
    const start = oldHO + oldO * H + j * width;
    dst.set(src.subarray(start, start + width), ho + O * H + i * width);
  }
  nd.eligibility = compactCredit(dst, H, I, O);
}
