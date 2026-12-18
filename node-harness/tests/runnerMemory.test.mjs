import test from 'node:test';
import assert from 'node:assert/strict';
import { constants } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseOptions, readWorld, runWorld } from '../../scripts/run-world.mjs';
import { watchRunnerMemory } from '../../scripts/runner-memory.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../../sim-server/public/observatory/checkpoints.mjs';

const config = { seed: 30, scale: 1, gpu: false, rules: 26 };
const options = { keep: 1, ticks: 10, reportEvery: 120, checkpointEvery: 0 };

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'ng-stop-'));
  const world = await createBasin(config);
  t.after(async () => {
    world.dispose();
    await rm(directory, { recursive: true, force: true });
  });
  return { world, directory };
}

async function digest(world) {
  const hash = createHash('sha256');
  for await (const block of checkpointBlocks(world)) hash.update(block);
  return hash.digest('hex');
}

test('body stop is optional and accepts only positive safe integers on every backend', () => {
  const args = ['--out', 'runs', '--forever'];
  assert.equal(parseOptions(args).stopAtBodies, undefined);
  for (const flags of [[], ['--webgpu'], ['--native-gpu', '--viewer']]) {
    assert.equal(parseOptions([...args, ...flags, '--stop-at-bodies', '2311']).stopAtBodies, 2311);
  }
  for (const value of ['0', '1.5', 'NaN', '9007199254740992']) {
    assert.throws(() => parseOptions([...args, '--stop-at-bodies', value]), /--stop-at-bodies/);
  }
});

test('a full birth tick can overshoot the stop and resume byte-identically without the option', async t => {
  const { world, directory } = await fixture(t);
  const events = [], limit = world.population.length + 1;
  const opts = { ...options, directory, stopAtBodies: limit };
  const file = await runWorld(world, opts, { lines: ['{"op":"set","at":4,"light":0}'] }, e => events.push(e));
  // This fixed seed has two births together. Neither birth may be suppressed.
  assert.equal(world.tick, 4);
  assert.equal(world.population.length, limit + 1);
  assert.deepEqual(events.slice(-4).map(e => e.event), ['resource-stop', 'saving', 'checkpoint', 'stopped']);
  assert.equal(events.at(-1).reason, 'stop-at-bodies');
  assert.equal(events.at(-1).stopAtBodies, limit);
  assert.equal(events.at(-1).unapplied, 1);
  assert.equal(events.at(-1).checkpoint, file);
  assert.match(events.at(-1).resumeHint, /omit --stop-at-bodies/);
  // Compare both the stopping boundary and the uninterrupted continuation.
  const control = await createBasin(config);
  t.after(() => control.dispose());
  for (let i = 0; i < 4; i++) await control.step();
  const boundary = await digest(control);
  await control.step();
  await control.step();
  const expected = await digest(control);
  const resumed = await readWorld(file);
  t.after(() => resumed.dispose());
  assert.equal(await digest(resumed), boundary);

  // Already at the requested count on load, even before a paused viewer runs.
  const paused = { paused: true, service: () => assert.fail('advanced on load') };
  await runWorld(resumed, { ...opts, directory: await mkdtemp(join(directory, 'paused-')),
    stopAtBodies: resumed.population.length }, { lines: [], viewer: paused }, e => events.push(e));
  assert.equal(resumed.tick, 4);
  assert.equal(events.at(-1).reason, 'stop-at-bodies');
  await runWorld(resumed, { ...options, directory: await mkdtemp(join(directory, 'restart-')), ticks: 2 },
    { lines: [] }, e => events.push(e));
  assert.equal(events.at(-1).reason, 'ticks');
  assert.equal(await digest(resumed), expected);
});

test('censuses reuse the RSS sample and distinguish backing stores from the Node heap', async t => {
  const { world, directory } = await fixture(t);
  const events = [], read = t.mock.method(process, 'memoryUsage');
  await runWorld(world, { ...options, directory, reportEvery: 2, ticks: 3 },
    { lines: ['{"op":"status"}'] }, event => events.push(event));
  const reports = events.filter(event => event.nodeMemory);
  assert.deepEqual(reports.map(e => [e.event, e.tick]),
    [['ready', 0], ['progress', 0], ['progress', 2], ['stopped', 3]]);
  assert.equal(read.mock.callCount(), reports.length);
  for (const [i, e] of reports.entries()) {
    const sample = read.mock.calls[i].result;
    assert.deepEqual(e.nodeMemory, { role: 'simulation', ...sample });
    assert.equal(e.rssBytes, sample.rss);
    for (const field of ['heapUsed', 'heapTotal', 'arrayBuffers', 'external'])
      assert.ok(Number.isSafeInteger(e.nodeMemory[field]) && e.nodeMemory[field] >= 0);
  }
});

