import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { discoverMeal, followMeal, replayMealForecast } from '../../scripts/replay-meal-forecast.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { checkpointFrames, loadFrames, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function fixture(t, rules = 121) {
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'basin', gpu: false, rules });
  t.after(() => w.dispose());
  for (let i = 0; i < 4; i++) w.step();
  return w;
}

test('four full continuations follow the same first meal, including a censored miss', async t => {
  const w = await fixture(t), dir = await mkdtemp(join(tmpdir(), 'meal-forecast-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz'), original = new Uint8Array(await new Response(saveStream(w)).arrayBuffer());
  await writeFile(source, original);
  const particles = w.state.particles.slice(), initial = await digest(w);
  const ticks = 24, b = w.living.get(16), before = b.energyGainedFromEating;
  for (let i = 0; i < ticks; i++) w.step();
  const expect = await digest(w);
  const r = await replayMealForecast({ source, id: 16, ticks, expect });
  const { organic, bypass, blind, both } = r.arms;
  assert.equal(r.initial, initial);
  assert.equal(r.reference, expect);
  assert.equal(organic.end, expect);
  assert.equal(r.target.walkKey, particles[r.target.index].walkKey);
  assert.ok(particles[r.target.index].isEaten);
  assert.equal(organic.firstPayment.tick, 28);
  assert.equal(organic.lostAt, 28);
  assert.ok(organic.firstPayment.gap < 0);
  assert.equal(organic.bites, 1);
  assert.equal(organic.amount, b.energyGainedFromEating - before);
  assert.equal(organic.amount, r.target.amount);
  assert.equal(organic.closest.tick, 27);
  assert.deepEqual([organic.samples, organic.sightTicks, organic.firstSight, organic.lastSight], [24, 24, 5, 28]);
  assert.equal(new Set(Object.values(r.arms).map(a => a.end)).size, 4);
  for (const a of [bypass, blind, both]) {
    assert.equal(a.firstPayment, null);
    assert.equal(a.amount, 0);
    assert.ok(a.closest.gap > 0 && a.closest.tick <= r.until);
    assert.equal(a.lostAt, null);
    assert.equal(a.death, null);
    assert.equal(a.settlements, ticks);
    assert.equal(a.blanked, a === bypass ? 0 : a.samples);
  }
  await assert.rejects(replayMealForecast({ source, id: 16, ticks: 1, expect }), /reference digest/);
  assert.deepEqual(new Uint8Array(await readFile(source)), original);
});

test('two eyes with distinct targets sharing a walk key lose only the specified reading', async t => {
  const w = await fixture(t), ps = w.state.particles;
  // The earlier array entry has the same key. Even a zero key is legal.
  ps[287].walkKey = ps[293].walkKey = 0;
  const blank = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => blank.dispose());
  w.step();
  const r = await followMeal(blank, { id: 18, ticks: 1, target: { index: 293, walkKey: 0 }, mode: 'blind' });
  assert.deepEqual([r.samples, r.blanked, r.closest], [1, 1, null]);
  const b = blank.living.get(18), nd = b.brain.brainNode.neuronData;
  const actual = w.living.get(18).brain.brainNode.neuronData;
  const changed = nd.policyLayout.inputs.filter((_, i) => nd.pendingState[i] !== actual.pendingState[i]);
  assert.ok(changed.includes('seen/locus/18/5/6/0'));
  assert.ok(changed.every(k => k.includes('/locus/18/5/6/0')));
  assert.equal(b.massPoints.filter(p => p.seesTarget).length, 2); // Physical eye state is restored.
  assert.ok(!Object.hasOwn(b.brain, '_gatherBrainInputs'));
  assert.ok(!('useExpectation' in blank.state.spatialGrid));
  assert.ok(!('observeFood' in blank.state.spatialGrid));
});

test('a partial payment uses the original contact radius, before the particle shrinks', async t => {
  const w = await fixture(t), b = w.living.get(16), mouth = b.massPoints[0];
  const p = w.state.particles[174], radius = p.radius;
  p.pos.x = mouth.pos.x + mouth.radius + .87 * radius;
  p.pos.y = mouth.pos.y;
  b.creatureEnergy = b.currentMaxEnergy - 28;
  const r = await followMeal(w, { id: 16, ticks: 1, target: { index: 174, walkKey: p.walkKey }, mode: 'organic' });
  assert.ok(p.life > 0 && p.radius < radius);
  assert.ok(r.firstPayment.gap < 0 && r.firstPayment.gap + radius - p.radius > 0);
  assert.equal(r.lostAt, null);
});

test('no substituted particle on restock, no stale hooks, no unsupported trial', async t => {
  const w = await fixture(t);
  const opts = { id: 16, ticks: 1 };
  await assert.rejects(followMeal(w, { ...opts, target: { index: 174, walkKey: -1 }, mode: 'both' }),
    /opening particle/);
  await assert.rejects(discoverMeal(w, { ...opts, ticks: 0 }), /horizon/);
  await assert.rejects(discoverMeal(w, { ...opts, id: 9999 }), /living animal/);
  assert.equal(w.tick, 4);
  await assert.rejects(discoverMeal(w, opts), /No paid loose/);
  // Simulate a later restock with the same key, even at the same index.
  const step = w.step;
  w.step = () => {
    const p = w.state.particles[0], restock = { ...p };
    w.state.particles[0] = restock;
    w.state.spatialGrid.observeFood.bite(w.living.get(16), null, restock, 1);
  };
  await assert.rejects(discoverMeal(w, opts), /did not exist/);
  w.step = step;
  assert.ok(!('observeFood' in w.state.spatialGrid));
  const old = await fixture(t, 120);
  await assert.rejects(discoverMeal(old, opts), /learned energy forecast/);
});
