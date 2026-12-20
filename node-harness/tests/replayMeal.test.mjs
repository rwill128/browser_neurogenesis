import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { followMeal, replayMeal } from '../../scripts/replay-meal.mjs';

const open = () => createBasin({ rules: 105, scale: 1, seed: 1321, habitat: 'basin', gpu: false });
const opts = { id: 39, prey: 40, until: 72, ticks: 12 };

test('replay isolates a real payment and leaves contact, wound and first prey debit intact', async t => {
  const dir = await mkdtemp(join(tmpdir(),'meal-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz');
  const original = await open();
  let expected;
  try {
    for (let i = 0; i < 60; i++) original.step();
    await writeFile(source, new Uint8Array(await new Response(saveStream(original)).arrayBuffer()));
    for (let i = 0; i < opts.ticks; i++) original.step();
    expected = await digest(original);
  } finally { original.dispose(); }
  const { runs: [plain, first, interval], reference } = await replayMeal({ source, ...opts });
  assert.equal(reference, expected);
  assert.equal(plain.digest, expected);
  assert.equal(plain.first.tick, 71);
  assert.equal(plain.bites, 2);
  assert.equal(plain.removed, 0);
  assert.deepEqual(first.first, interval.first);
  assert.deepEqual(first.first, plain.first);
  assert.equal(first.removed, plain.first.paid);
  assert.ok(interval.removed > first.removed);
  assert.equal(interval.removed, interval.fromPrey);
  assert.ok(interval.atCutoff.energy < first.atCutoff.energy);
  assert.ok(first.atCutoff.energy < plain.atCutoff.energy);
  // The intervention changes no recorded stroke at the moment of payment.
  const inspect = async mode => {
    const w = await open();
    try {
      const r = await followMeal(w, { ...opts, mode, ticks: 71, until: 71 });
      const b = w.living.get(39), victim = w.living.get(40);
      const fang = b.massPoints.find(p => p.policyOrigin === r.first.tooth);
      const p = victim.massPoints.find(p => p.policyOrigin === r.first.target);
      assert.ok(fang.feedingContact && fang.fedLastTick);
      return [p.shell, p.shellHit, victim.creatureEnergy, b.energyGainedFromPredation, r.gain];
    } finally { w.dispose(); }
  };
  assert.deepEqual(await inspect('ordinary'), await inspect('interval'));
});

test('a failed capture detaches the hook without replacing an existing observer', async t => {
  const w = await open();
  t.after(() => w.dispose());
  const args = { ...opts, ticks: 73, mode: 'ordinary' }, grid = w.state.spatialGrid;
  await assert.rejects(followMeal(w, { ...args, until: 74 }), /cutoff/);
  await assert.rejects(followMeal(w, { ...args, capture: () => { throw Error('stop capture'); } }), /stop capture/);
  assert.ok(!('observeExchange' in grid));
  const prior = grid.observeExchange = () => {};
  await assert.rejects(followMeal(w, args), /observer/);
  assert.equal(grid.observeExchange, prior);
});
