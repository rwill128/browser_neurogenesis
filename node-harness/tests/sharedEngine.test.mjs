import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { stepWorld } from '../../js/engine/stepWorld.mjs';
import { runtimeState } from '../../js/engine/runtimeState.js';
import browserConfig from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody as BrowserSoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { stepWorld as browserStep } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { runtimeState as browserState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';

// Duplicating the runtime would make the server update a different world from the harness.
test('old import paths resolve to the same simulation modules as the browser', () => {
  assert.strictEqual(config, browserConfig);
  assert.strictEqual(SoftBody, BrowserSoftBody);
  assert.strictEqual(stepWorld, browserStep);
  assert.strictEqual(runtimeState, browserState);
});

test('interleaved harness worlds observe their own population, feedback and mutation stats', async () => {
  const { RealWorld } = await import('../realWorld.mjs');
  const { BrowserLikeWorld } = await import('../browserLikeWorld.mjs');
  const { getScenario } = await import('../scenarios.mjs');
  const scenario = getScenario('micro_one_creature_100');
  const first = new RealWorld(scenario, 77);
  const second = new BrowserLikeWorld(scenario, 23);
  for (const world of [first, second, first]) {
    world.step(scenario.dt);
    assert.strictEqual(runtimeState.softBodyPopulation, world.softBodyPopulation);
    assert.strictEqual(runtimeState.fluidField, world.fluidField);
    assert.strictEqual(runtimeState.mutationStats, world.worldState.mutationStats);
  }
});
