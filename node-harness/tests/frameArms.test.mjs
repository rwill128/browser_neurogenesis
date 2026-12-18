import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { frameSite, FRAME_RULES } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { armRank, armSite, inspectArms, armCaption } from '../../sim-server/public/observatory/frameArms.mjs';
import { bodyComparison } from '../../sim-server/public/observatory/development.mjs';
import { frameBits, readFrameSite, readImpact, validCellFlags } from '../../sim-server/public/observatory/impactView.mjs';
import { filters, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  packView, unpackRecording, unpackView, validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';

function twoArms(id, mirror = true, bend = 0) {
  const sign = mirror ? -1 : 1;
  const sites = [0, 17, 18, 33 * sign, 34 * sign];
  const blueprintPoints = sites.map((frameSite, i) => ({ frameSite, policyLocus: 'locus/' + id + '/' + i }));
  const positions = [[0, 0], [5, 0], [10, 0], [0, 5], [bend, 10]];
  const massPoints = positions.map(([x, y], i) => ({ pos: { x, y }, policyOrigin: blueprintPoints[i].policyLocus }));
  const springs = [[0,1], [1,2], [0,3], [3,4]].map(([i,j]) => ({ p1: massPoints[i], p2: massPoints[j] }));
  return { id, generation: 1, observation: { regionId: 0 }, blueprintPoints, massPoints, springs };
}

test('reflection and twofold rotation follow inherited tissue through reindexing and loss', () => {
  const b = twoArms(12), r = twoArms(15, false);
  assert.ok(armRank(b, 'mirroredArms') > 0);
  assert.ok(armRank(r, 'radialArms') > 0);
  assert.equal(armRank(b, 'radialArms'), 0);
  assert.equal(armRank(r, 'mirroredArms'), 0);
  b.massPoints.reverse();
  assert.equal(armSite(b.blueprintPoints, b.massPoints[0], 0), -34);
  assert.deepEqual(inspectArms(b), { total: 4, arms: 2, reflected: true, surviving: 4, linked: 2 });
  b.massPoints[0].policyOrigin = 'dev/site-12-0/1/0/0/tip/1/12_locus/12/4';
  assert.equal(armRank(b, 'mirroredArms'), 0);
  assert.equal(inspectArms(b).surviving, 3);
  b.massPoints[0].policyOrigin = b.blueprintPoints[4].policyLocus;
  b.massPoints[0].detached = true;
  assert.equal(armRank(b, 'mirroredArms'), 0);
  b.massPoints[0].detached = false;
  const lastLink = b.springs.pop();
  assert.equal(armRank(b, 'mirroredArms'), 0);
  assert.equal(inspectArms(b).linked, 1);
  b.springs.push(lastLink);
  b.blueprintPoints[4].frameSite = -42; // A fork cannot stand in for a second arm.
  assert.equal(inspectArms(b).arms, 2);
  assert.equal(armRank(b, 'mirroredArms'), 0);
  b.massPoints.pop();
  assert.equal(inspectArms(b).linked, 0);
  assert.equal(inspectArms(b).surviving, 4);
});

test('rank the current pose, hold a choice and cycle with an ID tie-break and regional limit', () => {
  const population = [twoArms(0,true,8), twoArms(99), twoArms(31), twoArms(30,false)];
  const w = { population, living: new Map(population.map(b => [b.id,b])) };
  const find = (id, next = true) => observeLife(w, 'mirroredArms', 0, id, next).body?.id;
  assert.equal(find(null), 31);
  assert.equal(find(31), 99);
  assert.equal(find(99), 0);
  assert.equal(find(0), 31);
  population[2].massPoints[4].pos.x = 10;
  assert.equal(find(31,false), 31);
  assert.equal(find(null), 99);
  population[1].observation.regionId = 1;
  assert.equal(find(null), 0);
  assert.equal(observeLife(w,'radialArms').body.id, 30);
  assert.equal(observeLife(w,'mirroredArms',1).count, 1);
  assert.equal(observeLife({ population },'mirroredArms',0,0,true).body.id,31);
  assert.deepEqual(filters.slice(1,3).map(row => row[1]), ['Mirrored arms','Radial arms']);
});

test('every material address survives Float32 alongside every contact level at the largest role code', () => {
  const high = nodeNames.length * 4 - 1;
  assert.ok(high < 64);
  for (let site = -143; site <= 143; site++) {
    if (!frameSite(site)) continue;
    for (let i = -1; i <= 255; i++) {
      const f = Math.fround(high + (i+1)/512 + frameBits(site));
      assert.equal(f | 0, high);
      assert.equal(readFrameSite(f), site);
      assert.equal(readImpact(f), i < 0 ? undefined : i/255);
      assert.equal(validCellFlags(f, nodeNames.length, FRAME_RULES), true);
      assert.equal(validCellFlags(f, nodeNames.length, FRAME_RULES-1), false);
    }
  }
  for (const f of [frameBits(1), frameBits(-144), frameBits(18) + 257/512, 1/524288])
    assert.equal(validCellFlags(f, nodeNames.length, FRAME_RULES), false);
});

test('real founders agree in local, reused, lazy and file views without affecting legacy packets', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-arms-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const w = await createBasin({ gpu:false, seed:1321, habitat:'basin', scale:1, rules:FRAME_RULES });
  t.after(() => w.dispose());
  const id = observeLife(w,'mirroredArms').body.id;
  const b = w.living.get(id);
  const { packet } = packView(w, id);
  validateReviewGeometry(packet);
  assert.throws(() => validateReviewGeometry({ ...packet, meta: { ...packet.meta, frameSites: undefined } }), /Invalid cell/);
  const live = unpackView(packet);
  const recording = unpackRecording(structuredClone(packet));
  const path = join(dir, 'frames.ngv');
  const writer = await openReviewWriter(path);
  try {
    await writer.capture(w);
    await writer.finish();
  } finally {
    await writer.abort();
  }
  const file = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await file.frame(0);
  for (const v of [live, recording, view]) {
    assert.equal(v.hasFrameArms, true);
    for (const key of ['mirroredArms','radialArms']) {
      const expected = observeLife(w,key), actual = observeLife(v,key);
      assert.ok(expected.count > 0);
      assert.equal(actual.count, expected.count);
      assert.equal(actual.body.id, expected.body.id);
    }
    assert.equal(observeLife(v,'impact').count,0);
  }
  assert.ok(view.population.every(body => !body.shape));
  const data = (await detail(id)).development;
  assert.deepEqual(data.arms,inspectArms(b));
  assert.match(armCaption(data.arms,true), /Mirror pattern.*2 arms in the plan/);
  const html = () => bodyComparison(view.living.get(id),data,nodeNames,true);
  data.planChange = { repeat:{ row:2, copies:2, stretch:1.1, bend:-0.17 } };
  assert.match(html(), /One change reshaped 2 arms at row 2/);
  data.planChange.repeat.row = '<b>';
  assert.doesNotMatch(html(), /One change reshaped/);
  const before = observeLife(live,'mirroredArms').count;
  b.massPoints.find((p,i) => armSite(b.blueprintPoints,p,i) === 0).policyOrigin = undefined;
  unpackView(packView(w,id,live.buffers).packet,live);
  assert.equal(observeLife(live,'mirroredArms').count,before-1);
  assert.equal(observeLife(recording,'mirroredArms').count,before);
  const old = await createBasin({ gpu:false, seed:1321, scale:1, rules:FRAME_RULES-1 });
  t.after(() => old.dispose());
  const oldPacket = packView(old,old.population[0].id).packet;
  assert.equal(oldPacket.meta.frameSites, undefined);
  assert.equal(oldPacket.detail.development.arms, undefined);
  validateReviewGeometry(oldPacket);
  assert.equal(unpackView(oldPacket).hasFrameArms,false);
  oldPacket.meta.rules = FRAME_RULES;
  assert.equal(unpackRecording(oldPacket).hasFrameArms,false);
});

