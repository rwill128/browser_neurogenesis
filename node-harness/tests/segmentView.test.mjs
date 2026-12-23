import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { LONG_SEGMENT_RULES, MAX_SECTIONS, SEGMENT_RULES as rules } from '../../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { armRank, materialSite } from '../../sim-server/public/observatory/frameArms.mjs';
import { pinnedSegment, segmentLabel, segmentKeys, segmentPanel, segmentRank } from '../../sim-server/public/observatory/segmentView.mjs';
import { readFrameSite, readImpact, readSegmentSite, segmentBits, validCellFlags } from '../../sim-server/public/observatory/impactView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackRecording, unpackView, validateReviewGeometry } from '../../sim-server/public/observatory/viewPacket.mjs';

function specimen(id) {
  const blueprintPoints = [8,16,24,32,40,17,-17,-18,25,-25].map(segmentSite =>
    ({ segmentSite, policyLocus:'locus/' + id + '/' + segmentSite }));
  const massPoints = blueprintPoints.map(({ policyLocus }, i) =>
    ({ policyOrigin:policyLocus, nodeType: i === 0 ? 6 : i === 4 ? 7 : 2 }));
  const springs = [[0,1],[1,2],[2,3],[3,4],[4,8],[0,6],[1,5],[1,6],[6,7],[2,8],[2,9]]
    .map(([i,j]) => ({ p1:massPoints[i], p2:massPoints[j] }));
  return { id, blueprintPoints, massPoints, springs, generation:1, observation:{ regionId:0 } };
}

