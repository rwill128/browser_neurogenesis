import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { isSurfaceThorn } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { reviewDescription } from '../../scripts/review-writer.mjs';
import { startInterceptions, snapshotInterceptions, readInterceptions, drawInterceptions } from '../../sim-server/public/observatory/interceptionMarks.mjs';

const tooth={item:{station:1.4,guard:{ux:-1,uy:0,tip:.1}}};
const pressure={impulse:.3,nx:1,ny:0};
function scene(){
  const p={nodeType:0,pos:{x:98,y:2},radius:1},q={nodeType:1,pos:{x:1,y:2},radius:1,thorn:true,fangBias:.7};
  const a={id:0,massPoints:[p]}, b={id:1,massPoints:[q]};
  const grid={},w={width:100,height:100,rules:202,tick:41,living:new Map([[0,a],[1,b]]),state:{spatialGrid:grid}};
  startInterceptions(w);
  return {w,b,grid,hit:load=>grid.observeInterception(a,p,b,q,tooth,load)};
}

test('a spark needs pressure, stays on its original tip and fades even across the seam',()=>{
  const {w,b,grid,hit}=scene();
  hit(null);
  assert.equal(snapshotInterceptions(w),undefined);
  const listener=grid.observeInterception;
  startInterceptions(w);
  assert.equal(grid.observeInterception,listener);
  hit(pressure);
  w.tick++;
  hit(pressure);
  const rows=snapshotInterceptions(w);
  assert.deepEqual(rows,[{a:0,i:0,b:1,j:0,tick:42,dx:-1.5,dy:0}]);
  const marks=[];
  const ctx=new Proxy({translate:(x,y)=>marks.push([x,y])},{get:(o,k)=>o[k]??(()=>{})});
  const v={x:99.5,y:2,w:90,h:80,z:4};
  assert.equal(drawInterceptions(ctx,w,v,rows,null,2),false);
  assert.equal(drawInterceptions(ctx,w,v,rows,{a:1,b:0},null,true),true);
  assert.deepEqual(marks,[[45,40]]);
  b.massPoints.unshift({...b.massPoints[0]});
  assert.equal(snapshotInterceptions(w)[0].j,1);
  b.massPoints[1].detached=true;
  assert.equal(snapshotInterceptions(w),undefined);
  b.massPoints[1].detached=false;
  w.tick+=20;
  assert.equal(drawInterceptions(ctx,w,v,rows,null,null),false);
  assert.equal(snapshotInterceptions(w),undefined);
});

test('only active weapons, finite local offsets and fresh strikes are replayable',()=>{
  const {w,hit}=scene();
  hit(pressure);
  const rows=snapshotInterceptions(w);
  const read=x=>readInterceptions(x,w,2);
  assert.deepEqual(rows,read(rows));
  for(const patch of [{tick:42},{tick:21},{i:-1},{j:1},{dx:-1.8},{dy:Infinity},{dx:NaN},{b:0},{a:1}]){
    assert.throws(()=>read([{...rows[0],...patch}]),/interception/);
  }
  assert.throws(()=>read(rows.concat(rows)),/interception/);
  w.rules=201;
  assert.throws(()=>read(rows),/interception/);
  const packet={meta:{rules:202},selfHits:[{tick:41}]};
  assert.deepEqual(reviewDescription({...packet,interceptions:rows},JSON.stringify(packet).length),
    {...reviewDescription(packet),interceptionsSkipped:'description size limit'});
});

test('worker and recording round trip a host deflection, clear it on rewind and leave private probes alone',async t=>{
  const w=await createBasin({seed:17,habitat:'tidelands',scale:4,rules:202,gpu:false,controller:'adaptive'});
  t.after(()=>w.dispose());
  const open=packView(w).packet;
  w.step();
  const fang=p=>p.nodeType===NodeType.PREDATOR && !p.thorn;
  const point=p=>isSurfaceThorn(p,w.rules);
  const a=w.population.find(o=>o.massPoints.some(fang)), b=w.population.find(o=>o!==a && o.massPoints.some(point));
  const grid=w.state.spatialGrid;
  grid.observeInterception(a,a.massPoints.find(fang),b,b.massPoints.find(point),tooth,pressure);
  const {packet}=packView(w,null,null,{exactGeometry:true});
  const live=unpackDisplay(packet);
  assert.equal(live.interceptions[0].b,b.id);
  assert.deepEqual(unpackRecording(packet).interceptions,live.interceptions);
  assert.equal(unpackDisplay(open,live).interceptions,undefined);
  const probe=()=>{};
  const fake={state:{spatialGrid:{observeInterception:probe}},rules:202};
  startInterceptions(fake);
  assert.equal(fake.state.spatialGrid.observeInterception,probe);
});
