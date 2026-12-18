#!/usr/bin/env node
// An anonymous sequence diagnostic. No physical actuation or simulation.
// Run node node-harness/contextLearning.mjs --seeds 96 --ticks 6000 --json
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../sim-server/public/full-sim/js/config.js';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import {
  initializeAdaptivePolicy, LEARNING_TRANSFER,
} from '../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { trainRecurrentPolicy } from '../sim-server/public/full-sim/js/classes/recurrentLearning.mjs';
import {
  createTemporal, driveTemporal, settleTemporal, temporalImprint, trainTemporal, FLOW, LIGHT, LOCAL_DYE,
} from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../sim-server/public/full-sim/js/engine/randomScope.mjs';

const rules = 39;
const tasks = ['relation', 'select', 'single'];
const windowSize = 10;
const layout = {
  inputs: ['Local R', 'Local G', 'Local B', 'Forward flow', 'Lateral flow', 'Local light']
    .map(name => 'organ/locus/1/0/3/' + name),
  outputs: ['probe/mean', 'probe/scale'],
};
const width = layout.inputs.length;
const make = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

// The anonymous core gets exactly six raw observations and one Gaussian.
// Build the real receptor layout separately so no other organ columns enter.
const profile = {
  EVOLUTION_RULES: rules,
  TRANSMIT_LEARNING: true,
  RECURRENT_LEARNING: true,
  NEURAL_INPUT_SIZE_BASE: width,
  NEURAL_OUTPUTS_PER_GRABBER_TOGGLE: 2,
  NUMERIC_POLICY_INPUTS: false,
  SENSORY_CONTROL: false,
  LEARNING_RATE: 0.01,
  DISCOUNT_FACTOR_GAMMA: 0.98,
};

const stream = (seed, channel) =>
  mulberry32(Math.imul(seed + 31, 0x9e3779b1) ^ Math.imul(channel, 0x85ebca6b));
const sign = x => x < 0 ? -1 : 1;
const bit = random => sign(random() - 0.5);

function controller(seed, mixed, parent = null, fractions) {
  const core = { hiddenLayerSize: 10, inputVectorSize: width, outputVectorSize: 2 };
  const body = { temporalGene: fractions, massPoints: [{ policyOrigin: 'probe', nodeType: 'probe', canBeGrabber: true }], springs: [] };
  withRandomSource(stream(seed, 1), () => initializeAdaptivePolicy(body, core, parent?.core));
  assert.equal(core.policyLayout.inputs.length, width);
  assert.equal(core.policyLayout.outputs.length, 2);
  assert(core.hiddenState.every(x => x === 0) && !core.eligibility && !core.learningUpdates);
  core.experienceBuffer = [];
  const source = parent && temporalImprint(parent.history);
  const gene = { ...(source?.gene ?? { mask: LOCAL_DYE | FLOW | LIGHT, halfLife: 3, rate: 0.12 }), ...fractions };
  if (!source && mixed) gene.mix = stream(seed, 3).getSeed();
  const history = createTemporal(layout, gene, source ? {
    previous: layout, source, transfer: LEARNING_TRANSFER,
  } : {});
  assert.equal(history.slots.length, width);
  assert.equal(history.weights.length, mixed ? width + 8 : width);
  assert(history.gradient.every(x => x === 0) && history.trace.every(x => x === 0));
  if (parent) {
    assert.deepEqual(history.weights, parent.history.weights.map((w, i) => {
      const fraction = (i < width ? gene.keepDirect : gene.keepMixed) ?? LEARNING_TRANSFER;
      return fraction === 0 ? 0 : w * fraction;
    }));
  }
  return { core, history, proxy: { brainNode: { neuronData: core } } };
}

function predict(c, x) {
  Brain.prototype._propagateBrainOutputs.call(c.proxy, x);
  const out = c.core.rawOutputs;
  driveTemporal(c.history, x, out);
  const scale = Math.max(-3, Math.min(1, out[1]));
  return { mean: out[0], stdDev: Math.exp(scale) + 1e-6, scaleClamped: scale !== out[1] };
}

