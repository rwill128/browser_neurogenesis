import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareRestored, measureRestored } from '../../scripts/bench-restored-worlds.mjs';
import { openWebGPUWorld, checkpointWriter } from '../../scripts/run-world.mjs';

function mock(failure) {
  const log = [],
    closed = [];
  async function open(name) {
    const other = name === 'B';
    if (other && failure === 'load') throw new Error('cannot load B');
    let current = 100, ready = false;
    return {
      tick: current,
      scale: other && failure === 'size' ? 4 : 8,
      intervene: async (request) => {
        const { parallel, setup, packEvery, count: n } = typeof request === 'number' ? { count: request } : request;
        log.push(name + n);
        if (setup) {
          assert.equal(n, 0);
          assert.equal(ready, false);
          ready = true;
        }
        assert.equal(ready, !!parallel);
        if (other && failure === 'lost') throw new Error('lost device');
        const times = Array.from({ length: n }, () => ++current - 100);
        if (!parallel) return times;
        const workers = other && (setup ? failure === 'setup' : failure === 'drift') ? 2 : 3;
        const frames = packEvery && times.filter(t => (t + 100) % packEvery === 0).length;
        const packing = packEvery && { frames: other && failure === 'frames' ? 0 : frames, packMs: frames * 3 };
        return { times, workers, packing, drift: { batches: n, missed: 0, predicted: n * 7 } };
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
test('fixed packet cadence spans blocks and rejects dropped frames', async () => {
  const options = { ...opts, parallel: true, packEvery: 2 };
  const report = await compareRestored(options, mock().open);
  for (const row of [report.baseline, report.candidate])
    assert.deepEqual(row.packing, { frames: 3, packMs: 9 });
  await assert.rejects(compareRestored(options, mock('frames').open), /frame counts/);
  for (const invalid of [{ parallel: false }, { packEvery: 0 }, { packEvery: 6 }, { packEvery: 1.5 }])
    await assert.rejects(compareRestored({ ...options, ...invalid }, mock().open), /Usage/);
});
test('paired restores swap order, omit warmup, keep odd ticks and hash the same bytes across chunk boundaries', async () => {
  const { open, log, closed } = mock();
  const r = await compareRestored(opts, open);
  assert.deepEqual(log, ['A2', 'B2', 'B1', 'A1', 'A2', 'B2', 'B2', 'A2', 'A1', 'B1']);
  assert.deepEqual(r.baseline, r.candidate);
  assert.equal(r.baseline.tick, 108);
  assert.equal(r.baseline.meanMs, 6);
  assert.equal(r.baseline.ticksPerSecond, 1000 / 6);
  assert.equal(r.baseline.medianMs, 6);
  assert.equal(r.baseline.p95Ms, 8);
  assert.ok(!('workers' in r) && !('drift' in r.baseline));
  assert.deepEqual(closed, ['A', 'B']);
});
test('paired fresh worlds share one explicit launch profile and cannot override a save', async () => {
  const { open, log } = mock();
  const fresh = { ...opts, resume: undefined, seed: 0, scale: 8, rules: 174 };
  for (const bad of [{ seed: 1.1 }, { rules: 12 }, { scale: 99 }, { resume: opts.resume }])
    await assert.rejects(compareRestored({ ...fresh, ...bad }, open), /Usage/);
  await assert.rejects(compareRestored({ ...opts, scale: 8 }, open), /Usage/);
  assert.equal(log.length, 0);
  const calls = [];
  const report = await compareRestored(fresh, (root, profile) => {
    calls.push(profile);
    return open(root);
  });
  const expected = { seed: 0, scale: 8, rules: 174, habitat: 'archipelago', controller: 'adaptive' };
  assert.deepEqual(calls, [expected, expected]);
  assert.equal(report.controller, expected.controller);
  assert.equal(report.habitat, expected.habitat);
  assert.deepEqual(report.baseline, report.candidate);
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
test('three workers per world start before timing, even with zero warmup', async () => {
  for (const warmup of [0, 3]) {
    const { open, log, closed } = mock();
    const report = await compareRestored({ ...opts, parallel: true, warmup }, open);
    assert.deepEqual(log.slice(0, 2), ['A0', 'B0']);
    assert.equal(report.workers, 3);
    assert.equal(report.baseline.meanMs, 3 + warmup);
    assert.deepEqual(report.baseline.drift, { batches: 5, missed: 0, predicted: 35 });
    assert.deepEqual(report.baseline, report.candidate);
    assert.deepEqual(closed, ['A', 'B']);
  }
  for (const failure of ['setup', 'drift']) {
    const { open, closed } = mock(failure);
    await assert.rejects(compareRestored({ ...opts, parallel: true }, open), /three live workers/);
    assert.deepEqual(closed, ['A', 'B']);
  }
  await assert.rejects(compareRestored({ ...opts, parallel: 'false' }, mock().open), /Usage/);
});

test('browser clocks report per-block drift misses and reject a worker lost during settling', async () => {
  const stats = { workers: 2, batches: 10, predicted: 80, missed: 2 };
  const w = {
    tick: 20, population: [{ massPoints: [{}] }], dispersal: { motes: [] },
    state: { drift: { stats }, particles: [] },
    fluid: { backend: 'WebGPU', solver: { worker: {} }, settled: async () => {} },
    step() {
      this.tick++;
      stats.batches++;
      if (this.tick % 2) stats.predicted += 10;
      else stats.missed++;
    },
  };
  const request = { count: 2, parallel: true, detailed: true };
  const warm = await measureRestored(w, { ...request, count: 0 });
  assert.equal(warm.before.tick, warm.after.tick);
  const measured = await measureRestored(w, request);
  assert.equal(measured.workers, 3);
  assert.equal(measured.before.tick, 20);
  assert.equal(measured.after.tick, 22);
  assert.equal(measured.stepMs.length, 2);
  assert.equal(measured.settleMs.length, 2);
  assert.deepEqual(measured.drift, { batches: 2, missed: 1, predicted: 10 });
  w.fluid.settled = async () => { stats.workers = 0; };
  await assert.rejects(measureRestored(w, request), /three live workers/);
  assert.equal(w.tick, 23);
  stats.workers = 2;
  delete stats.predicted;
  await assert.rejects(measureRestored(w, { ...request, count: 0 }), /invalid drift counters/);
  w.fluid.solver = {};
  await assert.rejects(measureRestored(w, request), /three live workers/);
  assert.equal(w.tick, 23);
  assert.equal((await measureRestored(w, 1)).length, 1);
  const serial = await measureRestored(w, { count: 1, detailed: true });
  assert.deepEqual(Object.keys(serial), ['before', 'after', 'elapsedMs', 'stepMs', 'settleMs']);
  w.fluid.solver = null;
  await assert.rejects(measureRestored(w, request), /Lost WebGPU/);
});

test(
  'two restored Chrome worlds with three workers each match the serial checkpoint',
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
    const parallel = await compareRestored({
      resume: file, base, candidate: base, warmup: 0, ticks: 4, parallel: true, packEvery: 2,
    });
    assert.equal(parallel.workers, 3);
    for (const end of [parallel.baseline, parallel.candidate]) {
      assert.equal(end.tick, r.baseline.tick);
      assert.equal(end.sha256, r.baseline.sha256);
      assert.ok(end.drift.batches > 0);
      assert.equal(end.packing.frames, 2);
      assert.ok(end.packing.packMs > 0);
    }
  },
);

test('sequential replay frees the first world before loading the second and still checks frames and saves', async () => {
  const options = { ...opts, sequential: true, parallel: true, packEvery: 2 };
  const { open, log, closed } = mock();
  const report = await compareRestored(options, name => {
    if (name === 'B') assert.deepEqual(closed, ['A']);
    return open(name);
  });
  assert.deepEqual(closed, ['A','B']);
  assert.deepEqual(log, ['A0','A2','A1','A2','A2','A1','B0','B2','B1','B2','B2','B1']);
  assert.equal(report.sequential, true);
  assert.deepEqual(report.baseline, report.candidate);
  assert.deepEqual(report.baseline.packing, { frames: 3, packMs: 9 });
  for (const [failure,message] of [['frames',/frame counts/],['size',/starting worlds/],['digest',/checkpoints differ/]]) {
    const pair = mock(failure);
    await assert.rejects(compareRestored(options,pair.open),message);
    assert.deepEqual(pair.closed, ['A','B']);
  }
});

test('exploratory replays flag divergent outcomes and still require equal work schedules', async () => {
  const options = { ...opts, allowDivergence:true, parallel:true, packEvery:2 };
  const r = await compareRestored(options, mock('digest').open);
  assert.equal(r.sameCheckpoint, false);
  assert.notEqual(r.baseline.sha256, r.candidate.sha256);
  assert.equal((await compareRestored(options,mock().open)).sameCheckpoint,true);
  await assert.rejects(compareRestored(options,mock('frames').open), /frame counts/);
  await assert.rejects(compareRestored(options,mock('size').open), /starting worlds/);
  const {open} = mock();
  await assert.rejects(compareRestored(options, async name => {
    const w = await open(name);
    if (name === 'B') w.census = async () => ({tick:107,living:23});
    return w;
  }), /Incomplete replay/);
});
