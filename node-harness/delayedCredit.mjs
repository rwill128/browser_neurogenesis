#!/usr/bin/env node
// A controlled test of credit assignment. The same motor channel samples
// new commands before the consequences of earlier commands can arrive.
// Physical foraging and muscle experiments are separate.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { createBasin, CURRENT_RULES } from '../sim-server/public/observatory/world.mjs';
import { previewOutputs } from '../sim-server/public/observatory/foodBearing.mjs';
import config from '../js/config.js';
import { CREDIT_TIME_RULES, discountFromTicks, validDiscount } from '../sim-server/public/full-sim/js/classes/creditTime.mjs';
import { createTemporal } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { Brain } from '../js/classes/Brain.js';
import { initializeAdaptivePolicy } from '../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { RLRewardStrategy } from '../js/classes/constants.js';
import { mulberry32 } from '../js/engine/random.mjs';
import { withRandomSource } from '../js/engine/randomScope.mjs';

const { values: v } = parseArgs({
  options: {
    rules: { type: 'string' },
    'credit-half-life': { type: 'string' },
    start: { type: 'string', default: '400' },
    seeds: { type: 'string', default: '96' },
    ticks: { type: 'string', default: '1200' },
    period: { type: 'string', default: '4' },
    delays: { type: 'string', default: '1,5,15,30,60' },
    held: { type: 'string', default: '128' },
    json: { type: 'boolean' },
  },
});
const rules = Number(v.rules ?? CURRENT_RULES),
  first = Number(v.start),
  seeds = Number(v.seeds),
  steps = Number(v.ticks);
const delays = v.delays.split(',').map(Number),
  held = Number(v.held),
  period = Number(v.period);
