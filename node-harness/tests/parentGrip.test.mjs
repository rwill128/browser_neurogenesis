import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording, applyViewDetail } from '../../sim-server/public/observatory/viewPacket.mjs';
import { recordGrips } from '../../sim-server/public/observatory/gripHistory.mjs';
import { beginParentGrip, finishParentGrip, reversedAtPollination, validParentGrip } from '../../sim-server/public/observatory/parentGrip.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';

const body=id=>({id,observation:{}});
const link=(a,b,flow)=>({a,b,p:{radius:1},q:{radius:2},row:{a:a.id,b:b.id,flow,scrubA:.125,scrubB:.25}});
const seed=tick=>({journey:[1,0,0,tick,0,0,0,0]});

test('only the exact parents attached immediately before fertilization qualify',()=>{
  const a=body(0),b=body(1),c=body(2),m=seed(5);
  const links=[link(a,b,.5),link(b,a,.25),link(a,c,1)];
  for(let t=2;t<=4;t++)recordGrips(links,t);
  const rows=links.map(x=>x.row);
  assert.equal(beginParentGrip(seed(6),a,b,rows),undefined);
  assert.equal(beginParentGrip(m,a,null,rows),undefined);
  assert.equal(beginParentGrip(m,c,b,rows),undefined);
  assert.equal(beginParentGrip(m,a,b,[]),undefined);
  const r=beginParentGrip(m,a,b,rows);
  finishParentGrip(r,[{a:1,b:0,flow:1},{a:0,b:2,flow:5}]);
  assert.equal(r.parent,0);assert.equal(r.donor,1);
  assert.deepEqual([r.tick,r.start,r.count,r.peak],[5,2,2,2]);
  assert.deepEqual([r.sent,r.received,r.cost,r.otherCost],[1.5,.75,6.75,6.75]);
  assert.deepEqual([r.beforeSent,r.beforeReceived,r.afterCount,r.afterReceived],[.5,.25,1,1]);
  assert.ok(reversedAtPollination(r));
  assert.ok(validParentGrip(r,0,1,2,5));
  for(const patch of [{start:5},{donor:0},{tick:4},{count:0},{peak:1},{sent:-1},{afterSent:NaN},
    {cost:0},{beforeSent:2},{afterCount:0},{afterSent:1},{unknown:1}])
    assert.ok(!validParentGrip({...r,...patch},0,1,2,5));
  assert.equal(reversedAtPollination({...r,beforeSent:.25}),false);
  finishParentGrip(r,[]);
  assert.equal(r.afterCount,0);
  assert.equal(reversedAtPollination(r),false);
  recordGrips(links,5);
  assert.equal(r.sent,1.5);
});

test('a fifth open partner remains observable even when only four are shown',()=>{
  const a=body(7),other=Array.from({length:6},(_,i)=>body(i));
  const links=other.map(b=>link(b,a,.125));
  recordGrips(links,2);
  const r=beginParentGrip(seed(3),a,other[0],links.map(x=>x.row));
  assert.equal(r.beforeReceived,.125);
  assert.equal(r.donor,0);
});

test('real seed formed under two nonconducting grips retains history through dormancy, sprouting and replay',async t=>{
  const make=()=>createBasin({seed:40,rules:157,scale:1,habitat:'archipelago',gpu:false,controller:'adaptive'});
  const w=await make();
  t.after(()=>w.dispose());
  while(w.tick<2117)w.step();
  const m=w.dispersal.motes.find(m=>m.parentGrip);
  assert.ok(dormantSeeds.has(m));
  const r=m.parentGrip;
  assert.deepEqual([r.parent,r.donor,r.tick,r.start,r.count,r.afterCount],[8,13,2117,1496,2,2]);
  assert.equal(r.sent+r.received,0);
  const restore=()=>loadFrames(checkpointFrames(w),undefined,{gpu:false});
  m.parentGrip={...r,donor:0};
  await assert.rejects(restore(),/Invalid/);
  m.parentGrip=r;
  const copy=await restore();
  t.after(()=>copy.dispose());
  assert.equal(await digest(copy),await digest(w));
  const original=packView(w).packet;
  const dir=await mkdtemp(join(tmpdir(),'ng-parent-grips-')),file=join(dir,'test.ngv');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const movie=await openReviewWriter(file);
  t.after(()=>movie.abort());
  await movie.capture(w);
  while(w.tick<2226){w.step();copy.step()}
  assert.equal(await digest(copy),await digest(w));
  const child=w.living.get(14);
  assert.deepEqual(child.observation.parentGrip,r);
  assert.equal(child.observation.journey[3],r.tick);
  assert.equal(child.observation.journey[12],2226);
  await movie.capture(w);
  await movie.finish();
  const review=await openReview(new Blob([await readFile(file)]));
  const frame=await review.frame(1),detail=await frame.detail(14);
  applyViewDetail(frame.view,detail);
  assert.deepEqual(frame.view.living.get(14).observation.parentGrip,r);
  assert.equal((await review.frame(0)).view.living.has(14),false);
  const {packet}=packView(w,14),live=unpackDisplay(packet);
  assert.deepEqual(live.living.get(14).observation.parentGrip,r);
  const [item]=packet.parentGrips;
  for(const parentGrips of [[],[item,item],[item.slice(1)],[[item[0],1,...item.slice(2)]]])
    assert.throws(()=>unpackRecording({...packet,parentGrips}),/parental grip/);
  assert.throws(()=>applyViewDetail(live,{...detail,observation:{parentGrip:r}}),/parental grip/);
  assert.ok(unpackDisplay(original,live).population.every(b=>!b.observation.parentGrip));
  const saved=await restore();
  t.after(()=>saved.dispose());
  assert.deepEqual(saved.living.get(14).observation.parentGrip,r);
  child.observation.parentGrip={...r,tick:2118};
  await assert.rejects(restore(),/Invalid/);
});
