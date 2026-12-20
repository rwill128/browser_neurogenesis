import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { NodeType, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { DIRECTIONAL_RULES } from '../../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { EYE_REACH } from '../../sim-server/public/observatory/dimensions.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { inspectEyes } from '../../sim-server/public/observatory/receptorView.mjs';
import { splitSightPair } from '../../sim-server/public/observatory/splitSight.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const find = w => observeLife(w, 'splitSight');
const rules = DIRECTIONAL_RULES;
const eye = (x, y, d = 0, direction = 0) => ({
  nodeType:NodeType.EYE, eyeTargetType:EyeTargetType.PARTICLE, seesTarget:true, eyeSeedCoat:-1,
  eyeScanX:x, eyeScanY:y, nearestTargetMagnitude:d/EYE_REACH, nearestTargetDirection:direction,
  eyeIrradiance:.1, eyeTransmission:.2, pigmentReady:.5, eyeAxisX:0, eyeAxisY:0,
});
const world = (...massPoints) => ({ rules, width:1200, height:880, population:[
  { id:0, massPoints, surfaceGenes:{ sensitivity:.5, directionality:0 } },
] });
function pair(w) {
  return splitSightPair(inspectEyes(w.population[0], rules).eyes, w.width, w.height);
}

test('project both completed rays across the actual joins and allow a seed with loose food', () => {
  assert.equal(new Map(new Map(filterGroups).get('Feeding')).get('splitSight'), 'Eyes on different targets');
  const a = eye(1197, 880, 3), b = eye(4, 0, 4, Math.PI);
  a.pos = {x:40,y:40};
  b.pos = {x:80,y:80};
  b.eyeSeedCoat = 0;
  const w = world(a,b);
  assert.equal(find(w).count, 0, 'two bearings, same spot');
  b.eyeScanX += .75;
  b.eyeScanY = .5;
  assert.equal(find(w).count, 0);
  assert.equal(pair(w), undefined);
  b.eyeScanX = 5;
  b.eyeScanY = 0;
  assert.equal(find(w).count, 1, 'exactly one unit');
  const {a:left,b:right,distance} = pair(w);
  assert.deepEqual([left.cell, right.cell, right.target, distance], [1,2,2,1]);
  assert.equal(observeLife(w, 'seedSight', null, null, false, 'splitSight').count, 1);
  b.eyeScanX = 604;
  assert.equal(find(w).count, 1, 'do not wrap at the unscaled basin width');
  w.rules--;
  assert.equal(find(w).count, 0);
});

test('two live eyes of one type need valid readings, even when neither lies far from the first spot', () => {
  const a = eye(10,10), b = eye(9.4,10), c = eye(10.6,10);
  for (const p of [a,b,c]) p.eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
  const w = world(a,b,c);
  assert.equal(find(w).count, 1);
  assert.deepEqual([pair(w).a.cell, pair(w).b.cell], [2,3]);
  for (const patch of [
    { eyeTargetType:EyeTargetType.PARTICLE }, { nodeType:NodeType.EATER }, { detached:true },
    { seesTarget:false }, { eyeScanX:undefined }, { eyeScanY:NaN }, { eyeTransmission:.02 },
    { eyeIrradiance:0 }, { nearestTargetMagnitude:1.1 }, { nearestTargetDirection:4 },
  ]) assert.equal(find(world(a,b,{ ...c,...patch })).count, 0);
  const { eyes } = inspectEyes(w.population[0], rules);
  assert.equal(splitSightPair([eyes[1], { ...eyes[2], cell:2 }], w.width, w.height), undefined);
  assert.equal(splitSightPair(eyes, 0, w.height), undefined);
});

test('natural readings survive worker, recording and checkpoint views without shifting food history or stale bits', async t => {
  const w = await createBasin({ rules, seed:15, habitat:'basin', scale:1, gpu:false });
  t.after(() => w.dispose());
  const n = w.population.length, step = Math.ceil(n/8);
  assert.equal(activityBytes(n,rules) - activityBytes(n,rules-1),step);
  const dir = await mkdtemp(join(tmpdir(), 'split-sight-'));
  t.after(() => rm(dir,{ recursive:true, force:true }));
  const path = join(dir,'eyes.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  w.step();
  await writer.capture(w);
  await writer.finish();
  const expected = w.population.filter(b => splitSightPair(inspectEyes(b,rules)?.eyes,w.width,w.height)).map(b => b.id);
  assert.ok(expected.length > 0);
  assert.equal(find(w).count,expected.length);
  const { packet, transfer } = packView(w, expected[0]);
  const live = unpackDisplay(structuredClone(packet,{ transfer }));
  const film = await openReview(new Blob([await readFile(path)]));
  for (const view of [live, (await film.frame(1)).view]) {
    assert.ok(view.hasSplitSight && view.hasMapChanges && view.hasSeenMeal && view.hasBearingShift);
    assert.deepEqual(view.population.filter(b => b.splitSight).map(b => b.id),expected);
    assert.equal(find(view).count,expected.length);
    for (const key of ['seenMeal','bearingShift','imageChange','poseChange'])
      assert.equal(observeLife(view,key).count,observeLife(w,key).count);
  }
  assert.ok(splitSightPair(live.development.vision.eyes, live.width, live.height));
  assert.equal(find((await film.frame(0)).view).count,0);
  const back = (await film.frame(1)).view;
  assert.equal(find(back).count,expected.length);
  assert.ok(back.population.every(b => b.shape === null), 'finder did not decode meshes');
  const frozen = Object.create(w, { step:{value:undefined} });
  const compact = packView(frozen,null,live.buffers).packet;
  assert.equal(compact.counts.activities,packet.counts.activities - 2*step);
  unpackDisplay(compact,live);
  assert.ok(live.hasSplitSight && !live.hasSeenMeal && !live.hasBearingShift);
  assert.equal(find(live).count,expected.length);
  const legacy = Object.create(w,{ rules:{value:rules-1} });
  unpackDisplay(packView(legacy,null,live.buffers).packet,live);
  assert.equal(live.hasSplitSight,false);
  assert.ok(live.population.every(b => b.splitSight === false));
  assert.equal(find(live).count,0);
  const empty = Object.create(frozen,{population:{value:[]},living:{value:new Map()}});
  unpackDisplay(packView(empty,null,live.buffers).packet,live);
  assert.equal(find(live).count,0);
  unpackDisplay(packView(frozen,null,live.buffers).packet,live);
  assert.equal(find(live).count,expected.length);
});
