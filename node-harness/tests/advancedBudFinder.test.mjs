import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const key = 'advancedBud';
const find = (w, current, advance, also) => observeLife(w, key, null, current, advance, also);

async function basin(t, rules) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('Development finds living tips that grew ahead of another bud, including role zero', async (t) => {
  const [, rows] = filterGroups.find(([group]) => group === 'Development');
  assert.ok(rows.some(([k, label]) => k === key && label === 'Grew around a blocked bud'));
  const w = await basin(t, 145);
  const [a, b] = w.population;
  const [one, two] = a.massPoints;
  const other = b.massPoints[0];
  assert.equal(find(w).count, 0);
  one.deferredRole = 0;
  assert.equal(find(w).body, a);
  two.deferredRole = 9;
  other.deferredRole = 4;
  assert.equal(find(w).count, 2);
  assert.equal(find(w, a.id, true).body, b);
  assert.equal(find(w, b.id, true).body, a);
  assert.deepEqual(packView(w).packet.advancedBuds, [0, 1]);
  one.deferredRole = undefined;
  assert.equal(find(w).count, 2);
  two.detached = true;
  assert.equal(find(w).count, 1);
  // Slots move independently of organism IDs.
  w.population.reverse();
  const { packet } = packView(w);
  assert.deepEqual(packet.advancedBuds, [w.population.indexOf(b)]);
  assert.equal(find(unpackDisplay(packet)).body.id, b.id);
  b.massPoints.shift();
  assert.equal(find(w).count, 0);
});

test('live, transferred and recorded matches clear on proxy reuse and backward seeks', async (t) => {
  const w = await basin(t, 145);
  const dir = await mkdtemp(join(tmpdir(), 'ng-advanced-bud-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'buds.ngv');
  const writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const empty = packView(w).packet;
  assert.deepEqual(empty.advancedBuds, []);
  await writer.capture(w);
  w.step();
  const b = observeLife(w, 'mirroredArms').body;
  const p = b.massPoints[0];
  p.deferredRole = 0;
  const { packet, transfer } = packView(w);
  assert.deepEqual(packet.advancedBuds, [w.population.indexOf(b)]);
  const frame = structuredClone(packet, { transfer });
  const display = unpackDisplay(frame);
  for (const v of [w, display, unpackRecording(frame)]) {
    assert.equal(find(v).count, 1);
    assert.equal(find(v).body.id, b.id);
    assert.equal(find(v, null, false, 'mirroredArms').body.id, b.id);
    assert.equal(observeLife(v, 'mirroredArms', null, null, false, key).body.id, b.id);
    assert.equal(find(v, null, false, 'radialArms').count, 0);
  }
  await writer.capture(w);
  p.deferredRole = undefined;
  w.step();
  const after = packView(w).packet;
  assert.deepEqual(after.advancedBuds, []);
  await writer.capture(w);
  await writer.finish();

  const proxy = display.living.get(b.id);
  for (const f of [after, frame, { ...frame, advancedBuds: undefined }, frame, empty]) {
    const v = unpackDisplay(f, display);
    assert.equal(v.hasAdvancedBuds, f.advancedBuds !== undefined);
    assert.equal(v.living.get(b.id), proxy);
    assert.equal(proxy.advancedBud, f === frame);
    assert.equal(find(v).count, f === frame ? 1 : 0);
  }
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 2, 1, 0, 1]) {
    const { view } = await movie.frame(i);
    assert.equal(view.hasAdvancedBuds, true);
    assert.equal(view.living.get(b.id).advancedBud, i === 1);
    assert.equal(find(view).count, i === 1 ? 1 : 0);
    assert.ok(
      view.population.every((p) => !p.shape),
      'finding advanced buds should not unpack recorded meshes',
    );
  }
});

test('missing rosters remain readable but unsupported, unordered or invalid body slots fail', async (t) => {
  const w = await basin(t, 144);
  w.population[0].massPoints[0].deferredRole = 0;
  assert.equal(find(w).count, 0);
  const { packet } = packView(w);
  assert.ok(!('advancedBuds' in packet));
  const legacy = unpackDisplay(packet);
  assert.equal(legacy.hasAdvancedBuds, false);
  assert.equal(find(legacy).count, 0);
  for (const advancedBuds of [[], [0]]) {
    assert.throws(() => unpackRecording({ ...packet, advancedBuds }), /Invalid advanced bud roster/);
  }
  const current = { ...packet, meta: { ...packet.meta, rules: 145 } };
  assert.equal(unpackRecording(current).hasAdvancedBuds, false);
  for (const advancedBuds of [
    null,
    {},
    [0, 0],
    [1, 0],
    [-1],
    [0.5],
    ['0'],
    [null],
    [w.population.length],
    Array(w.population.length + 1).fill(0),
  ]) {
    assert.throws(() => unpackRecording({ ...current, advancedBuds }), /Invalid advanced bud roster/);
  }
});