function assignment(seed) {
  const random = stream(seed, 4), columns = make(width, i => i);
  const take = () => columns.splice(Math.floor(random() * columns.length), 1)[0];
  return { a: take(), b: take(), c: take(), polarity: seed % 2 ? -1 : 1 };
}

// 'relation' requires both signs. 'select' chooses one of two old signs
// according to a later cue. 'single' tests ordinary one-cue recall.
function target(task, a, b, c) {
  if (task === 'relation') return a * b;
  if (task === 'select') return c > 0 ? a : b;
  return a;
}

function schedule(random, size) {
  const end = 2 + Math.floor(random() * 3);
  const amplitudes = make(3, () => 0.07 + 0.06 * random());
  const samples = make(size, () => make(width, () => 0.5 + (random() - 0.5) * 0.002));
  return { end, amplitudes, samples };
}

function sequence(batch, task, columns, a, b, c) {
  const { end, amplitudes, samples } = batch;
  const frames = samples.map(x => x.slice()), last = frames.at(-1);
  for (const t of [end - 1, end]) {
    frames[t][columns.a] += a * amplitudes[0];
    if (task === 'select') frames[t][columns.b] += b * amplitudes[1];
  }
  if (task !== 'select') last[columns.b] += b * amplitudes[1];
  last[columns.c] += c * amplitudes[2];
  return frames;
}

// Standard normal CDF. Both signs share the same approximation.
function phi(z) {
  if (z === 0) return 0.5;
  const x = Math.abs(z), t = 1 / (1 + 0.2316419 * x);
  const tail = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI) * t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}

// Hold weights fixed. All eight signs share the same starting neural state,
// pulse times, magnitudes and background. One prechosen arm continues to
// the next group. No evaluation state reaches training or a sibling.
function evaluate(source, seed, task, held, { longer = false, erase = false, mute = false } = {}) {
  const random = stream(seed, longer ? 8 : 7), choose = stream(seed, 17);
  const cols = assignment(seed);
  const core = { ...source.core };
  // Rebuild the non-enumerable product plan before copying the donor's
  // live coefficients. A shallow copy would accidentally mute every pair.
  const history = createTemporal(layout, source.history.gene);
  history.weights.set(source.history.weights);
  const c = { core, history, proxy: { brainNode: { neuronData: core } } };
  if (mute) history.weights.fill(0, history.slots.length * layout.outputs.length / 2);
  const fresh = erase && createTemporal(layout, history.gene);
  let start = core.hiddenState, senses = source.history.senses;
  let score = 0, interaction = 0, clamped = 0;
  for (let g = 0; g < held; g++) {
    const batch = schedule(random, longer ? 16 : windowSize), path = Math.floor(8 * choose());
    let next, trace;
    for (let i = 0; i < 8; i++) {
      const a = i & 1 ? 1 : -1, b = i & 2 ? 1 : -1, context = i & 4 ? 1 : -1;
      const frames = sequence(batch, task, cols, a, b, context);
      core.hiddenState = start;
      history.senses = senses.slice();
      for (let t = 0; t < frames.length - 1; t++) predict(c, frames[t]);
      if (erase) {
        core.hiddenState = Array(core.hiddenLayerSize).fill(0);
        history.senses = fresh.senses.slice();
      }
      const { mean, stdDev, scaleClamped } = predict(c, frames.at(-1));
      const label = cols.polarity * target(task, a, b, context);
      score += phi(label * mean / stdDev);
      clamped += Number(scaleClamped);
      // Signed mean contrast isolates a relation before the Gaussian
      // threshold. In the selection task the additive terms cancel.
      const code = task === 'select' ? context * (a - b) : target(task, a, b, context);
      interaction += mean * cols.polarity * code;
      if (i === path) {
        next = core.hiddenState;
        trace = history.senses;
      }
    }
    start = next;
    senses = trace;
  }
  const n = 8 * held;
  const result = { accuracy: score / n, contrast: interaction / n, clamped: clamped / n };
  if (erase) assert(Math.abs(result.accuracy - 0.5) < 1e-12 && Math.abs(result.contrast) < 1e-12);
  return result;
}

