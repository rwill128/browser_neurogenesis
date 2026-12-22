import assert from 'node:assert/strict';
import test from 'node:test';
import {washLight} from '../../sim-server/public/observatory/washLight.mjs';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {receiveMeal} from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';
import {digest} from '../../scripts/replay-world.mjs';

const near=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' vs '+b);
const cell=(x,r)=>({pos:{x,y:8},prevPos:{x,y:8},radius:1,invMass:1,policyOrigin:'physical/'+x,
  nodeType:N.PHOTOSYNTHETIC,localReserve:r,cleaning:.6,adhesion:1,permeability:1,
  preference:.1,signature:.1,selectivity:1,venomLoad:.1,toxinLoad:.05,dyeLoad:.2,fouling:.1});
function body(id,...points){
  return {id,massPoints:points,creatureEnergy:points.reduce((n,p)=>n+p.localReserve,0),currentMaxEnergy:10*points.length,
    energyGainedFromPhotosynthesis:20,energyGainedFromEating:1,energyGainedFromPredation:2,energyCostFromBaseNodes:0};
}
function observe(t,w,idA=0,idB=1){
  const grid=w.state.spatialGrid,restore=[];
  t.after(()=>restore.reverse().forEach(f=>f()));
  return washLight(w,idA,idB,(k,value)=>{
    const d=Object.getOwnPropertyDescriptor(grid,k);
    restore.push(()=>d?Object.defineProperty(grid,k,d):delete grid[k]);
    Object.defineProperty(grid,k,{configurable:true,value});
  });
}
function fixture(t){
  const a=body(0,cell(10,8),cell(20,4)),b=body(1,cell(12,6),cell(22,7),cell(32,6)),c=body(2,cell(30,8));
  const grid={},pass=new ClaspPass(),living=new Map([a,b,c].map(s=>[s.id,s]));
  const w={rules:166,tick:50,living,state:{spatialGrid:grid,claspPass:pass}};
  const prior={loss:0,pulse:0,light:0};
  grid.observeLightLoss=(x,n)=>prior.loss+=n;
  grid.observeSurfacePulse=()=>prior.pulse++;
  grid.renewalTrial={light:()=>prior.light++};
  const study=observe(t,w);
  function contact(){
    pass.consider(a,a.massPoints[0],b,b.massPoints[0]);
    pass.consider(a,a.massPoints[1],b,b.massPoints[1]);
    pass.consider(c,c.massPoints[0],b,b.massPoints[2]);
    pass.finish(w.state,{EVOLUTION_RULES:166,WORLD_WIDTH:100,WORLD_HEIGHT:100},1/60);
  }
  function light(x,p,n){
    x.energyGainedFromPhotosynthesis+=n;
    grid.renewalTrial.light(x,p,n);
  }
  return {w,a,b,c,prior,grid,study,contact,light};
}

test('simultaneous reciprocal strokes use exact local prices, incoming material and separate third-party flows',t=>{
  const {a,b,w,prior,study,contact,light}=fixture(t);
  w.tick++;
  light(a,a.massPoints[0],1);
  contact();
  study.sample();
  const f=study.summary();
  assert.deepEqual([f.from,f.to,f.contacts,f.ticks,f.a.payments,f.b.washes],[50,51,2,1,2,2]);
  assert(f.a.sent>0&&f.a.received>0&&f.b.otherReceived>0&&f.b.otherCost>0);
  near(f.a.sent,f.b.received);
  near(f.a.received,f.b.sent);
  near(a.energyCostFromBaseNodes,f.a.pairCost);
  near(b.energyCostFromBaseNodes,f.b.pairCost+f.b.otherCost);
  near(f.a.pairCost,2*f.b.removed);
  near(f.b.removed,f.b.dye+f.b.venom+f.b.mucus+f.b.toxin);
  assert.equal(f.firstPaid.payer,1);
  assert.equal(f.firstPaid.next,undefined);
  assert.equal(f.a.sites[0].nextLight,0);
  assert.equal(prior.pulse,6);
  w.tick++;
  light(a,a.massPoints[0],.5);
  light(b,b.massPoints[0],.8);
  contact();
  study.sample();
  const g=study.summary();
  assert.equal(g.firstPaid.next.light,.5);
  assert.equal(g.a.firstPaid.next.light,.8);
  assert.equal(g.a.sites[0].nextLight,.5);
  assert.equal(g.a.sites[0].nextHarvests,1);
  assert(g.a.sites[0].nextActivity>0);
  assert.equal(g.routes.length,2);
  assert.equal(g.ticks,2);
  assert.equal(f.firstPaid.next,undefined);
  assert.equal(prior.light,3);
});

