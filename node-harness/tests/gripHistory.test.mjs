import test from 'node:test';
import assert from 'node:assert/strict';
import { gripHistory, recordGrips, validGripHistory } from '../../sim-server/public/observatory/gripHistory.mjs';
import { packView, unpackDisplay, unpackRecording, inspectView, applyViewDetail } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const body=id=>({id,observation:{}});
const link=(a,b,flow=0,scrubB=0,scrubA=0)=>({
  a,b,p:{radius:2},q:{radius:3},row:{flow,scrubA,scrubB},
});
const settings={seed:1321,scale:2,habitat:'archipelago',controller:'adaptive',gpu:false};

test('one continuous meeting can switch sites and direction, with cleaning paid at target area',()=>{
  const a=body(0),b=body(1);
  recordGrips([link(a,b,.5,.125),link(b,a,-.25,0,.25)],1);
  assert.equal(gripHistory(a).returns,0);
  recordGrips([link(b,a,.25)],2);
  recordGrips([link(a,b,-.25,.125)],3);
  assert.deepEqual(gripHistory(a),{
    ticks:3,meetings:1,returns:1,cleaned:.5,cleared:0,cost:6.5,sent:.75,received:.5,
    recent:[{id:1,start:1,end:3,peak:2,count:1,sent:.75,received:.5,cleaned:.5,cleared:0,cost:6.5}],
  });
  const h=gripHistory(b);
  assert.equal(h.returns,0);assert.equal(h.cost,0);assert.equal(h.cleared,.5);
  assert.equal(h.sent,.5);assert.equal(h.received,.75);
});

test('a break or a different partner separates cleaning from receipt',()=>{
  const a=body(0),b=body(1),c=body(2);
  recordGrips([link(a,b,0,.125),link(a,c,-.25)],1);
  recordGrips([link(b,a,.25)],3);
  const h=gripHistory(a);
  assert.equal(h.ticks,2);assert.equal(h.meetings,3);assert.equal(h.returns,0);
  assert.equal(validGripHistory(h,0,3,0,3),true);
  assert.equal(validGripHistory({...h,returns:1},0,3,0,3),false);
  for (const change of [{id:0},{id:3},{end:4},{start:2},{count:2},{peak:0},{received:Infinity},{cost:1}]) {
    const bad=structuredClone(h);
    Object.assign(bad.recent[0],change);
    assert.equal(validGripHistory(bad,0,3,0,3),false,JSON.stringify(change));
  }
  assert.equal(validGripHistory(h,0,3,1,3),false);
});

test('six partners persist across reordered ticks while the visible list stays bounded',()=>{
  const a=body(0),links=Array.from({length:6},(_,i)=>link(a,body(i+1),.5));
  recordGrips(links,1);recordGrips(links.reverse(),2);
  const h=a.observation.gripHistory;
  assert.ok(validGripHistory(h,0,2,0,7));
  assert.equal(h.meetings,6);assert.equal(h.recent.length,6);
  assert.equal(gripHistory(a).recent.length,4);
  recordGrips([links[0]],3);
  assert.equal(h.recent.length,4);assert.equal(h.recent[0].sent,1.5);
  assert.equal(h.ticks,3);assert.equal(h.sent,6.5);
  assert.ok(validGripHistory(h,0,3,0,7));
});

