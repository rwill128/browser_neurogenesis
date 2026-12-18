import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { dimensions, MAX_HEADLESS_SCALE } from '../../sim-server/public/observatory/dimensions.mjs';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';
import { nativeFlowProvider, openNativeWorld } from '../../scripts/native-flow.mjs';
import { checkpointWriter, openWebGPUWorld, readWorld, runWorld } from '../../scripts/run-world.mjs';

const native = process.env.BASIN_TEST_NATIVE_GPU === '1';
const chrome = process.env.BASIN_TEST_WEBGPU === '1';
const giant = process.env.BASIN_TEST_GIANT_FLOW === '1';

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file).pipe(createGunzip())) hash.update(chunk);
  return hash.digest('hex');
}

test('strict flow rejects a missing or software adapter without falling back to CPU', async () => {
  for (const adapter of [null, { info: { isFallbackAdapter: true } }, { info: { description: 'SwiftShader' } }]) {
    const gpu = { api: { requestAdapter: async () => adapter }, strict: true };
    await assert.rejects(createFlow({ ...config, FLUID_GRID_SIZE_CONTROL: 16 }, { gpu }), /hardware WebGPU/);
  }
});

test('native Dawn preserves each completed tick, pending deposits and resumed archive bytes', {
  skip: !native && 'Set BASIN_TEST_NATIVE_GPU=1 with webgpu installed and hardware available.',
}, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'neurogenesis-native-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const options = {
    directory, nativeGpu: true, scale: 1, seed: 1321, habitat: 'basin',
    ticks: 18, keep: 2, checkpointEvery: 9, reportEvery: 6,
  };
  const api = globalThis.navigator?.gpu, usage = globalThis.GPUBufferUsage;
  const w = await openNativeWorld(options, readWorld);
  t.after(() => w.dispose());
  assert.equal(w.fluid.backend, 'WebGPU');
  assert.equal(w.adapter.runtime, 'Dawn');
  assert.equal(globalThis.navigator?.gpu, api);
  assert.equal(globalThis.GPUBufferUsage, usage);
  const events = [];
  const original = await runWorld(w, { ...options, auditContacts: true, reviewEvery: 7 }, { lines: [
    '{"op":"set","at":2,"current":0,"light":75}',
    '{"op":"stir","at":9,"x":372,"y":140,"dx":4,"dy":3}',
  ] }, e => events.push(e));
  assert.equal(w.fluid.solver.published, 18);
  assert.equal(events[0].contactAudit.steps, 0);
  assert.equal(events.at(-1).contactAudit.steps, 18);
  assert.ok(events.at(-1).contactAudit.bodyTicks > 0);
  const recording = events.find(e => e.event === 'recording');
  const review = await openReview(new Blob([await readFile(recording.file)]));
  assert.deepEqual(review.ticks, [0, 7, 14, 18]);
  const frame = await review.frame(3);
  assert.equal(frame.view.fluid.backend, 'WebGPU');
  assert.equal((await frame.detail(0)).id, 0);
  const first = events.find(e => e.event === 'checkpoint');
  assert.equal(first.tick, 9);
  w.dispose();
  const resumed = await openNativeWorld({ resume: first.file }, readWorld);
  t.after(() => resumed.dispose());
  assert.equal(resumed.tick, 9);
  assert.equal(resumed.controls.light, 75);
  assert.ok(resumed.fluid.pendingInputs().length > 0);
  const output = await runWorld(resumed, {
    ...options, directory: await mkdtemp(join(directory, 'resume-')), ticks: 9, gzipLevel: 'browser',
  }, { lines: [] }, () => {});
  assert.equal(resumed.fluid.solver.published, 9);
  assert.equal(await digest(output), await digest(original));

  // A lost device cannot quietly switch this job to different water numerics.
  resumed.fluid.solver.fallback('test device loss');
  await assert.rejects(resumed.step(), /test device loss/);
  await assert.rejects(checkpointWriter(directory, 1)(resumed), /test device loss/);
  assert.equal(resumed.tick, 18);
});

