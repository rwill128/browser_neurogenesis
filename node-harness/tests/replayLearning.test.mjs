import test from 'node:test';
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { admission, replayLearning, trainBatch } from '../../scripts/replay-learning.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { Propulsion } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';

test('withhold all three weight families in place while retaining credit state and forecasts', () => {
  for (const freeze of [true, false]) {
    const rows = [[1], new Float64Array([2]), [3], [4], [5], [6], new Float32Array([7, 8])];
    const nd = {
      biasesH: rows[0], biasesO: rows[1], weightsIH: [rows[2]], weightsHH: [rows[3]],
      weightsHO: [rows[4]], localMemory: { rows: [{ theta: rows[5] }] },
      temporal: { weights: rows[6], eligibility: 8 }, learningUpdates: 4, temporalUpdates: 1,
    };
    const changed = trainBatch(nd, () => {
      for (const row of rows) for (let j = 0; j < row.length; j++) row[j] *= 2;
      nd.learningUpdates++;
      nd.temporalUpdates++;
      nd.rewardBaseline = 18;
      nd.temporal.eligibility = 3;
    }, freeze);
    assert.equal(changed, true);
    assert.deepEqual(rows.flatMap(r => [...r]), Array.from({ length: 8 }, (_, i) => (i + 1) * (freeze ? 1 : 2)));
    assert.equal(nd.temporal.weights, rows[6]);
    assert.equal(nd.weightsIH[0], rows[2]);
    assert.equal(nd.temporal.eligibility, 3);
    assert.equal(nd.rewardBaseline, 18);
    assert.equal(nd.learningUpdates, freeze ? 4 : 5);
    assert.equal(nd.temporalUpdates, freeze ? 1 : 2);
    assert.equal(trainBatch(nd, () => {}, freeze), false);
    const oldCount = nd.learningUpdates;
    assert.equal(trainBatch(nd, () => { nd.learningUpdates++; }, freeze), false);
    assert.equal(nd.learningUpdates, oldCount + 1);
  }
});

test('attribute new admissions to the original contribution even when pollen predates the trial', () => {
  const b = { id: 85, parentBodyId: 29, pollenParentId: 0, observation: { journey: [99, 0, 0, 133] } };
  assert.deepEqual(admission(b, 0, 140), { id: 85, role: 'donor', committed: 99, admitted: 140 });
  assert.deepEqual(admission(b, 29, 140), { id: 85, role: 'recipient', committed: 133, admitted: 140 });
  assert.equal(admission(b, 30, 140), null);
  assert.throws(() => admission(b, 29, 100), /commitment/);
  b.pollenParentId = null;
  assert.deepEqual(admission(b, 29, 140), { id: 85, role: 'direct', committed: 140, admitted: 140 });
});

test('real CPU forks match before training, isolate the subject and leave the save and methods intact', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'learn-'));
  const source = join(dir, 'start.ngz');
  const methods = () => [Brain.prototype._trainRecurrentPolicy,
    Brain.prototype._applyBrainActionsToPoints, Propulsion.prototype.recoil];
  const original = methods();
  try {
    const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules: 103 });
    try { await pipeline(saveStream(w), createWriteStream(source)); }
    finally { w.dispose(); }
    const file = await readFile(source);
    const short = await replayLearning({ source, ids: [0], ticks: 3 });
    assert.equal(short.pairs[0].frozenDigest, short.digest);
    assert.deepEqual(short.pairs[0].active, short.pairs[0].frozen);
    const recording = { dir: join(dir, 'pair'), every: 20 };
    const result = await replayLearning({ source, ids: [0, 1], ticks: 39, recording });
    assert.equal(result.digest, result.shamDigest);
    assert.equal(result.activeRecording.samples, 3);
    assert.equal(result.activeRecording.file, join(recording.dir, 'active.ngv'));
    assert.equal(result.pairs.length, 2);
    for (const p of result.pairs) {
      assert.equal(p.frozenRecording.samples, 3);
      assert.equal(p.frozenRecording.file, join(recording.dir, 'frozen-' + p.id + '.ngv'));
      assert.ok(p.frozen.changedBatchesAfterFirst > 0);
      assert.ok(p.active.updates > p.frozen.updates);
      assert.ok(p.active.firstBatch < p.active.firstChangeAfterBatch);
      assert.equal(p.firstDifferenceWhileBothObserved.draws, null);
      assert.ok(p.firstDifferenceWhileBothObserved.samples >= p.active.firstChangeAfterBatch);
      assert.notEqual(p.frozenDigest, result.digest);
    }
    assert.notEqual(result.pairs[0].frozenDigest, result.pairs[1].frozenDigest);
    assert.deepEqual(methods(), original);
    assert.deepEqual(await readFile(source), file);
    await assert.rejects(replayLearning({ source, ids: [1], ticks: 3, recording }), /EEXIST/);
    await assert.rejects(replayLearning({ source, ids: [1234567], ticks: 1 }), /living recurrent/);
    await assert.rejects(replayLearning({ source, ids: [1, 1], ticks: 10 }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
