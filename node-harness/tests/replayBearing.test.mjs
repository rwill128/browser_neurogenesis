import test from 'node:test';
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { replayBearing } from '../../scripts/replay-bearing.mjs';

async function checkpoint(t, seed, setup) {
  const dir = await mkdtemp(join(tmpdir(), 'bearing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  const w = await createBasin({ gpu: false, scale: 1, seed, rules: 112 });
  try {
    setup?.(w);
    await pipeline(saveStream(w), createWriteStream(source));
    return source;
  } finally { w.dispose(); }
}

async function compare(options) {
  const rows = [];
  await replayBearing(options, row => rows.push(row));
  const [normal, once, repeated] = rows;
  assert.equal(normal.endHash, normal.reference);
  for (const r of rows) {
    assert.equal(r.initial, normal.initial);
    assert.equal(r.before, normal.before);
    assert.equal(r.reference, normal.reference);
    assert.equal(r.end, options.sight + options.ticks - 1);
    assert.deepEqual(r.particle, normal.particle);
    assert.deepEqual(r.noise, normal.noise);
    assert.ok(r.noise.length);
    assert.equal(r.propulsionCost, r.jetCost + r.swimmerCost);
  }
  assert.equal(normal.command.effort, normal.bearing.actual);
  assert.equal(normal.command.angle, normal.bearing.angle);
  assert.equal(once.command.effort, normal.bearing.reversed);
  assert.equal(once.command.angle, normal.bearing.reversedAngle);
  assert.deepEqual(repeated.command, once.command);
  return rows;
}

test('reverse only the two eyes on one particle, once or on every subsequent sight', async t => {
  const source = await checkpoint(t, 15);
  const rows = await compare({ source, id: 32, sight: 1, ticks: 3, hide: true });
  assert.deepEqual(rows.map(r => r.mode), ['normal', 'reverseOnce', 'reverseUntilBite', 'hide']);
  assert.deepEqual(rows.map(r => r.changedTicks), [0, 1, 3, 3]);
  assert.deepEqual(rows[0].eyes, [2, 3]);
  assert.equal(rows[0].bearing.eyes, 2);
  assert.notDeepEqual(rows[3].command, rows[1].command);
  assert.equal(new Set(rows.map(r => r.endHash)).size, 4);
  await assert.rejects(replayBearing({ source, id: 32, sight: 2, ticks: 1 }, () => {}), /No first sight/);
});

test('a later subthreshold sight still reproduces the learned mixed-product command', async t => {
  // A larger tick-1 shift is still highlighted. At tick 21 a non-enumerable
  // temporal product plan changes both outputs on swimmer 5. Dropping it
  // from the preview disagrees with the real controller on the second pass.
  const source = await checkpoint(t, 15);
  const [normal, once] = await compare({ source, id: 20, sight: 21, ticks: 2 });
  assert.notEqual(normal.initial, normal.before);
  assert.equal(normal.bearing.tick, 21);
  assert.ok(normal.bearing.shift > 0 && normal.bearing.shift < .05);
  assert.equal(once.command.cell, 5);
  assert.ok(Math.abs(once.command.effort - .016030096702362) < 1e-10);
});

test('a partial meal stops the repeated intervention but later receipts count', async t => {
  const source = await checkpoint(t, 101, w => {
    const b = w.living.get(17);
    b.creatureEnergy = b.currentMaxEnergy - 1;
  });
  const rows = await compare({ source, id: 17, sight: 1, ticks: 4 });
  for (const r of rows) {
    assert.equal(r.firstBite, 1);
    assert.deepEqual(r.receipts.map(m => m.tick), [1, 2]);
    assert.ok(r.receipts.every(m => m.cell === 5 && m.amount > 0));
    assert.equal(r.particleIncome, r.receipts[0].amount + r.receipts[1].amount);
    assert.equal(r.looseIncome, r.particleIncome);
  }
  assert.ok(rows[2].sightTicks > 1);
  assert.equal(rows[2].changedTicks, 1);
  assert.equal(rows[1].endHash, rows[2].endHash);
});
