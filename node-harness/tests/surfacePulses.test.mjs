import assert from 'node:assert/strict';
import test from 'node:test';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { injectVenom } from '../../sim-server/public/full-sim/js/classes/thornVenom.mjs';
import { startSurfacePulses, snapshotPulses, readPulses, PULSE_TICKS } from '../../sim-server/public/observatory/surfacePulses.mjs';
import { drawPulses } from '../../sim-server/public/observatory/surfaceDraw.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { reviewDescription } from '../../scripts/review-writer.mjs';

const cell=x=>({pos:{x,y:10},prevPos:{x,y:10},radius:1,invMass:1,localReserve:6,
  nodeType:2,signature:.4,preference:.4,selectivity:1,adhesion:1,permeability:.1});
function fixture(rules=158){
  const p=cell(99),q=cell(1),thorn={...cell(97),nodeType:0,thorn:true,venom:1,venomStock:1};
  const a={id:0,massPoints:[p,thorn],currentMaxEnergy:20,creatureEnergy:12,energyCostFromBaseNodes:0};
  const b={id:1,massPoints:[q],currentMaxEnergy:10,creatureEnergy:6,energyCostFromBaseNodes:0};
  const grid={},pass=new ClaspPass(),w={rules,width:100,height:100,tick:10,
    living:new Map([[0,a],[1,b]]),state:{spatialGrid:grid}};
  const sting=()=>injectVenom(a,thorn,b,q,.5,grid);
  const grip=()=>{
    pass.consider(a,p,b,q);
    pass.finish(w.state,{WORLD_WIDTH:100,WORLD_HEIGHT:100,EVOLUTION_RULES:rules},1/60);
  };
  startSurfacePulses(w);
  return {a,b,p,q,thorn,grid,pass,w,sting,grip};
}

test('pulses show bound venom and the exact removed fraction of mixed loads on the correct cell',()=>{
  const {p,q,w,sting,grip,pass,grid}=fixture();
  p.cleaning=1;
  q.toxinLoad=.25;
  let stings=0;
  grid.observeVenom=()=>stings++;
  assert.equal(sting(),.25);
  grip();
  const rows=snapshotPulses(w);
  assert.equal(stings,1);
  assert.deepEqual(rows[0],{tick:10,a:0,i:1,b:1,j:0,sting:.25,clean:0,venomRemoved:0});
  assert.deepEqual(rows[1],{tick:10,a:0,i:0,b:1,j:0,sting:0,clean:pass.rows[0].scrubB,venomRemoved:.25-q.venomLoad});
  assert.ok(Math.abs(rows[1].venomRemoved-rows[1].clean/2)<1e-12);
  assert.deepEqual(readPulses(rows,w,3),rows);
  w.tick++;sting();
  assert.deepEqual(snapshotPulses(w).map(x=>x.tick),[10,11]);
  w.tick+=PULSE_TICKS-1;
  assert.deepEqual(snapshotPulses(w).map(x=>x.tick),[11]);
  w.tick++;
  assert.equal(snapshotPulses(w),undefined);
});

test('no pulse from unbound stock, simulated omission, unexpressed allele, or old rules',()=>{
  const {q,thorn,w,grid,sting,grip,p}=fixture();
  q.venomLoad=1;sting();
  q.venomLoad=0;
  grid.omitVenom=()=>true;
  sting();
  delete grid.omitVenom;
  thorn.nodeType=2;
  sting();
  q.fouling=.8;p.cleaning=.9;
  grid.omitCleaning=()=>true;
  grip();
  assert.equal(snapshotPulses(w),undefined);
  const old=fixture(157);
  old.sting();
  assert.equal(snapshotPulses(old.w),undefined);
  assert.equal(old.grid.observeSurfacePulse,undefined);
});

test('follow physical sites through reindexing and never move a trace onto replacement tissue',()=>{
  const {a,b,w,sting}=fixture();
  sting();
  startSurfacePulses(w);
  const earlier=snapshotPulses(w);
  a.massPoints.shift(); b.massPoints.unshift(cell(22));
  const [r]=snapshotPulses(w);
  assert.deepEqual([r.a,r.i,r.b,r.j],[0,0,1,1]);
  assert.deepEqual([earlier[0].i,earlier[0].j],[1,0]);
  b.massPoints[1]=cell(1);
  assert.equal(snapshotPulses(w),undefined);
});

