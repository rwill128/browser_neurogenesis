import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  checkpointFrames,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import {
  BASELINE,
  LOCAL,
  PRIMARY,
  INCOMPLETE,
} from '../../sim-server/public/observatory/ancestralRegions.mjs';
import { censusStream } from '../ecosystemCensus.mjs';
import { branchEvidence } from '../branchEvidence.mjs';

const encode = async (w, progress) =>
  Buffer.from(await new Response(checkpointFrames(w, progress)).arrayBuffer());
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const header = (bytes) => JSON.parse(bytes.subarray(4, 4 + bytes.readUInt32LE()));
const load = (raw) => loadStream(new Blob([gzipSync(raw, { level: 1 })]).stream());
function advance(w, tick) {
  while (w.tick < tick) w.step();
}

test('an actual posthumous cross retains both paths through save, restore and germination', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 27, gpu: false });
  t.after(() => w.dispose());
  advance(w, 120);
  const start = await encode(w);
  assert.equal(w.ancestralRegions, undefined);
  assert.ok(!Object.hasOwn(header(start), 'ancestralRegions'));
  assert.equal(w.pinAncestry(), 120);
  assert.ok(w.population.every((b) => w.ancestralRegions.status(b) === BASELINE));

  // Fixed historical fixture. Donor 0 dies at 536, leaving both pollen and
  // a viable seed from parents [17, 0]. The seed germinates on the next tick.
  advance(w, 536);
  assert.ok(!w.living.has(0));
  assert.ok(w.dispersal.motes.some((m) => m.kind === 'pollen' && m.donor.record.id === 0));
  assert.ok(
    w.dispersal.motes.some(
      (m) => m.kind === 'seed' && m.embryo.parentBodyId === 17 && m.embryo.pollenParentId === 0 && m.landed,
    ),
  );
  const pinned = await encode(w);
  assert.equal(header(pinned).ancestralRegions.tick, 120);
  const blocks = createHash('sha256');
  for await (const block of checkpointBlocks(w)) blocks.update(block);
  assert.equal(blocks.digest('hex'), digest(pinned));
  const child = (world) => world.population.find((b) => b.parentBodyId === 17 && b.pollenParentId === 0);
  w.step();
  assert.equal(w.ancestralRegions.status(child(w)), LOCAL | PRIMARY);
  const expected = digest(await encode(w));
  w.clearAncestry();
  const unpinned = digest(await encode(w));

  const resumed = await load(pinned);
  t.after(() => resumed.dispose());
  assert.equal(digest(await encode(resumed)), digest(pinned));
  assert.deepEqual(resumed.ancestralRegions.detail(0).sources, [0]);
  resumed.step();
  assert.equal(resumed.ancestralRegions.status(child(resumed)), LOCAL | PRIMARY);
  assert.equal(digest(await encode(resumed)), expected);
  resumed.clearAncestry();
  assert.equal(digest(await encode(resumed)), unpinned);

  // The very same cross is unresolved if the census starts after death.
  const later = await load(pinned);
  t.after(() => later.dispose());
  assert.equal(later.pinAncestry(), 536);
  const repinned = await load(await encode(later));
  t.after(() => repinned.dispose());
  repinned.step();
  assert.equal(repinned.ancestralRegions.status(child(repinned)), LOCAL | PRIMARY | INCOMPLETE);
  repinned.clearAncestry();
  assert.equal(digest(await encode(repinned)), unpinned);

  // No pin at any time. Compare every byte, including RNG, controllers,
  // water, pending motes and both archived descent tables.
  const control = await load(start);
  t.after(() => control.dispose());
  assert.equal(control.ancestralRegions, undefined);
  advance(control, 537);
  assert.equal(digest(await encode(control)), unpinned);
});

async function audits(bytes) {
  const compressed = gzipSync(bytes, { level: 1 });
  const stream = () => Readable.from([compressed]);
  return [await censusStream(stream()), await branchEvidence([stream()])];
}

test('both offline audits accept an optional comparison after either pedigree layout', async (t) => {
  for (const rules of [14, 27]) {
    const w = await createBasin({ seed: 23, scale: 1, rules, gpu: false });
    t.after(() => w.dispose());
    const before = await encode(w);
    assert.equal(Object.hasOwn(header(before), 'descent'), rules === 27);
    w.pinAncestry();
    const pinned = await encode(w);
    assert.deepEqual(await audits(pinned), await audits(before));
    const restored = await load(pinned);
    t.after(() => restored.dispose());
    assert.equal(restored.ancestralRegions.tick, 0);
    restored.clearAncestry();
    assert.equal(digest(await encode(restored)), digest(before));
  }
});

test('invalid comparison totals and pin changes during a save fail without advancing the world', async (t) => {
  const w = await createBasin({ seed: 23, scale: 1, rules: 27, gpu: false });
  t.after(() => w.dispose());
  w.pinAncestry();
  const data = await encode(w),
    h = header(data);
  h.ancestralRegions.frames++;
  const json = Buffer.from(JSON.stringify(h)),
    size = Buffer.alloc(4);
  size.writeUInt32LE(json.length);
  const bad = Buffer.concat([size, json, data.subarray(data.readUInt32LE() + 4)]);
  const stream = () => Readable.from([gzipSync(bad, { level: 1 })]);
  await assert.rejects(load(bad), /ancestral region/);
  await assert.rejects(censusStream(stream()), /ancestral region/);
  await assert.rejects(branchEvidence([stream()]), /ancestral region/);
  await assert.rejects(
    encode(w, (progress) => {
      if (progress === 0.8) w.clearAncestry();
    }),
    /world changed/,
  );
  assert.equal(w.tick, 0);
  assert.equal(w.ancestralRegions, undefined);
});
