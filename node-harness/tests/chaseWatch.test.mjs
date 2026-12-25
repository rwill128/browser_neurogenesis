import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { shareCourses } from '../../sim-server/public/full-sim/js/classes/preyCourse.mjs';
import { chaseDetail, chaseMark, chasePicker, readChase, showChase } from '../../sim-server/public/observatory/chaseWatch.mjs';
import { visionLayer } from '../../sim-server/public/observatory/receptorView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const view = {x:0,y:12,z:.75,w:600,h:400};
function fixture() {
  const fang = {nodeType:N.PREDATOR, pos:{x:598,y:12},radius:2};
  const point = {nodeType:N.EATER,pos:{x:30,y:12},radius:1};
  const grid = [];
  const center = {x:597,y:12};
  const b = {id:0, massPoints:[fang], spatialGrid:grid,getAveragePosition:()=>center};
  const prey = {id:1,massPoints:[point]};
  const w = {width:600,height:440,controller:'adaptive',rules:210,tick:0,state:{spatialGrid:grid},step(){},
    living:new Map([[b.id,b],[prey.id,prey]])};
  chasePicker(w);
  function sample(x=1) {
    grid.surfaceTick=++w.tick;
    const dx = point.pos.x - fang.pos.x;
    const cue = { x,y:0,dx:dx < -300 ? dx+600 : dx,dy:0,owner:prey,fang,point:prey.massPoints[0],keep:0 };
    shareCourses(b,{x:-1,y:0,keep:0},cue);
    const picker = chasePicker(w);
    picker.consider(b);
    return picker.pick;
  }
  return {w,b,fang,point,prey,center,sample};
}

test('Watch chase requires the body and fang to move toward the same target cell across the seam',()=>{
  const {w,b,fang,point,prey,center,sample} = fixture();
  assert.equal(sample(),undefined);
  point.pos.x=28;
  assert.equal(sample(),undefined,'target drift alone');
  fang.pos.x=1;
  assert.equal(sample(),undefined,'fang motion alone');
  center.x=599;
  const chase = sample();
  assert.deepEqual(chase,{id:0,target:1,distance:27,closed:5});
  assert.equal(readChase(w,chase),chase);
  assert.equal(readChase(w,{...chase,target:0}),null);
  assert.equal(readChase(w,{...chase,distance:Infinity}),null);
  const span={},small={},button={dataset:{},querySelector:s=>s==='span'?span:small};
  showChase(button,{...w,chase});
  assert.equal(span.textContent,'#0 → #1');
  assert.equal(small.textContent,'5.0 units closer');
  assert.equal(button.disabled,false);
  assert.equal(sample(-1),undefined,'moving away command');
  assert.equal(chaseDetail(w,b).ax,-.5,'omnivore shows the fang share of steering');
  prey.massPoints[0]=structuredClone(point);
  assert.equal(chaseDetail(w,b),undefined);
  assert.equal(sample(),undefined,'replacement tissue starts a new measurement');
  shareCourses(b);
  assert.equal(chaseDetail(w,b),undefined);
  showChase(button,{...w,rules:209});
  assert.ok(button.hidden && button.disabled);
  assert.equal(button.dataset.body,undefined);
});

test('the marker follows the actual sampled tissue and clears on death, expiry or a change of selection',t=>{
  const {w,b,fang,point,sample}=fixture();
  sample();
  const packed={...w,buffers:[],selectedId:0,preyCourse:chaseDetail(w,b)};
  assert.equal(chaseMark(packed,view,b).dx,24);
  point.pos.x=34;
  assert.equal(chaseMark(packed,view,b).dx,27);
  const calls=[];
  const ctx = new Proxy({}, {get:(o,key)=>o[key] ?? ((...args)=>calls.push([key,...args]))});
  const canvas={getContext:()=>ctx}, draw=visionLayer(canvas);
  const previous=globalThis.devicePixelRatio;
  globalThis.devicePixelRatio=1;
  t.after(()=>{ if (previous===undefined) delete globalThis.devicePixelRatio; else globalThis.devicePixelRatio=previous; });
  draw(packed,view,null,null,null,b);
  assert.equal(canvas.hidden,false);
  assert.equal(calls.filter(a=>a[0]==='arc').length,4);
  assert.equal(ctx.strokeStyle,'#ff8e80');
  assert.equal(chaseMark({...packed,selectedId:1},view,b),undefined);
  const invalid = {...packed.preyCourse,ax:NaN};
  assert.equal(chaseMark({...packed,preyCourse:invalid},view,b),undefined);
  fang.localPower=0;
  assert.equal(chaseDetail(w,b),undefined);
  fang.localPower=1;
  fang.thorn=true;
  assert.equal(chaseMark(packed,view,b),undefined);
  fang.thorn=false;
  w.tick+=20;
  assert.equal(chaseDetail(w,b),undefined);
  w.living.delete(1);
  draw(packed,view,null,null,null,b);
  assert.equal(canvas.hidden,true);
});

test('a real pursuit reaches the inspector and a recording without changing the simulation',async t=>{
  const options={rules:210,controller:'adaptive',seed:1321,scale:1,gpu:false};
  const w=await createBasin(options), plain=await createBasin(options);
  t.after(()=>{w.dispose();plain.dispose();});
  packView(w);
  let pick;
  for (let i=0;i<30 && !pick;i++) {
    w.step();plain.step();
    pick=packView(w).packet.chase;
  }
  assert.ok(pick);
  const frame=unpackDisplay(structuredClone(packView(w,pick.id).packet));
  assert.deepEqual(frame.chase,pick);
  assert.deepEqual(frame.preyCourse,chaseDetail(w,w.living.get(pick.id)));
  const pane={}, previous=globalThis.document;
  globalThis.document={getElementById:id=>id==='details'?pane:null};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document;});
  details(frame,frame.living.get(pick.id));
  assert.match(pane.innerHTML,/Prey steering/);
  assert.match(pane.innerHTML,/Toward prey/);
  assert.match(pane.innerHTML,/Food steering/);
  Object.assign(frame.development.rhythm,{preyApproach:-.5,preyCross:-.5,preyLead:-12});
  details(frame,frame.living.get(pick.id));
  assert.match(pane.innerHTML,/Away from prey 0.5, Counterclockwise 0.5, Aim behind 12 ticks/);
  frame.development.rhythm.preySense = false;
  details(frame,frame.living.get(pick.id));
  assert.match(pane.innerHTML,/Prey steering<\/span><b>Off/);
  const dir=await mkdtemp(join(tmpdir(),'watch-chase-'));
  const path=join(dir,'hunt.ngv'), writer=await openReviewWriter(path);
  t.after(async ()=>{await writer.abort();await rm(dir,{recursive:true,force:true});});
  await writer.capture(w);
  await writer.finish();
  const recording=await openReview(new Blob([await readFile(path)]));
  const {view:review,detail}=await recording.frame(0);
  applyViewDetail(review,await detail(pick.id));
  assert.deepEqual(review.chase,pick);
  assert.deepEqual(review.preyCourse,frame.preyCourse);
  assert.ok(chaseMark(review,view,review.living.get(pick.id)));
  assert.equal(await digest(w),await digest(plain));
  unpackDisplay(packView(w).packet,frame);
  assert.equal(frame.preyCourse,null);
});
