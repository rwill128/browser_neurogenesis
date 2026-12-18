import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { runContextLearning } from '../contextLearning.mjs';

const settings = { start: 21300, seeds: 1, held: 3, ticks: 1200 };

test('held-out decisions reproduce, and erasure removes every predictive cue', () => {
  const before = { ...config }, random = Math.random;
  const report = runContextLearning(settings);
  assert.deepEqual(runContextLearning(settings), report);
  assert.deepEqual(config, before);
  assert.equal(Math.random, random);
  assert.equal(report.rows.length, 12);
  for (const row of report.rows) {
    assert.ok(Math.abs(row.erased.accuracy - 0.5) < 1e-12);
    assert.ok(Math.abs(row.erased.contrast) < 1e-12);
    if (!row.mixed) {
      assert.deepEqual(row.muted, row.observations[settings.ticks]);
      assert.deepEqual(row.sibling, row.f1);
    }
  }
  // An accidentally unwired detached projection also passes erasure.
  // Verify a measurable difference without imposing a favorable sign.
  assert.ok(report.rows.some(r => r.mixed && r.f1.contrast !== r.sibling.contrast));
  assert.ok(report.rows.some(r => r.mixed && r.observations[settings.ticks].contrast !== r.muted.contrast));
});

test('with learning frozen, mixed, plain and unrelated-label arms agree exactly', () => {
  const { rows, paired } = runContextLearning({ ...settings, seeds: 2, ticks: 100, frozen: true });
  for (const effect of Object.values(paired)) assert.deepEqual(effect, { points: 0, se: 0 });
  const reference = new Map();
  for (const { seed, mixed, shuffled, task, ...results } of rows) {
    if (!mixed && !shuffled) reference.set(seed + '/' + task, results);
  }
  assert.equal(reference.size, 6);
  for (const { seed, task, mixed, shuffled, ...results } of rows) {
    assert.deepEqual(results, reference.get(seed + '/' + task), task + ' mixed=' + mixed + ' shuffled=' + shuffled);
  }
});

test('transmission schedules isolate learning and never affect an untrained controller', () => {
  const before = { ...config };
  const run = (frozen) => runContextLearning({ ...settings, retention: true, frozen });
  const control = run(true), trial = run(false);
  assert.deepEqual(config, before);
  assert.equal(trial.rules, 43);
  assert.equal(trial.rows.length, 21);
  for (const task of ['relation', 'select', 'single']) {
    const group = control.rows.filter(r => r.task === task);
    assert.equal(new Set(group.map(({ name, ...r }) => JSON.stringify(r))).size, 1);
    const trained = trial.rows.filter(r => r.task === task);
    assert.equal(new Set(trained.map(r => r.trained)).size, 1);
    assert.equal(trained.find(r => r.name === 'zero').first, group[0].first);
    assert.ok(trained.some(r => r.first !== group[0].first));
  }
});
