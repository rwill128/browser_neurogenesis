import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { dimensions, MAX_HEADLESS_SCALE, worldScales } from '../../sim-server/public/observatory/dimensions.mjs';
import { FlowInputs } from '../../sim-server/public/observatory/flow.mjs';
import { openReview, reviewLimits, reviewMagic } from '../../sim-server/public/observatory/reviewFile.mjs';

test('far-edge WebGPU deposits survive sparse reset at the headless upper bound', () => {
  const { fieldSize, width, height } = dimensions(MAX_HEADLESS_SCALE);
  assert.deepEqual([width, height, fieldSize], [24000, 17600, 3840]);
  assert.ok(!worldScales.includes(MAX_HEADLESS_SCALE));
  const cells = fieldSize ** 2;
  // Allocate only the ordinary input index, never a world or a GPU device.
  const q = new FlowInputs(cells);
  for (const id of [cells - 1, cells - 2, 0]) q.push(id, 1, 2);
  assert.deepEqual([q.data[0], q.data[8], q.data[16]], [cells - 1, cells - 2, 0]);
  q.reset();
  for (const id of [0, cells - 1, cells - 2]) q.push(id, 3, 4);
  assert.deepEqual([q.data[0], q.data[8], q.data[16]], [0, cells - 1, cells - 2]);
  assert.throws(() => new FlowInputs(2 ** 24 + 2), /precision/);
});

// This is a directory and pedigree-only read. The water is never requested.
// A tiny placeholder stands in for those 140.625 MiB of uncompressed maps.
function recording(mapSize) {
  const { scale, area, width, height, fieldSize, founders } = dimensions(MAX_HEADLESS_SCALE, 77, 'archipelago');
  const packet = {
    meta: {
      scale, area, width, height, fieldSize, founders, seed: 1, rules: 77, habitat: 'archipelago',
      tick: 30, history: [], events: [], ripples: [],
    },
    fluid: { size: fieldSize, scaleX: width / fieldSize, scaleY: height / fieldSize, backend: 'WebGPU' },
    counts: { cells: fieldSize ** 2, bodies: 0, points: 0, springs: 0, rocks: 0, motes: 0, particles: 0, activities: 0 },
    areas: [{ id: 0, name: 'Test' }], mixes: [], deaths: [],
  };
  const raw = Buffer.from(JSON.stringify(packet)), meta = gzipSync(raw), empty = gzipSync(Buffer.alloc(0));
  const directory = Buffer.from(JSON.stringify([[30, meta.length, raw.length, 1, mapSize, empty.length, 0]]));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(directory.length);
  return openReview(new Blob([meta, Buffer.of(0), empty, directory, size, reviewMagic]));
}

test('the recording directory permits full 40× maps and still enforces exact scale and size', async () => {
  const bytes = 3840 ** 2 * 10;
  assert.equal(reviewLimits.maps, bytes);
  assert.deepEqual(await (await recording(bytes)).parents(0), []);
  await assert.rejects(recording(bytes + 1));
  await assert.rejects((await recording(bytes - 1)).parents(0));
});
