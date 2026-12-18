// Learned connections from changing sensory input to Gaussian motor means.
// One row per effector mean. An allele selects receptor families globally.
// These are existing physical observations. No preferred organ, movement,
// target, coordinate system, habitat, taxon or motor meaning is encoded.
export const LOCAL_DYE = 1,
  RAY_DYE = 2,
  CONTACT = 4,
  FLOW = 8,
  LIGHT = 16,
  SIGHT = 32;
export const ALL_RECEPTORS = 63;
const families = new Map([
  ['Local R', LOCAL_DYE],
  ['Local G', LOCAL_DYE],
  ['Local B', LOCAL_DYE],
  ['Target R', RAY_DYE],
  ['Target G', RAY_DYE],
  ['Target B', RAY_DYE],
  ['Contact', CONTACT],
  ['Contact pressure', CONTACT],
  ['Forward flow', FLOW],
  ['Lateral flow', FLOW],
  ['Local light', LIGHT],
  ['Eye forward', SIGHT],
  ['Eye lateral', SIGHT],
  ['Transmittance', SIGHT],
  ['Eye proximity', SIGHT],
]);

function check(ok) {
  if (!ok) throw new Error('Invalid temporal synapse state.');
}

function checkedGene(g) {
  check(
    g &&
      Number.isInteger(g.mask) &&
      g.mask >= 0 &&
      g.mask <= ALL_RECEPTORS &&
      Number.isFinite(g.halfLife) &&
      g.halfLife >= 0.5 &&
      g.halfLife <= 64 &&
      Number.isFinite(g.rate) &&
      g.rate >= 0 &&
      g.rate <= 0.25,
  );
  return { mask: g.mask, halfLife: g.halfLife, rate: g.rate };
}

// The first neural core samples one of the six physical channel families
// or no links. Every channel can subsequently be gained or lost. No
// preference for any source of energy or type of movement is encoded.
export function initialGene(random) {
  const choice = Math.floor(random() * 7);
  return {
    mask: choice ? 1 << (choice - 1) : 0,
    halfLife: 2 ** (5 * random() - 1),
    rate: 0.06 + 0.12 * random(),
  };
}

// Scale maintenance against the incoming, recurrent and outgoing weights
// of one existing hidden unit. An unexpressed allele has no neural cost.
export function temporalUnits(nd) {
  const s = nd.temporal;
  if (!s?.weights.length) return 0;
  return (
    (s.weights.length + 2 * s.slots.length) /
    (1 + nd.inputVectorSize + 2 * nd.hiddenLayerSize + nd.outputVectorSize)
  );
}

// Vary the inherited gene at conception. Remodeling never mutates it.
// Use the world's seeded random source. All families are equiprobable.
export function varyGene(gene, mutation, random) {
  const g = checkedGene(gene);
  if (mutation > 0 && random() < mutation) g.mask ^= 1 << Math.floor(6 * random());
  if (mutation > 0 && random() < mutation)
    g.halfLife = Math.max(0.5, Math.min(64, g.halfLife * 2 ** (2 * random() - 1)));
  if (mutation > 0 && random() < mutation)
    g.rate = Math.max(0, Math.min(0.25, g.rate + 0.08 * (random() - 0.5)));
  return g;
}

// Compile on tissue change only. The exact eye identity includes target type.
// Non-eye organs have silent eye rows. Omit those without testing amplitudes.
function columns(layout, gene) {
  const eyes = new Set(),
    out = [];
  for (const name of layout.inputs) if (name.startsWith('seen/')) eyes.add('organ/' + name.slice(5));
  for (let i = 0; i < layout.inputs.length; i++) {
    const name = layout.inputs[i];
    if (!name.startsWith('organ/')) continue;
    const split = name.lastIndexOf('/'),
      family = families.get(name.slice(split + 1));
    if (!(family & gene.mask)) continue;
    if ((family === SIGHT || family === RAY_DYE) && !eyes.has(name.slice(0, split))) continue;
    out.push(i);
  }
  return out;
}

function unique(names) {
  const map = new Map();
  for (let i = 0; i < names.length; i++) map.set(names[i], map.has(names[i]) ? -1 : i);
  return map;
}

