import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { habitatActivity, habitatChoices, habitatDetail, habitatKeys, habitatMark, readHabitat,
  startHabitatWatch } from '../../sim-server/public/observatory/habitatWatch.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { visionLayer } from '../../sim-server/public/observatory/receptorView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const view = {x:0,y:12,z:2,w:600,h:400};
function fixture() {
  const center={x:598,y:12}, point={pos:{x:2,y:12},radius:2};
  const b={id:1,massPoints:[point],getAveragePosition:()=>center,
    motionGene:{sunTarget:.8,landTarget:.75,waterTarget:.2}};
  const grid={surfaceTick:3};
  const w={rules:217,controller:'genetic',width:600,height:440,tick:3,step(){},
    state:{spatialGrid:grid},living:new Map([[b.id,b]])};
  startHabitatWatch(w);
  const cue={x:.5,y:0,weight:.5,sun:{value:.6,x:.8,y:0},
    land:{value:0,x:0,y:0},water:{value:.35,x:-.3,y:0}};
  grid.watchHabitat(b,cue);
  return {w,b,grid,cue};
}

test('the finder retains competing signals while the habitat arrow shows the net request across a seam',t=>{
  const {w,b,grid,cue}=fixture();
  const row=habitatDetail(w,b);
  assert.deepEqual(row,{tick:3,...cue});
  assert.equal(habitatActivity(w,b),habitatKeys.get('brighter')|habitatKeys.get('shallower'));
  assert.deepEqual(habitatMark(w,view,b),{x:296+12+25,y:200,angle:0});
  const ctx=new Proxy({}, {get:(o,key)=>o[key] ?? (()=>{})});
  const canvas={getContext:()=>ctx}, draw=visionLayer(canvas);
  const previous=globalThis.devicePixelRatio;
  globalThis.devicePixelRatio=1;
  t.after(()=>{if(previous===undefined)delete globalThis.devicePixelRatio;else globalThis.devicePixelRatio=previous;});
  draw(w,{...view,z:.5},null,null,null,b);
  assert.ok(canvas.hidden);
  draw(w,view,null,null,null,b);
  assert.equal(canvas.hidden,false);
  assert.equal(ctx.fillStyle,'#ffb366');
  cue.water.x=-.8;
  grid.watchHabitat(b,{...cue,x:0,weight:0});
  assert.equal(row.water.x,-.3);
  assert.equal(habitatActivity(w,b),habitatKeys.get('brighter')|habitatKeys.get('shallower'));
  draw(w,view,null,null,null,b);
  assert.ok(canvas.hidden);
  grid.watchHabitat(b,null);
  assert.equal(habitatDetail(w,b),undefined);
  assert.equal(habitatActivity(w,b),0);
});

test('recorded samples expire and cannot follow an unrelated selection or corrupt the inspector',()=>{
  const {w,b}=fixture();
  const row=habitatDetail(w,b);
  const packed={...w,buffers:[],selectedId:b.id,habitatCue:row};
  assert.ok(habitatMark(packed,view,b));
  for(const edit of [{tick:4},{tick:-1},{sun:undefined},{land:{value:1.1,x:0,y:0}},{water:{value:0,x:1.1,y:0}},
    {weight:1.4},{weight:.2},{x:NaN},{y:-Infinity}]) assert.equal(readHabitat(w,{...row,...edit}),null);
  for(const edit of [{selectedId:3},{rules:216},{controller:'neural'},{tick:16}])
    assert.equal(habitatMark({...packed,...edit},view,b),undefined);
  w.tick=16;
  assert.equal(habitatActivity(w,b),0);
  assert.equal(habitatDetail(w,b),undefined);
});

test('a real habitat response survives worker display and recording without changing the run',async t=>{
  const options={rules:217,controller:'adaptive',habitat:'tidelands',seed:1321,scale:1,gpu:false};
  const w=await createBasin(options), plain=await createBasin(options);
  t.after(()=>{w.dispose();plain.dispose();});
  packView(w);
  let b;
  for(let i=0;i<30 && !b;i++) {
    w.step();plain.step();
    b=w.population.find(p=>habitatMark(w,view,p));
  }
  assert.ok(b);
  const live=habitatDetail(w,b);
  const packet=structuredClone(packView(w,b.id).packet);
  const frame=unpackDisplay(packet);
  const counts=scene=>habitatChoices.map(([key])=>observeLife(scene,key).count);
  assert.ok(counts(w).some(n=>n>0));
  assert.deepEqual(counts(frame),counts(w));
  for (const bad of [[3],[1,1],[null],[12],[-1],[48],[64*packet.counts.bodies+1],{}])
    assert.throws(()=>unpackDisplay({...packet,habitatResponses:bad}),/Invalid habitat/);
  assert.deepEqual(habitatDetail(frame,frame.living.get(b.id)),live);
  assert.ok(habitatMark(frame,view,frame.living.get(b.id)));
  const dir=await mkdtemp(join(tmpdir(),'watch-habitat-'));
  const file=join(dir,'habitat.ngv'), writer=await openReviewWriter(file);
  t.after(async()=>{await writer.abort();await rm(dir,{recursive:true,force:true});});
  await writer.capture(w);
  await writer.finish();
  const recording=await openReview(new Blob([await readFile(file)]));
  const {view:review,detail}=await recording.frame(0);
  applyViewDetail(review,await detail(b.id));
  assert.deepEqual(habitatDetail(review,review.living.get(b.id)),live);
  assert.deepEqual(counts(review),counts(w));
  unpackDisplay({...packet,habitatResponses:undefined},frame);
  assert.ok(counts(frame).every(n=>n===0));
  assert.equal(await digest(w),await digest(plain));
  unpackDisplay(packView(w).packet,frame);
  assert.equal(frame.habitatCue,null);
});
