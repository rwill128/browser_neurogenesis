import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { foodDetail } from '../../sim-server/public/observatory/foodHistory.mjs';
import { mealLessonPanel } from '../../sim-server/public/observatory/mealLessonView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const find = w => observeLife(w,'mealLesson');
const panel = (w,id) => mealLessonPanel(w,w.living.get(id));
async function basin(t,seed,rules=134) {
  const w = await createBasin({seed,scale:1,habitat:'basin',rules,gpu:false});
  t.after(() => w.dispose());
  return w;
}

test('a meal comparison survives worker transfer and seeks with the independent Learning filter',async t => {
  assert.equal(new Map(new Map(filterGroups).get('Learning')).get('mealLesson'),'Meal feedback changed thrust');
  const w = await basin(t,15), id = 10;
  const dir = await mkdtemp(join(tmpdir(),'meal-lesson-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const path = join(dir,'meal.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  packView(w);
  while (w.tick < 30) w.step();
  assert.equal(find(w).count,0);
  assert.equal(panel(w,id),undefined,'the payment precedes the learning update');
  assert.equal(panel(w,43).label,'3.28% shift','small comparisons can still appear on inspection');
  await writer.capture(w);
  w.step();
  const b = w.living.get(id);
  const row = foodDetail(w,b).lesson;
  assert.deepEqual([row.meal,row.tick,row.cell,row.jet,row.motors],[27,31,4,false,2]);
  assert.ok(Math.abs(row.feedback-row.without-row.amount)<1e-10);
  const card = panel(w,id);
  assert.equal(card.label,'5.93% shift');
  assert.match(card.html,/Swimmer 4/);
  assert.match(card.html,/t27.*\+47\.62 energy.*t31/s);
  assert.match(card.html,/Feedback.*\+47\.08.*−0\.55/s);
  assert.match(card.html,/Direction.*30°.*33\.9°/s);
  const {packet,transfer} = packView(w,id);
  const live = unpackDisplay(structuredClone(packet,{transfer}));
  assert.deepEqual(live.foodHistory.lesson,row);
  assert.deepEqual(panel(live,id),card);
  assert.equal(panel(live,43),undefined);
  const pane = {};
  globalThis.document = {getElementById:key=>key==='details'?pane:null};
  t.after(() => {delete globalThis.document;});
  details(live,live.living.get(id),false);
  assert.match(pane.innerHTML,/aria-controls="mealLesson"/);
  assert.ok(pane.innerHTML.includes(card.html));
  await writer.capture(w);
  await writer.finish();
  const film = await openReview(new Blob([await readFile(path)]));
  for (const index of [1,0,1]) {
    const {view,detail} = await film.frame(index);
    assert.equal(find(view).count,index);
    assert.ok(view.population.every(p=>p.shape===null),'finding matches does not materialize the meshes');
    applyViewDetail(view,await detail(id));
    assert.deepEqual(panel(view,id),index ? card : undefined);
    if (index) for (const subject of [w,live,view]) {
      assert.equal(find(subject).body.id,id);
      assert.equal(observeLife(subject,'meal',null,null,false,'mealLesson').count,1);
      assert.equal(observeLife(subject,'mealLesson',b.observation.regionId+1).count,0);
    }
  }
  const at = tick => Object.create(w,{tick:{value:tick}});
  assert.equal(find(at(210)).count,1);
  assert.equal(find(at(211)).count,0);
  const frozen = Object.create(w,{step:{value:undefined}});
  unpackDisplay(packView(frozen,null,live.buffers).packet,live);
  assert.equal(live.hasMealLesson,false);
  assert.equal(find(live).count,0);
  assert.equal(panel(live,id),undefined);
  const plain = await basin(t,15);
  while (plain.tick < w.tick) plain.step();
  assert.equal(await digest(w),await digest(plain));
});

test('jet arrows reverse the exhaust, and a pre-lesson film has no activity plane to read',async t => {
  const w = await basin(t,1321), id = 16;
  packView(w);
  while (w.tick < 31) w.step();
  const view = unpackDisplay(packView(w,id).packet);
  assert.equal(find(view).body.id,id);
  const {html} = panel(view,id);
  assert.match(html,/Jet 9/);
  assert.match(html,/Direction.*22\.5°.*26\.7°/s);
  assert.match(html,/opposite the exhaust/);
  const n = w.population.length;
  assert.equal(activityBytes(n,134)-activityBytes(n,133),3*Math.ceil(n/8));
  assert.equal(activityBytes(n,134,false),activityBytes(n,133,false));
  const old = await basin(t,1321,133);
  const legacy = packView(old,id).packet;
  // R134 frames made before the new observer also end at the pressure flag.
  for (const rules of [133,134]) {
    unpackDisplay({...legacy,meta:{...legacy.meta,rules}},view);
    assert.equal(view.rules,rules);
    assert.ok(view.hasPressureShift && !view.hasMealLesson);
    assert.equal(find(view).count,0);
    assert.equal(panel(view,id),undefined);
  }
});

test('zero and opposite commands, multiple payments, stale and invalid observations',() => {
  const body = {id:2}, w = {tick:35,rules:134,buffers:[],selectedId:2,living:new Map([[2,body]])};
  const a = {meal:3,tick:35,amount:16,payments:2,feedback:13,without:-3,cell:2,jet:false,
    actual:1,angle:0,reversed:1,reversedAngle:Math.PI,shift:2,motors:1};
  const render = (p={},world={}) => mealLessonPanel({...w,foodHistory:{lesson:{...a,...p}},...world},body);
  assert.match(render().html,/2 payments/);
  assert.match(render().html,/200\.0%/);
  assert.match(render({actual:0,reversed:0,shift:0}).html,/Idle.*Idle.*Direction.*—.*—/s);
  assert.equal(render({reversed:0,shift:1}).label,'100.0% shift');
  assert.ok(render({},{tick:214}));
  for (const patch of [{tick:215},{tick:34},{rules:133},{selectedId:3},{living:new Map()},{foodHistory:null}])
    assert.equal(render({},patch),undefined);
  for (const patch of [{meal:35},{meal:2},{tick:36},{amount:0},{amount:NaN},{payments:0},{payments:1.5},
    {feedback:10},{without:-4},{cell:0},{motors:0},{jet:1},{actual:-.01},{reversed:1.01},{angle:Infinity},
    {reversedAngle:'<img>'},{shift:.1},{shift:2.1}]) assert.equal(render(patch),undefined);
});
