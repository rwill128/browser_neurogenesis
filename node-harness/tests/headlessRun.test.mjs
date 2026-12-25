import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { createGunzip, gunzipSync } from 'node:zlib';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin, headlessScales, browserScales } from '../../sim-server/public/observatory/world.mjs';
import { checkpointWriter, openWebGPUWorld, parallelGzip, parseOptions, readWorld, runWorld } from '../../scripts/run-world.mjs';

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file).pipe(createGunzip())) hash.update(chunk);
  return hash.digest('hex');
}

// The small integration fixture runs the same organism, field, observation
// and serialization paths. Production command-line scales are checked below.
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'neurogenesis-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  return { w, directory };
}

test('headless options require an explicit output and duration, and enforce backend-specific scales', () => {
  const args = ['--out', 'my-worlds', '--ticks', '3'];
  assert.equal(parseOptions(args).scale, 8);
  assert.equal(parseOptions(args).controller, 'genetic');
  assert.equal(parseOptions([...args, '--eyes']).controller, 'genetic');
  assert.equal(parseOptions([...args, '--controller', 'adaptive']).controller, 'adaptive');
  assert.equal(parseOptions(args).planFloorEnabled, true);
  assert.equal(parseOptions([...args, '--no-floor']).planFloorEnabled, false);
  assert.equal(parseOptions([...args, '--resume', 'old.ngz']).planFloorEnabled, undefined);
  assert.throws(() => parseOptions([...args, '--resume', 'old.ngz', '--no-floor']), /saved population floor/);
  assert.equal(parseOptions([...args, '--controller', 'neural']).controller, 'neural');
  assert.equal(parseOptions([...args, '--resume', 'old.ngz']).controller, undefined);
  assert.equal(parseOptions(args).auditContacts, false);
  assert.equal(parseOptions([...args, '--audit-contacts']).auditContacts, true);
  assert.equal(parseOptions(args).parallelWater, false);
  assert.equal(parseOptions([...args, '--parallel-water']).parallelWater, true);
  for (const mode of ['--webgpu', '--native-gpu'])
    assert.throws(() => parseOptions([...args, '--parallel-water', mode]), /requires CPU/);
  assert.equal(parseOptions(args).webgpu, false);
  assert.equal(parseOptions([...args, '--webgpu']).webgpu, true);
  assert.equal(parseOptions(args).nativeGpu, false);
  assert.equal(parseOptions([...args, '--native-gpu', '--scale', '32']).nativeGpu, true);
  assert.throws(() => parseOptions([...args, '--webgpu', '--native-gpu']), /Choose either/);
  assert.equal(parseOptions(args).gzipLevel, 6);
  for (const level of [0, 1, 6, 9, 'browser']) {
    assert.equal(parseOptions([...args, '--gzip-level', String(level)]).gzipLevel, level);
  }
  for (const scale of headlessScales) {
    const flags = [...args, '--scale', String(scale)];
    assert.equal(parseOptions(flags).scale, scale);
    assert.equal(parseOptions([...flags, '--native-gpu']).scale, scale);
    if (browserScales('archipelago').includes(scale)) assert.equal(parseOptions([...flags, '--webgpu']).scale, scale);
    else assert.throws(() => parseOptions([...flags, '--webgpu']), /Choose --scale/);
  }
  assert.equal(parseOptions(['--out', '.', '--forever']).ticks, Infinity);
  for (const bad of [['--forever'], ['--scale', '1'], ['--scale', '9'], ['--scale', '41'], ['--report-every', '0'],
    ['--gzip-level', '10'], ['--gzip-level', '-1'], ['--gzip-level', '1.5'], ['--gzip-level', ''],
    ['--keep', '-1'], ['--resume', 'save.ngz', '--seed', '0'], ['--habitat', 'constructor']]) {
    assert.throws(() => parseOptions([...args, ...bad]));
  }
  assert.throws(() => parseOptions(['--out', '.']));
  assert.throws(() => parseOptions(['--ticks', '1']));
});

test('parallel CPU water on the CLI records a full frame and resumes on a single thread', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'neurogenesis-parallel-water-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const main = fileURLToPath(new URL('../../scripts/run-world.mjs', import.meta.url));
  async function launch(...args) {
    const { stdout } = await promisify(execFile)(process.execPath, [
      main, '--no-stdin', '--out', dir, '--gzip-level', '1', '--report-every', '13', ...args,
    ], { maxBuffer: 1024 * 1024 });
    return stdout.trim().split('\n').map(line => JSON.parse(line));
  }
  const start = ['--scale', '4', '--seed', '7319'];
  const parallel = await launch(...start, '--ticks', '13', '--parallel-water',
    '--review-every', '13', '--checkpoint-every', '7');
  assert.equal(parallel[0].parallelWater, true);
  assert.equal(parallel[0].controller, 'genetic');
  const review = await openReview(new Blob([await readFile(parallel.find(e => e.event === 'recording').file)]));
  assert.deepEqual(review.ticks, [0, 13]);
  const frame = await review.frame(1);
  assert.equal(frame.view.fluid.backend, 'CPU');
  assert.equal(frame.view.controller, 'genetic');
  assert.equal((await frame.detail(0)).id, 0);
  const checkpoint = rows => rows.findLast(e => e.event === 'checkpoint').file;
  const prior = parallel.find(e => e.event === 'checkpoint');
  assert.equal(prior.tick, 7);
  const resumed = await launch('--ticks', '6', '--resume', prior.file);
  assert.equal(resumed[0].parallelWater, undefined);
  assert.equal(resumed[0].controller, 'genetic');
  const serial = await launch(...start, '--ticks', '13');
  const expected = await digest(checkpoint(serial));
  assert.equal(await digest(checkpoint(parallel)), expected);
  assert.equal(await digest(checkpoint(resumed)), expected);
});

