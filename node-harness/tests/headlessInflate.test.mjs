import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { readWorld } from '../../scripts/run-world.mjs';
import { runtimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';
import { checkpointBlocks } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function bytes(world) {
  const parts = [];
  for await (const block of checkpointBlocks(world)) parts.push(block);
  return Buffer.concat(parts);
}
const hash = (data) => createHash('sha256').update(data).digest('hex');

// Valid JSON whitespace and uncompressed DEFLATE exercise the large-file
// reader and many credit windows with a small, real simulated world.
function largeSave(raw) {
  const pad = Buffer.alloc(16 * 1024 ** 2, 32);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(raw.readUInt32LE(0) + pad.length);
  return gzipSync(Buffer.concat([length, pad, raw.subarray(4)]), { level: 0 });
}

test('large restores preserve the complete checkpoint, progress and subsequent trajectory', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'inflate-world-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'large.ngz');
  const w = await createBasin({ seed: 1321, gpu: false });
  t.after(() => w.dispose());
  w.step();
  const original = await bytes(w);
  const data = largeSave(original);
  await writeFile(file, data);
  w.step();
  const next = hash(await bytes(w));
  let progress;
  const restored = await readWorld(file, undefined, undefined, (p) => { progress = p; });
  t.after(() => restored.dispose());
  assert.equal(progress.bytesRead, data.length);
  assert.equal(hash(await bytes(restored)), hash(original));
  restored.step();
  assert.equal(hash(await bytes(restored)), next);
});

test('large restores reject corrupt and trailing input, cancel early, and leave a live world intact', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'inflate-world-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'large.ngz');
  const w = await createBasin({ seed: 413, gpu: false });
  t.after(() => w.dispose());
  const data = largeSave(await bytes(w));
  const reject = async (bad) => {
    await writeFile(file, bad);
    await assert.rejects(readWorld(file), (error) => Boolean(error.message?.trim()));
    assert.equal(runtimeState.softBodyPopulation, w.population);
    assert.equal(runtimeState.fluidField, w.fluid);
  };
  await reject(data.subarray(0, -6));
  data[data.length - 8] ^= 1;
  await reject(data);
  data[data.length - 8] ^= 1;
  await reject(Buffer.concat([data, gzipSync('')]));
  await reject(Buffer.concat([data, Buffer.alloc(1)]));
  // Reject the first frame before the worker can deliver the remaining blocks.
  const raw = Buffer.alloc(17 * 1024 ** 2);
  raw.writeUInt32LE(0xffffffff, 0);
  await reject(gzipSync(raw, { level: 0 }));
  w.step();
  assert.equal(w.tick, 1);
});
