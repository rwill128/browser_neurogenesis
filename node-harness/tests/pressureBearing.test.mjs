import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addPressure, validPressure, readPressure } from '../../sim-server/public/full-sim/js/classes/pressureBearing.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { startFoodHistory, foodDetail, hasPressureShift, BEARING_WINDOW } from '../../sim-server/public/observatory/foodHistory.mjs';
import { pressurePanel } from '../../sim-server/public/observatory/foodView.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { activityBytes, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { replayPressureBearing } from '../../scripts/replay-pressure-bearing.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function setup(t, rules=126) {
  const w=await createBasin({seed:4093,habitat:'basin',scale:1,rules,gpu:false});
  const dir=await mkdtemp(join(tmpdir(),'touch-'));
  t.after(async()=>{w.dispose();await rm(dir,{recursive:true,force:true});});
  return {w,dir};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b);
const read=(p,h=0)=>{
  const v=[];
  readPressure(p,v,0,Math.cos(h),Math.sin(h),Math.tanh(2*(p.impactLoad??0)),p.reefContact?.pressure??0);
  return v;
};

test('weighted pressure resolves in body axes, can cancel without losing touch and never replaces vision',async t=>{
  const {w}=await setup(t), body=w.population[0];
  const p={nodeType:N.EATER,pos:{x:0,y:0}};
  addPressure(p,.3,1,0,true);
  near(read(p)[0],Math.tanh(.6));
  near(read(p,Math.PI/2)[1],-Math.tanh(.6));
  addPressure(p,.3,-1,0,true);
  const observed=sampleOrganSenses(body,p,undefined,undefined,[],0,0);
  assert.equal(observed[6],1);
  near(observed[9],Math.tanh(1.2));
  assert.deepEqual(observed.slice(11,13),[0,0]);
  assert.ok(validPressure(p,126,true));
  const q={nodeType:N.JET,reefContact:{pressure:.75,nx:0,ny:1}};
  near(read(q)[1],-.75);
  addPressure(q,Math.atanh(.75)/2,0,1,true);
  near(read(q)[1],0);
  const eye={nodeType:N.EYE,pos:{x:0,y:0},seesTarget:true,eyeTransmission:.8,nearestTargetDirection:.4};
  addPressure(eye,.3,-1,0,true);
  assert.equal(eye.pressureX,undefined);
  const input=sampleOrganSenses(body,eye,undefined,undefined,[],0,.4);
  near(input[11],.8);
  near(input[12],0);
  near(input[9],Math.tanh(.6));
});

test('pending loads reject missing, forged, oversized, stale, dormant and old-version directions',async t=>{
  const {w}=await setup(t);
  w.step();
  const body=w.population[0], p=body.massPoints.find(p=>p.nodeType!==N.EYE);
  const check=()=>decodeBody(encodeBody(body),{},126);
  Object.assign(p,{pressureX:.3,pressureY:.4,impactLoad:.5});
  check();
  assert.ok(!validPressure(p,125,true) && !validPressure(p,126,false));
  const baseline={...p};
  for(const change of [{pressureY:undefined},{pressureX:undefined,pressureY:undefined},{pressureY:NaN},
    {pressureY:Infinity},{pressureY:.41},{impactLoad:0},{impactLoad:undefined},{reefContact:{nx:1,ny:1,pressure:.5}},
    {reefContact:{nx:1+2e-9,ny:0,pressure:.75}}]){
    Object.assign(p,baseline,change);
    assert.throws(check,/specimen/);
  }
});

test('pressure finder replays an actual decision across pause, transfer, lazy seeks, pose changes and expiry',async t=>{
  const {w,dir}=await setup(t);
  const id=25, path=join(dir,'touch.ngv'), writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  assert.ok(startFoodHistory(w));
  while(w.tick<148)w.step();
  await writer.capture(w);
  const find=v=>observeLife(v,'pressureShift');
  assert.equal(find(w).count,0);
  w.step();
  await writer.capture(w);
  await writer.finish();
  const {packet,transfer}=packView(w,id), display=unpackDisplay(structuredClone(packet,{transfer}));
  const review=await openReview(new Blob([await readFile(path)]));
  const sample=await review.frame(1);
  const history=display.foodHistory, event=history.pressure;
  assert.ok(event.shift>.25 && event.source===10 && event.cell===12);
  assert.equal(event.tick,149);
  assert.deepEqual((await sample.detail(id)).foodHistory.pressure,event);
  for(const v of [w,display,sample.view]) assert.equal(find(v).body.id,id);
  assert.equal(find((await review.frame(0)).view).count,0);
  assert.equal(find((await review.frame(1)).view).body.id,id);
  const html=()=>pressurePanel(display,display.living.get(id),(name,value)=>name+' '+value);
  assert.match(html(),/Fang 10 felt pressure. Swimmer 12/);
  assert.match(html(),/Cell 10 pressure · t148/);
  const copy=foodDetail(w,w.living.get(id)).pressure;
  copy.pose.cells[0]=-1;
  assert.deepEqual(foodDetail(w,w.living.get(id)).pressure,event);
  for (const change of [{forward:Infinity},{pressure:0},{source:-1},{shift:0},{tick:w.tick+1}]) {
    history.pressure={...event,...change};
    assert.equal(html(),'');
  }
  history.pressure={...event,pose:{...event.pose,links:[-1,5]}};
  assert.doesNotMatch(html(),/touch-pose/);
  history.pressure=event;
  display.tick+=BEARING_WINDOW;
  assert.equal(html(),'');
  const later=Object.create(w,{tick:{value:w.tick+BEARING_WINDOW}});
  assert.equal(hasPressureShift(later,w.living.get(id)),false);
  const n=w.population.length;
  assert.equal(activityBytes(n,126),activityBytes(n,125)+Math.ceil(n/8));
  assert.equal(activityBytes(n,126,false),activityBytes(n,125,false));
  const old=Object.create(w,{step:{value:undefined}});
  unpackDisplay(packView(old,null,display.buffers).packet,display);
  assert.equal(display.hasPressureShift,false);
  assert.equal(find(display).count,0);
});

test('reversing the actual input reproduces the preview with intact sampled noise and changes physical impulse',async t=>{
  const {w,dir}=await setup(t);
  const source=join(dir,'start.ngz');
  while (w.tick<147)w.step();
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const trial={source,id:25,tick:149,until:153};
  const {arms,untouched}=await replayPressureBearing(trial);
  while (w.tick<153)w.step();
  assert.equal(untouched,await digest(w));
  const {live,reverse,received,receivedReverse}=arms;
  assert.equal(live.end,untouched);
  assert.equal(live.event.reversed,reverse.command.effort);
  assert.notDeepEqual(live.recoil,reverse.recoil);
  assert.ok(received.changedLinks>0 && received.changedLinks===receivedReverse.changedLinks);
  assert.notEqual(live.end,reverse.end);
  await assert.rejects(replayPressureBearing({...trial,tick:147}),/Start before/);
});
