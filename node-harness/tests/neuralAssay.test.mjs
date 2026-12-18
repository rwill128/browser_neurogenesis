import test from 'node:test';
import assert from 'node:assert/strict';
import { runNeuralAssay } from '../neuralAssay.mjs';
import config from '../../js/config.js';
import { runtimeState } from '../../js/engine/runtimeState.js';

test('zero learning yields identical paired trajectories and leaves the host world untouched', () => {
  const original = { ...config }, runtime = { ...runtimeState };
  const settings = { seeds: 3, training: 120, evaluation: 80, rate: 0 };
  const report = runNeuralAssay(settings);
  assert.deepEqual(runNeuralAssay(settings), report);
  for (const row of report.rows) {
    assert.deepEqual(row.training.learner, row.training.frozen);
    assert.deepEqual(row.adult, row.frozen);
    assert.deepEqual(row.inherited, row.innate);
    assert.deepEqual(row.blindAdult, row.blindFrozen);
    assert.deepEqual(row.blindInherited, row.blindInnate);
    assert.equal(row.transfer, 0);
  }
  assert.deepEqual(config, original);
  for (const [key, value] of Object.entries(runtime)) assert.equal(runtimeState[key], value);
});

test('paired held-out physical streams reveal learning and partial transmission without evaluation-time training', () => {
  const report = runNeuralAssay({ seeds: 16 });
  for (const row of report.rows) {
    assert.ok(row.training.learner.updates > 0);
    assert.equal(row.training.frozen.updates, 0);
    assert.equal(row.training.learner.offered, row.training.frozen.offered);
    assert.ok(row.transfer > 0 && row.adult.sightings > 0);
    assert.equal(row.blindAdult.sightings, 0);
    assert.equal(row.blindInherited.sightings, 0);
    assert.equal(row.blindInnate.sightings, 0);
    for (const arm of [row.adult, row.frozen, row.inherited, row.innate, row.blindAdult, row.blindFrozen, row.blindInherited, row.blindInnate]) {
      assert.equal(arm.updates, 0);
      assert.equal(arm.offered, row.adult.offered);
      assert.ok(arm.eaten >= 0 && arm.eaten <= arm.offered);
    }
  }
  for (const contrast of [report.learning, report.transmission]) {
    assert.ok(contrast.meanPairedDifference > 0);
    assert.ok(contrast.extraMeals > 0);
    assert.ok(contrast.pairedStandardError > 0);
  }
});

test('the historical active-mouth assay cannot imply a neural effect in a passive feeder', () => {
  assert.throws(() => runNeuralAssay({ rules: 61 }), /feed on contact/);
});
