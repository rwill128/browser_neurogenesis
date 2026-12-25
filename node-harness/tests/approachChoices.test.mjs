import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { pursuitChoices, courseDetail, readPursuit, showPursuit } from '../../sim-server/public/observatory/courseWatch.mjs';
import { chaseChoices, chaseDetail, readChase, showChase } from '../../sim-server/public/observatory/chaseWatch.mjs';
import { packAlternates, rankedApproaches, readApproaches } from '../../sim-server/public/observatory/approachChoices.mjs';

test('approaches retain every actor in score order and keep tied seeds, particles and organism zero distinct',()=>{
  const w = {rules:217,controller:'adaptive',living:new Map()};
  const picker = rankedApproaches((id,add)=>add(id===0?2:1,
    {id,closed:6,distance:20,...(id%2 && {seed:true})}));
  for (let id=99;id>=0;id--) {
    w.living.set(id,{id});
    picker.consider(id);
  }
  const rows = picker.choices;
  assert.equal(rows.length,100);
  assert.equal(picker.pick.id,0);
  assert.deepEqual(rows.slice(1).map(r=>r.id),Array.from({length:99},(_,i)=>99-i));
  const data = packAlternates(rows);
  assert.deepEqual(readApproaches(w,rows[0],data,readPursuit,'pursuit'),rows);
  const parts={span:{},small:{}}, button={dataset:{},querySelector:key=>parts[key]};
  w.pursuit=rows[0];
  showPursuit(button,w,rows[1]);
  assert.equal(parts.span.textContent,'#99 → Seed');
  showPursuit(button,w,null);
  assert.ok(button.disabled && button.dataset.body===undefined);
  showChase(button,w,{id:17,target:0,closed:9,distance:30});
  assert.equal(parts.span.textContent,'#17 → #0');
  assert.equal(button.dataset.distance,30);
});

test('alternates reject duplicate actors, invalid references, impossible ranges and incompatible seed flags',()=>{
  const w = {rules:217,controller:'adaptive',living:new Map([[0,{}],[1,{}],[2,{}]])};
  const top = {id:0,closed:1,distance:25};
  const read = data => readApproaches(w,top,data,readPursuit,'pursuit');
  for (const bad of [{},[2],[2,0,1,2,1,1,1,2,2,0,1,2],[0,0,1,20],[2,0,1,20,2,1,1,20],
    [3,0,1,20],[2,3,1,20],[2,0,-1,20],[2,0,5,Infinity],[2,1,40,80]])
    assert.throws(()=>read(bad),/Invalid (approach|pursuit)/);
  for (const bad of [[1,1,3,20],[1,99,3,20],[1,0,3,40,1,2,4,40]])
    assert.throws(()=>readApproaches(w,{...top,target:1},bad,readChase,'chase'),/Invalid approach/);
  w.rules=214;
  assert.throws(()=>read([2,1,3,20]),/Invalid approach/);
});

test('second and later matches survive live views, recording seeks and switching back to older packets',async t=>{
  const w=await createBasin({rules:217,controller:'adaptive',habitat:'basin',seed:1321,scale:1,gpu:false});
  t.after(()=>w.dispose());
  const dir=await mkdtemp(join(tmpdir(),'approaches-'));
  const path=join(dir,'choices.ngv'), writer=await openReviewWriter(path);
  t.after(async()=>{await writer.abort();await rm(dir,{recursive:true,force:true});});
  const first=structuredClone(packView(w).packet);
  await writer.capture(w);
  let pursuits,chases;
  while (w.tick<45) {
    w.step();
    pursuits=pursuitChoices(w);
    chases=chaseChoices(w);
    if (pursuits.length>=3 && chases.length>=3) break;
  }
  assert.ok(pursuits.length>=3 && chases.length>=3);
  assert.equal(pursuitChoices(w),pursuits);
  assert.equal(chaseChoices(w),chases);
  const packet=structuredClone(packView(w).packet);
  const frame=unpackDisplay(packet);
  assert.deepEqual(pursuitChoices(frame),pursuits);
  assert.deepEqual(chaseChoices(frame),chases);
  await writer.capture(w);
  await writer.finish();
  const recording=await openReview(new Blob([await readFile(path)]));
  const saved=await recording.frame(1);
  assert.deepEqual(pursuitChoices(saved.view),pursuits);
  assert.deepEqual(chaseChoices(saved.view),chases);
  for (const [row,detail,key] of [[pursuits.at(-1),courseDetail,'course'],[chases.at(-1),chaseDetail,'preyCourse']]) {
    const expected=detail(w,w.living.get(row.id));
    assert.ok(expected);
    applyViewDetail(saved.view,await saved.detail(row.id));
    assert.deepEqual(saved.view[key],expected);
  }
  const opening=(await recording.frame(0)).view;
  assert.deepEqual(pursuitChoices(opening),[]);
  assert.deepEqual(chaseChoices(opening),[]);
  const {morePursuits,moreChases,...legacy}=packet;
  unpackDisplay(legacy,frame);
  assert.deepEqual(pursuitChoices(frame),[pursuits[0]]);
  assert.deepEqual(chaseChoices(frame),[chases[0]]);
  unpackDisplay(first,frame);
  assert.deepEqual(pursuitChoices(frame),[]);
  assert.deepEqual(chaseChoices(frame),[]);
});
