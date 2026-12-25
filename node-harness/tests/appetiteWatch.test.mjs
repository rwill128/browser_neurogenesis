import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { appetiteActivity, appetiteChoices, appetiteDetail, appetiteKeys, appetitePanel,
  readAppetite, startAppetiteWatch } from '../../sim-server/public/observatory/appetiteWatch.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function fixture() {
  const b={id:1}, grid={surfaceTick:11};
  const w={rules:218,controller:'genetic',tick:11,step(){},
    state:{spatialGrid:grid},living:new Map([[b.id,b],[0,{id:0}]])};
  startAppetiteWatch(w);
  const cue={hunger:.8,foodValue:.25,preyValue:.75,exposure:.3,
    seed:true,preyId:0,preyShare:.7,baseline:.4,weight:.24};
  grid.watchAppetite(b,cue);
  return {w,b,grid,cue};
}

test('the finder compares sides within one decision and keeps a tie with zero net steering',()=>{
  const {w,b,grid,cue}=fixture();
  const matches=key=>Boolean(appetiteActivity(w,b)&appetiteKeys.get(key));
  const first=appetiteDetail(w,b);
  assert.deepEqual(first,{tick:11,...cue});
  assert.ok(matches('mixedMeals') && matches('favorPrey') && matches('mealShift'));
  assert.equal(matches('favorFood'),false);
  cue.preyShare=.3;
  cue.baseline=.5;
  grid.watchAppetite(b,cue);
  assert.equal(first.preyShare,.7);
  assert.ok(matches('favorFood') && !matches('favorPrey') && !matches('mealShift'));
  grid.watchAppetite(b,{...cue,preyShare:.5,weight:0});
  assert.equal(appetiteActivity(w,b),appetiteKeys.get('mixedMeals'));
  assert.equal(appetiteDetail(w,b).weight,0);
  grid.watchAppetite(b,null);
  assert.equal(appetiteActivity(w,b),0);
  assert.equal(appetiteDetail(w,b),undefined);
});

test('historical detail cannot cross a selection, survive the target, or carry invalid readings',()=>{
  const {w,b,cue}=fixture();
  const row={...cue,tick:w.tick};
  const packed={...w,buffers:[],selectedId:1,appetiteCue:row};
  assert.deepEqual(appetiteDetail(packed,b),row);
  for (const edit of [{tick:12},{tick:-1},{seed:1},{preyId:1},{preyId:22},{preyId:'0'},
    {hunger:-1},{exposure:1.1},{weight:Infinity},{baseline:NaN},{foodValue:null},
    {preyValue:'<svg />'},{preyShare:1.01}]) assert.equal(readAppetite(w,b,{...row,...edit}),null);
  for (const edit of [{controller:'neural'},{rules:217},{tick:24},{selectedId:0}])
    assert.equal(appetiteDetail({...packed,...edit},b),undefined);
  w.tick=24;
  assert.equal(appetiteActivity(w,b),0);
  w.tick=12;
  w.living.delete(0);
  assert.equal(appetiteDetail(w,b),undefined);
  assert.equal(appetiteActivity(w,b),0);
});

test('the inspector separates inherited direction from each signal at the sampled tick',()=>{
  const {w,b}=fixture();
  const row=appetiteDetail(w,b);
  const g={foodSense:true,preySense:true,mealBias:-.2,hungerBias:.6,mealValue:.7,preyExposure:.3};
  const html=appetitePanel(g,row);
  assert.match(html,/Seed 30%/);
  assert.match(html,/Prey #0 · 70%/);
  assert.match(html,/40% prey/);
  assert.match(html,/24% of steering/);
  assert.match(html,/Exposure[\s\S]*?30%[\s\S]*?Prey 0\.30[\s\S]*?data-lean="Food"/);
  assert.doesNotMatch(appetitePanel(g),/meal-scale|Prey #/);
  assert.equal(appetitePanel({...g,mealValue:NaN},row),'');
  assert.equal(appetitePanel({...g,preySense:false},row),'');
});

test('worker views, finder counts and recording inspections agree with a real mixed decision',async t=>{
  const options={controller:'adaptive',rules:218,habitat:'basin',scale:1,seed:1321,gpu:false};
  const w=await createBasin(options), plain=await createBasin(options);
  t.after(()=>{w.dispose();plain.dispose();});
  packView(w);
  let b;
  for (let i=0;i<35 && !b;i++) {
    w.step(); plain.step();
    b=observeLife(w,'mixedMeals').body;
  }
  assert.ok(b);
  const live=appetiteDetail(w,b), packet=structuredClone(packView(w,b.id).packet);
  const counts=scene=>appetiteChoices.map(([key])=>observeLife(scene,key).count);
  const frame=unpackDisplay(packet);
  assert.deepEqual(counts(frame),counts(w));
  assert.deepEqual(frame.appetiteCue,live);
  for(const bad of [[0],[2],[7],[9],[1,1],[-1],[null],['3'],[16*packet.counts.bodies+1],{}])
    assert.throws(()=>unpackDisplay({...packet,appetiteResponses:bad}),/Invalid appetite/);
  const dir=await mkdtemp(join(tmpdir(),'watch-appetite-'));
  const file=join(dir,'appetite.ngv'), writer=await openReviewWriter(file);
  t.after(async()=>{await writer.abort();await rm(dir,{recursive:true,force:true});});
  await writer.capture(w);
  await writer.finish();
  const recording=await openReview(new Blob([await readFile(file)]));
  const {view:review,detail}=await recording.frame(0);
  applyViewDetail(review,await detail(b.id));
  assert.deepEqual(counts(review),counts(w));
  assert.deepEqual(appetiteDetail(review,review.living.get(b.id)),live);
  assert.equal(await digest(w),await digest(plain));
  const previous=globalThis.document,pane={};
  globalThis.document={getElementById:id=>id==='details'?pane:null};
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
  for (const scene of [w,frame,review]) {
    details(scene,scene.living.get(b.id));
    assert.match(pane.innerHTML,/id="appetiteSteering"/);
    assert.ok(pane.innerHTML.includes('Prey #'+live.preyId+' ·'));
  }
  unpackDisplay({...packet,appetiteResponses:undefined,detail:undefined},frame);
  assert.equal(frame.appetiteCue,null);
  assert.ok(counts(frame).every(n=>n===0));
});
