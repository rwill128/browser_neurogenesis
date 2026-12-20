import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { followExpectation, replayExpectation } from '../../scripts/replay-expectation.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const id = 33;
const controller = b => b.brain.brainNode.neuronData;
async function fixture(t, rules = 121) {
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'basin', gpu: false, rules });
  t.after(() => w.dispose());
  for (let i = 0; i < 4; i++) w.step();
  return w;
}

test('only the new immediate score is bypassed, including a saved pending sample', async t => {
  const w = await fixture(t);
  const subject = w.living.get(id), nd = controller(subject);
  const prior = structuredClone(nd.experienceBuffer), pending = nd.expectation.pending;
  const base = nd.pendingForecast, n = nd.expectation.count;
  assert.notEqual(base, pending);
  assert.ok(prior.some(r => r.forecast !== r.immediateForecast));
  const { frames, arm } = await followExpectation(w, { id, ticks: 1, bypass: true });
  assert.equal(frames.length, 1);
  assert.deepEqual(nd.experienceBuffer.slice(0, -1), prior);
  assert.equal(nd.experienceBuffer.at(-1).immediateForecast, base);
  assert.equal(nd.expectation.count, n + 1);
  assert.equal(nd.expectation.last, pending);
  assert.equal(arm.forecast.first.prediction, pending);
  assert.equal(arm.forecast.first.reward, nd.lastReward);
  assert.equal(arm.forecast.error2, (nd.lastReward - pending) ** 2);
  assert.equal(arm.forecast.base2, (nd.lastReward - base) ** 2);
  assert.equal(arm.activity.firstUpdate, null);
  // A second learner with a nonzero correction must still use it.
  assert.ok(w.population.some(b => {
    if (b === subject) return false;
    const other = b.brain?.brainNode?.neuronData, row = other?.experienceBuffer?.at(-1);
    return row && row.forecast !== row.immediateForecast && row.immediateForecast === other.expectation.last;
  }));
  for (const name of ['useExpectation', 'observeFood', 'observeExchange'])
    assert.ok(!(name in w.state.spatialGrid));
});

test('an observed continuation matches the entire uninstrumented ocean and diverges only after training', async t => {
  const w = await fixture(t), dir = await mkdtemp(join(tmpdir(), 'expectation-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz');
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const b = w.living.get(id), nd = controller(b), buffered = nd.experienceBuffer.length;
  const prediction = nd.expectation.pending, base = nd.pendingForecast;
  const samples = nd.currentFrameActionDetails.length, initial = await digest(w);
  const ticks = 30, startEating = b.energyGainedFromEating;
  for (let i = 0; i < ticks; ++i) w.step();
  const expect = await digest(w);
  const r = await replayExpectation({ source, id, ticks, expect });
  const { organic, bypass } = r.arms;
  assert.equal(r.initial, initial);
  assert.equal(r.opening.buffered, buffered);
  assert.equal(r.opening.pending.samples.length, samples);
  assert.equal(r.reference, expect);
  assert.equal(organic.end, expect);
  assert.notEqual(bypass.end, expect);
  assert.equal(organic.finalReserve, b.creatureEnergy);
  assert.equal(organic.loose, b.energyGainedFromEating - startEating);
  assert.ok(organic.loose > 0);
  assert.deepEqual(organic.forecast.first, bypass.forecast.first);
  for (const arm of [organic, bypass]) {
    assert.equal(arm.forecast.first.prediction, prediction);
    assert.equal(arm.forecast.first.base, base);
    assert.equal(arm.forecast.first.tick, r.start + 1);
    assert.equal(arm.forecast.count, ticks);
    assert.ok(arm.forecast.correctedFresh > 0);
    assert.equal(arm.activity.firstUpdate, 11);
    assert.ok(arm.activity.updates && arm.activity.temporalUpdates);
    assert.ok(arm.activity.draws > ticks && arm.activity.thrustTicks > 0);
    assert.ok(arm.jetCost > 0 && arm.swimmerCost > 0);
    assert.equal(arm.food.distinctPaid, arm.food.seenEarlier + arm.food.seenSameTick + arm.food.unseen);
    assert.ok(Math.abs(arm.loose - arm.food.plankton - arm.food.detritus) < 1e-10);
    assert.equal(arm.seeds, 0);
  }
  assert.equal(r.firstDifference.draws, null);
  assert.equal(r.firstDifference.samples, 11);
  assert.equal(r.firstDifference.commands, 11);
  assert.ok(r.firstDifference.thrust >= 11);
  assert.ok(r.firstDifference.pose > 11);
  assert.ok(r.firstDifference.reserve > 11);
});

test('invalid windows, older rules and competing observers fail before advancing', async t => {
  const old = await fixture(t, 120);
  await assert.rejects(followExpectation(old, { id, ticks: 1 }), /learned energy forecast/);
  const w = await fixture(t);
  await assert.rejects(followExpectation(w, { id, ticks: 0 }), /horizon/);
  await assert.rejects(followExpectation(w, { id: 123456, ticks: 1 }), /living animal/);
  const observer = w.state.spatialGrid.observeFood = {};
  await assert.rejects(followExpectation(w, { id, ticks: 1 }), /dedicated replay/);
  assert.equal(w.state.spatialGrid.observeFood, observer);
  assert.ok(!('useExpectation' in w.state.spatialGrid));
  assert.equal(w.tick, 4);
});
