import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { before } from 'node:test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { buildReview } from '../../scripts/build-review.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { checkpointWriter } from '../../scripts/run-world.mjs';
import { traceRecordedDescent } from '../../sim-server/public/observatory/recordedDescent.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { geometryBytes, inspectView, packView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { filterMaps } from '../../sim-server/public/observatory/reviewMaps.mjs';
import { groupSize, openReview, reviewLimits, reviewMagic } from '../../sim-server/public/observatory/reviewFile.mjs';

const jsonCopy = (v) => JSON.parse(JSON.stringify(v));
const temporary = () => mkdtemp(join(tmpdir(), 'ng-review-'));
const expected = [];
let bytes;

before(async () => {
  const dir = await temporary();
  const path = join(dir, 'run.ngv');
  // This fixture also exercises missing and malformed legacy tissueV1 data.
  const world = await createBasin({ seed: 1321, scale: 2, gpu: false, rules: 50 });
  const writer = await openReviewWriter(path);
  try {
    world.pinAncestry();
    for (const tick of [0, 12]) {
      while (world.tick < tick) world.step();
      // The second frame deliberately has IDs unrelated to the inspector offsets.
      const source = tick
        ? Object.create(world, { population: { value: world.population.toReversed() } })
        : world;
      const { packet } = packView(source, null, undefined, { exactGeometry: true });
      const details = source.population.map((b) => jsonCopy(inspectView(source, b.id)));
      const tissues = source.population.map((body) => body.blueprintPoints.map((p) => {
        const [, creator, slot] = p.policyLocus.split('/');
        const present = body.massPoints.some((q) => q.policyOrigin === p.policyLocus && q.nodeType === p.nodeType);
        return [Number(creator), Number(slot) * 32 + p.nodeType * 2 + Number(present)];
      }).flat());
      expected.push({ packet, details, tissues });
      const captured = await writer.capture(source);
      assert.equal(captured.tick, tick);
      assert.equal(captured.bodies, details.length);
      assert.equal(world.tick, tick);
    }
    const result = await writer.finish();
    bytes = await readFile(path);
    assert.equal(result.bytes, bytes.length);
    assert.equal(result.samples, expected.length);
    assert.deepEqual(await readdir(dir), ['run.ngv']);
  } finally {
    await writer.abort();
    world.dispose();
    await rm(dir, { recursive: true, force: true });
  }
});

test('seeking backwards preserves both display planes exactly and reads only the requested inspector block', async () => {
  const file = new Blob([bytes]);
  const reads = [];
  const recording = await openReview({
    size: file.size,
    slice(start, end) {
      reads.push([start, end]);
      return file.slice(start, end);
    },
  });
  assert.deepEqual(recording.ticks, [0, 12]);
  assert.equal(groupSize, 64);
  const sampled = expected[1].details.findIndex((d) => d.development.responses?.rows.some((r) => r.sample));
  assert.ok(sampled >= 0, 'test a real sampled motor command');
  let last;
  for (const i of [1, 0, 1]) {
    const { packet, details } = expected[i];
    reads.length = 0;
    const { view, detail } = await recording.frame(i);
    assert.equal(reads.length, 3);
    assert.notEqual(view, last);
    if (last) assert.notEqual(view.living.get(0), last.living.get(0));
    last = view;
    assert.equal(view.tick, packet.meta.tick);
    assert.equal(view.ancestryTick, 0);
    assert.equal(view.buffers[1].byteLength, geometryBytes(packet.counts));
    for (const [k, buffer] of view.buffers.entries()) {
      assert.equal(Buffer.compare(new Uint8Array(buffer), new Uint8Array(packet.buffers[k])), 0);
    }
    assert.deepEqual(view.population.map((b) => b.id), details.map((d) => d.id));
    assert.equal(view.selectedId, null);
    assert.ok(!('step' in view));
    assert.equal(await detail(-1), null);
    assert.equal(reads.length, 3);
    for (const slot of [64, 63, 127, 128, sampled, details.length - 1, 0]) {
      const wanted = details[slot];
      reads.length = 0;
      assert.deepEqual(await detail(wanted.id), wanted);
      assert.equal(reads.length, 1);
    }
  }
  await assert.rejects(recording.frame(-1));
  await assert.rejects(recording.frame(recording.ticks.length));
});

