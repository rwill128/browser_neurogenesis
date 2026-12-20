import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { openRecording } from '../../sim-server/public/observatory/remote-session.mjs';
import { visitDrift } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { geometryBytes, inspectView, packView, unpackDisplay, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 108) {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules });
  t.after(() => w.dispose());
  return w;
}

function visible(view, ...box) {
  const rows = [];
  visitDrift(view, () => {}, p => rows.push([p.vel?.x, p.vel?.y, p.remains]), ...box);
  return rows;
}

test('the two-byte food tail preserves slow drift, direction, stillness and finite detritus in display order', async t => {
  const w = await basin(t);
  w.pinAncestry();
  const velocities = [[0, 0], [.001, -.002], [-.037, .08], [-.83, -.51], [0, -40]];
  w.state.particles.length = velocities.length;
  w.state.particles.forEach((p, i) => {
    [p.vel.x, p.vel.y] = velocities[i];
    p.pos.x = i * 10;
    if (i === 1 || i === 3) p.detritusEnergy = i - 1;
  });
  const { packet, transfer } = packView(w, null, undefined, { exactGeometry: true });
  const { counts } = packet;
  assert.equal(counts.foodMotion, velocities.length);
  assert.equal(transfer[1].byteLength, geometryBytes({ ...counts, foodMotion: 0 }) + 2 * velocities.length);
  const wire = structuredClone(packet, { transfer });
  const rows = visible(unpackView(wire));
  assert.deepEqual(rows[0], [0, 0, false]);
  assert.deepEqual(rows.map(r => r[2]), [false, true, false, true, false]);
  for (let i = 1; i < rows.length; i++) {
    const [x, y] = velocities[i], [u, v] = rows[i];
    const speed = Math.min(8, Math.hypot(x, y));
    assert.ok(Math.abs(Math.hypot(u, v) - speed) < .0004 + .025 * speed);
    assert.ok(Math.abs(Math.atan2(x * v - y * u, x * u + y * v)) <= Math.PI / 256);
  }
  for (const view of [unpackDisplay(wire), unpackRecording(wire)]) {
    assert.deepEqual(visible(view, 20, 0, 10, Infinity), rows.slice(1, 4));
    assert.equal(view.drift.food, undefined);
    assert.deepEqual(visible(view), rows);
    assert.deepEqual(view.state.particles.map(p => [p.vel.x, p.vel.y, p.remains]), rows);
  }
  assert.equal(w.state.particles[4].vel.y, -40);
});

test('worker and linked buffer reuse cannot expose a previous particle or motion tail to older readers', async t => {
  const w = await basin(t);
  w.state.particles[0].detritusEnergy = 2;
  const packet = packView(w).packet;
  const old = await basin(t, 107);
  const legacy = packView(old, null, packet.buffers).packet;
  assert.equal(legacy.counts.foodMotion, undefined);
  assert.equal(legacy.buffers[1], packet.buffers[1]);
  for (const unpack of [unpackDisplay, unpackView]) {
    const view = unpack(packView(w).packet);
    const p = view.state.particles[0];
    assert.equal(p.remains, true);
    unpack(legacy, view);
    assert.equal(view.state.particles[0], p);
    assert.ok(!('vel' in p) && !('remains' in p));
    assert.deepEqual(visible(view)[0], [undefined, undefined, undefined]);
    unpack(packView(w).packet, view);
    assert.equal(p.remains, true);
    assert.ok(Number.isFinite(p.vel.x));
  }
});

test('recording seeks decode the selected sample without inferring a path across removals', async t => {
  const w = await basin(t);
  const dir = await mkdtemp(join(tmpdir(), 'ng-motion-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'drift.ngv');
  const writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const samples = [];
  for (let i = 0; i < 2; i++) {
    if (i) {
      await w.step();
      w.state.particles.shift();
      w.state.particles[0].detritusEnergy = 1;
    }
    samples.push(visible(unpackDisplay(packView(w).packet)));
    await writer.capture(w);
  }
  // A malformed tail can be internally byte-consistent but a row short.
  // Reject that sample on read without making the earlier samples unusable.
  await w.step();
  const { packet } = packView(w, null, undefined, { exactGeometry: true });
  packet.counts.foodMotion--;
  packet.buffers[1] = packet.buffers[1].slice(0, -2);
  await writer.capture({
    tick: w.tick, snapshot: () => packet,
    inspectGroup: (start, end) => w.population.slice(start, end).map(b => inspectView(w, b.id)),
  });
  await writer.finish();
  const r = await openReview(new Blob([await readFile(path)]));
  assert.notEqual(samples[0][0][2], samples[1][0][2]);
  await assert.rejects(r.frame(2), /Invalid or incomplete/);
  for (const i of [1, 0, 1]) assert.deepEqual(visible((await r.frame(i)).view), samples[i]);
});

test('linked frames reject a mismatched count even with spare capacity and accept an omitted tail', async t => {
  const w = await basin(t);
  const { buffers, ...packet } = packView(w).packet;
  const send = () => {
    const meta = Buffer.from(JSON.stringify({ packet, base: '0/0', version: '0', paused: true }));
    const sizes = Buffer.alloc(12);
    [meta, ...buffers].forEach((part, i) => sizes.writeUInt32LE(part.byteLength, i * 4));
    return new Response(new Blob([sizes, meta, ...buffers]), {
      headers: { 'Content-Type': 'application/octet-stream' },
    });
  };
  t.mock.method(globalThis, 'fetch', send);
  const first = await openRecording('fixture');
  assert.ok(first.view.state.particles[0].vel);
  packet.counts.foodMotion--;
  await assert.rejects(openRecording('fixture'), /Incomplete runner buffers/);
  delete packet.counts.foodMotion;
  const legacy = await openRecording('fixture');
  assert.deepEqual(visible(legacy.view)[0], [undefined, undefined, undefined]);
});