test('a remote viewer step checks the new body count without monitoring the Node coordinator', async t => {
  const { world, directory } = await fixture(t);
  const events = [];
  let censuses = 0;
  const remote = {
    get tick() { return world.tick; },
    get bodyCount() { return world.population.length; },
    step: () => world.step(),
    stream: () => checkpointBlocks(world),
    census() { censuses++; return { bodies: this.bodyCount, chromeHeapBytes: 123 }; },
  };
  const viewer = { paused: true, service: (_, actions) => actions.advance() };
  await runWorld(remote, { ...options, directory, webgpu: true, stopAtBodies: remote.bodyCount + 1 },
    { lines: [], viewer }, e => events.push(e), undefined, () => assert.fail('monitored coordinator heap'));
  assert.equal(censuses, 2); // ready and stopped only
  assert.equal(events[0].nodeMemory.role, 'coordinator');
  assert.equal(events.at(-1).chromeHeapBytes, 123);
  assert.equal(events.at(-1).reason, 'stop-at-bodies');
  assert.equal(remote.tick, 4);
});

// A deterministic stand-in for async perf_hooks deliveries. No forced GC or
// exhaustion of a real test worker's heap is needed to exercise the policy.
function memoryFixture() {
  const state = { available: 17, closed: false };
  class Observer {
    constructor(callback) {
      state.notify = (...kinds) => callback({ getEntries: () => kinds.map(kind => ({ detail: { kind } })) });
    }
    observe({ entryTypes }) { assert.deepEqual(entryTypes, ['gc']); }
    disconnect() { state.closed = true; }
  }
  state.monitor = watchRunnerMemory({ Observer, read: () => ({
    heap_size_limit: 100, total_available_size: state.available, used_heap_size: 100 - state.available,
  }) });
  return state;
}

const major = constants.NODE_PERFORMANCE_GC_MAJOR;
test('heap pressure must persist across independent major collections and a boundary reading', () => {
  const s = memoryFixture();
  s.notify(constants.NODE_PERFORMANCE_GC_MINOR);
  s.notify(major, major);
  assert.equal(s.monitor.check(), undefined);
  s.available = 35;
  s.notify(major); // intervening recovery
  s.available = 17;
  s.notify(major);
  assert.equal(s.monitor.check(), undefined);
  s.notify(major);
  s.available = 50; // recovered before we could stop
  assert.equal(s.monitor.check(), undefined);
  s.available = 24;
  s.notify(major);
  s.notify(major);
  assert.equal(s.monitor.check(), undefined);
  s.available = 18;
  s.notify(major);
  assert.equal(s.monitor.check().heapAvailableBytes, 18);
  s.monitor.close();
  assert.equal(s.closed, true);
});

test('confirmed pressure saves the completed manual step and always disconnects the monitor', async t => {
  const { world, directory } = await fixture(t);
  const s = memoryFixture(), events = [];
  const viewer = {
    paused: true,
    async service(_, actions) {
      await actions.advance();
      s.notify(major);
    },
  };
  const file = await runWorld(world, { ...options, directory, nativeGpu: true }, { lines: [], viewer },
    e => events.push(e), undefined, () => s.monitor);
  assert.equal(s.closed, true);
  assert.equal(events.at(-1).reason, 'heap-headroom');
  assert.equal(events.at(-1).tick, 2);
  assert.equal(events.at(-1).heapLimitBytes, 100);
  assert.equal(events.at(-1).heapUsedBytes, 83); // From the stop decision, before the save.
  assert.equal(events.at(-1).nodeMemory.role, 'simulation');
  assert.ok(events.at(-1).nodeMemory.heapUsed > 83);
  assert.match(events.at(-1).resumeHint, /--max-old-space-size/);
  const restored = await readWorld(file);
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), await digest(world));
  const failure = memoryFixture();
  await assert.rejects(runWorld(world, { ...options, directory }, { lines: [] },
    () => { throw new Error('write failed'); }, undefined, () => failure.monitor), /write failed/);
  assert.equal(failure.closed, true);
});
