import test from 'node:test';
import assert from 'node:assert/strict';
import { gripHistory, cleanedAttacker, pairWounded, readGripHistory, recordGrips, recordPartnerWound,
  validGripHistory, validOpenCombat, writeGripHistory } from '../../sim-server/public/observatory/gripHistory.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackDisplay, unpackRecording, inspectView, applyViewDetail } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const body=id=>({id,observation:{}});
const link=(a,b,clean=0)=>({a,b,p:{radius:1},q:{radius:2},row:{flow:-.25,scrubA:0,scrubB:clean}});

test('a bite and a thorn are separate from pore income and the same encounter counts once',()=>{
  const a=body(0),b=body(1),c=body(2);
  recordPartnerWound(1,b,a,5,4,false);
  recordGrips([link(a,b),link(a,c,.1)],1);
  recordPartnerWound(2,b,a,5,4,false);
  recordPartnerWound(2,b,a,2,0,true);
  recordPartnerWound(2,b,c,20,20,false);
  assert.ok(!gripHistory(a).attackedWhileCleaning);
  recordGrips([link(a,b,.125),link(b,a),link(a,c)],2);
  recordPartnerWound(3,a,b,1,.75,false);
  recordPartnerWound(3,b,a,3,3,false);
  // Strike during the final contact pass can precede release.
  recordGrips([link(a,c)],3);
  const h=gripHistory(a),r=h.recent.find(x=>x.id===b.id);
  assert.equal(h.attackedWhileCleaning,1);
  assert.ok(cleanedAttacker(r));
  assert.deepEqual(h.combat,r.combat);
  assert.deepEqual(h.combat.suffered,{bites:2,drain:8,liquid:7,thorns:1,wound:2});
  assert.deepEqual(h.combat.suffered,gripHistory(b).combat.inflicted);
  assert.deepEqual(h.combat.inflicted,gripHistory(b).combat.suffered);
  assert.equal(h.received,1.25);
  assert.equal(r.received,.5);
  assert.equal(r.cost,1);
  assert.equal(gripHistory(c).combat,undefined);
  recordPartnerWound(4,b,a,10,10,false);
  recordGrips([link(a,b,.1)],4);
  assert.equal(h.combat.suffered.drain,8);
  assert.equal(h.recent[0].combat,undefined);
  assert.equal(h.attackedWhileCleaning,1);
  recordPartnerWound(5,b,a,1,1,false);
  assert.equal(h.attackedWhileCleaning,2);
  assert.ok(validGripHistory(h,0,5,0,3,158));
});

test('an interrupted meeting cannot pair past cleaning with a new injury, and the sparse format fails closed',()=>{
  const a=body(0),b=body(1);
  recordGrips([link(a,b,.2)],1);
  recordGrips([link(a,b)],3);
  recordPartnerWound(4,b,a,3,2,false);
  const h=gripHistory(a);
  assert.equal(h.attackedWhileCleaning,undefined);
  const row=writeGripHistory(0,h,true);
  assert.deepEqual(readGripHistory(row,0,4,158),h);
  assert.throws(()=>readGripHistory(row,0,4,157));
  assert.throws(()=>readGripHistory(row.slice(0,-1),0,4,158));
  for(const bad of [{liquid:4},{liquid:NaN},{bites:0},{drain:0},{thorns:-1},{wound:1}]){
    const invalid=structuredClone(h);
    Object.assign(invalid.combat.suffered,bad);
    assert.equal(validGripHistory(invalid,0,4,0,3,158),false);
  }
  assert.ok(!validGripHistory({...h,attackedWhileCleaning:1},0,4,0,3,158));
  assert.ok(!validGripHistory({...h,combat:undefined},0,4,0,3,158));
});

test('a combat partner outside the four latest remains searchable, while earlier packets stay clean',()=>{
  const a=body(0),bs=Array.from({length:5},(_,i)=>body(i+1));
  const links=bs.map(b=>link(a,b,.25));
  recordGrips(links,1);recordPartnerWound(2,bs[0],a,4,3,false);recordGrips(links,2);
  const w={rules:158,tick:2,living:new Map([a,...bs].map(b=>[b.id,b]))};
  assert.ok(pairWounded(w,0,1));
  assert.equal(pairWounded(w,0,2),false);
  assert.ok(gripHistory(a).recent.every(r=>!r.combat));
  assert.equal(readGripHistory(writeGripHistory(0,gripHistory(a),true),0,2,158).attackedWhileCleaning,1);
});

test('previous bites elsewhere cannot mark a new grip, or spend the same lifetime strike twice',()=>{
  const a=body(0),b=body(1),c=body(2),d=body(3);
  recordGrips([link(a,c),link(b,d)],1);
  recordPartnerWound(2,a,c,3,2,false);
  recordPartnerWound(2,b,d,3,2,false);
  recordGrips([link(a,b)],2);
  assert.ok(validOpenCombat(a,b,2,false));
  assert.ok(!validOpenCombat(a,b,2,true));
  const h=gripHistory(a);
  h.recent[0].combat=structuredClone(h.recent[1].combat);
  assert.ok(!validOpenCombat(a,b,2));
  assert.ok(!validGripHistory(h,0,2,0,4,158));
});

test('world passes settled strikes to histories which survive save, selection, release, rewind and continuation',async t=>{
  const w=await createBasin({seed:1321,scale:2,habitat:'archipelago',controller:'adaptive',gpu:false,rules:158});
  t.after(()=>w.dispose());
  while(!w.clasps.length && w.tick<600)w.step();
  assert.ok(w.clasps.length);
  const earlier=packView(w).packet;
  const {a,b}=w.state.claspPass.links[0];
  // Exercise the same post-strike hook as the fang solver without requiring
  // this particular first pair to have attack tissue.
  recordPartnerWound(w.tick+1,b,a,1,.75,false);
  assert.equal(typeof w.state.spatialGrid.observePartnerWound,'function');
  const restore=()=>loadFrames(checkpointFrames(w),undefined,{gpu:false});
  const copy=await restore();
  t.after(()=>copy.dispose());
  assert.equal(await digest(copy),await digest(w));
  const {packet}=packView(w);
  const missing=structuredClone(packet);
  delete missing.clasps[0].wounded;
  assert.throws(()=>unpackRecording(missing),/wounded/);
  const view=unpackDisplay(packet);
  assert.ok(pairWounded(view,a.id,b.id));
  applyViewDetail(view,inspectView(w,a.id));
  assert.deepEqual(gripHistory(view.living.get(a.id)),gripHistory(a));
  assert.deepEqual(gripHistory(unpackRecording(packView(w,null,undefined,{exactGeometry:true}).packet).living.get(b.id)),gripHistory(b));
  const clean=unpackDisplay(earlier,view);
  assert.ok(!pairWounded(clean,a.id,b.id));
  const corrupted=structuredClone(earlier);
  corrupted.clasps[0].wounded=true;
  assert.throws(()=>unpackRecording(corrupted),/wounded/);
  for(let i=0;i<12;i++){copy.step();w.step()}
  assert.equal(await digest(copy),await digest(w));
  a.observation.gripHistory.combat.suffered.liquid=1000;
  await assert.rejects(restore(),/Invalid/);
});
