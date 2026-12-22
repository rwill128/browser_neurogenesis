import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { reviewDescription } from '../../scripts/review-writer.mjs';
import { startFieldForces, snapshotForces, readForces } from '../../sim-server/public/observatory/fieldForces.mjs';
import { drawFields } from '../../sim-server/public/observatory/fieldDraw.mjs';
import { fieldIndex, fieldLabels, fieldPanel } from '../../sim-server/public/observatory/fieldView.mjs';
import { fieldTrial } from '../fieldTrial.mjs';

function fixture(rules=159){
  const cell=(x,nodeType)=>({nodeType,pos:{x,y:15},radius:1,currentExertionLevel:.8,force:{x:0,y:0}});
  const body=(id,p)=>({id,massPoints:[p],observation:{offspring:0},getAveragePosition:()=>p.pos});
  const p=cell(98,N.REPULSOR),q=cell(2,N.ATTRACTOR);
  const a=body(0,p),b=body(1,q),c=body(2,cell(8,N.EATER)),d=body(3,cell(12,N.REPULSOR));
  const grid={},w={rules,tick:5,state:{spatialGrid:grid},width:100,height:100,clasps:[],
    living:new Map([a,b,c,d].map(v=>[v.id,v]))};
  const emit=()=>grid.observeFieldForce(a,p,b,q,-3,0,.45,9);
  return {p,q,a,b,c,d,grid,w,emit};
}

test('a field observation follows the original points and only lasts for the measured tick',()=>{
  const {w,p,q,a,b,grid,emit}=fixture();
  startFieldForces(w);
  startFieldForces(w);
  assert.equal(snapshotForces(w),undefined);
  emit();
  const first=snapshotForces(w);
  assert.deepEqual(first,[0,0,1,0,-3,0,.45,9,0,.8]);
  a.massPoints.unshift({...p});
  q.isFixed=true;
  assert.equal(snapshotForces(w)[1],1);
  w.tick++;
  assert.equal(snapshotForces(w),undefined);
  emit();
  assert.equal(snapshotForces(w)[8],2);
  assert.equal(first[8],0);
  b.massPoints[0]={...q};
  assert.equal(snapshotForces(w),undefined);
  assert.equal(Object.keys(grid).length,0);
  const old=fixture(157);
  startFieldForces(old.w);
  assert.equal(old.grid.observeFieldForce,undefined);
});

test('validate a recording before drawing, keeping older optional observations in tight space',()=>{
  const {w,emit}=fixture(158);
  startFieldForces(w);
  emit();
  const data=snapshotForces(w);
  const [row]=readForces(data,w,4);
  assert.equal(row.pull,false);
  for(const [key,value] of [[0,2],[0,1],[1,.5],[2,4],[3,-1],[4,0],[5,Infinity],[6,1],[6,.01],[7,0],[8,3],[9,2]]){
    const copy=data.slice();
    copy[key]=value;
    assert.throws(()=>readForces(copy,w,4),/field force/);
  }
  for(const bad of [[],[...data,...data],data.slice(1)])assert.throws(()=>readForces(bad,w,4),/field force/);
  assert.throws(()=>readForces(data,{...w,rules:157},4));
  assert.throws(()=>readForces(data,w,0));
  const prior={meta:{rules:159},surfacePulses:[{clean:1}]};
  const {description,fieldForcesSkipped}=reviewDescription({...prior,fieldForces:data},Buffer.byteLength(JSON.stringify(prior)));
  assert.deepEqual(JSON.parse(description),prior);
  assert.equal(fieldForcesSkipped,'description size limit');
});

