#!/usr/bin/env node
// Deliberately reduced controlled assay of the existing rooted collector.
// No simulation patches. The only environmental intervention is illumination.
// Tests use frozen weights, fresh bodies and paired complementary light fields.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../js/config.js';
import { DT } from '../sim-server/public/observatory/world.mjs';
import { SoftBody } from '../js/classes/SoftBody.js';
import { rebuildSpatialGrid } from '../js/engine/stepWorld.mjs';
import { withRandomSource } from '../js/engine/randomScope.mjs';
import { mulberry32 } from '../js/engine/random.mjs';
import { prepare, chamber, leaf, data } from './muscleAssay.mjs';

const matrices = ['weightsIH', 'weightsHO', 'weightsHH', 'biasesH', 'biasesO'];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; --i) {
    const j = Math.floor((i + 1) * rng());
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Separate shuffled dwell lists give equal total exposure on both sides.
// Durations before and after a switch are not matched by construction.
export function reversals(seed, pairs, dwell) {
  const rng = mulberry32(seed);
  const side = rng() < 0.5 ? -1 : 1;
  function durations() {
    const out = [];
    for (let i = 0; i < pairs / 2; i++) {
      const extra = Math.floor(rng() * dwell * 0.48);
      out.push(dwell + extra, dwell - extra);
    }
    return shuffle(out, rng);
  }
  const a = durations(),
    b = durations();
  return a.flatMap((n, i) => [side * n, -side * b[i]]);
}
const inverse = (seq) => seq.map((n) => -n);
export function body(seed, source) {
  const copy = leaf(seed);
  assert.deepEqual(data(copy).policyLayout, data(source).policyLayout);
  for (const k of matrices) data(copy)[k] = structuredClone(data(source)[k]);
  return copy;
}
export function child(seed, parent) {
  const b = withRandomSource(
    mulberry32(seed),
    () => new SoftBody(2, (600 / 96) * 6 - 8, 24, parent),
  );
  assert.equal(data(b).pendingState, null);
  assert.deepEqual(data(b).policyLayout, data(parent).policyLayout);
  assert.equal(b.muscles.length, 1);
  assert.equal(b.muscles[0].activation, 0);
  return b;
}
function mask(b, mode) {
  if (!mode) return;
  const brain = b.brain,
    nd = data(b),
    get = brain._gatherBrainInputs;
  const lights = [],
    energy = [];
  nd.policyLayout.inputs.forEach((name, i) => {
    if (name.endsWith('/Local light')) lights.push(i);
    if (name.endsWith('/Energy change') || name === 'body/9') energy.push(i);
  });
  assert.equal(lights.length, 3);
  assert.equal(energy.length, 4);
  // These interventions occur after unmodified physical observation and before
  // both inference and training. They cannot affect incident light or payment.
  brain._gatherBrainInputs = function (...args) {
    const x = get.apply(this, args);
    if (mode === 'reset') {
      // Replace with fresh zeros to avoid changing buffers containing old states.
      nd.hiddenState = new Array(nd.hiddenLayerSize).fill(0);
    } else {
      for (let j = 0; j < lights.length; j++) {
        if (mode === 'roots' && j === 2) continue;
        if (mode === 'tip' && j !== 2) continue;
        x[lights[j]] = 0.5;
      }
      if (mode === 'blind') {
        x[3] = 0.5;
        for (const i of energy) x[i] = 0;
      }
    }
    return x;
  };
}
export function run(b, seq, offset, seed, rate = 0, mode = null) {
  const { state, fluid } = chamber(b, 0, offset);
  const n = Math.sqrt(b.lightField.length);
  const actions = mulberry32(seed);
  const muscle = b.muscles[0],
    nd = data(b);
  assert.equal(nd.outputVectorSize, 2);
  assert.equal(nd.pendingState, null);
  assert.ok(nd.weightsHH);
  assert.equal(
    nd.hiddenState.every((v) => v === 0),
    true,
  );
  mask(b, mode);
  const start = b.creatureEnergy;
  config.LEARNING_RATE = rate;
  const phase = [
    { count: 0, lit: 0, act: 0 },
    { count: 0, lit: 0, act: 0 },
  ];
  const after = Array.from({ length: Math.min(32, ...seq.map(Math.abs)) }, () => ({
    count: 0,
    lit: 0,
    act: 0,
  }));
  let t = 0;
  for (let k = 0; k < seq.length; k++) {
    const near = seq[k] > 0;
    const p = phase[Number(near)];
    for (let i = 0; i < b.lightField.length; i++) b.lightField[i] = Number(i % n < n / 2 === near);
    for (let lag = 0; lag < Math.abs(seq[k]); lag++) {
      fluid.step(++t);
      rebuildSpatialGrid(state, config);
      withRandomSource(actions, () => b.updateSelf(DT, fluid));
      assert.ok(
        !b.isUnstable && b.creatureEnergy > 0 && b.creatureEnergy < b.currentMaxEnergy,
        'energy clipping or unstable body',
      );
      const lit = Number(b.energyGainedFromPhotosynthesisThisTick > 0);
      p.count++;
      p.lit += lit;
      p.act += muscle.activation;
      if (k > 0 && lag < after.length) {
        const e = after[lag];
        e.count++;
        e.lit += lit;
        e.act += muscle.activation * (near ? 1 : -1);
      }
    }
  }
  assert.equal(b.motionGuardAccelerationClampEvents, 0);
  assert.equal(b.edgeLengthClampEvents, 0);
  if (!rate) assert.equal(nd.learningUpdates, 0);
  const [far, near] = phase;
  const result = {
    net: b.creatureEnergy - start,
    photo: b.energyGainedFromPhotosynthesis,
    hold: b.energyCostFromMuscleTension,
    work: b.energyCostFromMuscleWork,
    lit: (near.lit + far.lit) / t,
    act: (near.act + far.act) / t,
    updates: nd.learningUpdates,
  };
  if (near.count === far.count) {
    result.near = near.lit / near.count;
    result.far = far.lit / far.count;
    result.response = near.act / near.count - far.act / far.count;
    result.lag = after.map((x) => x.lit / x.count);
    result.activationLag = after.map((x) => x.act / x.count);
  }
  return result;
}
export function paired(a, b) {
  return Object.fromEntries(
    Object.keys(a).map((k) => [
      k,
      Array.isArray(a[k]) ? a[k].map((x, i) => (x + b[k][i]) / 2) : (a[k] + b[k]) / 2,
    ]),
  );
}
function trial(seed, settings) {
  const { pairs, dwell, testPairs, testDwell, rate } = settings;
  const trainSeq = reversals(seed ^ 0x268e0c99, pairs, dwell);
  const testSeq = reversals(seed ^ 0xa03658ac, testPairs, testDwell);
  const trainTicks = 2 * pairs * dwell,
    testTicks = 2 * testPairs * testDwell;
  const trainSeed = seed ^ 0x6fc97f6b,
    testSeed = seed ^ 0xe16fba83;
  const offset = 0.4 + 0.5 * mulberry32(seed ^ 0xd1f593b9)();
  const trained = {},
    training = {},
    scores = {},
    fixed = {};
  for (const [group, seq, mode, lr] of [
    ['dynamic', trainSeq, null, rate],
    ['blind', trainSeq, 'blind', rate],
    ['near', [trainTicks], null, rate],
    ['far', [-trainTicks], null, rate],
    ['frozen', trainSeq, null, 0],
  ]) {
    const b = leaf(seed);
    if (trained.dynamic) assert.deepEqual(data(b).innatePolicy, data(trained.dynamic).innatePolicy);
    training[group] = run(b, seq, 0.65, trainSeed, lr, mode);
    trained[group] = b;
  }
  for (const [k, seq, mode] of [
    ['near', [trainTicks]],
    ['far', [-trainTicks]],
    ['blind', trainSeq, 'blind'],
  ])
    training[k + 'Frozen'] = run(leaf(seed), seq, 0.65, trainSeed, 0, mode);
  function score(make, mode) {
    const play = (seq) => run(make(), seq, offset, testSeed, 0, mode);
    return paired(play(testSeq), play(inverse(testSeq)));
  }
  for (const group of Object.keys(trained)) {
    const make = () => body(seed, trained[group]);
    scores[group] = score(make, group === 'blind' ? 'blind' : null);
    if (group === 'blind') continue;
    fixed[group] = {
      near: run(make(), [testTicks], offset, testSeed),
      far: run(make(), [-testTicks], offset, testSeed),
    };
  }
  // Acute tests keep the exact learned policy. Fully blind animals cannot
  // distinguish complementary schedules except via reward while still training.
  for (const mode of ['roots', 'tip', 'light', 'blind', 'reset'])
    scores['acute_' + mode] = score(() => body(seed, trained.dynamic), mode);
  const offspring = () => child(seed, trained.dynamic),
    naive = () => child(seed, trained.frozen);
  const a = offspring(),
    f = naive();
  assert.deepEqual(data(a).innatePolicy, data(f).innatePolicy);
  assert.equal(data(f).inheritedLearning, 0);
  scores.inherited = score(offspring);
  scores.innate = score(naive);
  scores.inheritedLightMask = score(offspring, 'light');
  scores.innateLightMask = score(naive, 'light');
  scores.frozenLightMask = score(() => body(seed, trained.frozen), 'light');
  for (const key of ['blind', 'acute_blind']) {
    assert.equal(scores[key].lit, 0.5);
    assert.equal(scores[key].response, 0);
  }
  return {
    seed,
    offset,
    trainSeq,
    testSeq,
    transfer: data(a).inheritedLearning,
    training,
    scores,
    fixed,
  };
}
export function stat(a) {
  const avg = mean(a);
  return {
    mean: avg,
    se: Math.sqrt(mean(a.map((x) => (x - avg) ** 2)) / (a.length - 1)),
    positive: a.filter((x) => x > 0).length,
  };
}
function analysis(rows) {
  const scores = {},
    diff = {},
    fixed = {},
    learning = {};
  for (const k of Object.keys(rows[0].scores)) {
    scores[k] = {};
    for (const m of ['net', 'lit', 'near', 'far', 'act', 'response', 'photo', 'hold', 'work'])
      scores[k][m] = stat(rows.map((r) => r.scores[k][m]));
    scores[k].lag = rows[0].scores[k].lag.map((_, i) => stat(rows.map((r) => r.scores[k].lag[i])));
    scores[k].activationLag = rows[0].scores[k].activationLag.map((_, i) =>
      stat(rows.map((r) => 2 * r.scores[k].activationLag[i])),
    );
    // A light-independent trajectory visits one lit side each pair of trials.
    // Foregoing ALL actuation cost therefore gives a conservative energy ceiling.
    scores[k].overPassive = stat(
      rows.map((r) => {
        const s = r.scores[k];
        return s.photo - r.scores.blind.photo - s.hold - s.work;
      }),
    );
  }
  for (const [a, b] of [
    ['dynamic', 'frozen'],
    ['dynamic', 'blind'],
    ['dynamic', 'near'],
    ['dynamic', 'far'],
    ['dynamic', 'acute_blind'],
    ['dynamic', 'acute_light'],
    ['dynamic', 'acute_roots'],
    ['dynamic', 'acute_tip'],
    ['dynamic', 'acute_reset'],
    ['inherited', 'innate'],
    ['inherited', 'inheritedLightMask'],
    ['innate', 'innateLightMask'],
  ]) {
    const name = a + '-' + b;
    diff[name] = {};
    for (const m of ['net', 'lit', 'near', 'far', 'act', 'response', 'photo', 'hold', 'work'])
      diff[name][m] = stat(rows.map((r) => r.scores[a][m] - r.scores[b][m]));
  }
  for (const k of ['near', 'far', 'dynamic']) {
    fixed[k] = {};
    for (const o of ['near', 'far'])
      fixed[k][o] = stat(rows.map((r) => r.fixed[k][o].net - r.fixed.frozen[o].net));
  }
  for (const k of ['dynamic', 'near', 'far', 'blind'])
    learning[k] = stat(
      rows.map(
        (r) => r.training[k].net - r.training[k === 'dynamic' ? 'frozen' : k + 'Frozen'].net,
      ),
    );
  for (const [a, b, m, n] of [
    ['dynamic', 'frozen', 'acute_light', 'frozenLightMask'],
    ['inherited', 'innate', 'inheritedLightMask', 'innateLightMask'],
  ]) {
    const effects = (diff[a + '-lightInteraction'] = {});
    for (const metric of ['net', 'lit', 'response'])
      effects[metric] = stat(
        rows.map(({ scores: s }) => s[a][metric] - s[b][metric] - (s[m][metric] - s[n][metric])),
      );
  }
  return { scores, diff, fixed, learning };
}
export async function assay({
  start = 3001,
  seeds = 64,
  pairs = 16,
  dwell = 75,
  testPairs = 6,
  testDwell = 60,
} = {}) {
  await prepare();
  const rate = config.LEARNING_RATE;
  assert.equal(config.EVOLUTION_RULES, 14);
  assert.ok(seeds >= 2 && pairs % 2 === 0 && testPairs % 2 === 0 && testDwell >= 60);
  const settings = {
    start,
    seeds,
    pairs,
    dwell,
    testPairs,
    testDwell,
    rate,
    rules: config.EVOLUTION_RULES,
  };
  const rows = Array.from({ length: seeds }, (_, i) => trial(start + i, settings));
  return { settings, summary: analysis(rows), rows };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: Object.fromEntries(
      ['start', 'seeds', 'pairs', 'dwell', 'testPairs', 'testDwell'].map((k) => [
        k,
        { type: 'string' },
      ]),
    ),
  });
  const opts = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)]));
  console.log(JSON.stringify(await assay(opts)));
}
