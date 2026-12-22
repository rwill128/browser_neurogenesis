import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { gzipSync, gunzipSync } from 'node:zlib';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { dimensions } from '../../sim-server/public/observatory/dimensions.mjs';
import { EPOCH_RULES } from '../../sim-server/public/observatory/epochs.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openRecordings, openReview, reviewMagic } from '../../sim-server/public/observatory/reviewFile.mjs';
import { expand } from '../../sim-server/public/observatory/reviewInflate.mjs';
import { filterMaps, mapDecoder, mapTag } from '../../sim-server/public/observatory/reviewMaps.mjs';

function pattern(n) {
  const bytes = new Uint8Array(n * 10);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 97 + (i >> 3) * 67) % 256;
  return bytes;
}

test('recordings preserve the epoch start of an upgraded world and reject a change of clock', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-map-epoch-'));
  const old = await createBasin({ seed: 1321, gpu: false, rules: EPOCH_RULES - 1 });
  t.after(() => old.dispose());
  const w = await loadFrames(checkpointFrames(old), undefined, { gpu: false, startEpochs: true });
  const path = join(dir, 'sun.ngv');
  const writer = await openReviewWriter(path), mixed = await openReviewWriter(join(dir, 'mixed.ngv'));
  t.after(async () => {
    w.dispose();
    await writer.abort();
    await mixed.abort();
    await rm(dir, { recursive: true, force: true });
  });
  await mixed.capture(w);
  await writer.capture(w);
  await writer.finish();
  const recording = await openReview(new Blob([await readFile(path)]));
  assert.equal((await recording.frame(0)).view.epochOrigin, 0);
  const fresh = await createBasin({ seed: 1321, gpu: false, rules: EPOCH_RULES });
  t.after(() => fresh.dispose());
  fresh.step();
  await assert.rejects(mixed.capture(fresh), /incompatible world settings/);
});

test('UP10 preserves both RGBA planes and both label bytes across arbitrary stream splits', () => {
  const cells = 7 * 7, pixels = pattern(cells), encoded = filterMaps(pixels, cells);
  assert.equal(Buffer.from(encoded.subarray(0, 4)).toString(), 'UP10');
  // Known channel starts, wraparound and no dependency on a previous channel.
  for (const [channel, start, step] of [[0,0,4], [6,4*cells+2,4], [9,8*cells+1,2]]) {
    const k = mapTag.length + cells * channel;
    assert.equal(encoded[k], pixels[start]);
    assert.equal(encoded[k+7], (pixels[start+7*step] - pixels[start]) & 255);
  }
  for (const n of [1, 3, 19, cells, encoded.length]) {
    const decoder = mapDecoder(encoded.length, mapTag);
    for (let i = 0; i < encoded.length; i += n) decoder.write(encoded.subarray(i, i+n), i);
    assert.deepEqual(decoder.out, pixels);
  }
  assert.throws(() => filterMaps(pixels, cells - 1));
  assert.throws(() => filterMaps(pixels.subarray(1), cells));
  assert.throws(() => mapDecoder(encoded.length + 10, mapTag));
  assert.throws(() => mapDecoder(encoded.length, mapTag).write(encoded, 1));
});

function sample(tick) {
  const { scale, area, width, height, fieldSize, founders } = dimensions(1, 23);
  const cells = fieldSize ** 2;
  return {
    meta: { tick, scale, area, width, height, fieldSize, founders, seed: 42, habitat: 'basin',
      rules: 23, events: [], history: [], ripples: [] },
    fluid: { size: fieldSize, scaleX: width / fieldSize, scaleY: height / fieldSize, backend: 'CPU' },
    counts: { cells, bodies: 0, points: 0, springs: 0, rocks: 0, motes: 0, particles: 0, activities: 0 },
    areas: [{ id: 0, name: 'Test' }], mixes: [], deaths: [],
  };
}

function segment(tick, data, declared = data.length) {
  const raw = Buffer.from(JSON.stringify(sample(tick)));
  const meta = gzipSync(raw), maps = gzipSync(data), geom = gzipSync(Buffer.alloc(0));
  const directory = Buffer.from(JSON.stringify([[tick, meta.length, raw.length, maps.length, declared, geom.length, 0]]));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(directory.length);
  return new Blob([meta, maps, geom, directory, size, reviewMagic]);
}

test('a new map and a legacy map that starts with UP10 seek both ways without changing the packet', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-map-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'test.ngv'), packet = sample(99);
  const bytes = pattern(packet.counts.cells);
  bytes.fill(0, 8 * packet.counts.cells);
  const legacy = bytes.slice();
  legacy.set(Buffer.from(mapTag));
  const writer = await openReviewWriter(path);
  try {
    await writer.capture({tick: 99, snapshot: async () => ({ ...packet, buffers: [bytes.buffer, new ArrayBuffer(0)] })});
    await writer.finish();
  } finally {
    await writer.abort();
  }
  const file = await readFile(path);
  const end = file.length - 4 - reviewMagic.length;
  const [row] = JSON.parse(file.subarray(end - file.readUInt32LE(end), end));
  assert.equal(row[4], bytes.length + mapTag.length);
  assert.ok(gunzipSync(file.subarray(row[1], row[1] + row[3])).equals(filterMaps(bytes, packet.counts.cells)));
  const review = await openRecordings([new Blob([file]), segment(30, legacy)]);
  assert.deepEqual(review.ticks, [30, 99]);
  for (const frame of [1,0,1]) {
    const { view } = await review.frame(frame);
    assert.deepEqual(new Uint8Array(view.buffers[0]), frame ? bytes : legacy);
    assert.equal(view.regions.labels.length, packet.counts.cells);
  }
});

test('map tag, exact output limit and labels are checked on read without touching geometry-only scans', async () => {
  const { cells } = sample(33).counts;
  const bytes = new Uint8Array(10 * cells), good = filterMaps(bytes, cells);
  const bad = good.slice();
  bad[1]++;
  bytes[8*cells] = 1;
  for (const [input, declared] of [
    [bad, good.length], [good.subarray(0, -1), good.length], [good, bytes.length],
    [Buffer.concat([good, Buffer.of(0)]), good.length], [filterMaps(bytes, cells), good.length],
  ]) {
    const review = await openReview(segment(33, input, declared));
    assert.deepEqual(await review.parents(0), []);
    await assert.rejects(review.frame(0));
  }
  const over = await openReview(segment(33, good, good.length + 10));
  await assert.rejects(over.parents(0));
});

test('the generated worker and blocked-worker fallback restore identical map bytes', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'Worker', old);
    else delete globalThis.Worker;
  });
  const bytes = pattern(512 ** 2), raw = filterMaps(bytes, 512 ** 2);
  const file = new Blob([gzipSync(raw)]);
  const block = {offset: 0, length: file.size, raw: raw.length, filtered: true};
  let decoded = 0, terminated = 0;
  globalThis.Worker = class {
    constructor(url) { this.script = resolveObjectURL(url).text(); }
    postMessage(data) {
      this.script.then(source => {
        const run = runInNewContext(source, { Uint8Array, DecompressionStream,
          postMessage: output => { decoded++; this.onmessage({data: output}); } });
        return run({data});
      }).catch(error => this.onerror(error));
    }
    terminate() { terminated++; }
  };
  assert.deepEqual(new Uint8Array(await expand(file, block)), bytes);
  assert.equal(decoded, 1);
  assert.equal(terminated, 1);
  globalThis.Worker = class { constructor() { throw Error('Worker blocked'); } };
  assert.deepEqual(new Uint8Array(await expand(file, block)), bytes);
});
