import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromeGroupEncoder } from '../../scripts/inspection-groups.mjs';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openWebGPUWorld, checkpointWriter } from '../../scripts/run-world.mjs';
import { geometryBytes, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { buildReview } from '../../scripts/build-review.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { regionalForms } from '../../sim-server/public/observatory/regionalForms.mjs';

const chrome = {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

test('recording conversion selects just one WebGPU backend before opening output', async () => {
  await assert.rejects(buildReview(['--webgpu', '--native-gpu', '--out', 'both.ngv', 'world.ngz']), /Usage/);
});

test('Chrome turns two checkpoints into exact, seekable regional samples without advancing them', chrome, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-browser-review-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const w = await openWebGPUWorld({ seed: 1337, habitat: 'archipelago', scale: 1, rules: 162 });
  const inputs = [], expected = [];
  try {
    const save = checkpointWriter(dir, 2, 6, w.stream);
    for (let i = 0; i < 2; i++) {
      await w.step();
      inputs.push((await save(w)).file);
      const packet = await w.snapshot(null, true);
      const view = unpackView(packet);
      const id = view.population[0].id;
      expected.push({ buffers: packet.buffers, gallery: regionalForms(view), id, detail: await w.inspectView(id) });
    }
  } finally {
    await w.dispose();
  }
  const path = join(dir, 'film.ngv');
  await buildReview(['--webgpu', '--out', path, ...inputs], () => {});
  const movie = await openReview(new Blob([await readFile(path)]));
  assert.deepEqual(movie.ticks, [1, 2]);
  for (const index of [1, 0]) {
    const { view, detail } = await movie.frame(index);
    const row = expected[index];
    for (const [i, bytes] of view.buffers.entries())
      assert.equal(Buffer.compare(Buffer.from(bytes), Buffer.from(row.buffers[i])), 0);
    assert.deepEqual(regionalForms(view), row.gallery);
    assert.deepEqual((await detail(row.id)).development.claspSites, row.detail.development.claspSites);
  }
});

test('a headless view transports both buffers and selected details independently of the next tick', chrome, async t => {
  // The map alone crosses the 2 MiB transport boundary at this fixture size.
  const w = await openWebGPUWorld({ seed: 1321, habitat: 'basin', scale: 5 });
  t.after(() => w.dispose());
  assert.equal(w.bodyCount, (await w.census()).bodies);
  await w.step();
  const before = await w.census();
  assert.equal(w.bodyCount, before.bodies);
  const [a, b] = await Promise.all([w.snapshot(0), w.snapshot(1)]);
  assert.equal(a.buffers.length, 2);
  assert.ok(a.buffers.every(buffer => buffer instanceof ArrayBuffer));
  assert.ok(a.buffers[0].byteLength > 2 * 1024 * 1024);
  assert.equal(a.buffers[0].byteLength, 10 * before.fieldCells);
  assert.equal(a.buffers[1].byteLength, geometryBytes(a.counts));
  assert.deepEqual(a.buffers, b.buffers);
  assert.equal(a.detail.id, 0);
  assert.equal(b.detail.id, 1);
  assert.deepEqual(await w.inspectView(1), b.detail);
  assert.equal(await w.inspectView(Number.MAX_SAFE_INTEGER), null);
  assert.equal(a.meta.tick, w.tick);
  assert.equal(a.fluid.backend, 'WebGPU');
  assert.equal(a.counts.points, before.points);
  assert.equal(a.counts.springs, before.springs);
  const first = unpackView(a);
  assert.equal(first.population.length, before.bodies);
  assert.equal(first.regions.areas.length, before.regions.length);
  assert.equal(first.living.get(0).brain.brainNode.neuronData.hiddenLayerSize, a.detail.neural.hiddenLayerSize);
  assert.deepEqual(first.descent.inspect(0), a.detail.ancestry);

  const oldByte = first.textures.field[0];
  first.textures.field[0] ^= 255;
  assert.equal(new Uint8Array(b.buffers[0])[0], oldByte);
  const c = await w.snapshot(null);
  assert.equal(c.detail, null);
  assert.deepEqual(c.buffers, b.buffers);
  await w.step();
  const next = unpackView(await w.snapshot(0));
  assert.equal(first.tick, 1);
  assert.equal(next.tick, 2);
  assert.equal(next.population.length, w.bodyCount);
  assert.equal(first.living.get(0).absoluteAgeTicks + 1, next.living.get(0).absoluteAgeTicks);
});

test('a simultaneous WebGPU save and inspection stay separate and resume with identical geometry', chrome, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'neurogenesis-view-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const w = await openWebGPUWorld({ seed: 1321, habitat: 'basin', scale: 1 });
  t.after(() => w.dispose());
  for (let i = 0; i < 5; i++) await w.step();
  const save = checkpointWriter(directory, 1, 6, w.stream);
  const [{ file }, frame] = await Promise.all([save(w), w.snapshot(0)]);
  const restored = await openWebGPUWorld({ resume: file });
  t.after(() => restored.dispose());
  const copy = await restored.snapshot(0);
  assert.deepEqual(copy.buffers, frame.buffers);
  assert.deepEqual(copy.counts, frame.counts);
  assert.deepEqual(copy.detail, frame.detail);
  assert.deepEqual(copy.meta, frame.meta);
  assert.deepEqual(copy.areas, frame.areas);
});

test('Chrome recording preserves every inspector byte and rejects short or missing groups', chrome, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-chrome-inspectors-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const w = await startChrome({ seed: 1321, habitat: 'basin', scale: 1 }, {
    intervene: (world, drop) => {
      const body = world.population[0];
      if (drop) world.living.delete(body.id);
      else body.observation.change = 'π · 🐚 \n\t\u2028 \ud800';
    },
  });
  t.after(() => w.dispose());
  await w.step();
  await w.intervene(false);
  const packet = await w.snapshot(null);
  async function capture(name, runner) {
    const path = join(dir, name + '.ngv');
    const writer = await openReviewWriter(path);
    try {
      await writer.capture(runner);
      await writer.finish();
      return await readFile(path);
    } finally {
      await writer.abort();
    }
  }
  const encoded = { ...w, snapshot: async () => packet };
  const array = { ...encoded, inspectGroup: (i, j) => w.inspectGroup(i, j) };
  assert.ok(chromeGroupEncoder(encoded.inspectGroup));
  assert.equal(chromeGroupEncoder(array.inspectGroup), undefined);
  assert.deepEqual(await capture('encoded', encoded), await capture('array', array));
  const short = { ...packet, counts: { ...packet.counts, bodies: packet.counts.bodies + 1 } };
  await assert.rejects(capture('short', { ...w, snapshot: async () => short }), /Missing organism/);
  await w.intervene(true);
  assert.deepEqual(await w.inspectGroup(0, 1), [null]);
  await assert.rejects(capture('missing', encoded), /Missing organism/);
  await assert.rejects(capture('missing-array', array), /Missing organism/);
  assert.deepEqual((await readdir(dir)).sort(), ['array.ngv', 'encoded.ngv']);
});
