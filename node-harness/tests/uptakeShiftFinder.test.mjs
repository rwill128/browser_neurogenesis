import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { UPTAKE_RULES as rules } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { BEARING_WINDOW, hasUptakeShift, startFoodHistory, stopFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const find = w => observeLife(w, 'uptakeShift');

test('an observed intake comparison reaches the finder on live, worker and recorded frames', async t => {
  assert.equal(new Map(new Map(filterGroups).get('Feeding')).get('uptakeShift'), 'Intake changed a command');
  const w = await createBasin({ seed:15, scale:1, habitat:'basin', rules, gpu:false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(),'uptake-shift-'));
  t.after(() => rm(dir,{ recursive:true, force:true }));
  const path = join(dir,'shift.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  assert.ok(startFoodHistory(w));
  while (w.tick < 93) w.step();
  await writer.capture(w);
  w.step();
  await writer.capture(w);
  await writer.finish();
  const id = 41, b = w.living.get(id);
  assert.ok(hasUptakeShift(w,b) && w.population.indexOf(b) >= 8);
  const { packet, transfer } = packView(w,id);
  const live = unpackDisplay(structuredClone(packet,{transfer}));
  const film = await openReview(new Blob([await readFile(path)]));
  const sample = await film.frame(1);
  const event = live.foodHistory.uptake;
  assert.ok(event.tick === w.tick && event.amount > 0 && event.shift >= .05);
  assert.deepEqual((await sample.detail(id)).foodHistory.uptake,event);
  for (const v of [w,live,sample.view]) {
    assert.equal(find(v).body.id,id);
    assert.equal(find(v).count,1);
    assert.equal(observeLife(v,'seenMeal',null,null,false,'uptakeShift').count,0);
    if (v === w) continue;
    assert.ok(v.hasUptakeShift && v.hasBearingShift && v.hasSeenMeal);
    assert.deepEqual(v.population.filter(a => a.uptakeShift).map(a => a.id),[id]);
    for (const key of ['bearingShift','seenMeal','splitSight'])
      assert.equal(observeLife(v,key).count,observeLife(w,key).count);
  }
  assert.ok(sample.view.population.every(a => a.shape === null), 'no mesh reads to find a recorded match');
  assert.equal(find((await film.frame(0)).view).count,0);
  assert.equal(find((await film.frame(1)).view).body.id,id);
  const at = tick => Object.create(w,{ tick:{ value:tick } });
  assert.equal(find(at(w.tick-1)).count,0);
  assert.equal(find(at(w.tick+BEARING_WINDOW-1)).count,1);
  assert.equal(find(at(w.tick+BEARING_WINDOW)).count,0);

  // An archive conversion has geometry but no live observation window.
  const frozen = Object.create(w,{ step:{ value:undefined } });
  unpackDisplay(packView(frozen,null,live.buffers).packet,live);
  assert.equal(live.hasUptakeShift,false);
  assert.equal(live.hasBearingShift,false);
  assert.ok(live.hasSplitSight && live.population.every(a => a.uptakeShift === false));
  stopFoodHistory(w);
  unpackDisplay(packView(w,null,live.buffers).packet,live);
  assert.equal(live.hasUptakeShift,true);
  assert.equal(find(live).count,0);
  assert.equal(find(sample.view).body.id,id);
});

test('only R116 with food history adds a plane, preserving R115 counts and flags', async t => {
  const w = await createBasin({ seed:15, scale:1, rules:rules-1, gpu:false });
  t.after(() => w.dispose());
  const n = w.population.length, step = Math.ceil(n/8);
  const base = activityBytes(n,rules-1,false);
  assert.equal(activityBytes(n,rules,false),base);
  assert.equal(activityBytes(n,rules-1),base+2*step);
  assert.equal(activityBytes(n,rules),base+3*step);
  assert.equal(activityBytes(0,rules),0);
  const v = unpackDisplay(packView(w).packet);
  assert.ok(v.hasBearingShift && v.hasSeenMeal && !v.hasUptakeShift);
  v.population[0].uptakeShift = true;
  assert.equal(find(v).count,0);
});
