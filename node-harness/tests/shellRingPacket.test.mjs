import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { contactPatch, wearPatch, SECTOR_ANGLE } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 125) {
  const w = await createBasin({ seed: 134, habitat: 'archipelago', scale: 1, rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

// First leave two sectors very thin, then clear a patch spanning 30, 31, 0.
function wound(p, tick) {
  p.shell = .333;
  const patch = angle => contactPatch(p, {
    nx: -Math.cos(angle), ny: -Math.sin(angle), width: 3 * p.radius * SECTOR_ANGLE,
  });
  wearPatch(p, patch(-2.7), 1e-12, tick);
  wearPatch(p, patch(p.ring.angle - SECTOR_ANGLE), 0, tick);
  assert.equal(p.ring.start, 30);
  return p.ring;
}
const point = w => w.living.get(6).massPoints[0];
const read = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });

test('directional wear survives a physical restart without crossing through pollen or an embryo', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [6, 3]) {
    const b = w.living.get(id);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 6);
  }
  wound(point(w), w.tick);
  w.step();
  const [grain] = w.dispersal.motes;
  const donor = grain.donor;
  assert.equal(donor.record.id, 6);
  assert.ok(donor.genome.blueprintPoints.every(p => p.ring === undefined));
  const invalid = decodeGamete(encodeGamete(donor), 125);
  invalid.genome.blueprintPoints[0].ring = point(w).ring;
  assert.throws(() => decodeGamete(encodeGamete(invalid), 125), /Invalid/);
  Object.assign(grain, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  const v = await read(w);
  t.after(() => v.dispose());
  assert.deepEqual(point(v).ring, point(w).ring);
  assert.notEqual(point(v).ring.thickness, point(w).ring.thickness);
  assert.equal(await digest(v), await digest(w));
  const review = await read(w, snapshot => packView(snapshot).packet);
  assert.deepEqual(point(unpackRecording(review)).ring, point(unpackDisplay(packView(w).packet)).ring);
  w.step();
  v.step();
  assert.equal(await digest(v), await digest(w));
  const cold = await read(v);
  t.after(() => cold.dispose());
  const embryo = cold.dispersal.motes[0].embryo;
  assert.equal(embryo.pollenParentId, 6);
  assert.ok(embryo.massPoints.every(p => p.ring === undefined));
  const { ring, shell, shellHit } = point(w);
  Object.assign(embryo.massPoints[0], { ring, shell, shellHit });
  for (const rules of [undefined, 125])
    assert.throws(() => decodeBody(encodeBody(embryo), {}, rules), /Invalid/);
});

test('the archive rejects impossible, shared and pre-R125 rings even in a detached specimen', async t => {
  const w = await basin(t), b = w.living.get(6);
  const ring = wound(point(w), w.tick);
  const bytes = encodeBody(b);
  assert.deepEqual(encodeBody(decodeBody(bytes, w.state)), bytes);
  assert.throws(() => decodeBody(bytes, w.state, 124), /Invalid/);
  for (const corrupt of [
    p => { p.shell = .1; },
    p => { p.shell = p.shellHit = undefined; },
    p => { p.ring.angle = 3.2; },
    p => { p.ring.count = 17; },
    p => { p.ring.start = -1; },
    p => { p.ring.thickness[5] = NaN; },
    p => { p.ring.thickness.pop(); },
    (p, q) => { Object.assign(q, { ring: { ...p.ring }, shell: p.shell, shellHit: p.shellHit }); },
  ]) {
    const copy = decodeBody(bytes, w.state, 125);
    corrupt(...copy.massPoints);
    const bad = encodeBody(copy);
    for (const rules of [125, undefined]) assert.throws(() => decodeBody(bad, w.state, rules), /Invalid/);
  }
  ring.start = 32;
  for (const capture of [undefined, v => v.tick]) await assert.rejects(read(w, capture), /Invalid/);
  const old = await basin(t, 124);
  old.step();
  const copy = await read(old);
  t.after(() => copy.dispose());
  assert.equal(await digest(old), await digest(copy));
  assert.equal(packView(old).packet.rings, undefined);
});

test('live proxies and borrowed shapes keep only sparse directional wear, including after reuse', async t => {
  const w = await basin(t);
  const blank = packView(w).packet;
  assert.equal(blank.rings, undefined);
  const ring = wound(point(w), w.tick);
  const { packet, transfer } = packView(w);
  const wire = structuredClone(packet, { transfer });
  assert.deepEqual(wire.counts, blank.counts);
  assert.equal(wire.rings.length, 1);
  const live = unpackDisplay(wire), film = unpackRecording(wire);
  for (const source of [w, live, film]) {
    assert.equal(observeLife(source, 'shellBreach').body.id, 6);
    assert.equal(observeLife(source, 'shellHit').count, 1);
  }
  const recorded = film.living.get(6), borrow = makeShapeReader();
  const sample = borrow(recorded).massPoints[0];
  assert.equal(recorded.shape, null);
  assert.equal(sample.ring.angle, ring.angle);
  assert.equal(sample.ring.start, 30);
  assert.equal(sample.ring.count, 3);
  assert.deepEqual(sample.ring.thickness.slice(0, 4), [0, 1 / 255, 1 / 255, 85 / 255]);
  assert.deepEqual(sample.ring, point(live).ring);
  assert.equal(borrow(film.population[0]).massPoints[0].ring, undefined);
  assert.deepEqual(point(film).ring, point(live).ring);
  const proxy = point(live);
  unpackDisplay(blank, live);
  assert.equal(point(live), proxy);
  assert.equal(proxy.ring, undefined);
  assert.equal(observeLife(live, 'shellBreach').count, 0);
  assert.equal(point(film).ring.start, 30);
});

test('NGV seeks restore and clear a breach, with malformed or misaddressed rings rejected', async t => {
  const w = await basin(t);
  const dir = await mkdtemp(join(tmpdir(), 'ng-rings-'));
  const path = join(dir, 'rings.ngv');
  const writer = await openReviewWriter(path);
  t.after(async () => { await writer.abort(); await rm(dir, { recursive: true, force: true }); });
  await writer.capture(w);
  w.step();
  wound(point(w), w.tick);
  await writer.capture(w);
  const packet = packView(w).packet, [row] = packet.rings;
  const [slot, angle, start, count, samples] = row;
  for (const rings of [null, [], [row, row], [[packet.counts.points, angle, start, count, samples]],
    [[slot, angle, start, count, 'x'.repeat(64)]], [[slot, angle, start, count, 'ff'.repeat(32)]]])
    assert.throws(() => unpackDisplay({ ...packet, rings }), /shell/);
  assert.throws(() => unpackDisplay({ ...packet, meta: { ...packet.meta, rules: 124 } }), /shell/);
  w.step();
  const bad = packView(w, null, undefined, { exactGeometry: true }).packet;
  bad.rings = [row, row];
  await writer.capture({
    tick: w.tick, snapshot: () => bad,
    inspectGroup: (lo, hi) => w.population.slice(lo, hi).map(b => ({ id: b.id })),
  });
  await writer.finish();
  const file = await openReview(new Blob([await readFile(path)]));
  await assert.rejects(file.frame(2), /Invalid/);
  for (const i of [1, 0, 1]) {
    const { view } = await file.frame(i);
    assert.equal(observeLife(view, 'shellBreach').count, i);
    assert.ok(view.population.every(b => b.shape === null));
    assert.deepEqual(point(view).ring, i ? point(unpackDisplay(packet)).ring : undefined);
  }
});
