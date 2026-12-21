import test from 'node:test';
import assert from 'node:assert/strict';
import { gripTrial } from '../gripTrial.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { receiveMeal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';

const cfg={EVOLUTION_RULES:158,WORLD_WIDTH:100,WORLD_HEIGHT:100};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-12,x+' vs '+y);
const loads=['venomLoad','toxinLoad','dyeLoad','fouling'];
const read=p=>loads.map(k=>p[k]);

class Body {
  constructor(id,...points){
    this.id=id;this.massPoints=points;
    this.currentMaxEnergy=10*points.length;
    this.creatureEnergy=points.reduce((n,p)=>n+p.localReserve,0);
    this.observation={offspring:0};
    this.energyCostFromBaseNodes=0;
  }
  getAveragePosition(){return this.massPoints[0].pos}
  updateSelf(){this._performPhysicalUpdates()}
  _performPhysicalUpdates(){}
}

// Three real engine contacts, including two between the selected bodies,
// and simultaneous cleaning in both directions. A third animal contacts
// the same recipient. A latent weapon allele is on every organ.
function fixture(reverse=false){
  const cell=(policyOrigin,x,nodeType,r)=>({pos:{x,y:10},prevPos:{x,y:10},radius:1,invMass:1,
    policyOrigin,nodeType,thorn:true,localReserve:r,cleaning:.5,adhesion:1,permeability:1,
    preference:.1,signature:.1,selectivity:1,venomLoad:.1,toxinLoad:0,dyeLoad:.1,fouling:0});
  const p=cell('cleaner',10,N.PHOTOSYNTHETIC,8),q=cell('target',12,N.SWIMMER,6);
  Object.assign(q,{venomLoad:.2,dyeLoad:.25,fouling:.3,toxinLoad:.2});
  (reverse?p:q).adhesion=0;
  const a=new Body(0,p,cell('second',20,N.PREDATOR,8));
  const b=new Body(1,q,cell('other',22,N.EATER,6),cell('third',32,N.EMITTER,6));
  const c=new Body(2,cell('external',30,N.EYE,9));
  const population=[a,b,c],living=new Map(population.map(b=>[b.id,b]));
  const pass=new ClaspPass(),grid={};
  const world={rules:158,tick:0,seed:1,scale:1,births:0,deaths:0,width:100,height:100,
    population,living,clasps:pass.rows,state:{claspPass:pass,spatialGrid:grid,nextSoftBodyId:3},
    dispersal:{motes:[],stats:{pollinated:0}},step(){
      this.tick++;
      for(const body of living.values()){
        prepareTissuePower(body,158);
        body.updateSelf();
      }
      if(this.tick===1){
        pass.consider(a,p,b,q);
        pass.consider(a,a.massPoints[1],b,b.massPoints[1]);
        pass.consider(c,c.massPoints[0],b,b.massPoints[2]);
      }
      pass.finish(this.state,cfg,1/60);
    }};
  return {world,p,q,a,b,c,pass,grid};
}
function stroke(reverse=false){
  const {world,pass}=fixture(reverse);
  world.step();
  const row=pass.rows[0], removed=reverse?row.scrubA:row.scrubB;
  // A former audit labeled these cells by their dormant allele. The
  // replay must recover the actual organs and still match the event.
  return {actor:0,partner:1,tick:1,cleaner:{id:0,locus:'cleaner',kind:'THORN'},
    target:{id:1,locus:'target',kind:'THORN'},row,removed,cost:2*removed};
}
function trial(f,mode,opts={}){
  return gripTrial(f.world,{ticks:1,event:stroke(),parallel:false,mode,...opts});
}

test('paid single scrub preserves opposite cleaning, costs, exchange, and other partners for either initiator',async()=>{
  for(const reverse of [false,true]){
    const normal=fixture(reverse),inert=fixture(reverse);
    const pre=read(inert.q),event=stroke(reverse);
    const x=await trial(normal,'normal',{event}),y=await trial(inert,'inert-once',{event});
    const {selected:d,inert:i}=y.measure;
    assert.equal(i.count,1);assert.equal(i.onTarget,1);
    assert.equal(i.attempted,event.removed);assert.equal(i.cost,event.cost);
    assert.equal(d.removed,0);
    assert.deepEqual(read(inert.q),pre);
    assert.ok(read(normal.q).every((v,k)=>v<pre[k]));
    assert.deepEqual(x.measure.selected.post,d.post);
    assert.deepEqual(normal.world.clasps,inert.world.clasps);
    assert.deepEqual(normal.a,inert.a);
    assert.deepEqual(normal.c,inert.c);
    assert.deepEqual(normal.b.massPoints.slice(1),inert.b.massPoints.slice(1));
    assert.equal(normal.q.localReserve,inert.q.localReserve);
    assert.equal(normal.b.creatureEnergy,inert.b.creatureEnergy);
    near(normal.a.energyCostFromBaseNodes,2*x.results[0].cleanB);
    near(normal.b.energyCostFromBaseNodes,2*x.results[0].cleanA+2*normal.pass.rows[2].scrubA);
    assert.ok(normal.pass.rows[2].scrubB>0);
    assert.equal(y.measure.cleaner.kind,'PHOTOSYNTHETIC');
    assert.equal(y.measure.target.kind,'SWIMMER');
    assert.equal(y.measure.frames[0].opening.localPower,.8);
    assert.equal(y.measure.frames[0].opening.venomLoad,.2);
    assert.deepEqual(x.results,y.results);
  }
});

