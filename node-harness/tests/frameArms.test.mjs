import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { frameSite, FRAME_RULES } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { armRank, armSite, inspectArms, armCaption, repeatedArmLabel } from '../../sim-server/public/observatory/frameArms.mjs';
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

function thornArms(id, mirrored = true) {
  const b = twoArms(id, mirrored);
  for (const [i,p] of b.massPoints.entries()) {
    p.nodeType = i % 2 ? 6 : 0;
    p.thorn = true; // Latent in the eyes and expressed at the tips.
  }
  return b;
}

test('matching arms compare live tissue in order and distinguish fangs from expressed thorns', () => {
  const b = thornArms(4);
  const [, eye, tip] = b.massPoints;
  b.massPoints.reverse();
  assert.equal(repeatedArmLabel(b), '2 arms · Eye → Thorn');
  assert.match(armCaption(inspectArms(b), true, b), /2 arms · Eye → Thorn/);
  assert.equal(repeatedArmLabel(b, 'thornArms'), '2 arms · Eye → Thorn');
  tip.thorn = false;
  assert.equal(armRank(b, 'matchingArms'), 0);
  assert.equal(armRank(b, 'thornArms'), 0);
  // Two thorns in different positions do not qualify.
  eye.nodeType = 0;
  assert.equal(armRank(b, 'thornArms'), 0);
  tip.thorn = true;
  assert.equal(armRank(b, 'matchingArms'), 0);
  assert.ok(armRank(b, 'thornArms') > 0);
  assert.match(armCaption(inspectArms(b), true, b), /2 arms · Thorn at link 2/);
  tip.detached = true;
  assert.equal(armRank(b, 'thornArms'), 0);
  tip.detached = false;
  eye.nodeType = 6;
  b.springs.pop();
  assert.equal(armRank(b, 'matchingArms'), 0);
  assert.equal(armRank(b, 'thornArms'), 0);
});

test('a fork matches only another fork connected to the corresponding support', () => {
  const b = thornArms(5);
  for (const [i,site] of [[2,27],[4,-43]]) {
    const support = b.massPoints[i], policyOrigin = 'locus/fork/' + i;
    support.nodeType = 5;
    const p = { nodeType: 0, thorn: true, policyOrigin };
    b.blueprintPoints.push({frameSite:site, policyLocus:policyOrigin});
    b.massPoints.push(p);
    b.springs.push({ p1:support, p2:p });
  }
  assert.equal(repeatedArmLabel(b), '2 arms · Eye → Swimmer → Thorn (fork)');
  assert.equal(repeatedArmLabel(b, 'thornArms'), '2 arms · Eye → Swimmer → Thorn (fork)');
  b.springs.at(-1).p1 = b.massPoints[2]; // A brace from the opposite arm is insufficient.
  assert.equal(repeatedArmLabel(b), '2 arms · Eye → Swimmer');
  assert.equal(armRank(b, 'thornArms'), 0);
  b.springs.at(-1).p1 = b.massPoints[4];
  b.blueprintPoints.at(-1).frameSite = -35;
  assert.equal(armRank(b, 'thornArms'), 0);
});

test('rank intact high-order repeats first and combine with pose filters in either order', () => {
  const star = thornArms(50, false);
  for (let ray = 3; ray <= 8; ray++) {
    let parent = star.massPoints[0];
    const angle = (ray - 1) * Math.PI / 4;
    for (let row = 1; row <= 2; row++) {
      const frameSite = ray * 16 + row, policyOrigin = 'locus/' + frameSite;
      const pos = { x: row * 5 * Math.cos(angle), y: row * 5 * Math.sin(angle) };
      const p = { nodeType: row === 1 ? 6 : 0, thorn: true, pos, policyOrigin };
      star.blueprintPoints.push({ frameSite, policyLocus: policyOrigin });
      star.massPoints.push(p);
      star.springs.push({ p1:parent, p2:p });
      parent = p;
    }
  }
  const world = { population: [thornArms(1), thornArms(2, false), star] };
  assert.equal(repeatedArmLabel(star), '8 arms · Eye → Thorn');
  for (const key of ['matchingArms', 'thornArms']) {
    assert.equal(observeLife(world, key).body, star);
    assert.equal(observeLife(world, key, null, 50, true).body.id, 1);
    for (const [k,extra] of [[key,'radialArms'],['radialArms',key]]) {
      const match = observeLife(world, k, null, null, false, extra);
      assert.equal(match.count, 2);
      assert.equal(match.body, star);
    }
    assert.equal(observeLife(world, 'mirroredArms', null, null, false, key).body.id, 1);
  }
});

for (const rules of [181, 182]) test('R' + rules + ' repeated tissues and weapons agree in live, pooled and lazy views', async (t) => {
  const w = await createBasin({ gpu:false, seed:1321, habitat:'tidelands', scale:4, rules, controller:'adaptive' });
  t.after(() => w.dispose());
  const { packet } = packView(w, 0);
  const live = unpackView(packet);
  const recording = unpackRecording(structuredClone(packet));
  for (const key of ['matchingArms', 'thornArms']) {
    const expected = observeLife(w, key);
    assert.ok(expected.count > 0);
    for (const view of [live, recording]) {
      const actual = observeLife(view, key);
      assert.equal(actual.count, expected.count);
      assert.equal(actual.body.id, expected.body.id);
      assert.equal(repeatedArmLabel(actual.body, key), repeatedArmLabel(expected.body, key));
    }
  }
  assert.ok(recording.population.every(body => !body.shape));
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

test('the same two tissues on every fork are both visible in either finder', () => {
  const b = thornArms(6);
  for (const [i,site] of [[1,26],[3,-42]]) {
    const policyOrigin = 'locus/fork/' + i;
    const p = { nodeType: 0, thorn: false, policyOrigin };
    b.blueprintPoints.push({frameSite:site, policyLocus:policyOrigin});
    b.massPoints.push(p);
    b.springs.push({ p1:b.massPoints[i], p2:p });
  }
  for (const filter of ['thornArms','matchingArms'])
    assert.equal(repeatedArmLabel(b,filter), '2 arms · Eye → Thorn + Fang (fork)');
  b.massPoints.at(-1).nodeType = 1;
  assert.equal(repeatedArmLabel(b), '2 arms · Eye → Thorn');
});