test('site-level bounds apply clipping per tick, retaining the preexisting loss callback',t=>{
  const {a,w,prior,study,grid,light}=fixture(t);
  w.tick++;
  light(a,a.massPoints[0],2);
  light(a,a.massPoints[1],6);
  grid.observeLightLoss(a,3);
  grid.observeRecycling(a,a.massPoints[1],.1,1,.1,.5,.2,1,4,1,1,100,.1,2);
  study.sample();
  w.tick++;
  light(a,a.massPoints[0],4);
  grid.observeLightLoss(a,4);
  study.sample();
  const f=study.summary().a;
  assert.equal(prior.loss,7);
  assert.deepEqual([f.light,f.lost,f.usable,f.basal,f.renewal],[12,7,5,2,1]);
  assert.deepEqual(f.sites.map(p=>[p.usableMin,p.usableMax]),[[0,2],[3,5]]);
});

test('replacing a point after a wash never earns a next-harvest receipt for the old site',t=>{
  const {a,w,study,contact,light}=fixture(t);
  w.tick++;
  contact();
  study.sample();
  const old=a.massPoints.shift();
  old.detached=true;
  const replacement=cell(10,6);
  a.massPoints.push(replacement);
  w.tick++;
  light(a,replacement,4);
  light(a,a.massPoints[0],2);
  w.living.delete(1);
  study.sample();
  const f=study.summary();
  assert.equal(f.b.death,52);
  assert.equal(f.a.sites[0].gone,52);
  assert.equal(f.a.sites[2].light,4);
  assert.equal(f.a.sites[2].nextLight,0);
  assert.equal(f.a.sites[1].nextLight,2);
  assert.equal(f.b.firstPaid.next,undefined);
  assert.throws(()=>study.sample(),/Missed/);
});

test('an unwashed link still transfers energy and an old meal never becomes a new receipt',t=>{
  const {a,b,w,study,grid,contact}=fixture(t);
  const p=cell(50,2);
  p.nodeType=N.EATER;
  p.intakeLastTick=0;
  a.massPoints.push(p);
  grid.omitCleaning=()=>true;
  w.tick++;
  contact();
  receiveMeal(p,1.5,w.tick,'seeds');
  a.energyGainedFromEating+=1.5;
  b.energyGainedFromPredation+=2;
  study.sample();
  w.tick++;
  study.sample();
  const f=study.summary();
  assert.equal(f.a.pairCost,0);
  assert.equal(f.firstPaid,null);
  assert.equal(f.a.sites[2].intake,1.5);
  assert.deepEqual([f.a.food,f.a.prey,f.b.food,f.b.prey],[1.5,0,0,2]);
  assert(f.a.sent>0&&f.a.received>0);
});

test('short ordinary R166 CPU run retains complete checkpoint and exposure receipts',async t=>{
  const open=async()=>{
    const w=await createBasin({rules:166,gpu:false,scale:1,seed:1321,controller:'adaptive'});
    t.after(()=>w.dispose());
    return w;
  };
  const control=await open();
  for(let i=0;i<4;i++)control.step();
  const expected=await digest(control);
  const w=await open();
  const ids=w.population.filter(b=>b.massPoints.some(p=>p.nodeType===N.PHOTOSYNTHETIC)).map(b=>b.id);
  const study=observe(t,w,ids[0],ids[1]);
  for(let i=0;i<4;i++){w.step();study.sample()}
  const f=study.summary();
  assert.equal(await digest(w),expected);
  assert(f.a.light>0&&f.b.light>0&&f.a.basal>0);
  for(const r of [f.a,f.b]){
    const b=w.living.get(r.id);
    near(b.energyGainedFromPhotosynthesis,r.light);
    near(r.sites.reduce((n,d)=>n+d.light,0),r.light);
    near(b.energyCostFromPhotosyntheticNodes,r.photoCost);
    near(b.energyCostFromRenewal??0,r.renewal);
    near(b.observation.path.lostLight,r.lost);
  }
});
