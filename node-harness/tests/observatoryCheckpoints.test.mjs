import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { runtimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';

const save = (w) => new Response(saveStream(w)).blob();
async function digest(w) {
  const bytes = gunzipSync(await (await save(w)).arrayBuffer());
  return createHash('sha256').update(bytes).digest('hex');
}

test('a live checkpoint continues the same sampled actions, training windows, water and dormant embryos', async (t) => {
  // Use the R95 overlap of drifting pollen, active training windows and dormant seeds.
  const before = await createBasin({ seed: 1321, gpu: false, rules: 95 });
  t.after(() => before.dispose());
  // Save during actual overlap. Changes to mutation draws can shift the
  // first fertilization even when checkpoint semantics stay identical.
  for (let i = 0; i < 600; i++) {
    before.step();
    if (before.tick >= 100 && before.dispersal.motes.some(m => m.kind === 'seed') &&
        before.dispersal.motes.some(m => m.kind === 'pollen')) break;
  }
  const savedTick = before.tick;
  before.brush('feed', 214, 220);
  before.brush('stir', 277, 236, 1.7, 3);
  before.controls.light = 84;
  assert.ok(before.dispersal.motes.some((m) => m.kind === 'pollen'));
  assert.ok(before.dispersal.motes.some((m) => m.kind === 'seed'));
  assert.ok(before.population.some((b) => b.brain.brainNode?.neuronData?.learningUpdates));
  const file = await save(before);
  const expected = [];
  const run = async (w, notes) => {
    for (let i = 0; i < 23; i++) {
      if ([0, 1, 8, 22].includes(i)) notes.push(await digest(w));
      w.step();
    }
  };
  await run(before, expected);
  const restored = await loadStream(file.stream());
  t.after(() => restored.dispose());
  assert.equal(restored.tick, savedTick);
  assert.equal(restored.rules, before.rules);
  assert.equal(restored.controls.light, 84);
  const actual = [];
  await run(restored, actual);
  assert.deepEqual(actual, expected);
});

test('a damaged checkpoint cannot replace the current run or steal its shared state', async (t) => {
  const w = await createBasin({ seed: 580, gpu: false });
  t.after(() => w.dispose());
  w.step();
  const file = await save(w);
  await assert.rejects(loadStream(file.slice(0, -32).stream()));
  assert.equal(runtimeState.fluidField, w.fluid);
  assert.equal(runtimeState.softBodyPopulation, w.population);
  assert.equal(runtimeState.mutationStats, w.state.mutationStats);
  w.step();
  assert.equal(w.tick, 2);
  await assert.rejects(loadStream(new Blob(['not a world']).stream()));
});
