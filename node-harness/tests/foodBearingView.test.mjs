import test from 'node:test';
import assert from 'node:assert/strict';
import { foodMark, foodPanel } from '../../sim-server/public/observatory/foodView.mjs';
import { BEARING_WINDOW, BITE_MARK_TICKS, foodDetail, startFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const view = { w:400, h:300, x:99, y:5, z:2 };
const body = { id:3 };
const panel = w => foodPanel(w, body, (label,value) => label + ' ' + value);
function recording() {
  return { rules:112, tick:2, width:100, height:80, selectedId:3, buffers:[], living:new Map([[3,body]]),
    foodHistory: { since:0, seen:1, same:0, prior:0, unseen:0, compared:1, changed:1,
      bearing:{ tick:1, eye:2, eyes:1, cell:4, motors:1, jet:false, detritus:false,
        actual:1, reversed:1, angle:0, reversedAngle:Math.PI, direction:0, shift:2, signal:.5,
        mark:{ x:1, y:5 } } } };
}

test('food brackets follow a wrapped particle and retire at the observation or bite limit', () => {
  const w = recording(), r = w.foodHistory;
  assert.match(panel(w), /200.0% of full scale/);
  assert.match(panel(w), /Swimmer 4 at sighting/);
  assert.match(panel(w), /requested push/);
  r.bearing.jet = true;
  assert.match(panel(w), /Jet 4 at sighting/);
  assert.match(panel(w), /exhaust, opposite recoil/);
  w.tick = BEARING_WINDOW;
  assert.deepEqual(foodMark(w,view,body), {x:204, y:150, bitten:false});
  w.tick++;
  assert.equal(foodMark(w,view,body), undefined);
  w.tick = 8;
  Object.assign(r.bearing, {bite:8, amount:22});
  r.prior = 1;
  r.last = {sight:1, bite:8, light:.2, signal:.5, detritus:false, amount:22};
  assert.match(panel(w), /Bite 7 ticks later/);
  w.tick += BITE_MARK_TICKS - 1;
  assert.deepEqual(foodMark(w,view,body), {x:204, y:150, bitten:true});
  w.tick++;
  assert.equal(foodMark(w,view,body), undefined);
  assert.match(panel(w), /Bite 7 ticks later/);
  w.tick = 8;
  w.selectedId = 4;
  assert.equal(foodMark(w,view,body), undefined);
  assert.equal(panel(w), '');
});

test('incomplete or inconsistent comparisons leave a valid loose food panel in older films', () => {
  for (const data of [null, {eye:'<img>'}, {motors:-1}, {tick:3}, {angle:NaN}, {shift:.1},
    {signal:0}, {bite:1,amount:0}, {bite:3,amount:4}, {reversed:1.1}]) {
    const w = recording();
    if (data) Object.assign(w.foodHistory.bearing, data);
    else delete w.foodHistory.bearing;
    assert.match(panel(w), /Particles seen 1/);
    assert.doesNotMatch(panel(w), /Food bearing|<img>/);
    assert.equal(foodMark(w,view,body), undefined);
  }
  const w = recording();
  Object.assign(w.foodHistory.bearing,{actual:0,reversed:0,shift:0});
  w.foodHistory.changed = 0;
  assert.match(panel(w), /Command shift 0% of full scale/);
  assert.equal(panel(w).match(/Idle/g).length,2);
});

test('reading a live bearing never lends out the stored comparison or position', async t => {
  const w = await createBasin({ seed:15, scale:1, rules:112, gpu:false });
  t.after(() => w.dispose());
  assert.ok(startFoodHistory(w));
  w.step();
  const b = w.living.get(32);
  const r = foodDetail(w,b), expected = structuredClone(r);
  assert.equal(r.bearing.eyes, 2);
  assert.ok(r.bearing.mark);
  r.bearing.actual = -1;
  r.bearing.mark.x = Infinity;
  assert.deepEqual(foodDetail(w,b),expected);
});
