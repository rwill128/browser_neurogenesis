import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareRestored } from '../../scripts/bench-restored-worlds.mjs';
import { openWebGPUWorld, checkpointWriter } from '../../scripts/run-world.mjs';

function mock(failure) {
  const log = [],
    closed = [];
  async function open(name) {
    const other = name === 'B';
    if (other && failure === 'load') throw new Error('cannot load B');
    let current = 100;
    return {
      tick: current,
      scale: other && failure === 'size' ? 4 : 8,
      intervene: async (n) => {
        log.push(name + n);
        if (other && failure === 'lost') throw new Error('lost device');
        return Array.from({ length: n }, () => ++current - 100);
      },
      async *stream(compressed) {
        assert.equal(compressed, false);
        if (other) yield Buffer.from(failure === 'digest' ? 'y1' : 'x1');
        else {
          yield Buffer.from('x');
          yield Buffer.from('1');
        }
      },
      census: () => ({ tick: current, living: 23 }),
      dispose: () => closed.push(name),
    };
  }
  return { log, closed, open };
}
const opts = { resume: 'world.ngz', base: 'A', candidate: 'B', warmup: 3, ticks: 5, block: 2 };
test('paired restores swap order, omit warmup, keep odd ticks and hash the same bytes across chunk boundaries', async () => {
  const { open, log, closed } = mock();
  const r = await compareRestored(opts, open);
  assert.deepEqual(log, ['A2', 'B2', 'B1', 'A1', 'A2', 'B2', 'B2', 'A2', 'A1', 'B1']);
  assert.deepEqual(r.baseline, r.candidate);
  assert.equal(r.baseline.tick, 108);
  assert.equal(r.baseline.meanMs, 6);
  assert.equal(r.baseline.medianMs, 6);
  assert.equal(r.baseline.p95Ms, 8);
  assert.deepEqual(closed, ['A', 'B']);
});
test('bad inputs and divergent saves cannot report timings and both browsers are released after errors', async () => {
  for (const failure of ['load', 'lost', 'size', 'digest']) {
    const { open, closed } = mock(failure);
    await assert.rejects(
      compareRestored(opts, open),
      /cannot load|lost device|Different starting|Final checkpoints/,
    );
    assert.deepEqual(closed, failure === 'load' ? ['A'] : ['A', 'B']);
  }
  const { open, log } = mock();
  await assert.rejects(compareRestored({ ...opts, ticks: 0 }, open), /Usage/);
  assert.equal(log.length, 0);
});
test(
  'a saved WebGPU world resumes in two independent Chrome processes',
  {
    skip:
      process.env.BASIN_TEST_WEBGPU !== '1' &&
      'Set BASIN_TEST_WEBGPU=1 on a machine with Chrome and hardware WebGPU.',
  },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'neurogenesis-bench-'));
    t.after(() => rm(dir, { force: true, recursive: true }));
    const w = await openWebGPUWorld({ seed: 713, habitat: 'basin', scale: 1 });
    let file;
    try {
      await w.step();
      ({ file } = await checkpointWriter(dir, 1, 6, w.stream)(w));
    } finally {
      await w.dispose();
    }
    const base = fileURLToPath(new URL('../../', import.meta.url));
    const r = await compareRestored({ resume: file, base, candidate: base, warmup: 1, ticks: 3 });
    assert.equal(r.baseline.tick, 5);
    assert.equal(r.baseline.sha256, r.candidate.sha256);
    assert.ok(r.baseline.bytes > 100000 && r.baseline.meanMs > 0);
  },
);