function learn(c, seed, task, shuffled, ticks, held, polarity = 1, channel = 0) {
  const { core, history } = c;
  const cols = assignment(seed), random = stream(seed, 5 + channel), noise = stream(seed, 6 + channel);
  const observations = {};
  for (let t = 0; t < ticks; t += windowSize) {
    const a = bit(random), b = bit(random), context = bit(random), independent = bit(random);
    const label = cols.polarity * polarity * (shuffled ? independent : target(task, a, b, context));
    const draw = Math.sqrt(-2 * Math.log(1 - noise())) * Math.cos(2 * Math.PI * noise());
    const batch = schedule(random, windowSize);
    const frames = sequence(batch, task, cols, a, b, context);
    for (let i = 0; i < windowSize; i++) {
      const state = frames[i], policy = predict(c, state);
      const actions = [];
      let reward = 0;
      if (i === windowSize - 1) {
        const sampledAction = policy.mean + policy.stdDev * draw;
        actions.push({ outputIndex: 0, ...policy, sampledAction });
        reward = sign(sampledAction) === label ? 1 : -1;
      }
      if (config.LEARNING_RATE > 0) {
        settleTemporal(history, actions, reward - core.rewardBaseline, config.DISCOUNT_FACTOR_GAMMA);
      }
      core.experienceBuffer.push({
        state, reward, actionDetails: [actions[0] ?? null],
        prior: core.previousHiddenState, hidden: core.hiddenState,
      });
    }
    trainRecurrentPolicy(core);
    if (config.LEARNING_RATE > 0) trainTemporal(history, core.returnPower);
    core.experienceBuffer = [];
    const elapsed = t + windowSize;
    if (held && (elapsed === 1200 || elapsed === ticks)) {
      observations[elapsed] = evaluate(c, seed, task, held);
    }
  }
  return observations;
}

function train(seed, task, mixed, shuffled, ticks, held) {
  const c = controller(seed, mixed);
  const observations = learn(c, seed, task, shuffled, ticks, held);
  // No held-out activity or training occurs between these transmissions.
  const f1 = controller(seed, mixed, c), f2 = controller(seed, mixed, f1);
  return {
    seed, task, mixed, shuffled, observations,
    longer: evaluate(c, seed, task, held, { longer: true }),
    erased: evaluate(c, seed, task, held, { erase: true }),
    muted: evaluate(c, seed, task, held, { mute: true }),
    f1: evaluate(f1, seed, task, held),
    sibling: evaluate(f1, seed, task, held, { mute: true }),
    f2: evaluate(f2, seed, task, held),
  };
}

// Matched artificial siblings isolate a transmission effect. Rates are set
// before calling the production inheritance code. No local tissue is present
// in this six-input assay. No one can inherit a hidden state or credit.
const schedules = {
  zero: [0, 0, 0], quarter: [0.25, 0.25, 0.25],
  core: [0.9, 0.25, 0.25], direct: [0.25, 0.9, 0.25], products: [0.25, 0.25, 0.9],
  strong: [0.9, 0.9, 0.9], selective: [0.1, 0.25, 0.9],
};

function compareRetention(seed, task, ticks, held, rows) {
  const parent = controller(seed, true);
  learn(parent, seed, task, false, ticks, 0);
  const score = c => evaluate(c, seed, task, held).accuracy;
  const trained = score(parent);
  for (const [name, [keepCore, keepDirect, keepMixed]] of Object.entries(schedules)) {
    const rates = { keepCore, keepLocal: keepCore, keepDirect, keepMixed };
    const child = controller(seed, true, parent, rates);
    const grandchild = controller(seed, true, child, rates);
    const sibling = controller(seed, true, parent, rates);
    const first = score(child), grand = score(grandchild);
    // The two children experience identical stimuli and action noise. The
    // sign of the reward is the sole intervention after birth.
    learn(child, seed, task, false, 1200, 0, 1, 31);
    learn(sibling, seed, task, false, 1200, 0, -1, 31);
    rows.push({ seed, task, name, trained, first, grand, stable: score(child), switched: 1 - score(sibling) });
  }
}