test('a second condition preserves arm ordering, location, ID cycling and the live mesh', () => {
  const population = [twoArms(0, true, 8), twoArms(5), twoArms(7), twoArms(12, false)];
  const world = { population, living: new Map(population.map(b => [b.id, b])) };
  for (const [i,b] of population.entries()) b.arrivalRoute = [6, 2, 6, 6][i];
  for (const [first, second] of [['localChild', 'mirroredArms'], ['mirroredArms', 'localChild']]) {
    const pick = (id, next) => observeLife(world, first, 0, id, next, second);
    assert.equal(pick().count, 2);
    assert.equal(pick().body.id, 7);
    assert.equal(pick(7, false).body.id, 7);
    assert.equal(pick(7, true).body.id, 0);
    assert.equal(pick(0, true).body.id, 7);
  }
  population[2].observation.regionId = 1;
  assert.equal(observeLife(world, 'localChild', 0, null, false, 'mirroredArms').body.id, 0);
  assert.equal(observeLife(world, 'viaSeed', null, null, false, 'viaSeed').count, 4);
  assert.equal(observeLife(world, 'mirroredArms', null, null, false, 'radialArms').count, 0);
  population[0].massPoints[3].detached = true;
  assert.equal(observeLife(world, 'mirroredArms', 0, null, false, 'viaSeed').body.id, 5);
});
