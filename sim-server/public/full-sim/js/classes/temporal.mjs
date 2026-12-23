import { FRINGE_LABEL } from './mouthFringe.mjs';
import { CHANGE_LABEL } from './traceAdaptation.mjs';
import { TRACE_LABEL } from './foodScent.mjs';
import { MEMBRANE_LABEL, MEMBRANE_SENSE_RULES } from './membraneSense.mjs';
import { MOTOR_DEPTH_LABEL } from './organSenses.mjs';
import { ANTICIPATION_RULES, validAnticipation, varyAnticipation } from './expectation.mjs';
import { conditionalZ } from './motorScore.mjs';
import { directionScore } from './directionScore.mjs';
import { CREDIT_TIME_RULES, STANDARD_DISCOUNT, validDiscount, varyCreditTime } from './creditTime.mjs';
import { MOTION_INPUTS } from './selfMotion.mjs';
import { copyRetention, varyRetention } from './retention.mjs';
import { productCount, productPlan, productNames, sameProduct, projectProducts, provisionalReceptor } from './sensoryProducts.mjs';
import { matchesMaterial, sameInheritedChannel } from '../engine/materialIdentity.mjs';

// Learned connections from changing sensory input to Gaussian motor means.
// One row per effector mean. An allele selects receptor families globally.
// These are existing physical observations. No preferred organ, movement,
// target, coordinate system, habitat, taxon or motor meaning is encoded.
export const LOCAL_DYE = 1,
  RAY_DYE = 2,
  CONTACT = 4,
  FLOW = 8,
  LIGHT = 16,
  SIGHT = 32,
  IMAGE = 64,
  POSE = 128,
  MEMBRANE = 256;
