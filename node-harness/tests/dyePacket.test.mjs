import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { dyeActivity, dyeTarget } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { openRecording } from '../../sim-server/public/observatory/remote-session.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  geometryBytes, inspectView, packView, unpackDisplay, unpackRecording, unpackView, validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 149) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  return w;
}
const cells = w => w.population.flatMap(b => b.massPoints);
const levels = view => cells(view).map(p => p.dyeLoad);
const exact = w => packView(w, null, undefined, { exactGeometry: true }).packet;
const tail = packet => new Uint8Array(packet.buffers[1], geometryBytes({ ...packet.counts, dyeLoad: 0 }), packet.counts.points);

test('one byte per cell preserves tiny doses, the finder threshold and complete inhibition', async t => {
  const w = await basin(t);
  const samples = [0, 1e-5, .07999999, .08, .2, .79999999, .8, .9, 1];
  const codes = [0, 1, 20, 21, 51, 203, 204, 230, 255];
  let i = 0;
  const all = cells(w), expected = all.map(p => {
    if (!dyeTarget(p.nodeType)) return 0;
    const n = i++ % samples.length;
    p.dyeLoad = samples[n];
    return codes[n];
  });
  assert.ok(i >= samples.length);
  const raw = levels(w);
  const { packet, transfer } = packView(w, null, undefined, { exactGeometry: true });
  assert.equal(packet.counts.dyeLoad, all.length);
  assert.equal(transfer[1].byteLength, geometryBytes({ ...packet.counts, dyeLoad: 0 }) + all.length);
  assert.deepEqual(Array.from(tail(packet)), expected);
  const wire = structuredClone(packet, { transfer });
  const lazy = unpackRecording(wire), borrow = makeShapeReader();
  assert.deepEqual(lazy.population.flatMap(b => borrow(b).massPoints.map(p => p.dyeLoad)), expected.map(c => c / 255));
  assert.ok(lazy.population.every(b => !b.shape));
  for (const view of [unpackView(wire), unpackDisplay(wire), lazy]) {
    assert.equal(view.hasDyeLoad, true);
    assert.deepEqual(levels(view), expected.map(c => c / 255));
    assert.deepEqual(cells(view).map(p => dyeActivity(p) === 0), all.map(p => dyeActivity(p) === 0));
  }
  assert.deepEqual(levels(w), raw);
});

test('buffer reuse distinguishes a cleared dose from an unavailable old measurement', async t => {
  const w = await basin(t, 162), target = cells(w).find(p => dyeTarget(p.nodeType));
  target.dyeLoad = 1;
  const first = packView(w).packet;
  const view = unpackDisplay(first), i = cells(w).indexOf(target), p = cells(view)[i];
  assert.equal(p.dyeLoad, 1);
  const retained = unpackRecording(structuredClone(first));
  delete target.dyeLoad;
  const clear = packView(w, null, first.buffers).packet;
  assert.equal(clear.buffers[1], first.buffers[1]);
  unpackDisplay(clear, view);
  assert.equal(cells(view)[i], p);
  assert.equal(p.dyeLoad, 0);
  // A runner predating the plane can still carry modern rules and spare bytes.
  tail(clear).fill(255);
  delete clear.counts.dyeLoad;
  unpackDisplay(clear, view);
  assert.equal(view.hasDyeLoad, false);
  assert.equal(p.dyeLoad, undefined);
  const borrow = makeShapeReader(), previous = unpackRecording(clear);
  for (const recording of [retained, previous, retained]) {
    const values = recording.population.flatMap(b => borrow(b).massPoints.map(p => p.dyeLoad));
    assert.equal(values[i], recording === previous ? undefined : 1);
  }
  const old = exact(await basin(t, 148));
  assert.equal(old.counts.dyeLoad, undefined);
  assert.ok(levels(unpackDisplay(old)).every(v => v === undefined));
});

