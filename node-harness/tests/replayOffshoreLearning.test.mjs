import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import config from '../../sim-server/public/full-sim/js/config.js';
import { replayOffshoreLearning } from '../../scripts/replay-offshore-learning.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function birth(t, age = 0) {
  const dir = await mkdtemp(join(tmpdir(), 'learn-birth-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  const w = await createBasin({ rules: 137, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  try {
    for (let i = 0; i < age; i++) w.step();
    await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  } finally { w.dispose(); }
  return { source, id: 0, ticks: 40, keys: [0] };
}

test('ordinary and paired newborn branches agree through batch one and use the same addressed exploration', async t => {
  const options = await birth(t), file = await readFile(options.source);
  const train = Brain.prototype._trainRecurrentPolicy;
  const r = await replayOffshoreLearning(options);
  assert.equal(r.born, 0);
  assert.deepEqual(r.pairs.map(p => p.key), [11, 0]);
  assert.equal(r.pairs[0].active.digest, r.reference);
  assert.notEqual(r.pairs[1].active.digest, r.reference);
  for (const { active, frozen, first } of r.pairs) {
    assert.ok(active.firstChanged > active.firstBatch && active.firstBatch > 0);
    assert.equal(frozen.firstChanged, active.firstChanged);
    assert.equal(frozen.updates, 1);
    assert.ok(active.updates > frozen.updates);
    assert.ok(active.draws > 0 && active.draws === frozen.draws);
    assert.equal(first.draws, null);
    assert.ok(first.commands >= active.firstChanged);
    assert.ok(first.push >= first.commands);
    assert.notEqual(active.digest, frozen.digest);
    for (const a of [active, frozen]) {
      assert.ok(Math.abs(a.loose + a.seeds - a.eating) < 1e-8);
      assert.ok(a.motion > 0 && a.pushes > 0 && a.particles <= a.bites);
    }
  }
  assert.equal(Brain.prototype._trainRecurrentPolicy, train);
  assert.deepEqual(await readFile(options.source), file);
});

test('short branches with no rollback remain exact, including a zero key on just the chosen animal', async t => {
  const options = { ...await birth(t), ticks: 2 };
  // A separate copy with the key scoped directly to this particular brain
  // must reproduce the keyed whole world, including all other animals.
  const w = await createBasin({ rules: 137, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  let expect;
  try {
    const brain = w.living.get(0).brain, act = brain._applyBrainActionsToPoints;
    brain._applyBrainActionsToPoints = function (dt) {
      const prior = config.EXPLORATION_SEED;
      try { config.EXPLORATION_SEED = 0; return act.call(this, dt); }
      finally { config.EXPLORATION_SEED = prior; }
    };
    w.step();
    w.step();
    delete brain._applyBrainActionsToPoints;
    expect = await digest(w);
  } finally { w.dispose(); }
  const result = await replayOffshoreLearning(options);
  for (const pair of result.pairs) {
    assert.deepEqual(pair.active, pair.frozen);
    assert.equal(pair.active.firstChanged, null);
  }
  assert.equal(result.pairs[1].active.digest, expect);
  assert.notEqual(result.reference, expect);
  const repeated = await replayOffshoreLearning({ ...options, expect: result.reference, keys: [11, 0] });
  assert.deepEqual(repeated, result);
  await assert.rejects(replayOffshoreLearning({ ...options, expect: 'incorrect' }), /diverged/);
});

test('avoid older animals and accidentally repeated or out-of-range draws', async t => {
  const options = await birth(t, 1);
  await assert.rejects(replayOffshoreLearning(options), /at birth/);
  for (const keys of [[1, 1], [-1], [2 ** 32], [0.25]]) {
    await assert.rejects(replayOffshoreLearning({ ...options, keys }), /uint32/);
  }
});
