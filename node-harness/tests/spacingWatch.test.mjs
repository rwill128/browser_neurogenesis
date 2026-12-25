import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { startSpacingWatch, spacingDetail, spacingMark, readSpacing } from '../../sim-server/public/observatory/spacingWatch.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { visionLayer } from '../../sim-server/public/observatory/receptorView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const view = {x:0,y:12,z:2,w:600,h:400};
function fixture() {
  const point = {pos:{x:598,y:12},radius:2}, other = {pos:{x:20,y:12},radius:1};
  const b = {id:1,massPoints:[point]}, owner = {id:0,massPoints:[other]};
  const grid = {surfaceTick:3};
  const w = {rules:216,controller:'genetic',width:600,height:440,tick:3,step(){},
    state:{spatialGrid:grid},living:new Map([[1,b],[0,owner]])};
  startSpacingWatch(w);
  const cue = {point,other,owner,gap:19,preferred:30,x:-.4,y:0,weight:.6,similar:true};
  grid.watchSpacing(b,cue);
  return {w,b,owner,point,other,grid,cue};
}

test('spacing marks both facing rims across the seam and retains the last decision as cells move',t=>{
  const {w,b,point,other,grid,cue}=fixture();
  assert.deepEqual(spacingDetail(w,b),{index:0,target:0,cell:0,tick:3,gap:19,preferred:30,ax:-.4,ay:0,weight:.6,similar:true});
  other.pos.x+=5;
  Object.assign(cue,{x:.2,gap:24});
  const {x,y,dx,dy,ax}=spacingMark(w,view,b);
  assert.deepEqual([x,y,dx,dy,ax],[296,200,54,0,-.4]);
  const calls=[];
  const ctx=new Proxy({}, {get:(o,key)=>o[key] ?? ((...args)=>calls.push([key,...args]))});
  const canvas={getContext:()=>ctx}, draw=visionLayer(canvas);
  const previous=globalThis.devicePixelRatio;
  globalThis.devicePixelRatio=1;
  t.after(()=>{if(previous===undefined)delete globalThis.devicePixelRatio;else globalThis.devicePixelRatio=previous;});
  draw(w,{...view,z:.5},null,null,null,b);
  assert.ok(canvas.hidden);
  draw(w,view,null,null,null,b);
  assert.equal(canvas.hidden,false);
  assert.equal(calls.filter(c=>c[0]==='arc').length,2);
  assert.equal(calls.find(c=>c[0]==='rotate')[1],Math.PI);
  assert.equal(ctx.strokeStyle,'#d6afff');
  grid.watchSpacing(b,null);
  draw(w,view,null,null,null,b);
  assert.ok(canvas.hidden);
  grid.watchSpacing(b,cue);
  point.detached=true;
  assert.equal(spacingDetail(w,b),undefined);
});

test('a lost neighbor, changed selection, stale or invalid command cannot retarget the arrow',()=>{
  const {w,b,owner,other}=fixture();
  const row=spacingDetail(w,b);
  const packed={...w,buffers:[],selectedId:b.id,spacing:row};
  assert.ok(spacingMark(packed,view,b));
  for (const invalid of [{tick:5},{target:b.id},{target:2},{index:-1},{cell:1},
    {similar:1},{gap:-1},{gap:97},{preferred:73},{weight:2},{ay:NaN},{ax:-.9}]) {
    assert.equal(readSpacing(w,b,{...row,...invalid}),null);
  }
  assert.equal(spacingMark({...packed,selectedId:0},view,b),undefined);
  assert.equal(spacingMark({...packed,rules:215},view,b),undefined);
  assert.equal(spacingMark({...packed,tick:16},view,b),undefined);
  assert.equal(spacingMark({...packed,controller:'neural'},view,b),undefined);
  owner.massPoints[0]=structuredClone(other);
  assert.equal(spacingDetail(w,b),undefined);
  w.living.delete(owner.id);
  assert.equal(spacingMark(packed,view,b),undefined);
});

test('a sampled pair survives selection and recording without changing the world',async t=>{
  const options={rules:216,controller:'adaptive',seed:1321,scale:1,gpu:false};
  const w=await createBasin(options), plain=await createBasin(options);
  t.after(()=>{w.dispose();plain.dispose();});
  packView(w);
  let b;
  for(let i=0;i<30 && !b;i++) {
    w.step();plain.step();
    b=w.population.find(p=>spacingMark(w,view,p));
  }
  assert.ok(b);
  const live=spacingDetail(w,b);
  const packet=structuredClone(packView(w,b.id).packet);
  const frame=unpackDisplay(packet);
  const direction=live.preferred>live.gap?'spacingFar':'spacingNear';
  const group=live.similar?'spacingLike':'spacingUnlike';
  const matching = scene => observeLife(scene,direction,null,null,false,group).count;
  assert.ok(matching(w)>0);
  assert.equal(matching(frame),matching(w));
  for (const bad of [[],packet.spacingResponses.map(()=>3),packet.spacingResponses.map(()=>null)]) {
    assert.throws(()=>unpackDisplay({...packet,spacingResponses:bad}),/Invalid spacing/);
  }
  assert.deepEqual(spacingDetail(frame,frame.living.get(b.id)),live);
  assert.ok(spacingMark(frame,view,frame.living.get(b.id)));
  const dir=await mkdtemp(join(tmpdir(),'watch-spacing-'));
  const file=join(dir,'spacing.ngv'), writer=await openReviewWriter(file);
  t.after(async()=>{await writer.abort();await rm(dir,{recursive:true,force:true});});
  await writer.capture(w);
  await writer.finish();
  const recording=await openReview(new Blob([await readFile(file)]));
  const {view:review,detail}=await recording.frame(0);
  applyViewDetail(review,await detail(b.id));
  assert.deepEqual(spacingDetail(review,review.living.get(b.id)),live);
  assert.equal(matching(review),matching(w));
  unpackDisplay({...packet,spacingResponses:undefined},frame);
  assert.equal(matching(frame),0);
  assert.ok(spacingMark(review,view,review.living.get(b.id)));
  assert.equal(await digest(w),await digest(plain));
  unpackDisplay(packView(w).packet,frame);
  assert.equal(frame.spacing,null);
});
