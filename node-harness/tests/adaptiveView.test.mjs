import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { activeModulation, inspectModulation, neuronCount } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';

async function basin(t, controller = 'adaptive') {
  const world = await createBasin({ gpu: false, seed: 1321, controller, habitat: 'archipelago', scale: 4 });
  t.after(() => world.dispose());
  return world;
}

function panel(t) {
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  return view => {
    details(view, view.living.get(view.selectedId));
    return pane.innerHTML;
  };
}

test('a living circuit can temporarily go offline without losing its inherited limit', async t => {
  const w = await basin(t), show = panel(t);
  const b = w.population.find(b => activeModulation(b) && b.massPoints.length > neuronCount(b));
  const view = unpackDisplay(packView(w,b.id).packet);
  assert.match(show(view), /brain active/);
  for (const p of b.massPoints) p.localReserve = p.nodeType === NodeType.NEURON ? 0 : 10;
  unpackDisplay(packView(w,b.id,view.buffers).packet,view);
  const html = show(view);
  assert.match(html,/brain offline/);
  assert.match(html,/All neurons are low on reserves/);
  assert.match(html,/Inherited limit/);
  assert.doesNotMatch(html,/brain active|Waiting for a fresh motor/);
  for (const p of b.massPoints) p.localReserve = 10;
  unpackDisplay(packView(w,b.id,view.buffers).packet,view);
  assert.match(show(view), /brain active/);
});

test('adaptive brain activity and lifetime updates survive transfer, switching worlds and shedding the circuit', async t => {
  const w = await basin(t), show = panel(t);
  const n = w.population.filter(activeModulation).length;
  const b = w.population.find(b => activeModulation(b) && b.numEaterNodes && (b.numJetNodes || b.numSwimmerNodes));
  assert.ok(n && n < w.population.length);
  assert.equal(observeLife(w, 'adaptiveLearned').count, 0);
  for (let i = 0; i < 8; i++) w.step();
  const { packet } = packView(w, b.id);
  const view = unpackDisplay(packet);
  for (const v of [w, view]) {
    assert.equal(observeLife(v, 'adaptiveBrain').count, n);
    assert.equal(observeLife(v, 'adaptiveRhythm').count, w.population.length - n);
    assert.equal(observeLife(v, 'adaptiveNoNeurons').count, w.population.filter(b => !neuronCount(b)).length);
    assert.equal(observeLife(v, 'adaptiveNoNeurons', null, null, false, 'adaptiveBrain').count, 0);
    assert.equal(observeLife(v, 'adaptiveLearned').count, w.population.filter(b => b.modulation.updates).length);
    assert.equal(observeLife(v).activeBrains, n);
    assert.equal(observeLife(v).learners, observeLife(v, 'adaptiveLearned').count);
  }
  assert.deepEqual(view.development.modulation, inspectModulation(b));
  assert.deepEqual(view.development.trialOptions, ['silence', 'freeze', 'motor', 'mouth']);
  const plasticity = b.modulation.gene.plasticity;
  b.modulation.gene.plasticity = 0;
  assert.deepEqual(inspectView(w, b.id).development.trialOptions, ['silence', 'motor', 'mouth']);
  b.modulation.gene.plasticity = plasticity;
  assert.equal(view.living.get(b.id).brain, null);
  assert.ok(view.development.modulation.updates > 0);
  const html = show(view);
  assert.match(html, /brain active/);
  assert.match(html, /Mean adjustment/);
  assert.match(html, /Last drive adjustment/);
  assert.match(html, /Command ticks/);
  assert.doesNotMatch(html, /stays inactive|Neural activity|Learning across generations/);

  // Simulate the post-loss observation without re-running the neural sample.
  for (const p of b.massPoints) if (p.neuronData) p.detached = true;
  assert.equal(neuronCount(b), 0);
  unpackDisplay(packView(w, b.id, view.buffers).packet, view);
  assert.equal(observeLife(view).activeBrains, n - 1);
  assert.deepEqual(view.development.trialOptions, ['motor', 'mouth']);
  assert.ok(observeLife(view, 'adaptiveRhythm', null, null, false, 'adaptiveLearned').count);
  assert.match(show(view), /no living neurons/);
  assert.match(show(view), /Mean adjustment/);
  assert.doesNotMatch(show(view), /Last drive adjustment/);

  const genetic = await basin(t, 'genetic');
  unpackDisplay(packView(genetic, b.id, view.buffers).packet, view);
  assert.equal(view.controller, 'genetic');
  assert.equal(view.development.modulation, undefined);
  assert.equal(view.living.get(b.id).modulationFlags, undefined);
  assert.equal(observeLife(view, 'adaptiveRhythm').count, 0);
  assert.doesNotMatch(show(view), /Brain influence|Learning updates/);
});

