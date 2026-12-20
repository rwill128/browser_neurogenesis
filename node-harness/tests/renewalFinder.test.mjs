import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { filterGroups, observeLife, pastLifespan } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const key = 'pastLifespan';
const find = (w, current, advance, also) => observeLife(w, key, null, current, advance, also);

test('rank by living cells at their original limit, cycle ties by ID and skip unpaid bodies', () => {
  assert.ok(filterGroups.find(([name]) => name === 'Body plan')[1]
    .some(([k, label]) => k === key && label === 'Cells past their original lifespan'));
  const old = { ageTicks: 50, maxAgeTicks: 50, renewedTicks: .5 };
  const alive = (id, n) => ({ id, activityFlags: 0, generation: 0, energyCostFromRenewal: 2,
    massPoints: Array.from({ length: n }, () => ({ ...old })) });
  const a = alive(6, 2), b = alive(3, 1), c = alive(2, 1), lost = alive(1, 0);
  b.reefGrips = 1;
  lost.massPoints.push({ ...old, ageTicks: 49 }, { ...old, detached: true },
    { ...old, renewedTicks: 0 }, { ...old, ageTicks: 51 });
  const unpaid = { id: 4, activityFlags: 0, get massPoints() { assert.fail('unpaid tissue was scanned'); } };
  const w = { rules: 143, population: [a, b, c, lost, unpaid] };
  assert.equal(find(w).count, 3);
  assert.equal(find(w).body, a);
  assert.equal(find(w, 6, true).body, c);
  assert.equal(find(w, 2, false).body, c);
  assert.equal(find(w, 2, true).body, b);
  assert.equal(find(w, 3, true).body, a);
  assert.equal(find(w, null, false, 'grip').body, b);
  assert.equal(observeLife(w, 'grip', null, null, false, key).body, b);
  assert.equal(find(w, null, false, key).count, 3);
  a.massPoints.length = 0;
  assert.equal(find(w, 6).body, c);
  assert.equal(find({ ...w, rules: 142 }).count, 0);
});

test('paid renewal in a real aging step agrees live, transferred, on proxy reuse and on film seeks', async t => {
  const w = await createBasin({ rules: 143, seed: 1321, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-renewal-finder-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'aging.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const b = observeLife(w, 'mirroredArms').body;
  b.surfaceGenes.renewal = .9;
  b.surfaceGenes.recycling = .8;
  for (const p of b.massPoints.slice(0, 2)) Object.assign(p, { ageTicks: 4000, maxAgeTicks: 4001, reclaim: .8 });
  assert.equal(find(w).count, 0);
  const empty = packView(w).packet;
  assert.deepEqual(empty.renewalCounts, []);
  await writer.capture(w);
  w.step();
  assert.equal(find(w).body, b);
  const { packet, transfer } = packView(w);
  assert.deepEqual(packet.renewalCounts, [w.population.indexOf(b), 2]);
  const frame = structuredClone(packet, { transfer });
  const display = unpackDisplay(frame);
  for (const v of [w, display, unpackRecording(frame)]) {
    assert.equal(find(v).count, 1);
    assert.equal(find(v).body.id, b.id);
    assert.equal(pastLifespan(find(v).body), 2);
    assert.equal(find(v, null, false, 'mirroredArms').body.id, b.id);
    assert.equal(observeLife(v, 'mirroredArms', null, null, false, key).body.id, b.id);
    assert.equal(find(v, null, false, 'radialArms').count, 0);
  }
  for (const f of [empty, frame, { ...frame, renewalCounts: undefined }, frame]) {
    const v = unpackDisplay(f, display);
    assert.equal(v.hasRenewalCounts, f.renewalCounts !== undefined);
    assert.equal(find(v).count, f === frame ? 1 : 0);
    assert.equal(v.living.get(b.id).pastLifespan, f === frame ? 2 : 0);
  }
  await writer.capture(w);
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view, detail } = await movie.frame(i);
    assert.equal(view.hasRenewalCounts, true);
    assert.equal(find(view).count, i);
    assert.ok(view.population.every(p => !p.shape));
    const receipt = (await detail(b.id)).development.membrane.basal.renewal;
    assert.equal(view.living.get(b.id).pastLifespan, receipt.beyond);
  }
});

test('missing renewal counts are distinct from a malformed roster or an unsupported ruleset', async t => {
  const w = await createBasin({ rules: 142, seed: 1321, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  const { packet } = packView(w);
  assert.ok(!('renewalCounts' in packet));
  const legacy = unpackDisplay(packet);
  assert.equal(legacy.hasRenewalCounts, false);
  assert.equal(find(legacy).count, 0);
  for (const renewalCounts of [[], [0, 1]])
    assert.throws(() => unpackRecording({ ...packet, renewalCounts }), /Invalid renewal roster/);
  const current = { ...packet, meta: { ...packet.meta, rules: 143 } };
  assert.equal(unpackRecording(current).hasRenewalCounts, false);
  for (const renewalCounts of [null, {}, [0], [-1, 1], [0, 0], [0, .2], [0, '1'], ['0', 1],
    [0, w.population[0].massPoints.length + 1], [0, 1, 0, 1], [1, 1, 0, 1], [w.population.length, 1]])
    assert.throws(() => unpackRecording({ ...current, renewalCounts }), /Invalid renewal roster/);
});