test('Chrome and native Dawn can both decode and re-save the same full archive', {
  skip: !(native && chrome) && 'Enable BASIN_TEST_NATIVE_GPU=1 and BASIN_TEST_WEBGPU=1.',
}, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'neurogenesis-cross-gpu-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const w = await openNativeWorld({ seed: 1321, scale: 1, habitat: 'basin' }, readWorld);
  t.after(() => w.dispose());
  const save = checkpointWriter(directory, 0);
  for (let i = 0; i < 11; i++) await w.step();
  w.brush('stir', 202, 162, 1, 2);
  const original = await save(w);
  w.dispose();
  const browser = await openWebGPUWorld({ resume: original.file });
  t.after(() => browser.dispose());
  const chromeSave = checkpointWriter(await mkdtemp(join(directory, 'chrome-')), 1, 'browser', browser.stream);
  const identical = await chromeSave(browser);
  assert.equal(await digest(identical.file), await digest(original.file));
  await browser.step();
  const advanced = await chromeSave(browser);
  const restored = await openNativeWorld({ resume: advanced.file }, readWorld);
  t.after(() => restored.dispose());
  assert.equal(restored.tick, 12);
  const copy = await save(restored);
  assert.equal(await digest(copy.file), await digest(advanced.file));
  await restored.step();
  assert.equal(restored.tick, 13);
});

// Explicit high-memory opt-in. This exercise uses no organism world.
test('the largest field injects beyond 65,535 workgroups and a 128 MiB binding', {
  skip: !giant && 'Set BASIN_TEST_GIANT_FLOW=1 with hardware WebGPU and memory for a full 40× field.',
}, async t => {
  const { width, height, fieldSize: n } = dimensions(MAX_HEADLESS_SCALE);
  const f = await createFlow({
    ...config, FLUID_GRID_SIZE_CONTROL: n, FLUID_REFERENCE_SIZE: 96, WORLD_WIDTH: width, WORLD_HEIGHT: height,
  }, { gpu: await nativeFlowProvider() });
  t.after(() => f.dispose());
  const { device, inputs } = f.solver;
  assert.ok(device.limits.maxStorageBufferBindingSize >= n * n * 32);
  assert.ok(device.limits.maxBufferSize >= n * n * 32);
  const last = 65536 * 64;
  for (let k = 0; k <= last; k++) inputs.dye(k, 32, 90, 188, 0.25);
  inputs.dye(last, 255, 0, 0, 1);
  // Two adjacent input cells close to the far corner must remain distinct
  // even when the deposit buffer itself requires a two-dimensional dispatch.
  const far = n * (n - 3) + (n - 4);
  inputs.dye(far, 255, 0, 0, 1);
  inputs.dye(far + 1, 0, 255, 0, 1);
  assert.ok(inputs.count * 32 > 128 * 1024 ** 2);
  f.step(0);
  await f.settled();
  assert.equal(f.solver.published, 1);
  assert.ok(f.densityR[0] > 0);
  assert.ok(f.densityR[last] > 100);
  assert.ok(f.densityR[last] > f.densityR[last - 1]);
  assert.ok(f.densityR[far] > f.densityR[far + 1]);
  assert.ok(f.densityG[far] < f.densityG[far + 1]);
});

test('overlapping native worlds publish the same water and body state as their solo runs', {
  skip: !native && 'Set BASIN_TEST_NATIVE_GPU=1 with webgpu installed and hardware available.',
}, async t => {
  async function state(w) {
    const hash = createHash('sha256');
    for await (const block of checkpointFrames(w)) hash.update(block);
    return hash.digest('hex');
  }
  const options = [
    { scale: 2, seed: 7319, habitat: 'basin' },
    { scale: 1, seed: 1321, habitat: 'rapids' },
  ];
  const expected = [];
  for (const settings of options) {
    const w = await openNativeWorld(settings);
    try {
      for (let i = 0; i < 12; i++) await w.step();
      expected.push(await state(w));
    } finally {
      w.dispose();
    }
  }
  const worlds = await Promise.all(options.map(async settings => {
    const w = await openNativeWorld(settings);
    t.after(() => w.dispose());
    return w;
  }));
  for (let i = 0; i < 12; i++) await Promise.all(worlds.map(w => w.step()));
  assert.deepEqual(await Promise.all(worlds.map(state)), expected);
});
