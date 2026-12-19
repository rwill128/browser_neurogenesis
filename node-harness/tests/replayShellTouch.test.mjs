import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main as runAudit } from '../../scripts/audit-surfaces.mjs';
import { readWithoutWear, replayShellTouch } from '../../scripts/replay-shell-touch.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';

test('withholding the wear signal changes no other contact and restores the timer on failure', () => {
  const point = { shellHit: 12, shell: .1, feedingContact: true, impactLoad: .3 };
  const before = { ...point };
  assert.throws(() => readWithoutWear(point, () => {
    assert.deepEqual(point, { ...before, shellHit: undefined });
    throw Error('sample interrupted');
  }), /interrupted/);
  assert.deepEqual(point, before);
  assert.equal(readWithoutWear(point, () => point.feedingContact), true);
  assert.deepEqual(point, before);
});

test('a single cell changes a real swimmer command at fixed exploration noise', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'replay-touch-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz');
  await runAudit(['--rules', '104', '--seed', '917', '--scale', '2', '--ticks', '132', '--save', source], () => {});
  const methods = () => [Brain.prototype._gatherBrainInputs, Brain.prototype._applyBrainActionsToPoints,
    Brain.prototype._trainRecurrentPolicy];
  const original = methods();
  const trial = { source, id: 9, locus: 'locus/9/3', ticks: 25 };
  const { runs, reference, firstDifferences } = await replayShellTouch(trial);
  assert.deepEqual(methods(), original);
  assert.equal(runs[0].end, reference);
  assert.ok(runs[0].changedBatchesAfterFirst > 0);
  assert.equal(runs[0].firstChange, runs[2].firstChange);
  const { commands, flow } = firstDifferences.mute;
  assert.equal(commands.tick, 135);
  assert.match(commands.ordinary.port, /SWIMMER/);
  assert.equal(commands.ordinary.port, commands.altered.port);
  assert.equal(commands.ordinary.noise, commands.altered.noise);
  assert.notEqual(commands.ordinary.action, commands.altered.action);
  assert.equal(flow.tick, commands.tick);
  assert.equal(firstDifferences.muteWhileFrozen.flow.tick, flow.tick);
  assert.ok(firstDifferences.freeze.commands.tick > flow.tick);
  // Stop before the first changed reading and the first complete batch.
  const short = await replayShellTouch({ ...trial, ticks: 1 });
  for (const row of short.runs) assert.equal(row.end, short.reference);
  await assert.rejects(replayShellTouch({ ...trial, locus: 'missing', ticks: 1 }), /unique/);
  assert.deepEqual(methods(), original);
});