test('finder and cell markers use surviving spinal and limb links, even after cells change index', () => {
  const b = specimen(5), target = b.massPoints[7];
  assert.equal(segmentLabel(b), '5 segments · 2 pairs');
  assert.equal(armRank(b, 'radialArms'), 0);
  assert.equal(segmentPanel({rules:rules-1}, b), '');
  b.massPoints.reverse();
  assert.equal(pinnedSegment(b, 'segment--18'), target);
  const html = segmentPanel({ rules }, b, 'segment--18');
  assert.match(html, /Cell 3 · Chloroplast · Section 2 tip" aria-pressed="true">3/);
  assert.match(html, /Cell 10 · Eye · Section 1 spine/);
  assert.match(html, /Cell 6 · Jet · Section 5 spine/);
  // Losing the proximal joint also hides the tip, even with a diagonal brace.
  b.springs.splice(7,1);
  assert.equal(segmentRank(b, 'pairedLimbs'), 0);
  assert.equal(pinnedSegment(b, 'segment--18'), undefined);
  assert.doesNotMatch(segmentPanel({rules}, b), /segment--1[78]"/);
  // A broken spine remains in one animal via a brace. Show only the longer part.
  b.springs.splice(2,1);
  assert.equal(segmentLabel(b), '3 segments · 1 pair');
  assert.equal(pinnedSegment(b, 'segment-32'), undefined);
  b.massPoints.at(-1).detached = true;
  assert.equal(segmentLabel(b), '2 segments · 1 pair');
  assert.equal(segmentRank(b, 'segmented'), 0);
  b.massPoints.at(-2).policyOrigin = 'bud/' + b.massPoints.at(-2).policyOrigin;
  assert.equal(pinnedSegment(b, 'segment-16'), undefined);
  assert.equal(segmentLabel(b), '2 segments');
  b.springs.splice(2,1);
  assert.equal(segmentPanel({ rules }, b), '');
});

test('combining filters uses the longest linked run and compares living center tissues at both ends', () => {
  const a = specimen(1), b = specimen(2), c = specimen(3);
  a.massPoints[4].nodeType = a.massPoints[0].nodeType;
  b.springs.splice(3,1);
  c.springs.splice(6,1);
  const population = [c,b,a];
  const world = { rules, population, living:new Map(population.map(b => [b.id, b])) };
  const find = (key, also, current) => observeLife(world, key, 0, current, true, also);
  assert.equal(find('segmented').body, a);
  assert.equal(find('segmented', 'all', a.id).body, c);
  assert.equal(find('distinctEnds').count, 2);
  for (const [first, second] of [['distinctEnds','pairedLimbs'],['pairedLimbs','distinctEnds']]) {
    assert.equal(find(first,second).count, 1);
    assert.equal(find(first,second).body, b);
  }
  assert.equal(find('radialArms','segmented').count, 0);
  assert.equal(observeLife({ ...world, rules:rules-1 }, 'segmented').count, 0);
});

test('a tie between spinal runs favors the one with more pairs and ignores ambiguous addresses', () => {
  const b = specimen(1);
  b.massPoints[2].detached = true;
  assert.equal(segmentLabel(b), '2 segments · 1 pair');
  assert.ok(pinnedSegment(b, 'segment-8'));
  // Slide both intact front sections behind the other two in the inherited order.
  for (const p of b.blueprintPoints)
    if (Math.abs(p.segmentSite) < 24) p.segmentSite += Math.sign(p.segmentSite) * 40;
  assert.equal(segmentLabel(b), '2 segments · 1 pair');
  assert.ok(pinnedSegment(b, 'segment-48'));
  b.blueprintPoints[1].segmentSite = 48;
  assert.equal(segmentLabel(b), '');
});

test('axial addresses preserve role bits and every impact level, disjoint from arm and legacy codes', () => {
  const high = nodeNames.length * 4 - 1;
  for (let n = 1; n <= MAX_SECTIONS; n++) {
    const axis = n * 8;
    for (const site of [axis,axis+1,axis+2,-axis-1,-axis-2]) {
      for (let i = -1; i <= 255; i++) {
        const f = Math.fround(high + (i+1)/512 + segmentBits(site));
        assert.equal(f | 0, high);
        assert.equal(readFrameSite(f), undefined);
        assert.equal(readSegmentSite(f), site);
        assert.equal(readImpact(f), i < 0 ? undefined : i/255);
        assert.equal(validCellFlags(f, nodeNames.length, LONG_SEGMENT_RULES), true);
        assert.equal(validCellFlags(f, nodeNames.length, rules), n <= 24);
        assert.equal(validCellFlags(f, nodeNames.length, rules-1), false);
        assert.equal(validCellFlags(f, nodeNames.length, LONG_SEGMENT_RULES, false), false);
      }
    }
  }
  for (const code of [289,303,424,511]) assert.equal(validCellFlags(code/262144, nodeNames.length, rules), false);
  assert.equal(segmentBits(322)*262144, 503);
  for (const code of [289,303,504,511]) assert.equal(validCellFlags(code/262144, nodeNames.length, LONG_SEGMENT_RULES), false);
  for (const invalid of [-8,11,323,328]) assert.throws(() => segmentBits(invalid));
});

test('Tidelands finder, map and pins agree on live, reused, lazy and recorded geometry', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-spine-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const w = await createBasin({ gpu:false, seed:1321, habitat:'tidelands', scale:4, controller:'adaptive', rules });
  t.after(() => w.dispose());
  const b = observeLife(w, 'pairedLimbs').body;
  const { packet } = packView(w, b.id);
  validateReviewGeometry(packet);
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
  const { view } = await file.frame(0);
  const expected = segmentPanel(w,b);
  assert.match(expected, /linked sections/);
  for (const v of [live, recording, view]) {
    for (const key of segmentKeys) {
      const local = observeLife(w,key), read = observeLife(v,key);
      assert.ok(local.count > 0);
      assert.equal(read.count, local.count);
      assert.equal(read.body.id, local.body.id);
    }
    const match = v.living.get(b.id);
    assert.equal(segmentPanel(v, match), expected);
    if (v !== live) assert.ok(v.population.every(body => !body.shape));
    const pin = pinnedSegment(match, 'segment-8');
    assert.ok(match.massPoints.includes(pin));
  }
  b.massPoints.find((p,i) => materialSite(b.blueprintPoints,p,i)?.segmentSite === 8).policyOrigin = undefined;
  unpackView(packView(w,b.id,live.buffers).packet,live);
  assert.equal(pinnedSegment(live.living.get(b.id),'segment-8'), undefined);
  assert.ok(pinnedSegment(recording.living.get(b.id),'segment-8'));
});

test('a surviving rear stretch keeps its high addresses through a recorded view', async t => {
  const w = await createBasin({gpu:false,seed:1321,scale:4,habitat:'tidelands',controller:'adaptive',rules:LONG_SEGMENT_RULES});
  t.after(()=>w.dispose());
  const b = observeLife(w,'pairedLimbs').body;
  // Simulate an animal whose first sections were lost. Keep every physical
  // connection and organ locus, with the final axial address now at 40.
  const shift = 40 - Math.max(...b.blueprintPoints.map(p=>Math.abs(p.segmentSite)>>3));
  for (const p of b.blueprintPoints) if (p.segmentSite) p.segmentSite+=Math.sign(p.segmentSite)*8*shift;
  const {packet} = packView(w,b.id);
  validateReviewGeometry(packet);
  const recording = unpackRecording(packet);
  const replay = recording.living.get(b.id);
  assert.equal(segmentPanel(recording,replay),segmentPanel(w,b));
  assert.ok(pinnedSegment(replay,'segment-320'));
});