// A new link begins at zero. A clonal/sexual descendant receives the standard
// 25% of a matching acquired change. Its baseline remains zero. A living body
// retains the whole change. Only a successfully remapped continuing window
// can keep outstanding scores, observations and partially paid gradients.
export function createTemporal(
  layout,
  gene,
  { source = null, previous = null, living = false, keepWindow = false, transfer = 0.25, onInherit } = {},
) {
  const g = checkedGene(gene);
  check(layout.outputs.length % 2 === 0 && Number.isFinite(transfer) && transfer >= 0 && transfer <= 1);
  const slots = columns(layout, g),
    n = slots.length;
  const count = n * (layout.outputs.length / 2);
  const s = {
    gene: g,
    slots,
    adaptation: 1 - 2 ** (-1 / g.halfLife),
    // Work in one compact buffer for mean, deviation power, last feature.
    senses: new Float64Array(3 * n),
    weights: new Float64Array(count),
    trace: new Float64Array(count),
    gradient: new Float64Array(count),
  };
  s.senses.fill(-1, n, 2 * n); // first reading will center the receptor
  if (!source || !previous || !n) return s;
  const old = columns(previous, source.gene),
    width = old.length;
  check(source.weights.length === width * (previous.outputs.length / 2));
  const oldInputs = unique(previous.inputs),
    newInputs = unique(layout.inputs);
  const oldOutputs = unique(previous.outputs),
    newOutputs = unique(layout.outputs);
  const index = new Map(old.map((i, j) => [i, j]));
  for (let j = 0; j < n; j++) {
    const name = layout.inputs[slots[j]],
      from = index.get(oldInputs.get(name));
    if (from == null || newInputs.get(name) !== slots[j]) continue;
    if (living) {
      s.senses[j] = source.senses[from];
      s.senses[n + j] = source.senses[width + from];
      if (keepWindow) s.senses[2 * n + j] = source.senses[2 * width + from];
    }
    for (let m = 0; m < layout.outputs.length; m += 2) {
      const mean = layout.outputs[m],
        scale = layout.outputs[m + 1];
      const k = oldOutputs.get(mean);
      if (
        !(k >= 0) ||
        k % 2 ||
        oldOutputs.get(scale) !== k + 1 ||
        newOutputs.get(mean) !== m ||
        newOutputs.get(scale) !== m + 1
      )
        continue;
      const a = (m / 2) * n + j,
        b = (k / 2) * width + from;
      s.weights[a] = (living ? 1 : transfer) * source.weights[b];
      if (!living && onInherit) onInherit(s.weights[a]);
      if (living && keepWindow) {
        s.trace[a] = source.trace[b];
        s.gradient[a] = source.gradient[b];
      }
    }
  }
  return s;
}

// For gametes use this detached payload with the donor's ordinary input and
// output names. Never transmit sensory state, eligibility or unspent credit.
export function temporalImprint(s) {
  return { gene: { ...s.gene }, weights: s.weights.slice() };
}

export function clearTemporalCredit(s) {
  s.trace.fill(0);
  s.gradient.fill(0);
}

// Just before the ordinary Gaussian draw. Do not overwrite the core's inputs.
// The lagged mean and gain control are independent for each physical input.
// Normalize across the expressed channels so growth need not amplify learning.
export function driveTemporal(s, input, outputs) {
  const { slots, senses, weights, adaptation } = s,
    n = slots.length;
  if (!n || !weights.length) return;
  let norm = 0;
  for (let j = 0; j < n; j++) {
    const x = input[slots[j]];
    if (senses[n + j] < 0) {
      senses[j] = x;
      senses[n + j] = 0;
    }
    const e = x - senses[j];
    senses[j] += adaptation * e;
    const power = (senses[n + j] += adaptation * (e * e - senses[n + j]));
    const response = Math.tanh(e / (Math.sqrt(power) + 0.001));
    senses[2 * n + j] = response;
    norm += response * response;
  }
  if (norm > 1) {
    const divisor = Math.sqrt(norm);
    for (let j = 2 * n; j < 3 * n; j++) senses[j] /= divisor;
  }
  for (let m = 0, row = 0; row < weights.length; m += 2, row += n) {
    let value = 0;
    for (let j = 0; j < n; j++) value += weights[row + j] * senses[2 * n + j];
    outputs[m] += value;
  }
}

