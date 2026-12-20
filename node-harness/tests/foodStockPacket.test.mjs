import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { looseStock } from '../../sim-server/public/full-sim/js/classes/plankton.mjs';
import { visitDrift } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { openRecording } from '../../sim-server/public/observatory/remote-session.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  geometryBytes, inspectView, packView, unpackDisplay, unpackRecording, unpackView,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 117) {
  const w = await createBasin({ seed: 1321, gpu: false, rules });
  t.after(() => w.dispose());
  return w;
}

function visible(view, ...bounds) {
  const values = [];
  visitDrift(view, () => {}, p => values.push(p.foodStock), ...bounds);
  return values;
}

test('the byte-aligned stock tail reports remaining material in food order, including partial scraps', async t => {
  const w = await basin(t);
  w.pinAncestry();
  const food = w.state.particles;
  food.length = 5;
  food.forEach((p, i) => { p.pos.x = i * 10; });
  food[1].planktonEnergy = 80;
  delete food[2].planktonEnergy;
  food[2].detritusEnergy = 20;
  assert.equal(takeFood(food[1], 80, 0, 20), 20);
  assert.equal(takeFood(food[2], 20, 0, 5), 5);
  food[3].isEaten = true;
  food[4].life = 0;
  const expected = [Math.fround(food[0].planktonEnergy), 60, 15, 0, 0];
  const { packet, transfer } = packView(w, null, undefined, { exactGeometry: true });
  const offset = geometryBytes({ ...packet.counts, foodStock: 0 });
  assert.notEqual(offset % 4, 0);
  assert.equal(packet.counts.foodStock, food.length);
  assert.equal(transfer[1].byteLength, offset + food.length * 4);
  const wire = structuredClone(packet, { transfer });
  for (const view of [unpackDisplay(wire), unpackRecording(wire)]) {
    const { foodStock, foodMotion } = view.drift;
    assert.equal(foodStock.byteOffset, foodMotion.byteOffset + foodMotion.byteLength);
    assert.deepEqual(expected.map((_, i) => foodStock.getFloat32(4 * i, true)), expected);
    assert.deepEqual(visible(view, 20, 0, 10, Infinity), expected.slice(1, 4));
    assert.equal(view.drift.food, undefined);
    assert.deepEqual(view.state.particles.map(p => p.foodStock), expected);
  }
  assert.deepEqual(visible(unpackView(wire)), expected);
  assert.equal(food[2].detritusEnergy, 15);
});

test('omitted energy is unavailable even with recycled bytes and a materialized particle', async t => {
  const w = await basin(t), old = await basin(t, 116);
  const fresh = packView(w).packet;
  const legacy = packView(old, null, fresh.buffers).packet;
  assert.equal(legacy.buffers[1], fresh.buffers[1]);
  assert.equal(legacy.counts.foodStock, undefined);
  for (const unpack of [unpackDisplay, unpackView]) {
    const view = unpack(packView(w).packet), p = view.state.particles[0];
    assert.ok(p.foodStock > 0);
    unpack(legacy, view);
    assert.equal(view.state.particles[0], p);
    assert.ok(!('foodStock' in p) && p.vel);
    assert.equal(visible(view)[0], undefined);
    unpack(packView(w).packet, view);
    assert.equal(p.foodStock, Math.fround(looseStock(w.state.particles[0])));
  }
  delete w.state.particles[1].planktonEnergy;
  const incomplete = packView(w, null, undefined, { exactGeometry: true }).packet;
  assert.equal(incomplete.counts.foodStock, undefined);
  assert.equal(incomplete.buffers[1].byteLength, geometryBytes(incomplete.counts));
  assert.equal(unpackDisplay(incomplete).drift.foodStock, null);
  w.state.particles.length = 0;
  const empty = packView(w).packet;
  assert.equal(empty.counts.foodStock, 0);
  assert.equal(unpackDisplay(empty).drift.foodStock.byteLength, 0);
});

test('a recording keeps independent stocks across seeks and rejects invalid energy', async t => {
  const w = await basin(t);
  const dir = await mkdtemp(join(tmpdir(), 'ng-food-stock-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'food.ngv');
  const writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const samples = [];
  for (let i = 0; i < 2; i++) {
    if (i) {
      await w.step();
      w.state.particles.shift();
      w.state.particles[0].foodFraction = .25;
    }
    samples.push(w.state.particles.map(p => Math.fround(looseStock(p))));
    await writer.capture(w);
  }
  await w.step();
  const { packet } = packView(w, null, undefined, { exactGeometry: true });
  new DataView(packet.buffers[1]).setFloat32(packet.buffers[1].byteLength - 4, NaN, true);
  await writer.capture({
    tick: w.tick, snapshot: () => packet,
    inspectGroup: (start, end) => w.population.slice(start, end).map(b => inspectView(w, b.id)),
  });
  await writer.finish();
  const r = await openReview(new Blob([await readFile(path)]));
  await assert.rejects(r.frame(2), /Invalid food energy/);
  for (const i of [1, 0, 1]) assert.deepEqual(visible((await r.frame(i)).view), samples[i]);
});

test('linked stock requires a complete matching motion plane and finite nonnegative values', async t => {
  const w = await basin(t);
  const { buffers, ...packet } = packView(w).packet;
  const c = packet.counts;
  t.mock.method(globalThis, 'fetch', () => {
    const meta = Buffer.from(JSON.stringify({ packet, base: '0/0', version: '0', paused: true }));
    const sizes = Buffer.alloc(12);
    [meta, ...buffers].forEach((part, i) => sizes.writeUInt32LE(part.byteLength, 4 * i));
    return new Response(new Blob([sizes, meta, ...buffers]), { headers: { 'Content-Type': 'application/octet-stream' } });
  });
  const linked = await openRecording('fixture');
  assert.deepEqual(visible(linked.view), w.state.particles.map(p => Math.fround(looseStock(p))));
  c.foodStock--;
  await assert.rejects(openRecording('fixture'), /Incomplete runner buffers/);
  c.foodStock++;
  delete c.foodMotion;
  await assert.rejects(openRecording('fixture'), /Incomplete runner buffers/);
  c.foodMotion = c.particles;
  packet.meta.rules = 116;
  await assert.rejects(openRecording('fixture'), /Incomplete runner buffers/);
  packet.meta.rules = 117;
  new DataView(buffers[1]).setFloat32(geometryBytes(c) - 4, -1, true);
  await assert.rejects(openRecording('fixture'), /Invalid runner food energy/);
  delete c.foodStock;
  assert.equal((await openRecording('fixture')).view.drift.foodStock, null);
});