test('reciprocal and gripped filters require the same pair even in a crowd',()=>{
  const {w,emit}=fixture();
  startFieldForces(w);emit();
  const r=readForces(snapshotForces(w),w,4)[0];
  const other={...r,a:3,b:0,x:8}, pair={a:0,b:1};
  w.fieldForces=[r,other];
  assert.equal(fieldIndex(w,'fieldBoth').size,0);
  assert.equal(fieldIndex(w,'fieldGrip').size,0);
  w.clasps=[{a:1,b:0}];
  assert.deepEqual([...fieldIndex(w,'fieldGrip').keys()],[0]);
  assert.deepEqual(fieldLabels(w,pair),['Repulsor','Pushed']);
  w.fieldForces.push({...r,a:1,b:0,pull:true});
  assert.deepEqual([...fieldIndex(w,'fieldBoth').keys()],[0,1]);
  assert.deepEqual(fieldLabels(w,pair),['Repulsor','Attractor']);
  const panel=()=>fieldPanel(w,w.living.get(0),(s,v)=>s+v,(s,id)=>s+'#'+id,pair);
  assert.match(panel(),/Target#1/);
  assert.doesNotMatch(panel(),/#3/);
  w.fieldForces=[other];
  assert.match(panel(),/No force recorded/);
  other.fixed=2;
  assert.equal(fieldIndex(w,'pushing').size,0);
});

test('draw the force on the free side across a seam without unpacking the mesh',()=>{
  const {w}=fixture();
  for(const body of w.living.values()){
    const [p]=body.massPoints;
    body.cellCount=1;body.pointOffset=0;
    body.source={points:[p.pos.x,p.pos.y,p.radius,p.nodeType<<2,0,0]};
    Object.defineProperty(body,'massPoints',{get(){throw Error('unpacked a mesh')}});
  }
  w.fieldForces=readForces([0,0,1,0,-3,0,.45,9,1,.8],w,4);
  const v={x:0,y:15,w:320,h:200,z:10},calls=[];
  const ctx=new Proxy({},{get:(_,k)=>(...args)=>calls.push([k,...args])});
  assert.equal(drawFields(ctx,w,v,{a:0,b:3}),false);
  assert.equal(drawFields(ctx,w,v,{a:1,b:0}),true);
  assert.deepEqual(calls.find(c=>c[0]==='translate'),['translate',180,100]);
  assert.equal(calls.filter(c=>c[0]==='rotate').length,1);
  const earlier=calls.splice(0);
  drawFields(ctx,w,v,{a:1,b:0});
  assert.deepEqual(calls,earlier);
});

test('a real worker packet agrees with a recorded frame and a world without observers',async t=>{
  const opts={seed:1329,scale:2,rules:159,habitat:'archipelago',controller:'adaptive',gpu:false};
  const w=await createBasin(opts),reference=await createBasin(opts);
  t.after(()=>{w.dispose();reference.dispose()});
  const before=packView(w).packet;
  for(let i=0;i<30;i++){w.step();reference.step()}
  const {packet}=packView(w,null,null,{exactGeometry:true});
  const live=unpackDisplay(packet);
  assert.ok(live.fieldForces?.length);
  assert.deepEqual(unpackRecording(packet).fieldForces,live.fieldForces);
  assert.equal(unpackDisplay(before,live).fieldForces,undefined);
  assert.equal(await digest(w),await digest(reference));
});

test('a paid intervention follows the same actuator, leaves other forces intact and cleans up on failure',async()=>{
  const opts={actor:0,partner:1,cell:1,ticks:3,prelude:1,parallel:false};
  for(const [mode,count] of [['normal',0],['once',1],['elsewhere',1],['pair',3]]){
    const {w,a,p,b,q,c,d,grid}=fixture();
    a.energyCostFromRepulsorNodes=0;
    let calls=0;
    const previous=grid.observePartnerWound=function(){assert.equal(this,grid);calls++};
    w.step=()=>{
      w.tick++;
      a.energyCostFromRepulsorNodes++;
      if(!grid.omitFieldForce?.(a,p,b,q,-3,0,.45,9))grid.observeFieldForce?.(a,p,b,q,-3,0,.45,9);
      grid.omitFieldForce?.(d,d.massPoints[0],c,c.massPoints[0]);
      grid.observePartnerWound(d,c,d.massPoints[0],c.massPoints[0],1,0,true);
      grid.observePartnerWound(b,a,q,p,3,0,true);
    };
    const r=await fieldTrial(w,{...opts,mode});
    assert.deepEqual(r.rows[0].proposed,{x:-3,y:0,effort:.45,reach:9});
    assert.equal(r.withheld,count);
    assert.equal(r.rows.filter(r=>r.force).length,mode==='elsewhere'?3:3-count);
    assert.ok(r.rows.every(r=>r.fieldBill===1));
    assert.deepEqual(r.extra,{a:3,b:2,i:0,j:0});
    assert.equal(calls,8);
    assert.equal(grid.observePartnerWound,previous);
    assert.deepEqual(r.rows.at(-1).strikes,[{tick:w.tick,attacker:1,target:0,
      removed:3,credited:0,from:0,to:0,thorn:true,attached:false}]);
    assert.equal(grid.observeFieldForce,undefined);
    w.step=()=>w.tick++;
    await assert.rejects(fieldTrial(w,opts),/first tick/);
    assert.equal(grid.observePartnerWound,previous);
    assert.equal(grid.omitFieldForce,undefined);
  }
});
