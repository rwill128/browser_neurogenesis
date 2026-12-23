import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { activeModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { pairedTrial, runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function start(t, controller = 'adaptive', options = {}) {
  const w = await createBasin({ gpu:false, scale:1, habitat:'archipelago', seed:1321, controller, ...options });
  t.after(() => w.dispose());
  while (w.tick < 12) w.step();
  return w;
}

test('freezing holds only the selected animal’s learned weights while memory and its neighbors still change', async t => {
  const w = await start(t);
  const [subject, peer] = w.population.filter(activeModulation);
  const brain = subject.modulation, before = structuredClone(brain);
  const updates = peer.modulation.updates;
  assert.ok(before.updates > 0 && before.state.weights.some(x => x !== 0));
  const arm = await runArm(w, subject.id, 24, 'freeze');
  assert.ok(arm.changed > 0 && brain.samples > before.samples);
  assert.equal(brain.updates, before.updates);
  assert.deepEqual(brain.state.weights, before.state.weights);
  assert.notDeepEqual(brain.state.hidden, before.state.hidden);
  assert.ok(peer.modulation.updates > updates);
  assert.equal(TRIAL in subject, false);
  for (let i = 0; i < 12; i++) w.step();
  assert.ok(brain.updates > before.updates);
});

for (const rules of [181, 182]) test(`R${rules} silencing preserves brain costs, learning and inherited propulsion`, async t => {
  // None of the active brains in the old small fixture have motors under R182.
  const w = await start(t, 'adaptive', rules === 181 ? { rules } : { rules, scale:2, seed:42 });
  const b = w.population.find(b => activeModulation(b) && (b.numJetNodes || b.numSwimmerNodes) &&
    (rules === 181 || b.blueprintPoints.some(p => p.organRepeat && (p.nodeType === N.JET || p.nodeType === N.SWIMMER))));
  assert.ok(b, 'expected an active adaptive animal with a jet or swimmer');
  const before = structuredClone(b.modulation);
  const neuronCost = b.energyCostFromNeuronNodes;
  const arm = await runArm(w, b.id, 40, 'silence');
  assert.ok(arm.changed > 0 && arm.frames.at(-1).pushes > 0);
  assert.equal(arm.changed, b.modulation.samples - before.samples);
  assert.equal(b.modulation.total, before.total);
  assert.ok(b.modulation.updates > before.updates);
  assert.ok(b.energyCostFromNeuronNodes > neuronCost);
  assert.equal(TRIAL in b, false);
});

test('both adaptive experiments repeat the same ordinary arm and time the first real intervention', async t => {
  const w = await start(t);
  const id = w.population.find(activeModulation).id, startTick = w.tick;
  const file = await new Response(saveStream(w)).blob();
  let original;
  for (const mode of ['silence', 'freeze']) {
    const { arms: [a, b] } = await pairedTrial(file, { mode, id, start:startTick, ticks:120 }, null, false);
    assert.equal(a.changed, 0);
    if (original) assert.deepEqual(a, original);
    original = a;
    const first = b.frames.findIndex(f => f.changed > 0);
    assert.ok(first > 0);
    assert.equal(b.first, startTick + first);
    assert.deepEqual(b.frames.slice(0,first), a.frames.slice(0,first));
    assert.equal(b.frames.at(-1).changed, b.changed);
  }
  assert.equal(w.tick, startTick);
});

test('adaptive trials reject inactive brains and incompatible controllers without taking a step', async t => {
  for (const controller of ['adaptive', 'genetic', 'neural']) {
    const w = await start(t, controller);
    const inactive = w.population.find(b => !activeModulation(b));
    for (const mode of ['silence', 'freeze'])
      await assert.rejects(runArm(w, inactive.id, 2, mode), /active adaptive brain/);
    if (controller === 'adaptive') {
      const b = w.population.find(activeModulation);
      b.modulation.gene.plasticity = 0;
      await assert.rejects(runArm(w, b.id, 2, 'freeze'), /plasticity/);
    }
    assert.equal(w.tick, 12);
  }
});