test('dropping an incomplete stock plane moves all bound loads, including in spare geometry', async t => {
  const w = await basin(t);
  const all = cells(w), target = all.findLast(p => dyeTarget(p.nodeType));
  target.dyeLoad = .8;
  const full = packView(w).packet;
  w.state.particles.length = 2; // The source and destination planes overlap.
  delete w.state.particles[0].planktonEnergy;
  for (const packet of [packView(w, null, full.buffers).packet, exact(w)]) {
    assert.equal(packet.counts.foodStock, undefined);
    if (packet.buffers[1] !== full.buffers[1])
      assert.equal(packet.buffers[1].byteLength, geometryBytes(packet.counts));
    assert.equal(tail(packet)[all.indexOf(target)], 204);
    assert.equal(tail(packet).reduce((s, v) => s + v, 0), 204);
    assert.equal(levels(unpackRecording(packet))[all.indexOf(target)], .8);
  }
});

test('unsupported targets, partial planes and incompatible versions fail before display', async t => {
  const w = await basin(t), packet = exact(w);
  const prove = packet => {
    for (const decode of [unpackView, unpackDisplay, unpackRecording, validateReviewGeometry])
      assert.throws(() => decode(packet), /Invalid (bound dye|cell)/);
  };
  for (const dyeLoad of [packet.counts.points - 1, 0, null, '1'])
    prove({ ...packet, counts: { ...packet.counts, dyeLoad } });
  prove({ ...packet, meta: { ...packet.meta, rules: 148 } });
  tail(packet)[cells(w).findIndex(p => !dyeTarget(p.nodeType))] = 1;
  prove(packet);
});

test('linked views validate both the dose plane and the preceding food stock', async t => {
  const w = await basin(t), target = cells(w).find(p => dyeTarget(p.nodeType));
  target.dyeLoad = .8;
  const { buffers, ...packet } = exact(w);
  const c = packet.counts, used = geometryBytes(c);
  t.mock.method(globalThis, 'fetch', () => {
    const meta = Buffer.from(JSON.stringify({ packet, base: '0/0', version: '0', paused: true }));
    const sizes = Buffer.alloc(12);
    [meta, ...buffers].forEach((part, i) => sizes.writeUInt32LE(part.byteLength, 4 * i));
    return new Response(new Blob([sizes, meta, ...buffers]), { headers: { 'Content-Type': 'application/octet-stream' } });
  });
  assert.equal(levels((await openRecording('fixture')).view)[cells(w).indexOf(target)], .8);
  c.dyeLoad--;
  await assert.rejects(openRecording('fixture'), /Incomplete runner buffers/);
  c.dyeLoad++;
  const stock = new DataView(buffers[1]), offset = used - c.dyeLoad - 4, old = stock.getFloat32(offset, true);
  stock.setFloat32(offset, NaN, true);
  await assert.rejects(openRecording('fixture'), /Invalid runner food energy/);
  stock.setFloat32(offset, old, true);
  buffers[1] = buffers[1].slice(0, used - 1);
  await assert.rejects(openRecording('fixture'), /Incomplete runner buffers/);
  delete c.dyeLoad;
  assert.equal((await openRecording('fixture')).view.hasDyeLoad, false);
});

test('a review can seek between old and new geometry without carrying a later exposure back', async t => {
  const w = await basin(t, 162);
  const dir = await mkdtemp(join(tmpdir(), 'ng-dye-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'bound.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  const older = exact(w);
  delete older.counts.dyeLoad;
  older.buffers[1] = older.buffers[1].slice(0, geometryBytes(older.counts));
  const capture = packet => writer.capture({
    tick: w.tick, snapshot: () => packet,
    inspectGroup: (start, end) => w.population.slice(start, end).map(b => inspectView(w, b.id)),
  });
  await capture(older);
  w.step();
  const i = cells(w).findIndex(p => dyeTarget(p.nodeType));
  cells(w)[i].dyeLoad = .8;
  await writer.capture(w);
  w.step();
  const bad = exact(w);
  bad.counts.dyeLoad--;
  bad.buffers[1] = bad.buffers[1].slice(0, geometryBytes(bad.counts));
  await capture(bad);
  await writer.finish();
  const r = await openReview(new Blob([await readFile(file)]));
  for (const idx of [1, 0, 1]) {
    const { view } = await r.frame(idx);
    assert.equal(view.hasDyeLoad, idx === 1);
    assert.equal(levels(view)[i], idx === 1 ? .8 : undefined);
  }
  await assert.rejects(r.frame(2), /Invalid or incomplete/);
});
