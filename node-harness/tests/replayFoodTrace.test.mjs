import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { replayFoodTrace, traceSample } from '../../scripts/replay-food-trace.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('mean and mute change only non-eye food trace inputs', () => {
  const massPoints = [N.EATER, N.EYE, N.JET, N.EYE, N.SWIMMER].map(nodeType => ({ nodeType }));
  const start = 15, stride = ORGAN_INPUTS;
  const raw = new Float64Array(start + stride * massPoints.length).fill(-.5);
  const indices = [0, 2, 4].map(i => start + i * stride + TRACE_SLOT);
  const sample = (out, mode) => traceSample({ massPoints }, out, start, stride, mode);
  indices.forEach((j, i) => { raw[j] = [.25, 0, .875][i]; });
  for (const mode of ['ordinary', 'mean', 'muted']) {
    const out = raw.slice(), expected = raw.slice();
    if (mode !== 'ordinary') for (const j of indices) expected[j] = mode === 'mean' ? .375 : 0;
    assert.deepEqual(sample(out, mode), { sites: 3, mean: .375, span: .875, changed: mode !== 'ordinary' });
    assert.deepEqual(out, expected);
  }
  // A repeated value can round differently if summed and divided.
  for (const j of indices) raw[j] = .1;
  const uniform = raw.slice();
  assert.equal(sample(uniform, 'mean').changed, false);
  assert.deepEqual(uniform, raw);
  assert.equal(sample(uniform, 'muted').changed, true);
  assert.equal(sample(uniform, 'muted').changed, false);
  assert.throws(() => sample(raw, 'unknown'), /Unknown/);
});

async function fixture(t, rules = 131) {
  const w = await createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 38; i++) w.step();
  const dir = await mkdtemp(join(tmpdir(), 'food-trace-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return { w, source };
}

test('live trace substitution leaves chemistry, prior memory, eye colors and other senses intact', async t => {
  const { w } = await fixture(t);
  const b = w.living.get(9), grid = w.state.spatialGrid;
  let observed = false;
  grid.observeTraceInputs = (body, input, start, stride) => {
    if (body !== b) return;
    const nd = b.brain.brainNode.neuronData;
    const prior = nd.pendingState.slice(), field = w.fluid.foodTrace.slice();
    const expected = input.slice();
    const { span, mean } = traceSample(b, input, start, stride, 'mean');
    assert.ok(span > 0 && mean > 0);
    assert.ok(b.massPoints.some(p => p.nodeType === N.EYE));
    b.massPoints.forEach((p, i) => {
      if (p.nodeType !== N.EYE) expected[start + i * stride + TRACE_SLOT] = mean;
    });
    assert.deepEqual(input, expected);
    assert.deepEqual(nd.pendingState, prior);
    assert.deepEqual(w.fluid.foodTrace, field);
    observed = true;
  };
  try { w.step(); } finally { delete grid.observeTraceInputs; }
  assert.ok(observed);
});

test('complete branches share an opening and motor noise, ordinary matches uninterrupted physics', async t => {
  const { w, source } = await fixture(t);
  const id = 9, ticks = 40, initial = await digest(w);
  const b = w.living.get(id);
  const loose = () => b.energyGainedFromEating - (b.observation.seedIntake ?? 0);
  const food = loose();
  for (let i = 0; i < ticks; i++) w.step();
  const end = await digest(w);
  const report = await replayFoodTrace({ source, id, ticks });
  const { ordinary, muted, mean } = report.arms;
  assert.equal(report.initial, initial);
  assert.equal(report.reference, end);
  assert.equal(ordinary.end, end);
  assert.equal(ordinary.endReserve, b.creatureEnergy);
  assert.equal(ordinary.loose, loose() - food);
  assert.equal(ordinary.stats.changes, 0);
  assert.ok(ordinary.stats.peakSpan > .1);
  assert.equal(ordinary.stats.decisions, ticks);
  for (const trial of [muted, mean]) {
    assert.notEqual(trial.end, end);
    assert.equal(trial.pair.firstInput, 39);
    assert.ok(trial.pair.draws > 0 && trial.pair.thrustPairs > 0);
    assert.equal(trial.pair.unmatched, 0);
    assert.ok(trial.pair.firstCommand >= 39 && trial.pair.firstThrust >= trial.pair.firstCommand);
    assert.ok(trial.pair.changedThrust > 0 && trial.pair.maxSeparation > 0);
    assert.ok(trial.motion > 0 && trial.basal > 0);
  }
  assert.notEqual(mean.end, muted.end);
});

test('blank water produces no intervention and an incorrect reference fails closed', async t => {
  const { w, source } = await fixture(t);
  w.step();
  const expect = await digest(w);
  const report = await replayFoodTrace({ source, id: 0, ticks: 1, expect });
  for (const arm of Object.values(report.arms)) {
    assert.equal(arm.stats.decisions, 1);
    assert.equal(arm.stats.firstSignal, null);
    assert.equal(arm.stats.changes, 0);
    assert.equal(arm.end, expect);
  }
  await assert.rejects(replayFoodTrace({ source, id: 9, ticks: 1, expect: report.initial }), /Untreated/);
});

test('pre-trace saves are never interpreted as food receptor observations', async t => {
  const { source } = await fixture(t, 130);
  await assert.rejects(replayFoodTrace({ source, id: 9, ticks: 1 }), /food trace world/);
});
