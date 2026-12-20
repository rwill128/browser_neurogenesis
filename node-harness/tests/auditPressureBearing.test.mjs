import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditPressureBearing, main } from '../../scripts/audit-pressure-bearing.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { startFoodHistory, stopFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';

const open = () => createBasin({ seed: 917, rules: 126, habitat: 'basin', scale: 1, gpu: false });

test('a restored survey counts fresh choices once, retains zero shifts and leaves the archive unchanged', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'bearing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'before.ngz'), w = await open();
  let normal;
  try {
    for (let i = 0; i < 28; i++) w.step();
    await writeFile(path, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
    for (let i = 0; i < 52; i++) w.step();
    normal = await digest(w);
  } finally { w.dispose(); }

  const args = ['--resume', path, '--ticks', '52'];
  const r = await main(args);
  assert.equal(r.digest, normal);
  assert.deepEqual([r.start, r.tick, r.threshold], [28, 80, .05]);
  assert.ok(r.strong > 0 && r.previews > r.strong && r.animals > r.strongAnimals);
  assert.equal(r.perAnimal.length, r.animals);
  assert.equal(r.perAnimal.filter(p => p.strong).length, r.strongAnimals);
  assert.equal(r.perAnimal.reduce((n, p) => n + p.previews, 0), r.previews);
  assert.equal(r.perAnimal.reduce((n, p) => n + p.strong, 0), r.strong);
  assert.ok(r.perAnimal.some(p => p.peak === 0));
  assert.equal(r.top.shift, Math.max(...r.perAnimal.map(p => p.peak)));
  assert.equal(r.top.tick, r.perAnimal.find(p => p.id === r.top.id).tick);
  assert.ok(r.top.motors >= 2 && r.firstStrong.tick <= r.top.tick);
  assert.deepEqual([r.firstStrong.id, r.firstStrong.tick], [15, 57]);
  const exact = await main([...args, '--threshold', String(r.top.shift)]);
  assert.equal(exact.digest, normal);
  assert.equal(exact.strong, 1);
  assert.deepEqual(exact.firstStrong, r.top);
  const all = await main([...args, '--threshold', '0']);
  assert.equal(all.digest, normal);
  assert.equal(all.strong, r.previews);
  assert.equal(all.strongAnimals, r.animals);
  assert.equal(all.firstStrong.shift, 0);
});

test('empty windows, invalid options, observer ownership and cleanup on interruption', async t => {
  const w = await open(), grid = w.state.spatialGrid;
  t.after(() => w.dispose());
  await assert.rejects(auditPressureBearing({ rules: 125 }, 1), /directional/);
  await assert.rejects(auditPressureBearing(w, 0), /positive/);
  for (const value of ['-1', '2.1', '', 'NaN']) {
    await assert.rejects(main(['--resume', 'unused', '--threshold=' + value]), /Threshold/);
  }
  const empty = await auditPressureBearing(w, 1);
  assert.deepEqual([empty.previews, empty.strong, empty.top, empty.firstStrong, empty.perAnimal], [0, 0, null, null, []]);
  assert.ok(!('observeFood' in grid));
  assert.ok(startFoodHistory(w));
  const owner = grid.observeFood;
  await assert.rejects(auditPressureBearing(w, 1), /dedicated/);
  assert.equal(grid.observeFood, owner);
  stopFoodHistory(w);
  w.step = () => { throw new Error('interrupted'); };
  await assert.rejects(auditPressureBearing(w, 1), /interrupted/);
  assert.ok(!('observeFood' in grid));
});