export const MAP_HISTORY_RULES = 114;
export const FAMILY_RULES = 139;
const mapReceptors = 255;
export const ALL_RECEPTORS = mapReceptors | MEMBRANE;
const legacyReceptors = 63;
const families = new Map([
  // The membrane family enables history on local chemistry and depth.
  // They retain separate columns, time series and learned motor weights.
  [TRACE_LABEL, MEMBRANE],
  [CHANGE_LABEL, MEMBRANE],
  [MEMBRANE_LABEL, MEMBRANE],
  [MOTOR_DEPTH_LABEL, MEMBRANE],
  ['Local R', LOCAL_DYE],
  ['Local G', LOCAL_DYE],
  ['Local B', LOCAL_DYE],
  ['Target R', RAY_DYE],
  ['Target G', RAY_DYE],
  ['Target B', RAY_DYE],
  ['Contact', CONTACT],
  [FRINGE_LABEL, CONTACT],
  ['Contact pressure', CONTACT],
  ['Pressure forward', CONTACT],
  ['Pressure lateral', CONTACT],
  ['Uptake', CONTACT],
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

function checkedGene(g, rules) {
  check(
    g &&
      Number.isInteger(g.mask) &&
      g.mask >= 0 &&
      g.mask <= (rules < MAP_HISTORY_RULES ? legacyReceptors : rules < MEMBRANE_SENSE_RULES ? mapReceptors : ALL_RECEPTORS) &&
      Number.isFinite(g.halfLife) &&
      g.halfLife >= 0.5 &&
      g.halfLife <= 64 &&
      Number.isFinite(g.rate) &&
      g.rate >= 0 &&
      g.rate <= 0.25,
  );
  const gene = { mask: g.mask, halfLife: g.halfLife, rate: g.rate };
  if (g.mix !== undefined) {
    check(Number.isInteger(g.mix) && g.mix >= 0 && g.mix <= 0xffff_ffff);
    gene.mix = g.mix;
  }
  if (g.creditDecay !== undefined) {
    check(validDiscount(g.creditDecay));
    gene.creditDecay = g.creditDecay;
  }
  if (g.anticipation !== undefined) {
    check(validAnticipation(g.anticipation));
    gene.anticipation = g.anticipation;
  }
  return copyRetention(gene, g);
}

// Each family keeps its R128 marginal of 1/10. Partition one uniform draw
// into 512 intervals, so even a highly unusual combination uses exactly
// the same number of draws as before. All nine subdivisions are integral.
function initialMask(u, rules) {
  if (rules >= FAMILY_RULES) {
    let width = 1_000_000_000, ticket = Math.floor(u * width), mask = 0;
    for (let bit = MEMBRANE; bit; bit >>= 1) {
      const on = width / 10;
      width -= on;
      if (ticket >= width) {
        ticket -= width;
        width = on;
        mask |= bit;
      }
    }
    return mask;
  }
  // Earlier founders chose one family or none. R114 subdivided
  // each original interval in ninths to add image and tissue position.
  const draw = u * 7, legacy = Math.floor(draw);
  const subdivision = rules >= MAP_HISTORY_RULES ? Math.floor((draw - legacy) * 9) : 0;
  // R128 subdivides each ninth again. One tenth of each interval
  // expresses membrane history. No new draw or prescribed motor pairing.
  const chemical = rules >= MEMBRANE_SENSE_RULES && (draw - legacy) * 9 - subdivision >= .9;
  const choice = chemical ? 9 : subdivision > 6 ? subdivision : legacy;
  return choice ? 1 << (choice - 1) : 0;
}

// The timing, learning and retention traits still travel with the neural
// parent. The parent's own mask must stay intact for decoding its weights.
export function crossFamilies(mother, donor, passesPolicy, random) {
  if (!mother || !donor) return mother ?? donor;
  const selector = Math.floor(random() * (ALL_RECEPTORS + 1));
  return { ...(passesPolicy ? donor : mother), mask: (mother.mask & ~selector) | (donor.mask & selector) };
}

export function initialGene(random, rules = 33) {
  const gene = {
    mask: initialMask(random(), rules),
    halfLife: 2 ** (5 * random() - 1),
    rate: 0.06 + 0.12 * random(),
  };
  if (rules >= 39 && random() < 0.5) gene.mix = Math.floor(random() * 0x1_0000_0000);
  if (rules >= CREDIT_TIME_RULES) gene.creditDecay = STANDARD_DISCOUNT;
  if (rules >= ANTICIPATION_RULES) gene.anticipation = 1;
  return rules >= 43 ? varyRetention(gene, 0, random) : gene;
}

// Scale maintenance against the incoming, recurrent and outgoing weights
// of one existing hidden unit. An unexpressed allele has no neural cost.
export function temporalUnits(nd) {
  const s = nd.temporal;
  const feedback = (nd.commandFeedback?.length ?? 0) + (nd.retinalWidth ?? 0) + (nd.bodyMapWidth ?? 0) +
    (nd.motionStart === undefined ? 0 : MOTION_INPUTS.length);
  if (!s?.weights.length && !feedback) return 0;
  // One sampled value and one incoming weight per hidden unit for each
  // command, motion or body map channel. Retain the old reference width.
  const sensory = s?.weights.length ? s.weights.length + 2 * s.slots.length + (s.products?.length ?? 0) : 0;
  return (
    (sensory + feedback * (1 + nd.hiddenLayerSize)) /
    (1 + nd.inputVectorSize - feedback + 2 * nd.hiddenLayerSize + nd.outputVectorSize)
  );
}

// Vary the inherited gene at conception. Remodeling never mutates it.
// Use the world's seeded random source. All families are equiprobable.
export function varyGene(gene, mutation, random, rules = 33) {
  const g = checkedGene(gene, rules);
  const choices = rules >= MEMBRANE_SENSE_RULES ? 9 : rules >= MAP_HISTORY_RULES ? 8 : 6;
  if (mutation > 0 && random() < mutation) g.mask ^= 1 << Math.floor(choices * random());
  if (mutation > 0 && random() < mutation)
    g.halfLife = Math.max(0.5, Math.min(64, g.halfLife * 2 ** (2 * random() - 1)));
  if (mutation > 0 && random() < mutation)
    g.rate = Math.max(0, Math.min(0.25, g.rate + 0.08 * (random() - 0.5)));
  if (rules >= 39 && mutation > 0 && random() < mutation) {
    if (g.mix !== undefined && random() < 0.5) delete g.mix;
    else g.mix = Math.floor(random() * 0x1_0000_0000);
  }
  if (rules >= CREDIT_TIME_RULES) g.creditDecay = varyCreditTime(g, mutation, random);
  else if (g.creditDecay !== undefined) delete g.creditDecay;
  if (rules >= ANTICIPATION_RULES) g.anticipation = varyAnticipation(g, mutation, random);
  else if (g.anticipation !== undefined) delete g.anticipation;
  return rules >= 43 ? varyRetention(g, mutation, random) : g;
}

// Compile on tissue change only. The exact eye identity includes target type.
// Non-eye organs have silent eye rows. Omit those without testing amplitudes.
// The core also receives body, strain, motion and energy signals, whether
// or not the organ has a separate temporal receptor for a given reading.
export function coreColumns(layout) {
  return columns(layout, null);
}

// Classify a compiled receptor, not an arbitrary principal-network input.
// Repeated cells, color components and products do not add new families.
export function temporalFamily(name) {
  if (!name) return 0;
  if (name.startsWith('organ/')) return families.get(name.slice(name.lastIndexOf('/') + 1)) ?? 0;
  if (name.startsWith('slip/')) return SIGHT;
  if (name.startsWith('image/')) return IMAGE;
  if (name.startsWith('pose/')) return POSE;
  return 0;
}

// A zero-initialized link still connects a real observation to an output.
// Dormant sites and gene bits without a matching sensor have no live slot.
export function expressedFamilies(nd) {
  const s = nd?.temporal, inputs = nd?.policyLayout?.inputs;
  if (!s?.weights?.length || !s.slots?.length || !inputs) return 0;
  let mask = 0;
  for (const i of s.slots) {
    mask |= temporalFamily(inputs[i]);
    if (mask === s.gene.mask) break;
  }
  return mask;
}

function columns(layout, gene) {
  const eyes = new Set(),
    out = [];
  for (const name of layout.inputs) if (name.startsWith('seen/')) eyes.add('organ/' + name.slice(5));
  for (let i = 0; i < layout.inputs.length; i++) {
    const name = layout.inputs[i];
    if (!name.startsWith('organ/')) {
      if (gene === null || ((gene.mask & SIGHT) && name.startsWith('slip/')) ||
          ((gene.mask & IMAGE) && name.startsWith('image/')) ||
          ((gene.mask & POSE) && name.startsWith('pose/'))) out.push(i);
      continue;
    }
    const split = name.lastIndexOf('/'),
      family = families.get(name.slice(split + 1));
    if (gene !== null && !(family & gene.mask)) continue;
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

// Program rows contain ordinals specific to this layout. Rebuild them on
// admission and restore, never send them through a gamete or save file.
function wire(s, layout) {
  if (productCount(s.gene, s.slots.length))
    Object.defineProperty(s, 'products', { value: productPlan(layout, s.slots, s.gene, !!s.admission) });
  return s;
}

export function temporalSize(layout, gene) {
  const n = columns(layout, gene).length;
  return (n + productCount(gene, n)) * (layout.outputs.length / 2);
}

// A new link begins at zero. A descendant retains a fraction of a matching
// change, historically 25%. Its baseline remains zero. A living body
// retains the whole change. Only a successfully remapped continuing window
// can keep outstanding scores, observations and partially paid gradients.
export function createTemporal(
  layout,
  gene,
  { source = null, previous = null, living = false, late = false, keepWindow = false, transfer = 0.25, onInherit, awaitLoci = false, onRetain,
    recordReceipt = living && source?.received !== undefined } = {},
) {
  const g = checkedGene(gene);
  check(layout.outputs.length % 2 === 0 && Number.isFinite(transfer) && transfer >= 0 && transfer <= 1);
  const slots = columns(layout, g),
    n = slots.length;
  const extra = productCount(g, n);
  const count = (n + extra) * (layout.outputs.length / 2);
  const s = {
    gene: g,
    slots,
    adaptation: 1 - 2 ** (-1 / g.halfLife),
    // Work in one compact buffer for mean, deviation power, last feature.
    senses: new Float64Array(3 * n + extra),
    weights: new Float64Array(count),
    trace: new Float64Array(count),
    gradient: new Float64Array(count),
  };
  // Observation only. Undefined means an older world without a reference.
  // Null is a known zero baseline and costs no matrix for unwired animals.
  if (recordReceipt) s.received = null;
  s.senses.fill(-1, n, 2 * n); // first reading will center the receptor
  // Only the eight ranked products can be displaced by a new name.
  // The matrix itself holds the candidates, including any zero weights.
  // Save the number of matched motor pairs per row for the birth receipt.
  if (awaitLoci && !living && provisionalProducts(layout, s)) {
    s.admission = { pairs: Array(extra).fill(0), squareSum: 0 };
  }
  wire(s, layout);
  if (!source || !previous || !n) return s;
  const old = columns(previous, source.gene),
    width = old.length;
  const priorCount = productCount(source.gene, width);
  check(source.weights.length === (width + priorCount) * (previous.outputs.length / 2));
  const oldInputs = unique(previous.inputs),
    newInputs = unique(layout.inputs);
  const oldOutputs = unique(previous.outputs),
    newOutputs = unique(layout.outputs);
  const index = new Map(old.map((i, j) => [i, j]));
  for (let j = 0; j < n; j++) {
    const name = layout.inputs[slots[j]],
      from = index.get(oldInputs.get(name));
    if (from == null || newInputs.get(name) !== slots[j] || (late && !exact(name))) continue;
    if (living) {
      s.senses[j] = source.senses[from];
      s.senses[n + j] = source.senses[width + from];
      if (keepWindow) s.senses[2 * n + j] = source.senses[2 * width + from];
    }
    copyColumn(j, from, n, width, 0, 0);
  }
  if (extra && priorCount && g.mix === source.gene.mix) {
    const before = productNames(source.products ?? productPlan(previous, old, source.gene), old, previous);
    const after = productNames(s.products, slots, layout);
    for (let j = 0; j < extra; j++) {
      const group = after[j];
      if (group.slice(1).some((key) => !(newInputs.get(key) >= 0 && oldInputs.get(key) >= 0 && exact(key))))
        continue;
      const from = before.findIndex((candidate) => sameProduct(group, candidate));
      if (from < 0) continue;
      if (living && source.admission) onRetain?.(source.admission.pairs[from]);
      if (living && keepWindow) s.senses[3 * n + j] = source.senses[3 * width + from];
      copyColumn(
        j,
        from,
        extra,
        priorCount,
        n * (layout.outputs.length / 2),
        width * (previous.outputs.length / 2),
      );
    }
  }
  function exact(key) {
    if (late) return sameInheritedChannel(key, previous, layout);
    return (
      !key.includes('/~') || matchesMaterial({ pendingProofs: previous.proofs, policyLayout: layout }, key)
    );
  }
  function copyColumn(j, from, step, stride, dst, src) {
    const fraction = living ? 1 : ((dst ? g.keepMixed : g.keepDirect) ?? transfer);
    for (let m = 0; m < layout.outputs.length; m += 2) {
      const mean = layout.outputs[m],
        scale = layout.outputs[m + 1];
      const k = oldOutputs.get(mean);
      if (
        !(k >= 0) ||
        k % 2 ||
        oldOutputs.get(scale) !== k + 1 ||
        newOutputs.get(mean) !== m ||
        newOutputs.get(scale) !== m + 1 ||
        ((late || dst !== 0) && (!exact(mean) || !exact(scale)))
      )
        continue;
      const a = dst + (m / 2) * step + j,
        b = src + (k / 2) * stride + from;
      s.weights[a] = fraction === 0 ? 0 : fraction * source.weights[b];
      if (recordReceipt) {
        const value = living ? source.received?.[b] : s.weights[a];
        if (value) (s.received ??= new Float64Array(count))[a] = value;
      }
      if (s.admission && dst) s.admission.pairs[j]++;
      else if (!living && onInherit) onInherit(s.weights[a]);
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
export function driveTemporal(s, input, outputs, history) {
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
  // A disposable trial can silence specific normalized features here.
  // Both the motor draw and next settlement see the same features and
  // recomputed products. Adaptation and the recurrent inputs stay intact.
  history?.();
  const direct = n * (outputs.length / 2);
  for (let m = 0, row = 0; row < direct; m += 2, row += n) {
    let value = 0;
    for (let j = 0; j < n; j++) value += weights[row + j] * senses[2 * n + j];
    outputs[m] += value;
  }
  if (s.products) {
    const extra = s.products.length;
    projectProducts(s.products, senses, n, senses, 3 * n);
    for (let m = 0, row = direct; row < weights.length; m += 2, row += extra) {
      let value = 0;
      for (let j = 0; j < extra; j++) value += weights[row + j] * senses[3 * n + j];
      outputs[m] += value;
    }
  }
}

// Called once while settling the PREVIOUS sample, before driveTemporal or
// drawing a new motor. The actual sampled Gaussian residual is the inverse-
// Fisher-preconditioned mean score. Actuators on cooldown add no new scores.
// The extra immediate term mirrors the existing recurrent policy's update.
export function settleTemporal(s, actions, surprise, gamma, ports, immediate = surprise, circular = false) {
  const { slots, senses, trace, gradient } = s,
    n = slots.length;
  if (!n || !s.gene.rate) return;
  for (let i = 0; i < trace.length; i++) {
    trace[i] *= gamma;
    gradient[i] += surprise * trace[i];
  }
  for (const a of actions) {
    if (!a) continue; // Sparse motor rows share the same omissions as the recurrent learner.
    const row = (a.outputIndex / 2) * n;
    const port = ports?.[a.outputIndex];
    const z = (circular ? directionScore(a, port)?.z : undefined) ?? conditionalZ(a, port);
    const residual = z === undefined ? a.sampledAction - a.mean : a.stdDev * z;
    for (let j = 0; j < n; j++) {
      const score = residual * senses[2 * n + j];
      trace[row + j] += score;
      gradient[row + j] += 2 * immediate * score;
    }
    if (s.products) {
      const extra = s.products.length;
      const start = (trace.length / (n + extra)) * n + (a.outputIndex / 2) * extra;
      for (let j = 0; j < extra; j++) {
        const score = residual * senses[3 * n + j];
        trace[start + j] += score;
        gradient[start + j] += 2 * immediate * score;
      }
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
export function restoreTemporal(layout, saved, imprint = false, rules) {
  check(
    Array.isArray(layout?.inputs) &&
      Array.isArray(layout?.outputs) &&
      layout.inputs.length <= 16384 &&
      layout.outputs.length <= 16384 &&
      layout.outputs.length % 2 === 0 &&
      layout.inputs.every((key) => typeof key === 'string') &&
      layout.outputs.every((key) => typeof key === 'string'),
  );
  const gene = checkedGene(saved.gene, rules);
  const slots = columns(layout, gene),
    n = slots.length;
  const extra = productCount(gene, n);
  const count = (n + extra) * (layout.outputs.length / 2);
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
  const senses = array(saved.senses, 3 * n + extra);
  for (let j = 3 * n; j < senses.length; j++) check(Math.abs(senses[j]) <= 1);
  for (let j = 0; j < n; j++) {
    check(senses[n + j] === -1 || senses[n + j] >= 0);
    check(Math.abs(senses[2 * n + j]) <= 1);
  }
  const admission = saved.admission;
  if (admission !== undefined) {
    check(admission && provisionalProducts(layout, { gene, slots }));
    check(Array.isArray(admission.pairs) && admission.pairs.length === extra &&
      admission.pairs.every((x) => Number.isSafeInteger(x) && x >= 0 && x <= layout.outputs.length / 2));
    check(Number.isFinite(admission.squareSum) && admission.squareSum >= 0);
  }
  return wire(
    {
      gene,
      slots,
      adaptation: saved.adaptation,
      senses,
      weights,
      trace: array(saved.trace, count),
      gradient: array(saved.gradient, count),
      ...(saved.received === undefined ? {} : {
        received: saved.received === null ? null : array(saved.received, count, 3),
      }),
      ...(admission === undefined ? {} : {
        admission: { pairs: admission.pairs.slice(), squareSum: admission.squareSum },
      }),
    },
    layout,
  );
}

function provisionalProducts(layout, { gene, slots }) {
  return gene.mix !== undefined && slots.length >= 5 && layout.outputs.length > 0 &&
    slots.some((i) => provisionalReceptor(layout.inputs[i]));
}

function untrainedSenses({ senses, slots, gradient, trace }) {
  const n = slots.length;
  for (let i = 0; i < senses.length; i++) if (senses[i] !== (i >= n && i < 2 * n ? -1 : 0)) return false;
  return !gradient.some(Boolean) && !trace.some(Boolean);
}

// A seed may carry learned connections but has made no decisions of
// its own. This also covers brains without provisional sensory products.
export function validSeedLearning(body) {
  if (body.id !== -1 || body.absoluteAgeTicks !== 0) return false;
  const nd = body.brain.brainNode?.neuronData;
  if (!nd) return true;
  return nd.learningUpdates === 0 && nd.temporalUpdates === 0 &&
    nd.returnPower === undefined && nd.eligibility === undefined &&
    nd.pendingState === null && nd.lastForecast === undefined && nd.expectation === undefined &&
    nd.rewardBaseline === 0 && nd.lastReward === 0 &&
    nd.experienceBuffer?.length === 0 && !nd.currentFrameActionDetails?.length &&
    !nd.hiddenState?.some(Boolean) && !!nd.temporal && untrainedSenses(nd.temporal);
}

// Only unborn tissue can carry this receipt. Dormant storage can wake a
// body with no active world, so it must be self-consistent on its own.
export function validAdmission(nd) {
  const { weights, received, products, slots, admission } = nd.temporal;
  if (!admission) return !provisionalProducts(nd.policyLayout, nd.temporal);
  if (!untrainedSenses(nd.temporal)) return false;
  const count = nd.inheritedParameters;
  if (!Number.isSafeInteger(count) || count < 0 || count > Number.MAX_SAFE_INTEGER - weights.length ||
      nd.learningUpdates !== 0 || nd.temporalUpdates !== 0 || received === undefined) return false;
  const rms = count ? Math.sqrt(admission.squareSum / count) : 0;
  if ((!count && admission.squareSum !== 0) || !Number.isFinite(nd.inheritedLearning) ||
      Math.abs(nd.inheritedLearning - rms) > rms * Number.EPSILON * 2) return false;
  const start = slots.length * (nd.policyLayout.outputs.length / 2);
  const nonzero = new Uint32Array(products.length);
  let direct = 0;
  for (let i = 0; i < weights.length; i++) {
    const value = weights[i];
    if (value !== (received?.[i] ?? 0)) return false;
    if (!value) continue;
    if (i < start) direct++;
    else nonzero[(i - start) % products.length]++;
  }
  if (direct > count || nd.inheritedTemporalChanges !== direct) return false;
  for (const [i, pairs] of admission.pairs.entries()) {
    if (nonzero[i] > pairs) return false;
    if (pairs && products[i].slice(1).some((k) =>
      provisionalReceptor(nd.policyLayout.inputs[slots[Math.abs(k) - 1]]))) return false;
  }
  return true;
}

export { columns as temporalColumns, checkedGene as checkedTemporalGene };
