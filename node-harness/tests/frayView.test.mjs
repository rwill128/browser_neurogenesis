import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { FRACTURE_RULES } from '../../sim-server/public/full-sim/js/engine/fracture.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { frayPose } from '../../sim-server/public/observatory/frayDraw.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  packView, unpackView, unpackDisplay, unpackRecording, validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = FRACTURE_RULES) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('a tear follows the exposed span, including asymmetric cells and compression', () => {
  const p1 = { pos: { x: 0, y: 1 }, radius: 3 };
  const p2 = { pos: { x: 0, y: 9 }, radius: 1 };
  const s = { p1, p2 };
  assert.equal(frayPose(s, 10), undefined);
  s.fray = .05;
  assert.equal(frayPose(s, .25), undefined);
  const small = frayPose(s, 4);
  assert.deepEqual([small.x, small.y, small.half, small.angle], [0, 6, 2, Math.PI / 2]);
  s.fray = .83;
  p2.pos = { x: 14, y: 1 };
  const big = frayPose(s, 4);
  assert.ok(big.amount > small.amount && big.alpha > small.alpha);
  assert.deepEqual([big.x, big.y, big.half, big.angle], [8, 1, 5, 0]);
  p2.pos.x = 3;
  assert.equal(frayPose(s, 20), undefined);
});

test('transfer retains the current edges, clearing both live and borrowed slots on recovery', async t => {
  const w = await basin(t), edges = w.population.flatMap(b => b.springs);
  const baseline = packView(w).packet;
  assert.equal(baseline.frays, undefined);
  edges[0].fray = 1e-4;
  edges.at(-1).fray = .8;
  const { packet, transfer } = packView(w);
  assert.deepEqual(packet.frays, [0, 1, edges.length - 1, 204]);
  assert.deepEqual(packet.buffers[1], baseline.buffers[1]);
  const wire = structuredClone(packet, { transfer });
  const view = unpackDisplay(wire);
  const saved = unpackRecording(structuredClone(wire));
  const borrow = makeShapeReader();
  const samples = world => world.population.flatMap(b => borrow(b).springs.map(s => s.fray ?? 0));
  const expected = edges.map((s, i) => i === 0 ? 1 / 255 : s.fray ?? 0);
  for (const decoded of [view, saved, unpackView(wire)]) assert.deepEqual(samples(decoded), expected);
  assert.ok(saved.population.every(b => !b.shape));
  const held = view.population[0].springs[0];
  edges[0].fray = edges.at(-1).fray = 0;
  unpackDisplay(packView(w, null, wire.buffers).packet, view);
  assert.equal(view.population[0].springs[0], held);
  assert.ok(samples(view).every(v => !v));
  const legacy = unpackRecording(packView(await basin(t, FRACTURE_RULES - 1)).packet);
  for (const frame of [saved, legacy, saved]) {
    const values = samples(frame);
    if (frame === saved) assert.deepEqual(values, expected);
    else assert.ok(values.every(v => !v));
  }
  assert.equal(saved.population[0].springs[0].fray, 1 / 255);
});

test('invalid damage cannot alias another link or appear in a pre-fracture recording', async t => {
  const packet = packView(await basin(t)).packet;
  for (const decode of [unpackView, unpackDisplay, unpackRecording, validateReviewGeometry]) {
    for (const frays of [null, [], [0], [-1, 2], [packet.counts.springs, 12], [0, 2, 0, 1],
      [1, 9, 0, 8], [1.2, 1], [0, 0], [1, 256], [0, NaN], [0, .8]]) {
      assert.throws(() => decode({ ...packet, frays }), /Invalid spring damage/);
    }
    const meta = { ...packet.meta, rules: FRACTURE_RULES - 1 };
    assert.throws(() => decode({ ...packet, frays: [0, 30], meta }), /Invalid spring damage/);
  }
});

test('backwards seeking in a real review restores the measured torn strand', async t => {
  const w = await basin(t), dir = await mkdtemp(join(tmpdir(), 'ng-fray-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'spring.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  w.step();
  const b = w.population.find(b => b.springs.length), edge = b.springs[0];
  edge.fray = .4;
  await writer.capture(w);
  await writer.finish();
  const review = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view } = await review.frame(i);
    assert.equal(view.living.get(b.id).springs[0].fray, i ? .4 : undefined);
  }
});