test('adaptive recording retains active and inactive controls, flags switched off and zero influence, and has a distinct identity', async t => {
  const w = await basin(t), show = panel(t);
  const awake = w.population.find(activeModulation);
  const off = w.population.find(b => neuronCount(b) && !b.modulation.gene.enabled);
  const idle = w.population.find(b => b !== awake && activeModulation(b));
  idle.modulation.gene.reliance = 0;
  for (let i = 0; i < 4; i++) w.step();
  const dir = await mkdtemp(join(tmpdir(), 'ng-adaptive-view-'));
  const path = join(dir, 'rhythm.ngv');
  const writer = await openReviewWriter(path);
  const mixed = await openReviewWriter(join(dir, 'mixed.ngv'));
  t.after(async () => {
    await writer.abort();
    await mixed.abort();
    await rm(dir, { recursive: true, force: true });
  });
  await writer.capture(w);
  await writer.finish();
  const recording = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await recording.frame(0);
  assert.equal(view.controller, 'adaptive');
  assert.equal(observeLife(view).activeBrains, observeLife(w).activeBrains);
  assert.equal(observeLife(view, 'adaptiveLearned').count, observeLife(w, 'adaptiveLearned').count);
  for (const [b, label] of [[awake, /brain active/], [off, /switch is off/], [idle, /limit is zero/]]) {
    applyViewDetail(view, await detail(b.id));
    assert.deepEqual(view.development.modulation, inspectModulation(b));
    assert.match(show(view), label);
  }
  await mixed.capture(w);
  const genetic = await basin(t, 'genetic');
  for (let i = 0; i < 5; i++) genetic.step();
  await assert.rejects(mixed.capture(genetic), /incompatible world settings/);
});

test('a newborn inheriting a learned adjustment is distinct from one learning during life', async t => {
  const w = await createBasin({ gpu: false, seed: 1321, controller: 'adaptive' });
  t.after(() => w.dispose());
  for (let i = 0; i < 8; i++) w.step();
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const receivers = w.population.filter(b => b.modulation.inherited);
  assert.ok(receivers.length);
  const view = unpackDisplay(packView(w, receivers[0].id).packet);
  assert.equal(view.development.modulation.inherited, true);
  assert.equal(view.development.modulation.updates, 0);
  for (const v of [w, view]) {
    assert.equal(observeLife(v, 'adaptiveInherited').count, receivers.length);
    assert.equal(observeLife(v).transmitted, receivers.length);
    assert.equal(observeLife(v, 'adaptiveLearned', null, null, false, 'adaptiveInherited').count, 0);
  }
});

test('adaptive activity rejects a legacy network and impossible neural tissue flags', async t => {
  const w = await basin(t);
  const { packet } = packView(w);
  const first = new Float64Array(packet.buffers[1], 0, 22);
  for (const [updates, flags] of [[1, 0], [-1, 16], [-1, 9]]) {
    first[20] = updates;
    first[21] = flags;
    assert.throws(() => unpackDisplay(packet), /Invalid adaptive activity record/);
  }
});
