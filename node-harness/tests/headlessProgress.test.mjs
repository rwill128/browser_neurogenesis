import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpointProgress, checkpointWriter, readWorld, runWorld } from '../../scripts/run-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function clock(t) {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  t.mock.timers.enable({ apis: ['setInterval'] });
  return ms => {
    now += ms;
    t.mock.timers.tick(ms);
  };
}

test('short transfers are silent and sparse Chrome callbacks still give bounded status', async t => {
  const advance = clock(t), lines = [];
  const run = operation => checkpointProgress('Restoring checkpoint', line => lines.push(line), operation);
  await run(() => advance(4999));
  advance(20000);
  assert.deepEqual(lines, []);
  const restored = await run(() => {
    advance(5000);
    assert.deepEqual(lines, ['Restoring checkpoint · 5.0s elapsed']);
    advance(5000);
    assert.equal(lines.length, 1);
    advance(5000);
    return 'world';
  });
  assert.equal(restored, 'world');
  advance(20000);
  assert.deepEqual(lines.slice(1), [
    'Restoring checkpoint · 15.0s elapsed',
    'Restoring checkpoint · complete · 15.0s elapsed',
  ]);
});

test('a codec at 100% cannot report success before the checkpoint has been published', async t => {
  const advance = clock(t), lines = [];
  const directory = await mkdtemp(join(tmpdir(), 'basin-progress-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const w = await createBasin({ scale: 1, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const { file } = await checkpointWriter(directory, 1)(w);
  const collision = checkpointWriter(directory, 1, 'browser');
  await assert.rejects(checkpointProgress('Saving tick 0', line => lines.push(line), (progress, observe) =>
    collision(w, fraction => {
      progress(fraction);
      if (fraction === 1) advance(5000);
    }, observe)), { code: 'EEXIST' });
  advance(20000);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /Saving tick 0 · finalizing · [\d.]+ MiB written/);
  assert.match(lines[1], /Saving tick 0 · failed · [\d.]+ MiB written/);
  const loaded = await checkpointProgress('Restoring checkpoint', line => lines.push(line), (progress, observe) =>
    readWorld(file, fraction => {
      progress(fraction);
      if (fraction === 0.8) advance(5000);
    }, undefined, observe));
  t.after(() => loaded.dispose());
  assert.equal(loaded.tick, 0);
  assert.match(lines[2], /Restoring checkpoint · ~80% · [\d.]+ MiB read/);
  assert.match(lines[3], /Restoring checkpoint · complete · [\d.]+ MiB read/);
});

test('a long final save reports separately from the JSONL event stream', async t => {
  const advance = clock(t), events = [], status = [];
  const directory = await mkdtemp(join(tmpdir(), 'basin-progress-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const w = await createBasin({ scale: 1, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const settled = w.fluid.settled.bind(w.fluid);
  w.fluid.settled = async () => { advance(5000); await settled(); };
  await runWorld(w, { directory, keep: 1, ticks: 0 }, { lines: [] },
    record => events.push(JSON.stringify(record)), line => status.push(line));
  assert.deepEqual(events.map(row => JSON.parse(row).event), ['ready', 'saving', 'checkpoint', 'stopped']);
  assert.equal(status.length, 2);
  assert.match(status[0], /Saving tick 0 · 0.0 MiB written · 5.0s elapsed/);
  assert.match(status[1], /Saving tick 0 · complete · [\d.]+ MiB written/);
});
