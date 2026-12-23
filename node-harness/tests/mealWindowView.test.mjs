import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { foodDetail, startFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';
import { foodPanel } from '../../sim-server/public/observatory/foodView.mjs';

const panel = w => foodPanel(w,w.living.get(3),(k,v) => k+' '+v);
function sample() {
  const body = {id:3};
  const last = {sight:12,contact:16,bite:19,eye:2,mouth:5,gap:3.25,views:3,choices:2,strokes:1,
    detritus:false,bearing:false};
  return {rules:123,tick:20,width:100,height:80,buffers:[],selectedId:3,living:new Map([[3,body]]),
    foodHistory:{since:10,seen:8,prior:3,same:1,unseen:1,
      last:{sight:12,bite:19,light:.2,signal:.5,detritus:false,amount:5},
      window:{advance:2,arrival:1,late:1,blind:1,energy:[10,11.25,9,.001],last}}};
}

test('a later first bite can follow a touch before, on or after the first sighting', () => {
  const w = sample(), a = w.foodHistory.window.last;
  const text = panel(w);
  assert.match(text,/Before contact<\/th>[\s\S]*?2<\/td>\s*<td>10\.00/);
  assert.match(text,/No sighting<\/th>[\s\S]*?&lt;0\.01/);
  assert.match(text,/Energy includes repeat bites/);
  assert.match(text,/Nearest mouth at sight 3\.25 apart/);
  assert.match(text,/4 ticks from first sight/);
  assert.match(text,/In sight<\/dt><dd>3[\s\S]*New commands<\/dt><dd>2[\s\S]*With effort<\/dt><dd>1/);
  assert.match(text,/7 ticks after sight/);
  Object.assign(a,{contact:12,gap:-.25,views:0,choices:0,strokes:0});
  assert.match(panel(w),/0\.25 overlap/);
  assert.doesNotMatch(panel(w),/New commands/);
  a.contact=11;
  assert.match(panel(w),/Touch · Mouth 5[\s\S]*t11[\s\S]*Sight · Eye 2[\s\S]*t12/);
  Object.assign(a,{sight:null,eye:null,gap:null,detritus:true,bite:20});
  assert.match(panel(w),/Latest catch[\s\S]*Remains[\s\S]*None[\s\S]*Earlier catch/);
  assert.doesNotMatch(panel(w),/Nearest mouth|New commands/);
});

test('a displayed command comparison is linked by identity, never by coincident times', () => {
  const w = sample(), r = w.foodHistory;
  Object.assign(r,{compared:1,changed:1,bearing:{tick:12,bite:19,amount:5,eye:2,eyes:1,cell:4,motors:1,
    jet:false,detritus:false,actual:1,reversed:1,angle:0,reversedAngle:Math.PI,direction:0,shift:2,signal:.5}});
  assert.match(panel(w),/Different particle from the latest catch/);
  r.window.last.bearing=true;
  assert.match(panel(w),/Same particle as the latest catch/);
  r.bearing.tick++;
  assert.doesNotMatch(panel(w),/Same particle as the latest catch/);
  delete r.window;
  assert.match(panel(w),/Eaten on a later tick 3/);
  assert.doesNotMatch(panel(w),/latest catch|Before contact/i);
});

test('invalid or incomplete timing falls back to the legacy observation without inventing a contact', () => {
  for (const fields of [{energy:[10,10,9]}, {advance:3}, {energy:[10,Infinity,9,0]}, {blind:0,late:2},
    ...[{gap:NaN},{contact:20},{eye:'<img>'},{choices:5},{strokes:3},{views:0},{views:5},{mouth:0},
      {bite:21},{sight:10},{sight:null},{bearing:'yes'}].map(last=>({last}))]) {
    const w = sample(), data = w.foodHistory.window;
    if (fields.last) Object.assign(data.last,fields.last);
    else Object.assign(data,fields);
    assert.match(panel(w),/Eaten on a later tick 3/);
    assert.doesNotMatch(panel(w),/Latest catch|<img>|NaN|Infinity/);
  }
});

test('live and recorded panels agree across a join, repeated payments and backward seeks', () => {
  const eye = {nodeType:NodeType.EYE,eyeIrradiance:.2,eyeTransmission:.5};
  const m = {nodeType:NodeType.EATER,pos:{x:97,y:5},radius:2}, p = {pos:{x:4,y:5},radius:1};
  const b = {id:3,massPoints:[eye,m]}, grid = [];
  const w = {rules:123,tick:10,width:100,height:80,living:new Map([[3,b]]),
    state:{spatialGrid:grid,get simulationStep(){return w.tick;}}};
  assert.ok(startFoodHistory(w));
  const o = grid.observeFood;
  w.tick=11;
  o.sight(b,eye,p);
  const before = structuredClone(foodDetail(w,b));
  w.tick=12;
  m.pos.x=1;
  o.contact(b,m,p);
  w.tick=13;
  o.bite(b,m,p,1);
  w.tick=14;
  o.bite(b,m,p,3);
  const view = {...w,buffers:[],selectedId:3,foodHistory:structuredClone(foodDetail(w,b))};
  assert.equal(panel(w),panel(view));
  assert.match(panel(w),/Nearest mouth at sight 4\.00 apart/);
  assert.match(panel(w),/1 tick from first sight/);
  assert.match(panel(w),/4\.00<\/td>/);
  assert.match(panel(w),/Gap 7\.0 → 3\.0/);
  assert.match(panel(w),/First bite 1\.00 energy/);
  Object.assign(view,{tick:11,foodHistory:before});
  assert.doesNotMatch(panel(view),/Latest catch|New commands|Gap /);
});

test('the inspected contact distinguishes a mouth link from a cell with the same index', () => {
  const w=sample();
  w.rules=193;
  Object.assign(w.foodHistory.window.last,{link:true,gap:null});
  assert.match(panel(w),/Touch · Mouth link 5/);
  assert.match(panel(w),/Nearest mouth cell at sight No mouth cell/);
});