// Called once while settling the PREVIOUS sample, before driveTemporal or
// drawing a new motor. The actual sampled Gaussian residual is the inverse-
// Fisher-preconditioned mean score. Actuators on cooldown add no new scores.
// The extra immediate term mirrors the existing recurrent policy's update.
export function settleTemporal(s, actions, surprise, gamma) {
  const { slots, senses, trace, gradient } = s,
    n = slots.length;
  if (!n || !s.gene.rate) return;
  for (let i = 0; i < trace.length; i++) {
    trace[i] *= gamma;
    gradient[i] += surprise * trace[i];
  }
  for (const a of actions) {
    const row = (a.outputIndex / 2) * n;
    const residual = a.sampledAction - a.mean;
    for (let j = 0; j < n; j++) {
      const score = residual * senses[2 * n + j];
      trace[row + j] += score;
      gradient[row + j] += 2 * surprise * score;
    }
  }
}

// Call immediately after the recurrent update, before discarding the batch.
// The same running return power normalizes both. Bound the length of this
// second parameter update to 2 * rate. Repeatedly inherited values stay finite.
export function trainTemporal(s, returnPower) {
  const { gradient, weights } = s;
  if (!weights.length || !s.gene.rate) return false;
  let norm = 0;
  for (let i = 0; i < gradient.length; i++) norm += gradient[i] * gradient[i];
  const active = norm > 0 && Number.isFinite(norm) && returnPower > 0;
  if (active) {
    const step = s.gene.rate / Math.max(Math.sqrt(returnPower) + 1e-6, Math.sqrt(norm) / 2);
    for (let i = 0; i < gradient.length; i++) {
      weights[i] = Math.max(-3, Math.min(3, weights[i] + step * gradient[i]));
    }
  }
  gradient.fill(0);
  return active;
}

// The existing specimen codec emits ordinary lists for Float64Array.
// Restore only exact sizes, physical columns and finite numbers.
export function restoreTemporal(layout, saved, imprint = false) {
  check(
    Array.isArray(layout?.inputs) &&
      Array.isArray(layout?.outputs) &&
      layout.inputs.length <= 16384 &&
      layout.outputs.length <= 16384 &&
      layout.outputs.length % 2 === 0 &&
      layout.inputs.every((key) => typeof key === 'string') &&
      layout.outputs.every((key) => typeof key === 'string'),
  );
  const gene = checkedGene(saved.gene);
  const slots = columns(layout, gene),
    n = slots.length;
  const count = n * (layout.outputs.length / 2);
  function array(value, size, limit = Infinity) {
    check((Array.isArray(value) || value instanceof Float64Array) && value.length === size);
    for (let j = 0; j < size; j++) check(Number.isFinite(value[j]) && Math.abs(value[j]) <= limit);
    return Float64Array.from(value);
  }
  const weights = array(saved.weights, count, 3);
  if (imprint) return { gene, weights };
  check(
    Array.isArray(saved.slots) && saved.slots.length === n && slots.every((x, i) => x === saved.slots[i]),
  );
  // Some engines round exponentiation differently. Keep the saved
  // coefficient instead of deriving a subtly different time course.
  check(
    Number.isFinite(saved.adaptation) &&
      Math.abs(saved.adaptation - (1 - 2 ** (-1 / gene.halfLife))) <= 2 * Number.EPSILON,
  );
  const senses = array(saved.senses, 3 * n);
  for (let j = 0; j < n; j++) {
    check(senses[n + j] === -1 || senses[n + j] >= 0);
    check(Math.abs(senses[2 * n + j]) <= 1);
  }
  return {
    gene,
    slots,
    adaptation: saved.adaptation,
    senses,
    weights,
    trace: array(saved.trace, count),
    gradient: array(saved.gradient, count),
  };
}

export { columns as temporalColumns, checkedGene as checkedTemporalGene };