test('headless Chrome resumes a hardware world and preserves exact actions and water', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 on a machine with hardware WebGPU and Chrome.',
}, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'neurogenesis-webgpu-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const options = {
    directory, webgpu: true, scale: 1, seed: 1321, habitat: 'basin',
    ticks: 18, keep: 2, checkpointEvery: 9, reportEvery: 6,
  };
  const events = [];
  async function simulate(opts, lines) {
    const world = await openWebGPUWorld(opts);
    try {
      assert.equal(world.backend, 'WebGPU');
      return await runWorld(world, opts, { lines }, e => events.push(e));
    } finally {
      await world.dispose();
    }
  }
  const commands = [
    '{"op":"feed","at":2,"x":25,"y":100}',
    '{"op":"set","at":4,"light":53,"current":0}',
    '{"op":"stir","at":9,"x":372,"y":140,"dx":4,"dy":3}',
    '{"op":"shade","at":10,"x":130,"y":82}',
  ];
  const final = await simulate({ ...options, auditContacts: true, reviewEvery: 6 }, commands.slice());
  assert.equal(events[0].contactAudit.steps, 0);
  assert.equal(events.at(-1).contactAudit.steps, 18);
  assert.ok(events.at(-1).contactAudit.bodyTicks > 0);
  const recording = events.find(e => e.event === 'recording');
  const review = await openReview(new Blob([await readFile(recording.file)]));
  assert.deepEqual(review.ticks, [0, 6, 12, 18]);
  const parents = await review.parents(2);
  assert.ok(parents.length && parents.every(p => p.cells.length > 0));
  const frame = await review.frame(2);
  assert.equal(frame.view.fluid.backend, 'WebGPU');
  assert.equal((await frame.detail(0)).id, 0);
  const first = events.find(e => e.event === 'checkpoint');
  assert.equal(first.tick, 9);
  assert.equal(events.at(-1).tick, 18);
  assert.equal(events.at(-1).controls.light, 53);
  assert.equal(events.at(-1).regionalCensusTick, 15);
  await assert.rejects(readWorld(first.file), /WebGPU/);
  const restored = await simulate({
    ...options, resume: first.file, ticks: Infinity, gzipLevel: 'browser',
    directory: await mkdtemp(join(directory, 'resume-')),
  }, [commands[3], '{"op":"stop","at":18}']);
  assert.equal(events.at(-1).reason, 'stop');
  assert.equal(events.at(-1).tick, 18);
  assert.equal(await digest(restored), await digest(final));
});

test('parallel gzip preserves empty, aligned, fragmented and incompressible data in order', async () => {
  const size = 1024 * 1024;
  const bytes = Buffer.alloc(6 * size + 17);
  // Alternate costly random chunks with easy zeroes so jobs finish out of order.
  let state = 1321;
  for (let i = 0; i < bytes.length; i++) {
    if ((i & size) === 0) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      bytes[i] = state >>> 24;
    }
  }
  assert.equal(gunzipSync(await buffer(parallelGzip([], 6))).length, 0);
  const aligned = bytes.subarray(0, size);
  assert.ok(gunzipSync(await buffer(parallelGzip([aligned], 6))).equals(aligned));
  for (const level of [0, 1, 6, 9]) {
    const frames = [bytes.subarray(0, size - 1), bytes.subarray(size - 1, size + 3), bytes.subarray(size + 3)];
    const archive = await buffer(parallelGzip(frames, level));
    assert.ok(gunzipSync(archive).equals(bytes));
    assert.throws(() => gunzipSync(archive.subarray(0, -1)));
  }
});