test('sparse views keep selected and recorded meetings, clear reused slots and reject corrupt data',async t=>{
  const w=await createBasin({...settings,rules:156,scale:1});
  t.after(()=>w.dispose());
  const before=packView(w).packet;
  assert.equal(before.gripRows,undefined);
  w.step();
  const [a,b,c]=w.population;
  recordGrips([link(a,b,.125),link(a,c,-.25,.125)],w.tick);
  const {packet}=packView(w),live=unpackDisplay(packet);
  const read=v=>gripHistory(v.living.get(a.id));
  assert.equal(read(live).recent.length,1);
  const bridge=unpackDisplay(packView(w,null,undefined,{exactGeometry:true,fullGripHistory:false}).packet);
  assert.equal(read(bridge).recent.length,1);
  const detail=inspectView(w,a.id);
  const conflict=structuredClone(detail);
  conflict.gripRecord[3]++;
  assert.throws(()=>applyViewDetail(live,conflict),/Inconsistent grip history/);
  assert.equal(live.selectedId,null);
  applyViewDetail(live,detail);
  assert.deepEqual(read(live),gripHistory(a));
  assert.deepEqual(read(unpackDisplay(packView(w,a.id).packet)),gripHistory(a));
  const film=unpackRecording(packView(w,null,undefined,{exactGeometry:true}).packet);
  assert.deepEqual(read(film),gripHistory(a));
  assert.throws(()=>applyViewDetail(live,{...detail,id:c.id}),/grip history/);
  assert.equal(live.selectedId,a.id);
  assert.throws(()=>applyViewDetail(live,{...detail,observation:{gripHistory:{}}}),/grip history/);
  const r=packet.gripRows[0];
  for(const gripRows of [[],[r,r],[r.slice(1)],[[-1,...r.slice(1)]],[[r[0],4,...r.slice(2)]]])
    assert.throws(()=>unpackRecording({...packet,gripRows}),/grip history/);
  assert.equal(read(unpackDisplay(before,live)),undefined);
});

test('a mid-grip save preserves both individuals and cannot silently drop an open history',async t=>{
  const w=await createBasin({...settings,rules:156});
  t.after(()=>w.dispose());
  while(!w.clasps.length && w.tick<600)w.step();
  assert.ok(w.clasps.length);
  const {a,b}=w.state.claspPass.links[0];
  const saved=a.observation.gripHistory;
  assert.ok(saved && gripHistory(b));
  const restore=()=>loadFrames(checkpointFrames(w),undefined,{gpu:false});
  delete a.observation.gripHistory;
  await assert.rejects(restore());
  a.observation.gripHistory={...saved,ticks:w.tick+1};
  await assert.rejects(restore());
  a.observation.gripHistory=saved;
  const copy=await restore();
  t.after(()=>copy.dispose());
  assert.equal(await digest(copy),await digest(w));
  for(let i=0;i<48;i++){w.step();copy.step()}
  assert.equal(await digest(copy),await digest(w));
  assert.deepEqual(gripHistory(copy.living.get(a.id)),gripHistory(a));
  assert.deepEqual(gripHistory(copy.living.get(b.id)),gripHistory(b));
});

test('the film follows only joint seeds formed on camera and never wakes a dormant embryo',async()=>{
  const {gripMeter}=await import('../../sim-server/public/observatory/claspFilm.mjs');
  const {dormantSeeds}=await import('../../sim-server/public/observatory/seed-state.mjs');
  const motes=[],stats={pollinated:0},world={tick:10,rules:155,dispersal:{motes,stats},
    living:new Map([[0,body(0)],[1,body(1)]])};
  function seed(donor,tick){
    const m={kind:'seed',x:7,y:9,journey:[8,3,4,tick,1,2,7,9],get embryo(){throw Error('woke a seed')}};
    dormantSeeds.set(m,{parentBodyId:1,pollenParentId:donor});stats.pollinated++;motes.push(m);
    return m;
  }
  const meter=gripMeter(world,0,1);
  seed(0,9);seed(2,10);
  assert.equal(meter.observe().shared,undefined);
  world.tick++;
  const m=seed(0,11), first=meter.observe();
  assert.deepEqual(first.shared,{parent:1,donor:0,x:7,y:9,landed:false,release:8,fertilized:11});
  m.x++;m.landed=true;world.tick++;
  assert.equal(meter.observe().shared.landed,true);
  assert.equal(first.shared.x,7);
  motes.pop();world.tick++;
  assert.equal(meter.observe().shared,undefined);
});