test('canceled frame and detail reads leave the same recording usable', async () => {
  const r = await openReview(new Blob([bytes]));
  const canceled = AbortSignal.abort();
  await assert.rejects(r.frame(0, canceled), { name: 'AbortError' });
  const { detail } = await r.frame(1);
  const { id } = expected[1].details[64];
  await assert.rejects(detail(id, canceled), { name: 'AbortError' });
  const controller = new AbortController();
  const pending = r.frame(0, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(await detail(id), expected[1].details[64]);
  assert.equal((await r.frame(0)).view.tick, 0);
});

// Recompute the affected lengths so a malformed member can reach its
// decoder. Each test starts from the same unmodified recording.
function altered(edit) {
  const end = bytes.length - 4 - reviewMagic.length;
  const start = end - bytes.readUInt32LE(end);
  const rows = JSON.parse(bytes.subarray(start, end));
  let payload = bytes.subarray(0, start);
  edit(rows, (member, change) => {
    const row = rows[0];
    const index = 1 + 2 * member;
    let offset = 0;
    for (let j = 1; j < index; j += 2) offset += row[j];
    const next = offset + row[index];
    const raw = change(gunzipSync(payload.subarray(offset, next)));
    const compressed = gzipSync(raw);
    payload = Buffer.concat([payload.subarray(0, offset), compressed, payload.subarray(next)]);
    row[index] = compressed.length;
    row[index + 1] = raw.length;
  });
  const directory = Buffer.from(JSON.stringify(rows));
  const trailer = Buffer.from(bytes.subarray(end));
  trailer.writeUInt32LE(directory.length);
  return new Blob([payload, directory, trailer]);
}

const json = (change) => (data) => {
  const object = JSON.parse(data);
  change(object);
  return Buffer.from(JSON.stringify(object));
};

test('bite observations are optional and malformed histories fail before any pose is drawn', async () => {
  const withLog = change => openReview(altered((_, replace) => replace(0, json(change))));
  const old = await withLog(p => { delete p.bites; });
  assert.equal((await old.frame(0)).view.bites, null);
  for (const bites of [false, [null], Array(9).fill({}), [{ tick: 1, id: 2, prey: 3 }]]) {
    const bad = await withLog(p => { p.bites = bites; });
    await assert.rejects(bad.frame(0), /Invalid or incomplete/);
    assert.equal((await bad.frame(1)).view.tick, 12);
  }
});

test('optional tissue follows population order, validates on demand and leaves older files readable', async () => {
  const r = await openReview(new Blob([bytes]));
  for (const i of [1, 0]) {
    const rows = await r.parents(i);
    assert.deepEqual(rows.map(row => row.cells), expected[i].tissues);
  }
  assert.equal((await traceRecordedDescent(r, 0)).inheritance.length, 2);
  const old = await openReview(altered((rows, replace) => {
    replace(0, json((p) => { delete p.tissueV1; }));
  }));
  assert.equal((await traceRecordedDescent(old, 0)).inheritance, null);
  assert.equal((await old.frame(0)).view.tick, 0);
  for (const value of [false, '!', 'AAAA', 'AQ==']) {
    const bad = await openReview(altered((rows, replace) => {
      replace(0, json((p) => { p.tissueV1 = value; }));
    }));
    await assert.rejects(bad.parents(0));
    assert.equal((await bad.frame(0)).view.tick, 0);
    assert.ok((await bad.parents(1))[0].cells.length);
  }
});

test('feeding scans match real display bodies without reading maps, details or a previous frame', async () => {
  const file = new Blob([bytes]);
  const reads = [];
  const source = await openReview({
    size: file.size,
    slice(start, end) {
      reads.push([start, end]);
      return file.slice(start, end);
    },
  });
  for (const i of [1, 0]) {
    const plain = await source.parents(i);
    assert.ok(!('food' in plain[0]));
    reads.length = 0;
    const rows = await source.parents(i, undefined, true);
    assert.equal(reads.length, 2);
    const { view } = await source.frame(i);
    assert.equal(rows.length, view.population.length);
    for (const row of rows) {
      const b = view.living.get(row.id);
      assert.deepEqual({ x: row.x, y: row.y }, b.getAveragePosition());
      assert.equal(row.age, b.absoluteAgeTicks);
      assert.equal(row.count, b.massPoints.length);
      assert.equal(row.growth, b.growthEventsCompleted);
      assert.equal(row.predators, b.massPoints.filter(p => p.nodeType === 0).length);
      assert.equal(row.eaters, b.massPoints.filter(p => p.nodeType === 1).length);
      assert.equal(row.light, b.energyGainedFromPhotosynthesis);
      assert.equal(row.food, b.energyGainedFromEating);
      assert.equal(row.prey, b.energyGainedFromPredation);
    }
  }
  for (const [field, value] of [[5, -1], [15, NaN], [16, -1], [17, Infinity], [18, 3.5]]) {
    const bad = await openReview(altered((rows, replace) => replace(2, data => {
      data.writeDoubleLE(value, 8 * field);
      return data;
    })));
    await assert.rejects(bad.parents(0, undefined, true), /feeding record/);
    assert.ok((await bad.parents(1, undefined, true)).length);
  }
});

test('the first fully validated frame establishes run identity even when two seeks overlap', async () => {
  let mapOffset;
  const file = altered((rows, replace) => {
    replace(0, json((p) => { p.meta.seed++; }));
    mapOffset = rows[0][1];
  });
  // Pause the first seek *after* its description has passed validation.
  // Let the second seek finish without relying on relative gzip speeds.
  const entered = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const recording = await openReview({
    size: file.size,
    slice(start, end) {
      const part = file.slice(start, end);
      if (start !== mapOffset) return part;
      return {
        stream() {
          entered.resolve();
          return part.stream().pipeThrough(new TransformStream({ start: () => resume.promise }));
        },
      };
    },
  });
  const pending = recording.frame(0);
  try {
    await entered.promise;
    assert.equal((await recording.frame(1)).view.tick, 12);
  } finally {
    resume.resolve();
  }
  await assert.rejects(pending);
  assert.equal((await recording.frame(1)).view.tick, 12);
});

test('invalid directories, oversized blocks, wrong expanded sizes and truncation are rejected', async () => {
  for (const file of [
    new Blob([]),
    new Blob([bytes.subarray(0, -1)]),
    new Blob([bytes.subarray(1)]),
    altered((rows) => { rows[1][0] = rows[0][0]; }),
    altered((rows) => rows.reverse()),
    altered((rows) => { rows[0][8] = reviewLimits.group + 1; }),
  ]) await assert.rejects(openReview(file));
  const badLength = await openReview(altered((rows) => { rows[0][2]--; }));
  await assert.rejects(badLength.frame(0));
  const corrupt = Buffer.from(bytes);
  corrupt[0] ^= 1;
  const r = await openReview(new Blob([corrupt]));
  await assert.rejects(r.frame(0));
  assert.equal((await r.frame(1)).view.tick, 12);
});

test('frame validation catches incompatible settings, bad geometry and mismatched inspector IDs on demand', async () => {
  const modified = (member, fn) => openReview(altered((_, replace) => replace(member, fn)));
  const mixed = await modified(0, json((p) => { p.meta.seed++; }));
  await mixed.frame(1);
  await assert.rejects(mixed.frame(0));
  const wrongTick = await modified(0, json((p) => { p.meta.tick++; }));
  await assert.rejects(wrongTick.frame(0));
  const invalid = await modified(2, (raw) => {
    raw.writeDoubleLE(NaN); // The first body ID has to be a safe integer.
    return raw;
  });
  await assert.rejects(invalid.frame(0));
  const duplicate = await openReview(altered((_, replace) => {
    replace(0, json((p) => { p.meta.seed++; }));
    replace(2, (raw) => {
      raw.writeDoubleLE(expected[0].details[1].id);
      return raw;
    });
  }));
  await assert.rejects(duplicate.frame(0));
  assert.equal((await duplicate.frame(1)).view.tick, 12, 'a rejected seek cannot set the run identity');
  const impossible = await modified(2, (raw) => {
    raw.writeDoubleLE(expected[0].packet.counts.points + 1, 6 * 8);
    return raw;
  });
  await assert.rejects(impossible.frame(0));
  const wrongGroup = await modified(4, json((details) => { details[0].id++; }));
  const { detail } = await wrongGroup.frame(0);
  await assert.rejects(detail(expected[0].details[64].id));
  assert.deepEqual(await detail(expected[0].details[63].id), expected[0].details[63]);
});

test('a runner cannot publish an earlier frame after a partial capture or a tick change', async (t) => {
  const dir = await temporary();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const remote = ({ packet, details }) => ({
    tick: packet.meta.tick,
    async snapshot(id) {
      assert.equal(id, null);
      return packet;
    },
    async inspectGroup(start, end) {
      return details.slice(start, end);
    },
  });
  for (const failure of ['interrupted', 'advanced']) {
    const writer = await openReviewWriter(join(dir, 'incomplete.ngv'));
    try {
      await writer.capture(remote(expected[0]));
      const runner = remote(expected[1]);
      const inspect = runner.inspectGroup;
      runner.inspectGroup = async (start, end) => {
        if (start === groupSize) {
          if (failure === 'interrupted') throw new Error('interrupted');
          runner.tick++;
        }
        return inspect(start, end);
      };
      await assert.rejects(writer.capture(runner), new RegExp(failure));
      await assert.rejects(writer.finish());
      await assert.rejects(writer.capture(remote(expected[1])));
    } finally {
      await writer.abort();
    }
    assert.deepEqual(await readdir(dir), []);
  }
});

test('CLI builds from real saves, refuses mixed or reversed samples and cleans up without overwriting', async (t) => {
  const dir = await temporary();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const save = checkpointWriter(dir, 0, 1);
  const source = async (seed, ticks) => {
    const w = await createBasin({ seed, scale: 1, gpu: false });
    try {
      const files = [];
      for (const tick of ticks) {
        while (w.tick < tick) w.step();
        files.push((await save(w)).file);
      }
      return files;
    } finally {
      w.dispose();
    }
  };
  const [early, late] = await source(42, [0, 2]);
  const [other] = await source(77, [3]);
  const path = join(dir, 'record.ngv');
  const build = (out, ...inputs) => buildReview(['--out', out, ...inputs], () => {});
  await build(path, early, late);
  const original = await readFile(path);
  const files = (await readdir(dir)).sort();
  assert.equal(files.length, 4);
  const review = await openReview(new Blob([original]));
  assert.deepEqual(review.ticks, [0, 2]);
  assert.equal((await review.frame(1)).view.seed, 42);
  await assert.rejects(build(path, early), { code: 'EEXIST' });
  assert.deepEqual(await readFile(path), original);
  const failed = join(dir, 'failed.ngv');
  await assert.rejects(build(failed, early, other), /incompatible/);
  await assert.rejects(build(failed, late, early), /increasing/);
  await assert.rejects(build(failed, early, early), /increasing/);
  await assert.rejects(build(failed, early, path));
  assert.deepEqual((await readdir(dir)).sort(), files);
});

test('uneven inspector groups and a large map keep the serial gzip bytes and directory order', async (t) => {
  const dir = await temporary();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'ordered.ngv');
  const size = 96 * 14; // Keep the map larger than the outstanding write budget.
  const packet = {
    meta: { tick: 117, rules: 23 },
    counts: { bodies: groupSize * 19 + 1, cells: size ** 2 },
    fluid: { size, backend: 'CPU' },
  };
  const buffers = [new ArrayBuffer(10 * packet.counts.cells), new ArrayBuffer(32)];
  const details = Array.from({ length: packet.counts.bodies }, (_, id) => ({
    id,
    code: 'a'.repeat(Math.floor(id / groupSize) % 2 === 0 ? 2048 : 1),
  }));
  const writer = await openReviewWriter(path);
  try {
    await writer.capture({
      tick: packet.meta.tick,
      snapshot: async () => ({ ...packet, buffers }),
      inspectGroup: async (start, end) => details.slice(start, end),
    });
    await writer.finish();
  } finally {
    await writer.abort();
  }
  const raw = [Buffer.from(JSON.stringify(packet)), filterMaps(new Uint8Array(buffers[0]), packet.counts.cells), Buffer.from(buffers[1])];
  for (let i = 0; i < details.length; i += groupSize) {
    raw.push(Buffer.from(JSON.stringify(details.slice(i, i + groupSize))));
  }
  const entry = [packet.meta.tick];
  const members = raw.map((bytes, i) => {
    const compressed = gzipSync(bytes, { level: i >= 3 ? 4 : 1 });
    entry.push(compressed.length, bytes.length);
    return compressed;
  });
  const directory = Buffer.from(JSON.stringify([entry]));
  const footer = Buffer.alloc(4 + reviewMagic.length);
  footer.writeUInt32LE(directory.length);
  footer.write(reviewMagic, 4);
  assert.deepEqual(await readFile(path), Buffer.concat([...members, directory, footer]));
});

test('a backward ancestry read gets only the description and geometry and detaches one actual portrait', async () => {
  const file = new Blob([bytes]), reads = [];
  const source = await openReview({
    size: file.size,
    slice(a, b) { reads.push([a,b]); return file.slice(a,b); },
  });
  for (const i of [1,0]) {
    reads.length = 0;
    const get = await source.lineage(i);
    assert.equal(reads.length, 2);
    const { view } = await source.frame(i);
    const b = view.population[65], s = get(b.id);
    assert.equal(s.id, b.id);
    assert.equal(s.region, b.observation.regionId);
    assert.equal(s.generation, b.generation);
    assert.equal(s.age, b.absoluteAgeTicks);
    assert.equal(s.links.length, b.springs.length * 2);
    assert.equal(s.cells.length, b.massPoints.length * 4);
    assert.deepEqual([...s.cells], b.massPoints.flatMap(p => [p.pos.x, p.pos.y, p.radius, p.nodeType]));
    assert.equal(s.cells.buffer.byteLength, s.cells.length * 4);
    assert.equal(s.links.buffer.byteLength, s.links.length * 4);
    assert.equal(get(-1), undefined);
  }
});
