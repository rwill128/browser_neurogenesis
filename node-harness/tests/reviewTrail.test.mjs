import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { extractTissue } from '../../sim-server/public/observatory/recordedTissue.mjs';
import { groupSize, openReview, reviewMagic } from '../../sim-server/public/observatory/reviewFile.mjs';
import { recordingGroup, recordingJSON, inspectorAt } from '../../sim-server/public/observatory/reviewTrail.mjs';
import { inspectView, packView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const item = (id, energy) => ({ id, development: { path: { energy } } });
const round = value => JSON.parse(JSON.stringify(value));

function variedGroup() {
  return Array.from({ length: 64 }, (_, i) => ({
    id: 99 - i,
    observation: { parent: i || null },
    anchors: i % 3 ? [i] : null,
    development: {
      path: { length: i / 3, energy: [i, -0, Math.PI, 0, 0, 0, 0, 0, 0, 0] },
      ...(i % 2 ? { joints: null } : {}),
      motion: i === 3 ? undefined : i,
      diet: i % 2 ? ['grain', i] : null,
      trialOptions: '肉食 🦐',
    },
  }));
}

test('field tables retain row order, unknown keys, missing properties, actual nulls and exact histories', () => {
  const original = variedGroup(), copy = structuredClone(original);
  const text = recordingJSON(original, 16 * 1024 ** 2);
  assert.deepEqual(original, copy);
  const packed = JSON.parse(text);
  assert.equal(packed.fieldsV1[1].diet[0], null);
  assert.equal(packed.fieldsV1[1].joints, undefined);
  assert.equal(packed.fieldsV1[1].motion, undefined);
  const prior = recordingGroup(original, false);
  for (const group of [packed, round(prior)]) {
    for (let i = 63; i >= 0; i--) {
      const detail = inspectorAt(group, i, 64, 168);
      assert.equal(JSON.stringify(detail), JSON.stringify(original[i]));
      assert.ok(Object.is(detail.development.path.energy[1], -0));
    }
  }
  assert.equal(JSON.stringify(packed), text);
  const limit = Buffer.byteLength(JSON.stringify(prior));
  assert.ok(Buffer.byteLength(text) > limit);
  assert.equal(recordingJSON(original, limit), JSON.stringify(prior));
  assert.equal(recordingGroup(original.slice(0, 7)).fieldsV1, undefined);
});

test('recorded fields can only fill their own empty slots in the selected group', () => {
  const text = recordingJSON(variedGroup(), 16 * 1024 ** 2);
  const read = fn => {
    const group = JSON.parse(text);
    fn(group);
    return inspectorAt(group, 6, 64, 168);
  };
  assert.throws(() => read(p => { delete p.fieldsV1; }));
  assert.throws(() => read(p => { p.fieldsV1 = null; }));
  assert.throws(() => read(p => { p.fieldsV1.push({}); }));
  assert.throws(() => read(p => { p.fieldsV1[0].id = Array(64).fill(42); }));
  assert.throws(() => read(p => { p.fieldsV1[1].path.pop(); }));
  assert.throws(() => read(p => { p.fieldsV1[0].anchors = 'x'.repeat(64); }));
  assert.throws(() => read(p => { p.details[6].observation = {}; }));
  assert.throws(() => read(p => { delete p.details[6].development.diet; }));
  assert.throws(() => read(p => { p.fieldsV1[1].path[6].energy = []; }));
  assert.throws(() => read(p => { p.trailsV1.reverse(); }));
  assert.throws(() => read(p => {
    Object.defineProperty(p.fieldsV1[0], '__proto__', { enumerable: true, value: Array(64).fill(null) });
  }));
});

test('mixed inspector groups keep all double bits and decode only the requested body', () => {
  const a = Array.from({ length: 650 }, (_, i) => i % 17 ? i / 13 : -0);
  a.splice(0, 5, Number.MIN_VALUE, Number.MAX_VALUE, 0, -0, Math.PI);
  const original = [item(3, a), item(8, Array(10).fill(0))];
  const copy = structuredClone(original);
  const packed = round(recordingGroup(original));
  assert.deepEqual(original, copy);
  assert.deepEqual(inspectorAt(packed, 1, 2, 130), original[1]);
  assert.equal(packed.details[0].development.path.energy, null);
  assert.deepEqual(inspectorAt(packed, 0, 2, 130), original[0]);
  const legacy = [item(3, undefined)], short = [item(4, Array(20).fill(1))];
  assert.equal(recordingGroup(legacy), legacy);
  assert.equal(inspectorAt(legacy, 0, 64, 129), legacy[0]);
  assert.equal(inspectorAt(short, 0, 64, 130), short[0]);
  short[0].development.path.energy[0] = -0;
  assert.deepEqual(inspectorAt(round(recordingGroup(short)), 0, 1, 130), short[0]);
});

test('compact trails reject a mismatched owner, old rules, malformed masks and ambiguous encodings', () => {
  const original = [item(3, Array(30).fill(0))];
  const read = (fn, rules = 130) => {
    const packed = recordingGroup(original);
    fn(packed);
    return inspectorAt(packed, 0, 1, rules);
  };
  assert.throws(() => read(() => {}, 129));
  assert.throws(() => read(p => { p.trailsV1[0][0]++; }));
  assert.throws(() => read(p => p.trailsV1.pop()));
  assert.throws(() => read(p => { p.trailsV2 = p.trailsV1; }));
  assert.throws(() => read(p => { p.details[0].development.path.energy = []; }));
  assert.throws(() => read(p => { p.trailsV1[0][1] += ' '; }));
  assert.throws(() => read(p => { p.trailsV1[0][1] = 'A'.repeat(7048); }));
  assert.throws(() => recordingGroup([item(1, Array(660).fill(0))]));
  assert.throws(() => recordingGroup([item(1, Array(10).fill(NaN))]));
  const bad = [
    [0], [66], [1, 1, 0], [1, 0, 128], [1, 0, 0, ...Array(8).fill(0)],
    [1, 1, 0, ...Array(8).fill(0)], [1, 1, 0, 0, 0, 0, 0, 0, 0, 248, 127],
  ];
  for (const a of bad)
    assert.throws(() => read(p => { p.trailsV1[0][1] = Buffer.from(a).toString('base64'); }));
});

async function capture(file, world) {
  const writer = await openReviewWriter(file);
  try {
    await writer.capture(world);
    await writer.finish();
    return await readFile(file);
  } finally {
    await writer.abort();
  }
}

// Replace only the first inspector group of a one-frame recording, keeping
// the real map, description and all unrelated groups byte-for-byte intact.
function replaceGroup(bytes, change) {
  const end = bytes.length - 4 - reviewMagic.length;
  const index = end - bytes.readUInt32LE(end);
  const [row] = JSON.parse(bytes.subarray(index, end));
  const start = row[1] + row[3] + row[5], next = start + row[7];
  const raw = Buffer.from(JSON.stringify(change(JSON.parse(gunzipSync(bytes.subarray(start, next))))));
  const zip = gzipSync(raw, { level: 1 });
  row[7] = zip.length;
  row[8] = raw.length;
  const directory = Buffer.from(JSON.stringify([row])), size = Buffer.alloc(4);
  size.writeUInt32LE(directory.length);
  return new Blob([bytes.subarray(0, start), zip, bytes.subarray(next, index), directory, size, reviewMagic]);
}

test('local and remote writers agree, plain R130 still reads, failed and unsupported seeks stay local', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-trail-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const w = await createBasin({ rules: 130, seed: 1321, scale: 2, gpu: false });
  t.after(() => w.dispose());
  w.step();
  const { packet } = packView(w, null, undefined, { exactGeometry: true });
  const expected = w.population.map(b => round(inspectView(w, b.id)));
  assert.ok(expected.length > groupSize);
  const native = await capture(join(dir, 'direct.ngv'), w);
  const remote = await capture(join(dir, 'remote.ngv'), {
    tick: w.tick,
    snapshot: async () => packet,
    recordedTissue: async () => Buffer.from(extractTissue(w.population, w.rules)).toString('base64'),
    inspectGroup: async (start, end) => expected.slice(start, end),
  });
  assert.ok(native.equals(remote));
  const frame = async file => (await openReview(file)).frame(0);
  const plain = replaceGroup(native, group => {
    assert.equal(group.trailsV1.length, groupSize);
    return expected.slice(0, groupSize);
  });
  for (const file of [plain, new Blob([native])]) {
    const f = await frame(file);
    for (const i of [groupSize, 0, expected.length - 1, 0]) {
      const data = await f.detail(expected[i].id);
      assert.deepEqual(data, expected[i]);
      data.development.path.energy[0] = -1;
    }
  }
  const invalid = replaceGroup(native, group => {
    group.fieldsV1[1].path[0].length += 1;
    return group;
  });
  const future = replaceGroup(native, ({ details, trailsV1 }) => ({ details, trailsV2: trailsV1 }));
  for (const [file, message] of [[invalid, /Invalid/], [future, /newer viewer/]]) {
    const f = await frame(file);
    await assert.rejects(f.detail(expected[0].id), message);
    assert.deepEqual(await f.detail(expected[groupSize].id), expected[groupSize]);
  }
});
