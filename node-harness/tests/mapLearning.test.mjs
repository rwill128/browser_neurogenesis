import test from 'node:test';
import assert from 'node:assert/strict';
import { runMapLearning } from '../mapLearning.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { IMAGE, POSE, SIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';

const small = { start: 400, seeds: 8, ticks: 600, held: 48, json: true };

test('a silent map readout leaves the matched R113 trajectory intact, with or without earlier rays', () => {
  const before = { ...config };
  for (const rays of [false, true]) {
    const options = { ...small, seeds: 2, ticks: 80, delay: 5, rays };
    const old = runMapLearning({ ...options, rules: 113 });
    const same = runMapLearning({ ...options, rules: 114, mask: rays ? SIGHT : 0 });
    assert.deepEqual(same.rows, old.rows);
    for (const r of old.rows) {
      assert.equal(r.receptors, rays ? 4 : 0);
      assert.equal(r.frozen.pose, 0);
      if (!rays) assert.equal(r.frozen.image, 0);
      assert.ok(r.updates > 0);
    }
  }
  assert.deepEqual({ ...config }, before);
});

test('mixed poses and bearings drive the appropriate readouts and a child inherits part of the signal', () => {
  const old = runMapLearning({ ...small, rules: 113, rays: true });
  const current = runMapLearning({ ...small, rules: 114, rays: true });
  assert.equal(current.mask, SIGHT | IMAGE | POSE);
  for (const [i, row] of current.rows.entries()) {
    assert.deepEqual(row.frozen, old.rows[i].frozen);
    assert.equal(row.receptors, 16);
    assert.ok(row.transferred > 0);
  }
  const { mean, image, pose, order } = current.summary;
  // Only check separation on this fixed panel. The CLI reports uncertainty
  // across independent controllers rather than treating ticks as replicas.
  assert.ok(mean.overSham.mean > .1);
  assert.ok(mean.transfer.mean > .01 && mean.transfer.mean < mean.gain.mean);
  assert.ok(image.trained.mean > .1 && old.summary.image.trained.mean > .1);
  assert.ok(pose.trained.mean > .1 && Math.abs(old.summary.pose.trained.mean) < .01);
  assert.ok(pose.directPose.mean > .1);
  assert.ok(order.overSham.mean > 0);
});

test('isolating one new temporal family separates the two kinds of cue', () => {
  for (const [mask, signal, other] of [[IMAGE, 'image', 'pose'], [POSE, 'pose', 'image']]) {
    const { summary, rows } = runMapLearning({ ...small, rules: 114, mask });
    assert.ok(rows.every(row => row.receptors === (mask === IMAGE ? 2 : 10)));
    assert.ok(summary[signal].overSham.mean > .1);
    assert.ok(Math.abs(summary[other].trained.mean) < .01);
    assert.ok(summary[signal][mask === IMAGE ? 'directImage' : 'directPose'].mean > .1);
  }
});

test('invalid rule, receptor, training balance, delay and replication requests fail', () => {
  for (const values of [{ rules: 112 }, { rules: 113, mask: POSE }, { mask: SIGHT }, { mask: 1 },
    { ticks: 41 }, { delay: 0 }, { ticks: 20, delay: 21 }, { seeds: 1 }, { held: 0 }]) {
    assert.throws(() => runMapLearning(values));
  }
});
