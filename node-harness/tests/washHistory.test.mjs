import test from 'node:test';
import assert from 'node:assert/strict';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { gripHistory, readGripHistory, recordGrips, recordWash, validGripHistory,
  WASH_HISTORY_RULES as rules, writeGripHistory } from '../../sim-server/public/observatory/gripHistory.mjs';
import { packView, unpackDisplay, unpackRecording, inspectView, applyViewDetail } from '../../sim-server/public/observatory/viewPacket.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const organism=id=>({id,observation:{}});
const point=(nodeType,x)=>({nodeType,radius:1,localReserve:8,invMass:1,pos:{x,y:10},prevPos:{x,y:10},
  preference:.1,signature:.1,selectivity:1,adhesion:1,permeability:0,cleaning:.8});
function visit(a,b,tick,from=0,to=7) {
  const p=point(from,99),q=point(to,1);
  recordWash(tick,a,p,b,q,4,.02,.6,.6125);
  recordGrips([{a,p,b,q,row:{flow:0,scrubB:.01,scrubA:0}}],tick);
}

test('two real strokes report the correct tissue, material, charged energy and immediate activity',()=>{
  const a=organism(0), b=organism(1), p=point(0,99), q=point(7,1);
  Object.assign(p,{thorn:true,fouling:.3,venomLoad:.1});
  Object.assign(q,{dyeLoad:.4,toxinLoad:.08});
  for (const [body,cell] of [[a,p],[b,q]]) Object.assign(body,{
    massPoints:[cell],creatureEnergy:8,currentMaxEnergy:10,energyCostFromBaseNodes:0
  });
  const pass=new ClaspPass(), trace=[];
  const spatialGrid={recordWash:(...args)=>recordWash(1,...args), observeSurfacePulse:(...args)=>trace.push(args)};
  pass.consider(a,p,b,q);
  pass.finish({spatialGrid},{WORLD_WIDTH:100,WORLD_HEIGHT:100,EVOLUTION_RULES:rules},1/60);
  recordGrips(pass.links,1);
  assert.equal(trace.length,2);
  const x=gripHistory(a).washes[0], y=gripHistory(b).washes[0];
  assert.equal(x.id,b.id);
  assert.deepEqual(x.out,y.in);
  assert.notEqual(x.out,y.in);
  assert.deepEqual(x.in,y.out);
  assert.deepEqual([x.out.from,x.out.to,x.out.mask,x.in.from,x.in.to,x.in.mask],[10,7,6,7,10,9]);
  assert.equal(x.out.cost,a.energyCostFromBaseNodes);
  assert.equal(x.in.cost,b.energyCostFromBaseNodes);
  assert.ok(x.out.after>x.out.before && x.in.after>x.in.before);
  for (const [actor,,,,,,,detail,before,after] of trace) {
    const s=actor===a?x.out:x.in;
    assert.deepEqual([s.cost,s.before,s.after],[detail.cost,before,after]);
  }
  assert.equal(validGripHistory(gripHistory(a),0,1,0,2,rules),true);
});

test('paid directions can span different cells and encounters, survive unrelated grips and expire by partner',()=>{
  const a=organism(0), b=organism(1);
  visit(b,a,1,2,0);
  for(let i=2;i<8;i++)recordGrips([{a,b:organism(i),p:{},q:{},row:{flow:0,scrubA:0,scrubB:0}}],i);
  assert.equal(gripHistory(a).recent.some(r=>r.id===1),false);
  visit(a,b,8);
  const h=gripHistory(a),pair=h.washes[0];
  assert.deepEqual([pair.in.tick,pair.in.from,pair.out.tick,pair.out.to],[1,2,8,7]);
  const row=writeGripHistory(2,h,false);
  const short=readGripHistory(row,a.id,8,rules);
  assert.equal(short.recent.length,1);
  assert.deepEqual(short.washes,h.washes);
  for(let i=2;i<=4;i++)visit(a,organism(i),7+i);
  visit(a,b,12,1,4);
  assert.equal(pair.out.from,1);
  assert.equal(pair.in.tick,1);
  visit(a,organism(5),13);
  assert.deepEqual(h.washes.map(p=>p.id),[5,1,4,3]);
  assert.equal(short.washes[0].out.from,0);
  for(let i=6;i<=8;i++) visit(a,organism(i),8+i);
  assert.ok(!h.washes.some(q=>q.id===1));
  visit(b,a,17);
  assert.equal(h.washes[0].out,undefined);
  assert.ok(validGripHistory(h,0,17,0,9,rules));
});

test('reject impossible role, material, time, price and direction or a mismatched rules version',()=>{
  const a=organism(0),b=organism(1);
  visit(a,b,3);
  const h=gripHistory(a), row=writeGripHistory(0,h,true);
  assert.ok(validGripHistory(h,0,4,0,2,rules));
  assert.throws(()=>readGripHistory(row,0,4,rules-1));
  for(const change of [{from:11},{to:-1},{to:'2'},{mask:16},{mask:0},{tick:0},{tick:5},
      {cost:0},{cost:.04},{cost:NaN},{before:.8},{before:-1},{after:1.1}]){
    const bad=structuredClone(h);
    Object.assign(bad.washes[0].out,change);
    assert.equal(validGripHistory(bad,0,4,0,2,rules),false,JSON.stringify(change));
    assert.throws(()=>readGripHistory(writeGripHistory(0,bad,true),0,4,rules));
  }
  for (const change of [{id:0},{id:2},{in:h.washes[0].out},{out:null}]) {
    const bad=structuredClone(h);
    Object.assign(bad.washes[0],change);
    assert.equal(validGripHistory(bad,0,4,0,2,rules),false);
  }
  for(const [index,value] of [[10,0],[10,99],[12,0],[12,4],[12,-1]]){
    const bad=row.slice();bad[index]=value;
    assert.throws(()=>readGripHistory(bad,0,4,rules));
  }
});

test('a live frame, later detail, recording and restored simulation agree on the same two payments',async t=>{
  const w=await createBasin({seed:1321,rules,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const before=packView(w).packet;
  w.step();
  const [a,b]=w.population;
  visit(a,b,w.tick);
  visit(b,a,w.tick,2,0);
  const live=unpackDisplay(packView(w).packet);
  const read=v=>gripHistory(v.living.get(a.id)).washes;
  const expected=gripHistory(a).washes;
  assert.deepEqual(read(live),expected);
  const detail=inspectView(w,a.id);
  applyViewDetail(live,detail);
  const bad=structuredClone(detail);
  bad.gripRecord[14]=5;
  assert.throws(()=>applyViewDetail(live,bad),/grip history/i);
  assert.deepEqual(read(unpackRecording(packView(w,null,undefined,{exactGeometry:true}).packet)),expected);
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.deepEqual(read(copy),expected);
  for(let i=0;i<4;i++){w.step();copy.step()}
  assert.equal(await digest(w),await digest(copy));
  assert.equal(gripHistory(unpackDisplay(before,live).living.get(a.id)),undefined);
});
