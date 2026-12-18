import test from 'node:test';
import assert from 'node:assert/strict';
import { runtimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('disposing a basin releases its legacy bindings without clearing a replacement world', async t => {
  const first = await createBasin({ gpu: false });
  t.after(() => first.dispose());
  const next = await createBasin({ gpu: false, seed: 4 });
  t.after(() => next.dispose());
  first.dispose();
  assert.equal(runtimeState.fluidField, next.fluid);
  assert.equal(runtimeState.softBodyPopulation, next.population);
  assert.equal(runtimeState.mutationStats, next.state.mutationStats);
  const count = next.population.length;
  next.dispose();
  next.dispose();
  assert.equal(runtimeState.fluidField, null);
  assert.deepEqual(runtimeState.softBodyPopulation, []);
  assert.deepEqual(runtimeState.mutationStats, {});
  assert.equal(next.population.length, count);
});
