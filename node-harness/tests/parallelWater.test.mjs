import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpointWriter } from '../../scripts/run-world.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { compareFields } from '../bench-fluid-full.mjs';

async function digest(world) {
  const hash = createHash('sha256');
  for await (const block of checkpointBlocks(world)) hash.update(block);
  return hash.digest('hex');
}

test('the benchmark hashes a complete final save outside the timed loop', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'neurogenesis-water-bench-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const world = await createBasin({ gpu: false });
  t.after(() => world.dispose());
  const { file } = await checkpointWriter(dir, 1, 1)(world);
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const args = [join(root, 'node-harness/bench-world.mjs'), '--resume', file, '--warmup', '1',
    '--ticks', '2', '--check-every', '1', '--hash-checkpoint', '--parallel-water', root];
  const run = promisify(execFile);
  const { stdout } = await run(process.execPath, args, { cwd: dir });
  const [first, last] = stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(first.checkpointSHA256, undefined);
  assert.equal(last.parallelWater, true);
  assert.equal(last.measured, 2);
  assert.ok(last.meanMs > 0 && last.checkpointBytes > 0);
  for (let i = 0; i < 3; i++) world.step();
  assert.equal(last.checkpointSHA256, await digest(world));
  await assert.rejects(run(process.execPath, [...args, '--native-gpu']), /Use \[/);
});

test('CPU water overlap keeps all planes, tile lifetimes, saves and continuation identical', async (t) => {
  const serial = await createBasin({ gpu: false });
  const worker = await createBasin({ gpu: false });
  t.after(() => {
    serial.dispose();
    worker.dispose();
  });
  const lane = await enableParallelWater(worker);
  await assert.rejects(enableParallelWater(worker), /single/);
  const finish = lane.finish;
  let joins = 0;
  lane.finish = function () {
    joins++;
    return finish.call(this);
  };
  for (let i = 0; i < 26; i++) {
    for (const w of [serial, worker]) {
      if (i % 7 === 0) w.brush('stir', i + 2, 6, -1.5, 0.24);
      if (i === 3) w.brush('feed', 190, 150);
      w.state.viscosityField[w.fluid.IX(3, 3)] = 0.75 + (i % 3);
      const cfg = w.fluid.config,
        saved = cfg.FLUID_FADE_RATE;
      if (i === 7) cfg.FLUID_FADE_RATE = saved + 0.2;
      w.step();
      cfg.FLUID_FADE_RATE = saved;
    }
    assert.equal(joins, i + 1 - Number(i >= 7));
    compareFields(serial.fluid, worker.fluid);
  }
  assert.equal(await digest(worker), await digest(serial));
  const resumed = await loadStream(saveStream(worker), undefined, { gpu: false });
  t.after(() => resumed.dispose());
  await enableParallelWater(resumed);
  for (let i = 0; i < 3; i++) {
    serial.step();
    resumed.step();
  }
  assert.equal(await digest(resumed), await digest(serial));
  await lane.close();
  assert.equal(worker.fluid.overlap, undefined);
  for (let i = 0; i < 3; i++) worker.step();
  compareFields(serial.fluid, worker.fluid);
  assert.equal(await digest(worker), await digest(serial));
});

test('unfinished water steps cannot escape through an emergency save or disposal', async () => {
  const world = await createBasin({ gpu: false, rules: 1 });
  try {
    const lane = await enableParallelWater(world);
    lane.launch(DT);
    assert.throws(() => lane.launch(DT), /interrupted/);
    await assert.rejects(digest(world), /incomplete/);
    world.dispose();
    await lane.close();
    await assert.rejects(digest(world), /interrupted/);
  } finally {
    if (world.fluid.overlap) world.dispose();
  }
});