test('malformed chemistry cannot link the wrong site, duplicate a pulse, or mix cleaning and binding',()=>{
  const {w,sting}=fixture();
  sting();
  const [r]=snapshotPulses(w);
  for(const changes of [{tick:0},{tick:11},{j:-1},{i:2},{a:3},{sting:0},{clean:1},{sting:NaN},
      {sting:0,clean:.1,venomRemoved:.11},{venomRemoved:.05},{sting:-1}])
    assert.throws(()=>readPulses([{...r,...changes}],w,3),/surface pulse/);
  assert.throws(()=>readPulses([r,r],w,3),/Duplicate/);
  const self={...r,b:0,j:0};
  assert.deepEqual(readPulses([self],w,3),[self]);
  assert.throws(()=>readPulses([r,self],w,3),/Duplicate/);
  assert.throws(()=>readPulses([{...r,i:0}],w,3),/Invalid/);
  w.living.get(r.a).massPoints[r.i].venom=0;
  assert.throws(()=>readPulses([r],w,3),/Invalid/);
  assert.throws(()=>readPulses([r],{...w,rules:157},3),/surface pulses/);
});

test('recording size fallback drops the optional marks before older observations',()=>{
  const prior={meta:{rules:158},biteFlow:{captured:true}};
  const next={...prior,surfacePulses:[{sting:.25}]};
  const limit=Buffer.byteLength(JSON.stringify(prior));
  assert.deepEqual(reviewDescription(next,limit),{
    ...reviewDescription(prior,limit),surfacePulsesSkipped:'description size limit',
  });
  const reduced=reviewDescription(next,limit-1);
  assert.equal(reduced.biteFlowSkipped,'description size limit');
  assert.equal(reduced.surfacePulsesSkipped,'description size limit');
  assert.deepEqual(JSON.parse(reduced.description),{meta:prior.meta});
  assert.deepEqual(JSON.parse(reviewDescription(next).description),next);
});

test('a paused wrapped recording paints without constructing either mesh, and never shows third-party marks',()=>{
  const {w,sting}=fixture();
  sting();
  const rows=snapshotPulses(w),v={w:400,h:200,z:10,x:99,y:10};
  const calls=[],ctx=new Proxy({}, {get:(_,k)=>(...args)=>calls.push([k,...args])});
  for(const b of w.living.values()){
    b.pointOffset=0;
    b.source={points:b.massPoints.flatMap(p=>[p.pos.x,p.pos.y,p.radius,0,0,0])};
    Object.defineProperty(b,'massPoints',{get(){throw Error('unpacked the mesh')}});
  }
  assert.equal(drawPulses(ctx,w,v,rows,{a:1,b:2}),false);
  assert.equal(drawPulses(ctx,w,v,rows,null,2),false);
  assert.equal(drawPulses(ctx,w,v,rows,{a:1,b:0}),true);
  assert.deepEqual(calls.find(c=>c[0]==='translate'),['translate',220,100]);
  const earlier=calls.splice(0);
  drawPulses(ctx,w,v,rows,{a:1,b:0});
  assert.deepEqual(earlier,calls);
});

test('the worker, recording and reused display agree on transient contacts without altering a checkpoint',async t=>{
  const config={seed:1327,scale:2,habitat:'archipelago',controller:'adaptive',gpu:false,rules:158};
  const w=await createBasin(config),reference=await createBasin(config);
  t.after(()=>{w.dispose();reference.dispose()});
  const empty=packView(w).packet;
  for(let i=0;i<20;i++){w.step();reference.step()}
  const [a,b]=w.population;
  w.state.spatialGrid.observeSurfacePulse(a,a.massPoints[0],b,b.massPoints[0],0,.4,.1);
  const {packet}=packView(w,null,null,{exactGeometry:true});
  const live=unpackDisplay(packet);
  assert.deepEqual(unpackRecording(packet).surfacePulses,live.surfacePulses);
  assert.equal(live.surfacePulses.at(-1).clean,.4);
  assert.equal(unpackDisplay(empty,live).surfacePulses,undefined);
  assert.equal(await digest(w),await digest(reference));
});