assert(Number.isSafeInteger(first) && first >= 0);
assert([steps, held, period, ...delays, seeds].every((x) => Number.isSafeInteger(x) && x > 0));
assert(seeds >= 2 && period <= steps && delays.every((d) => d <= steps));
const halfLife = v['credit-half-life'] === undefined ? null : Number(v['credit-half-life']);
if (halfLife !== null) {
  assert(rules >= CREDIT_TIME_RULES && validDiscount(discountFromTicks(halfLife)), 'Use rules 102 or newer and a credit half-life of 2 to 256 ticks.');
}
const setup = await createBasin({ gpu: false, scale: 1, seed: 1321, rules });
setup.dispose();
// Isolate transmitted learning from changes to the inherited coefficients.
config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
const windowSize = config.TRAINING_INTERVAL_FRAMES;
assert.equal(steps % windowSize, 0, 'Use a whole number of training windows.');
function sources(index) {
  // Independent streams. Both rules receive identical cues,
  // distractors and action-noise draws. Held-out sequences use their own stream.
  return {
    init: (0x3153951 + Math.imul(index, 0x12fe0c11)) >>> 0,
    task: (0x90f015b + Math.imul(index, 0x481c1f1)) >>> 0,
    train: (0x5778a + Math.imul(index, 0x3952603)) >>> 0,
    test: (0xab217 + Math.imul(index, 0x32322f)) >>> 0,
    gaussian: (0x257a1 + Math.imul(index, 0x7e2a6df)) >>> 0,
  };
}
// Normal CDF with uniform absolute error < 8e-8. Paired signs yield exactly
// chance if the model has no access to the cue.
function phi(z) {
  if (z === 0) return 0.5;
  const x = Math.abs(z),
    t = 1 / (1 + 0.2316419 * x);
  const tail =
    (Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}
function taskFor(d, seeds, index) {
  const draw = mulberry32(seeds.task);
  const code = index % 2 ? -1 : 1;
  const output = 2 * Math.floor((draw() * d.outputVectorSize) / 2);
  const base = d.pendingState?.slice() ?? Array(d.inputVectorSize).fill(0);
  const columns = Array.from({ length: base.length }, (_, i) => i);
  for (let i = columns.length - 1; i > 0; i--) {
    const j = Math.floor(draw() * (i + 1));
    [columns[i], columns[j]] = [columns[j], columns[i]];
  }
  // A balanced one-frame anonymous code occupies ~1/6 of sensory columns.
  // Other columns receive white noise at every tick. No actuator role is named.
  const cue = columns.splice(0, Math.round(base.length / 6));
  const signs = cue.map(() => (draw() < 0.5 ? -1 : 1));
  const noise = columns.slice(0, Math.min(6, columns.length));
  function setCue(x, bit) {
    for (let j = 0; j < cue.length; j++) x[cue[j]] = base[cue[j]] + signs[j] * bit;
  }
  function fill(x, rng) {
    for (const j of noise) x[j] = base[j] + 0.1 * (2 * rng() - 1);
  }
  return { code, output, base, setCue, fill };
}
const point = (origin) => ({ nodeType: 'probe', policyOrigin: origin, canBeGrabber: true });
function fixture(index, parent = null) {
  const body = {
    massPoints: [point('p0')],
    springs: [],
    // Leave room for every possible payout. Since rules 35 the keyed
    // motor draw also requires an identity and an advancing age.
    id: index,
    ...(parent?.temporal && rules >= CREDIT_TIME_RULES && { temporalGene: { ...parent.temporal.gene } }),
    absoluteAgeTicks: 0,
    creatureEnergy: 1e6,
    currentMaxEnergy: 1e6 + steps,
    energyTransferredToOffspring: 0,
    rewardStrategy: RLRewardStrategy.ENERGY_CHANGE,
    _shouldEvaluatePointActuation(p) {
      return p === this.enabled;
    },
  };
  const d = { hiddenLayerSize: 12, inputVectorSize: 26, outputVectorSize: 2 };
  withRandomSource(mulberry32(sources(index).init), () => initializeAdaptivePolicy(body, d, parent));
  if (halfLife !== null) {
    const discount = discountFromTicks(halfLife);
    if (!parent) d.temporal.gene.creditDecay = body.temporalGene.creditDecay = discount;
    assert.equal(d.temporal.gene.creditDecay, discount);
  }
  const brain = Object.assign(Object.create(Brain.prototype), {
    brainNode: { neuronData: d },
    softBody: body,
  });
  body.brain = brain;
  brain._initializeBrainRLComponents();
  assert.equal(d.eligibility, undefined);
  assert.equal(d.rewardBaseline, 0);
  assert.equal(d.experienceBuffer.length, 0);
  assert.equal(d.maxExperienceBufferSize, windowSize);
  const zero = Array(d.hiddenLayerSize).fill(0);
  let current,
    owed = 0,
    waiting = false;
  brain._gatherBrainInputs = () => current;
  // The real process settles the prior reward before calling this method.
  const forward = brain._propagateBrainOutputs;
  brain._propagateBrainOutputs = function (input) {
    if (waiting) {
      assert.equal(d.lastReward, owed, 'Reward did not settle before the next forward pass.');
      waiting = false;
    }
    forward.call(this, input);
  };
  function frame(x, who = null) {
    current = x;
    body.enabled = who;
    brain.process(1 / 60, null, null, null);
    body.absoluteAgeTicks++;
    assert.equal(d.currentFrameActionDetails.length, who ? 1 : 0);
    waiting = true;
    owed = 0;
    return d.currentFrameActionDetails[0]?.sampledAction;
  }
  function pay(reward) {
    assert(waiting);
    body.creatureEnergy += reward;
    owed += reward;
  }
  return { body, d, brain, frame, pay, zero };
}

function measure(index, delay) {
  const keys = sources(index);
  const { body, d, frame, pay, zero } = fixture(index);
  const { code, output, base, setCue, fill } = taskFor(d, keys, index);

  // Evaluate both signs from the same prior state on fresh distractors.
  // Use the Gaussian probability of the correct sign. Only the one drawn
  // cue advances the held-out trajectory, and training is disabled.
  function score(policy) {
    const test = mulberry32(keys.test);
    const clone = { ...policy, hiddenState: zero };
    // This fixture has one grip and no extra neural tissue. Start the
    // held-out stream with fresh receptor memory and the full projection
    // plan, which structuredClone would omit as a non-enumerable property.
    assert(!policy.localMemory);
    if (policy.temporal) {
      clone.temporal = createTemporal(policy.policyLayout, policy.temporal.gene);
      clone.temporal.weights.set(policy.temporal.weights);
    }
    const brain = { brainNode: { neuronData: clone } };
    let total = 0;
    const input = base.slice();
    for (let j = 0; j < held; j++) {
      const bit = test() < 0.5 ? -1 : 1;
      for (let t = 0; t < period; t++) {
        fill(input, test);
        setCue(input, t === period - 1 ? bit : 0);
        if (t === period - 1) {
          for (const k of [-1, 1]) {
            setCue(input, k);
            const outputs = previewOutputs(clone, input);
            const mu = outputs[output];
            const sd = Math.exp(Math.max(-3, Math.min(1, outputs[output + 1]))) + 1e-6;
            total += phi((k * code * mu) / sd);
          }
          setCue(input, bit);
        }
        Brain.prototype._propagateBrainOutputs.call(brain, input);
      }
    }
    return total / (2 * held);
  }
  const frozen = score(d);
  const innate = score(fixture(index, d).d);
  assert.equal(frozen, innate);
  const train = mulberry32(keys.train);
  const queue = new Float64Array(delay);
  let correct = 0,
    count = 0;
  const phase = index % period;
  withRandomSource(mulberry32(keys.gaussian), () => {
    for (let t = 0; t < steps; t++) {
      const x = base.slice(),
        act = t % period === phase;
      const bit = act ? (train() < 0.5 ? -1 : 1) : 0;
      setCue(x, bit);
      fill(x, train);
      const draw = frame(x, act ? body.massPoints[0] : null);
      let reward = 0;
      if (act) {
        reward = draw * code * bit > 0 ? 1 : -1;
        count++;
        if (reward === 1) correct++;
      }
      // Payment here enters the controller on the next frame. A delay
      // of one corresponds to the normal next-tick feedback in the world.
      queue[(t + delay - 1) % delay] = reward;
      pay(queue[t % delay]);
    }
    frame(base, null);
  });
  assert.equal(d.experienceBuffer.length, 0);
  const trained = score(d);
  const inherited = score(fixture(index, d).d);
  return {
    rules,
    index,
    delay,
    choices: count,
    frozen,
    trained,
    innate,
    inherited,
    gain: trained - frozen,
    transmission: inherited - innate,
    sampled: correct / count,
    updates: d.learningUpdates,
  };
}

function describe(rows, key) {
  const mean = rows.reduce((s, r) => s + r[key], 0) / rows.length;
  const variance = rows.reduce((s, r) => s + (r[key] - mean) ** 2, 0) / (rows.length - 1);
  return { mean, standardError: Math.sqrt(variance / rows.length) };
}
const results = delays.map((delay) => {
  const rows = Array.from({ length: seeds }, (_, i) => measure(first + i, delay));
  const result = { delay };
  for (const key of ['frozen', 'trained', 'gain', 'inherited', 'transmission', 'sampled'])
    result[key] = describe(rows, key);
  if (v.json) result.rows = rows;
  return result;
});
console.log(JSON.stringify({ rules, first, seeds, steps, held, period, ...(halfLife !== null && { halfLife }), results }, null, 2));