test('directional treatment outlasts the measurement window and preserves paid reciprocal strokes',async()=>{
  const inert=fixture(),free=fixture();
  const pre=read(inert.q),other=read(inert.b.massPoints[1]);
  const x=await trial(inert,'inert-all',{ticks:3,measure:1});
  const y=await trial(free,'unclean',{ticks:3,measure:1});
  assert.equal(x.measure.frames.length,1);
  assert.equal(x.measure.inert.count,6);
  assert.equal(x.measure.inert.onTarget,3);
  assert.equal(x.measure.inert.attempted,x.results[0].cleanB);
  assert.deepEqual(read(inert.q),pre);
  assert.deepEqual(read(inert.b.massPoints[1]),other);
  near(inert.a.energyCostFromBaseNodes,x.measure.inert.cost);
  assert.ok(x.results[0].cleanA>0);
  assert.equal(y.results[0].cleanA+y.results[0].cleanB,0);
  assert.equal(free.a.energyCostFromBaseNodes,0);
  assert.deepEqual(inert.c,free.c);
  assert.ok(free.c.energyCostFromBaseNodes>0);
});

test('activity recording preserves the untreated simulation, previous hooks and later independent runs',async()=>{
  const a=fixture(),b=fixture();
  const old=()=>false,history=[];
  a.grid.omitExchange=old;
  a.grid.observeClasp=r=>history.push(r.age);
  a.grid.observeFood={sight(){},bite(){}};
  const descriptors=o=>Object.getOwnPropertyDescriptors(o);
  const saved=[a.grid,a.grid.observeFood,a.pass].map(descriptors);
  const x=await trial(a,'normal',{ticks:3});
  for(let i=0;i<3;i++)b.world.step();
  assert.deepEqual(a.world.population,b.world.population);
  assert.deepEqual(a.world.clasps,b.world.clasps);
  assert.deepEqual([a.grid,a.grid.observeFood,a.pass].map(descriptors),saved);
  assert.equal(Object.hasOwn(a.b,'updateSelf'),false);
  assert.equal(Object.hasOwn(a.b,'_performPhysicalUpdates'),false);
  assert.equal(history.length,9);
  const snapshot=structuredClone(x.measure);
  const next=await gripTrial(a.world,{ticks:2,measure:2,focus:[0,1],parallel:false});
  assert.deepEqual(x.measure,snapshot);
  assert.equal(history.length,15);
  assert.deepEqual(next.measure.sites.map(x=>x.kind),['PHOTOSYNTHETIC','SWIMMER','THORN','EATER']);
  assert.equal(a.grid.omitExchange,old);
});

test('a retired cell keeps its final work receipt and no replacement inherits its activity or meal',async()=>{
  const f=fixture(),{world,grid,b,c,q}=f,step=world.step;
  world.step=function(){
    step.call(this);
    if(this.tick===1)b.massPoints.reverse();
    if(this.tick===2){
      const other=c.massPoints[0];
      grid.observePartnerWound(c,b,other,q,3,2,false);
      grid.observeVenom(c,b,other,q,1,.25);
      q.intakeLastTick=0;
      receiveMeal(q,4,this.tick,'seeds');
      q.detached=true;
      b.massPoints[2]={...q,detached:false};
    }
    if(this.tick===3)grid.observePartnerWound(c,b,c.massPoints[0],b.massPoints[2],5,2,false);
    if(this.tick===4)this.living.delete(b.id);
  };
  const {measure:m}=await trial(f,'normal',{ticks:4});
  assert.equal(m.frames.length,2);
  const last=m.frames[1];
  assert.equal(last.slot,2);
  assert.equal(last.present,false);
  assert.equal(last.work.biteLost,3);
  assert.equal(last.work.venomBound,.25);
  assert.equal(last.meal.seeds,4);
  assert.equal(m.deaths.target,2);
  assert.equal(m.deaths.partner,4);
  assert.equal(m.strikes.length,1);
  assert.equal(m.venom.length,1);
});

test('invalid studies and aborted observations cannot leave a treatment installed',async()=>{
  for(const event of [{...stroke(),tick:2},{...stroke(),cost:7},{...stroke(),target:{id:1,locus:'missing'}}]){
    const f=fixture();
    await assert.rejects(trial(f,'inert-once',{event}),/event|stroke|site/);
    assert.deepEqual(Reflect.ownKeys(f.grid),[]);
    assert.equal(Object.hasOwn(f.pass,'consider'),false);
    assert.equal(Object.hasOwn(f.b,'updateSelf'),false);
  }
  const f=fixture();
  f.world.step=()=>{throw Error('aborted')};
  await assert.rejects(trial(f,'unclean'),/aborted/);
  assert.deepEqual(Reflect.ownKeys(f.grid),[]);
  await assert.rejects(gripTrial(f.world,{focus:[0,1],parallel:false,mode:'inert-all',ticks:1}),/Unknown/);
});
