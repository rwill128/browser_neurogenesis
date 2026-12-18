import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { setImmediate } from 'node:timers/promises';
import { constants, crc32, deflateRawSync, gunzipSync } from 'node:zlib';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointBlocks, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { checkpointWriter, parallelGzip } from '../../scripts/run-world.mjs';

const blockSize = 1024 * 1024;

// Independent reference for the previous parallel gzip format. In particular,
// zlib can add an extra sync marker when a flush spans two 128 KiB chunks.
function originalGzip(raw, level) {
  const chunks = [Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255])];
  for (let i = 0; i < raw.length; i += blockSize)
    chunks.push(
      deflateRawSync(raw.subarray(i, i + blockSize), {
        level,
        chunkSize: 128 * 1024,
        finishFlush: constants.Z_SYNC_FLUSH,
      }),
    );
  const end = Buffer.from([3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  end.writeUInt32LE(crc32(raw), 2);
  end.writeUInt32LE(raw.length >>> 0, 6);
  return Buffer.concat([...chunks, end]);
}

async function fixture(t, scale = 1) {
  const directory = await mkdtemp(join(tmpdir(), 'basin-blocks-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const world = await createBasin({ seed: 1321, scale, gpu: false });
  t.after(() => world.dispose());
  return { world, directory };
}

test('retained frames and independent blocks agree even when a length prefix is split', async (t) => {
  const { world } = await fixture(t);
  const frames = [];
  for await (const bytes of checkpointFrames(world)) frames.push(bytes);
  const expected = Buffer.concat(frames);
  const blocks = [];
  const allocate = () => new Uint8Array(blocks.length ? 65537 : 2);
  for await (const block of checkpointBlocks(world, undefined, allocate)) blocks.push(block);
  assert.equal(new Set(blocks.map((b) => b.buffer)).size, blocks.length);
  assert.ok(Buffer.concat(blocks).equals(expected));
  assert.ok(Buffer.concat(frames).equals(expected));
  await assert.rejects(checkpointBlocks(world, undefined, () => new Uint8Array()).next(), /Invalid/);
});

test('simultaneous saves of a living world match the original gzip bytes and never overwrite one another', async (t) => {
  // The sparse starting population still needs to fill the compressor pool.
  const { world, directory } = await fixture(t, 2);
  for (let i = 0; i < 31; i++) world.step();
  const raw = await buffer(checkpointFrames(world));
  const other = await createBasin({ seed: 23, scale: 1, gpu: false });
  t.after(() => other.dispose());
  assert.notEqual(world.checkpoint.emissionDebt, other.checkpoint.emissionDebt);
  assert.ok(raw.length > 5 * blockSize, 'use enough blocks to recycle buffers');
  const save = checkpointWriter(directory, 0, 1);
  const otherRaw = await buffer(checkpointFrames(other));
  const [one, two] = await Promise.all([save(world), save(other)]);
  assert.notEqual(one.file, two.file);
  for (const [saved, baseline] of [
    [one, raw],
    [two, otherRaw],
  ]) {
    const bytes = await readFile(saved.file);
    assert.ok(bytes.equals(originalGzip(baseline, 1)));
    assert.ok(gunzipSync(bytes).equals(baseline));
  }
});

test('parallel gzip preserves old flush boundaries and releases oversized output buffers', async () => {
  const bytes = Buffer.alloc(2 * blockSize + 17);
  let seed = 42;
  for (let i = 0; i < blockSize; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  for (const level of [0, 1, 6, 9]) {
    for (const size of [131026, 131027, 131031, 131032, bytes.length]) {
      const raw = bytes.subarray(0, size);
      const compressed = await buffer(parallelGzip([raw], level));
      assert.ok(compressed.equals(originalGzip(raw, level)), `level ${level}, length ${size}`);
    }
  }
  const parts = [];
  for await (const chunk of parallelGzip([Buffer.alloc(blockSize)], 6)) parts.push(chunk);
  assert.ok(parts[1].buffer.byteLength <= Math.max(Buffer.poolSize, 2 * parts[1].length));
});

test('parallel gzip waits for the producer to close on early cancellation', async () => {
  let produced = 0, closed = 0;
  async function* source() {
    const chunk = Buffer.alloc(blockSize);
    try {
      while (produced < 32) {
        produced++;
        yield chunk;
      }
    } finally {
      await setImmediate(); // Cleanup can outlive the mapped stream.
      closed++;
    }
  }
  const headerOnly = parallelGzip(source(), 1);
  await headerOnly.next();
  await headerOnly.return();
  assert.equal(produced, 0);

  const gzip = parallelGzip(source(), 1);
  await gzip.next();
  await gzip.next();
  await gzip.return();
  assert.equal(closed, 1);
  assert.ok(produced < 32);
});

test('cancelling with an input read in flight waits for its asynchronous cleanup', async () => {
  const reading = Promise.withResolvers();
  const resume = Promise.withResolvers();
  let closed = false;
  async function* source() {
    try {
      yield Buffer.alloc(blockSize);
      reading.resolve();
      await resume.promise;
      yield Buffer.alloc(blockSize);
    } finally {
      await setImmediate();
      closed = true;
    }
  }
  const gzip = parallelGzip(source(), 1);
  await gzip.next();
  await gzip.next();
  await reading.promise;
  const stopped = gzip.return();
  resume.resolve();
  await stopped;
  assert.ok(closed);
});

test('cancel and failure stop producers, remove partial files, and leave the next save intact', async (t) => {
  const { world, directory } = await fixture(t);
  const progress = [];
  const iterator = checkpointBlocks(world, (x) => progress.push(x));
  assert.equal((await iterator.next()).done, false);
  await iterator.return();
  assert.ok(!progress.includes(1));

  const save = checkpointWriter(directory, 0, 1);
  await assert.rejects(
    save(world, (x) => {
      if (x >= 0.8) throw new Error('interrupted save');
    }),
    /interrupted save/,
  );
  assert.deepEqual(await readdir(directory), []);
  const result = await save(world);
  assert.ok((await readFile(result.file)).equals(originalGzip(await buffer(checkpointFrames(world)), 1)));
});
