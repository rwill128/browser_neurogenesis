import assert from 'node:assert/strict';
import test from 'node:test';
import { HIT_TICKS, startThornHits, snapshotThornHits, readThornHits } from '../../sim-server/public/observatory/thornHits.mjs';
import { drawThornHits } from '../../sim-server/public/observatory/thornDraw.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { isThorn } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { reviewDescription } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function fixture(){
  const p={nodeType:0,thorn:true,pos:{x:1,y:5},radius:1};
  const q={nodeType:7,pos:{x:99,y:5},radius:1};
  const a={id:1,massPoints:[p]},b={id:2,massPoints:[q]};
  const grid={},w={tick:100,rules:166,width:100,height:100,living:new Map([[1,a],[2,b]]),state:{spatialGrid:grid}};
  startThornHits(w);
  const strike=(before,after,loss=0)=>grid.observeThorn(a,b,p,q,{}, {nx:-1,ny:0},before,after,loss);
  return {p,q,a,b,grid,w,strike};
}

test('a dry thorn can wear a coating, then draw local reserves with no bite, wash or sting',()=>{
  const {w,strike}=fixture();
  strike(.2,.2);
  assert.equal(snapshotThornHits(w),undefined);
  w.tick++;
  strike(.2,.1);
  const [chip]=snapshotThornHits(w);
  assert.equal(chip.loss,0);
  assert.equal(chip.before-chip.after,.1);
  w.tick++;
  strike(.1,0,94);
  const [hit]=snapshotThornHits(w);
  assert.deepEqual([hit.a,hit.b,hit.tick,hit.loss],[1,2,102,94]);
  assert.equal(chip.loss,0);
  w.tick++;
  strike(.02,.01);
  const both=readThornHits(snapshotThornHits(w),w,2);
  assert.deepEqual(both[0],hit);
  assert.deepEqual([both[1].tick,both[1].loss],[103,0]);
  w.tick+=HIT_TICKS-1;
  assert.deepEqual(snapshotThornHits(w),[both[1]]);
  w.tick++;
  assert.equal(snapshotThornHits(w),undefined);
  strike(.04,0);
  assert.equal(snapshotThornHits(w)[0].loss,0);
});

test('on a recording size limit keep other activity intact before the new marker',()=>{
  const prior={meta:{rules:167},surfacePulses:[{sting:.25}],biteFlow:{captured:true}};
  const full={...prior,thornHits:[{tick:1,loss:90}]};
  const limit=Buffer.byteLength(JSON.stringify(prior));
  assert.deepEqual(reviewDescription(full,limit),{
    ...reviewDescription(prior,limit),thornHitsSkipped:'description size limit'
  });
  assert.deepEqual(JSON.parse(reviewDescription(full).description),full);
});

test('a mark follows the two surviving cells across reindexing and never jumps to a replacement',()=>{
  const {a,b,w,strike,p,q}=fixture();
  strike(0,0,1);
  a.massPoints.unshift({...p});
  b.massPoints.unshift({...q});
  const [hit]=snapshotThornHits(w);
  assert.deepEqual([hit.i,hit.j],[1,1]);
  b.massPoints[1]={...q};
  assert.equal(snapshotThornHits(w),undefined);
  b.massPoints[1]=q;
  p.detached=true;
  assert.equal(snapshotThornHits(w),undefined);
});

test('replay verifies anatomy, age, actual loss and one target per thorn per tick',()=>{
  const {w,strike,p}=fixture();
  strike(.3,0,5);
  const rows=snapshotThornHits(w);
  const check=v=>readThornHits(v,w,2);
  assert.deepEqual(check(rows),rows);
  assert.throws(()=>check([...rows,...rows]),/thorn/);
  for(const mod of [{i:-1},{i:1},{j:1},{a:2},{b:35},{tick:101},{tick:76},{before:2},{after:.4},
    {angle:NaN},{loss:-1},{loss:0,before:0},{loss:Infinity},{b:1,j:0}]){
    assert.throws(()=>check([{...rows[0],...mod}]),/thorn/);
  }
  p.thorn=false;
  assert.throws(()=>check(rows),/thorn/);
  p.thorn=true;
  w.rules=153;
  assert.throws(()=>check(rows),/thorn/);
  assert.equal(check(undefined),undefined);
});

test('a thorn event is drawn locally across the seam and respects pair, selection and reduced motion',()=>{
  const {w,strike}=fixture();
  strike(.3,0,18);
  const rows=snapshotThornHits(w),v={x:1,y:5,w:160,h:120,z:5};
  const points=[];
  const ctx=new Proxy({translate:(x,y)=>points.push([x,y])},{get:(o,k)=>o[k]??(()=>{})});
  const draw=(pair,selected,reduced)=>drawThornHits(ctx,w,v,rows,pair,selected,reduced);
  assert.equal(draw({a:1,b:8}),false);
  assert.equal(draw(null,8),false);
  assert.equal(draw({a:2,b:1},null,true),true);
  assert.deepEqual(points[0],[70,60]);
  const still=points.splice(0);
  w.tick+=5;
  assert.equal(draw(null,1,true),true);
  assert.deepEqual(points.splice(0),still);
  assert.equal(draw(null,2,false),true);
  assert.notDeepEqual(points,still);
  w.tick+=HIT_TICKS;
  assert.equal(draw(),false);
});

test('no audit hook is replaced, including when the observer is started more than once',()=>{
  const audit=()=>{};
  const grid={observeThorn:audit},world={rules:166,state:{spatialGrid:grid}};
  startThornHits(world);
  assert.equal(grid.observeThorn,audit);
  const {w,strike}=fixture();
  strike(0,0,5);
  startThornHits(w);
  assert.equal(snapshotThornHits(w).length,1);
});

test('recorded and live frames agree and an older frame clears the marks without changing the world',async t=>{
  const config={seed:1340,rules:167,scale:4,habitat:'archipelago',gpu:false,controller:'adaptive'};
  const w=await createBasin(config),ref=await createBasin(config);
  t.after(()=>{w.dispose();ref.dispose()});
  const opening=packView(w).packet;
  for(let i=0;i<15;i++){w.step();ref.step()}
  const a=w.population.find(o=>o.massPoints.some(isThorn));
  const b=w.population.find(o=>o!==a);
  w.state.spatialGrid.observeThorn(a,b,a.massPoints.find(isThorn),b.massPoints[0],{},{nx:1,ny:0},.21,0,12);
  const {packet}=packView(w,null,null,{exactGeometry:true});
  const live=unpackDisplay(packet);
  assert.equal(live.thornHits.at(-1).loss,12);
  assert.deepEqual(unpackRecording(packet).thornHits,live.thornHits);
  assert.equal(unpackDisplay(opening,live).thornHits,undefined);
  assert.equal(await digest(w),await digest(ref));
});