function retentionTable(rows) {
  return tasks.flatMap(task => Object.keys(schedules).map(name => {
    const group = rows.filter(r => r.task === task && r.name === name);
    const result = { task, name };
    for (const k of ['trained', 'first', 'grand', 'stable', 'switched'])
      result[k] = (100 * mean(group.map(r => r[k]))).toFixed(2);
    return result;
  }));
}

export function runContextLearning({
  start = 21300, seeds = 96, ticks = 6000, held = 24, frozen = false, retention = false,
} = {}) {
  assert(Number.isSafeInteger(start) && start >= 0, 'Expected a nonnegative starting seed.');
  assert([seeds, ticks, held].every(n => Number.isSafeInteger(n) && n > 0), 'Counts must be positive integers.');
  assert(start + seeds <= 2 ** 32, 'The seed range exceeds 32 bits.');
  assert(ticks % windowSize === 0, 'Training must end on a ten-tick boundary.');
  const original = { ...config }, rows = [];
  try {
    Object.assign(config, profile);
    if (frozen) config.LEARNING_RATE = 0;
    if (retention) {
      config.EVOLUTION_RULES = 43;
      for (let seed = start; seed < start + seeds; seed++)
        for (const task of tasks) compareRetention(seed, task, ticks, held, rows);
      return { rules: 43, start, seeds, ticks, held, frozen, schedules, rows, table: retentionTable(rows) };
    }
    for (let seed = start; seed < start + seeds; seed++) {
      for (const task of tasks) {
        for (const mixed of [false, true]) {
          for (const shuffled of [false, true]) {
            rows.push(train(seed, task, mixed, shuffled, ticks, held));
          }
        }
      }
    }
    return { rules, start, seeds, ticks, held, frozen, rows, paired: differences(rows, ticks) };
  } finally {
    for (const key of Object.keys(profile)) if (!Object.hasOwn(original, key)) delete config[key];
    Object.assign(config, original);
  }
}

const mean = list => list.reduce((a, b) => a + b, 0) / list.length;

// One paired difference per independent seed. Each held-out block contains
// related presentations and does not increase the sample size here.
function differences(rows, ticks) {
  const result = {};
  for (const task of tasks) {
    const group = rows.filter(r => r.task === task && !r.shuffled);
    const scores = mixed => group.filter(r => r.mixed === mixed).map(r => r.observations[ticks].accuracy);
    const plain = scores(false);
    const delta = scores(true).map((x, i) => 100 * (x - plain[i]));
    const points = mean(delta);
    const se = delta.length > 1
      ? Math.sqrt(mean(delta.map(x => (x - points) ** 2)) / (delta.length - 1))
      : null;
    result[task] = { points, se };
  }
  return result;
}

function printResults({ rows, ticks, paired }) {
  const table = [];
  for (const task of tasks) {
    for (const mixed of [false, true]) {
      const group = rows.filter(r => r.mixed === mixed && r.task === task);
      const trained = group.filter(r => !r.shuffled), controls = group.filter(r => r.shuffled);
      const pct = fn => (100 * mean(trained.map(fn))).toFixed(2);
      const accuracy = row => row.observations[ticks].accuracy;
      table.push({
        task, mixed,
        adult: pct(accuracy),
        random: (100 * mean(controls.map(accuracy))).toFixed(2),
        longer: pct(r => r.longer.accuracy),
        muted: pct(r => r.muted.accuracy),
        F1: pct(r => r.f1.accuracy),
        sibling: pct(r => r.sibling.accuracy),
        F2: pct(r => r.f2.accuracy),
      });
    }
  }
  console.table(table);
  console.log('Mixed minus plain, in percentage points');
  console.table(paired);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      start: { type: 'string' }, seeds: { type: 'string' },
      ticks: { type: 'string' }, held: { type: 'string' },
      json: { type: 'boolean' }, frozen: { type: 'boolean' }, retention: { type: 'boolean' },
    },
  });
  const options = { frozen: values.frozen, retention: values.retention };
  for (const key of ['start', 'seeds', 'ticks', 'held']) {
    if (values[key] !== undefined) options[key] = Number(values[key]);
  }
  const report = runContextLearning(options);
  if (values.json) console.log(JSON.stringify(report));
  else if (values.retention) console.table(report.table);
  else printResults(report);
}
