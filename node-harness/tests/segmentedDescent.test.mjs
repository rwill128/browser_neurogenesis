import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { createDescent, descentFrameCount } from '../../sim-server/public/observatory/descent.mjs';
import { checkpointFrames, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { censusStream } from '../ecosystemCensus.mjs';

test('pedigree batches retain insertion order, extinct forms and mixed parentage across boundaries', async () => {
  const d = createDescent(), living = new Set();
  for (let id = 0; id < 2050; id++) {
    d.birth({ id }, 0);
    living.add(id);
  }
  d.death(2049);
  living.delete(2049);
  d.birth({ id: 2050, parentBodyId: 0, pollenParentId: 1 }, 1);
  living.add(2050);
  const { meta, batches } = d.archive();
  const records = [...batches()].map(entries => JSON.parse(JSON.stringify(entries)));
  assert.deepEqual(records.map(r => r.length), [2048, 2, 2048, 1, 1]);
  assert.equal(descentFrameCount(meta, living.size), records.length);
  assert.equal(meta.hybridBirths, 1);
  let cursor = 0;
  const restored = createDescent();
  await restored.restoreArchive(meta, () => records[cursor++], living);
  assert.equal(cursor, records.length);
  assert.deepEqual(restored.snapshot(), d.snapshot());
  assert.throws(() => descentFrameCount({ ...meta, frames: meta.frames + 1 }, living.size));
  assert.throws(() => descentFrameCount({ ...meta, recent: 513 }, living.size));
  cursor = 0;
  records[1][0] = records[0][0];
  await assert.rejects(restored.restoreArchive(meta, () => records[cursor++], living), /Invalid descent/);
  assert.deepEqual(restored.snapshot(), d.snapshot());
});

const encode = async w => Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
const digest = data => createHash('sha256').update(data).digest('hex');
const header = raw => JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE()));
const stream = data => new Blob([gzipSync(data)]).stream();

test('legacy large save path supports an offline census, exact continuation and a preallocation scale guard', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 25 });
  t.after(() => w.dispose());
  for (let i = 0; i < 16; i++) w.step();
  const legacy = await encode(w);
  assert.equal(Object.hasOwn(header(legacy), 'descent'), false);
  // Exercise the actual large-world writer on a small fixture. Reframe only
  // the scale for loading, leaving real bodies and all pedigree bytes intact.
  const large = await encode({ ...w, scale: 24 });
  const h = header(large);
  assert.ok(h.descent.frames >= 2);
  await assert.rejects(loadStream(stream(large), undefined, { maxScale: 16 }), /attach the viewer/);
  const smallHeader = Buffer.from(JSON.stringify({ ...h, scale: w.scale }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(smallHeader.length);
  const segmented = Buffer.concat([length, smallHeader, large.subarray(4 + large.readUInt32LE())]);
  const census = raw => censusStream(Readable.from([gzipSync(raw)]));
  assert.deepEqual(await census(segmented), await census(legacy));
  for (let i = 0; i < 15; i++) w.step();
  const expected = digest(await encode(w));
  const restored = await loadStream(stream(segmented));
  t.after(() => restored.dispose());
  assert.equal(digest(await encode(restored)), digest(legacy));
  for (let i = 0; i < 15; i++) restored.step();
  assert.equal(digest(await encode(restored)), expected);
});

test('new worlds always stream the ancestry tables and reject inconsistent totals before loading', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 26 });
  t.after(() => w.dispose());
  const data = await encode(w);
  const h = header(data);
  assert.equal(h.descent.live, w.population.length);
  assert.equal(h.descent.frames, 2);
  assert.equal(h.world.admissions, undefined);
  const census = await censusStream(Readable.from([gzipSync(data)]));
  assert.equal(census.living, w.population.length);
  for (const edit of [
    x => delete x.descent,
    x => x.descent.live++,
    x => x.descent.frames++,
    x => x.state.nextSoftBodyId = x.bodies - 1,
    x => x.world.admissions = { limit: 180 },
    x => { x.world.births = x.world.deaths = -1; },
  ]) {
    const bad = structuredClone(h);
    edit(bad);
    const bytes = Buffer.from(JSON.stringify(bad));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(bytes.length);
    await assert.rejects(loadStream(stream(Buffer.concat([length, bytes, data.subarray(4 + data.readUInt32LE())]))));
  }
});