test('scheduled commands and periodic saves preserve the complete resumed world byte for byte', async t => {
  const { w, directory } = await fixture(t);
  const events = [];
  const inbox = { lines: [
    '{"op":"feed","at":2,"x":25,"y":100}',
    '{"op":"set","at":0,"light":53,"current":0}',
    '{"op":"stir","at":3,"x":372,"y":140,"dx":4,"dy":3}',
    '{"op":"shade","at":3,"x":130,"y":82}',
    '{"op":"set","mutation":201}',
    '{"op":"feed","x":-1,"y":50}',
    'invalid',
  ] };
  const options = { directory, keep: 2, ticks: 18, checkpointEvery: 9, reportEvery: 6 };
  const final = await runWorld(w, { ...options, auditContacts: true }, inbox, e => events.push(structuredClone(e)));
  assert.deepEqual(events.filter(e => e.contactAudit).map(e => e.contactAudit.steps), [0, 6, 12, 18, 18]);
  const first = events.find(e => e.event === 'checkpoint');
  assert.equal(first.tick, 9);
  assert.equal(first.gzipLevel, 6);
  assert.equal(events.at(-1).tick, 18);
  assert.deepEqual(events.filter(e => e.event === 'command').map(e => e.tick), [0, 2, 3, 3]);
  assert.equal(events.filter(e => e.event === 'rejected').length, 3);
  assert.equal(events.at(-1).controls.light, 53);
  assert.equal(events.at(-1).regionalCensusTick, 15);
  assert.equal(events.at(-1).divergence.tick, 0);
  assert.equal(events.at(-1).regions.reduce((n, a) => n + a.population, 0), w.population.length);

  const resumed = await readWorld(first.file);
  t.after(() => resumed.dispose());
  assert.equal(resumed.tick, 9);
  assert.equal(resumed.controls.current, 0);
  assert.equal(resumed.paintVersion, 3);
  const nextDir = await mkdtemp(join(directory, 'restart-'));
  const restored = await runWorld(resumed, { ...options, directory: nextDir, ticks: 9, reportEvery: 1, gzipLevel: 'browser' },
    { lines: [] }, () => {});
  assert.equal(resumed.tick, 18);
  assert.equal(await digest(restored), await digest(final));
  const browserCopy = await readWorld(restored);
  assert.equal(browserCopy.tick, 18);
  browserCopy.dispose();
});

test('an indefinite run applies stop at a tick boundary, including a request during a save', async t => {
  const { w, directory } = await fixture(t);
  const inbox = { lines: [] }, events = [];
  const options = { directory, keep: 1, ticks: Infinity, checkpointEvery: 2, reportEvery: 1 };
  const final = await runWorld(w, options, inbox, e => {
    events.push(e.event);
    if (e.event === 'saving') inbox.lines.push('{"op":"stop"}');
  });
  assert.equal(w.tick, 2);
  assert.equal(events.filter(e => e === 'checkpoint').length, 1);
  const copy = await readWorld(final);
  t.after(() => copy.dispose());
  assert.equal(copy.tick, 2);
});

test('corrupt and truncated gzip saves fail with a diagnostic', async t => {
  const { w, directory } = await fixture(t);
  const { file } = await checkpointWriter(directory, 1)(w);
  const bytes = await readFile(file);
  const broken = join(directory, 'broken.ngz');
  for (const data of [Buffer.from('not gzip'), bytes.subarray(0, -8)]) {
    await writeFile(broken, data);
    await assert.rejects(readWorld(broken), e => Boolean(e.message?.trim()));
  }
});

test('failed streams and collisions leave no partial or replaced file, rotation excludes unrelated saves', async t => {
  const { w, directory } = await fixture(t);
  const save = checkpointWriter(directory, 1);
  const existing = join(directory, 'tick-000000000000-1.ngz');
  await writeFile(existing, 'unrelated');
  await assert.rejects(save(w), { code: 'EEXIST' });
  await assert.rejects(save(w, () => { w.paintVersion++; }), /changed while saving/);
  assert.deepEqual(await readdir(directory), ['tick-000000000000-1.ngz']);
  const a = await save(w);
  await writeFile(a.file, 'changed by the owner');
  const b = await save(w);
  const c = await save(w);
  assert.equal(await readFile(existing, 'utf8'), 'unrelated');
  assert.equal(await readFile(a.file, 'utf8'), 'changed by the owner');
  assert.equal((await readdir(directory)).length, 3);
  await assert.rejects(readFile(b.file), { code: 'ENOENT' });
  const copy = await readWorld(c.file);
  copy.dispose();
});

test('growth audit accepts the exact endpoint and rejects a different checkpoint', async t => {
  const { w, directory } = await fixture(t);
  const save = checkpointWriter(directory, 2);
  w.step();
  const first = await save(w);
  w.step();
  w.step();
  const last = await save(w);
  const audit = expected => promisify(execFile)(process.execPath, [
    fileURLToPath(new URL('../../scripts/audit-growth.mjs', import.meta.url)),
    first.file, '--ticks', '2', '--expected', expected,
  ]);
  const { stdout, stderr } = await audit(last.file);
  assert.equal(stdout, '');
  assert.deepEqual(JSON.parse(stderr), {
    start: 1, ticks: 2, events: 0, changedSamples: 0, changedCommands: 0,
    sha256: await digest(last.file), verified: true,
  });
  await assert.rejects(audit(first.file), /Discard the measurements/);
});
