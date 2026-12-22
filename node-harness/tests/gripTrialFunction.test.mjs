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
function stroke(reverse=false,{world,pass,q}=fixture(reverse),tick=1){
  while(world.tick<tick)world.step();
  const row=pass.rows[0], removed=reverse?row.scrubA:row.scrubB;
  // A former audit labeled these cells by their dormant allele. The
  // replay must recover the actual organs and still match the event.
  return {actor:0,partner:1,tick,cleaner:{id:0,locus:'cleaner',kind:'THORN'},
    target:{id:1,locus:'target',kind:'THORN'},row,removed,cost:2*removed*q.radius*q.radius};
}
function trial(f,mode,opts={}){
  return gripTrial(f.world,{ticks:1,event:stroke(),parallel:false,mode,...opts});
}

test('both budgets include other partners, keep the opening counters out and stop at the observation horizon', async()=>{
  const f=fixture(), step=f.world.step;
  const h=f.a.observation.gripHistory={sent:11,received:9,cost:1};
  f.a.energyGainedFromPhotosynthesis=14;
  let uses=0;
  const report=f.grid.observeLightLoss=()=>{uses++};
  f.world.step=function(){
    step.call(this);
    f.a.energyGainedFromPhotosynthesis+=3;
    f.grid.observeLightLoss(f.a,1.5);
    f.grid.observeLightLoss(f.c,8);
    h.sent+=3;h.received+=4;h.cost+=.25;
    if(this.tick===1)this.living.delete(f.b.id);
  };
  const {measure:{budgets:[a,b]}}=await gripTrial(f.world,{
    parallel:false,focus:[0,1],ticks:4,measure:2,
  });
  assert.deepEqual([a.from,a.through,a.light,a.lost,a.clippedTicks,a.sent,a.received,a.washing],
    [0,2,6,3,2,6,8,.5]);
  assert.deepEqual([b.through,b.closing,b.lost,b.sent],[1,null,0,0]);
  assert.equal(uses,8);
  assert.equal(f.grid.observeLightLoss,report);
});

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

test('both bodies keep third-party hits in contact order without assigning a footprint to a touch',async()=>{
  const f=fixture(),{world,grid,a,b,c,q}=f,step=world.step;
  const fang=a.massPoints[1],other=c.massPoints[0];
  const patch={angle:-.1,start:30.7,count:3.9,meanBefore:.4,meanAfter:.39};
  const load={work:.001,closing:.2,impulse:.01,normalWork:.0009,penetration:.15,patch};
  world.step=function(){
    step.call(this);
    grid.observeLoad(c,a,other,fang,{},load,.14,.03,2);
    grid.observeLoad(c,c,other,other,{},null,.5,.5,0);
    grid.observeLoad(b,a,q,fang,{},null,.39,.39,0);
    a.massPoints.reverse();
  };
  const {measure:m}=await trial(f,'normal',{ticks:3,measure:2});
  const [outside,touch,next]=m.weapons;
  assert.equal(m.weapons.length,4);
  assert.equal(outside.attacker,c.id);
  assert.equal(outside.focal,false);
  assert.equal(outside.loaded,true);
  assert.deepEqual(outside.patch,patch);
  assert.notEqual(outside.patch,patch);
  assert.equal(outside.before,.14);
  assert.equal(outside.to,touch.to);
  assert.equal(outside.to,next.to);
  assert.notEqual(outside.j,next.j);
  assert.equal(touch.focal,true);
  assert.equal(touch.loaded,false);
  assert.equal(touch.patch,null);
  assert.equal(touch.work,0);
  assert.equal(m.frames[0].work.biteLost,undefined);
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

test('a response reads the opening coating and pays from one cell before either pore transfers energy',async()=>{
  function unequal(reverse){
    const f=fixture(reverse);
    f.p.radius=1.25;
    f.q.radius=.875;
    f.q.signature=.35; // cleaner match .5, reverse match 1
    return f;
  }
  for(const reverse of [false,true]){
    const reference=unequal(reverse),event=stroke(reverse,reference),row=event.row;
    const ordinary=await trial(unequal(reverse),'normal',{event});
    for(const [response,ratio] of [['baseline',1],['coated',.25],['bare',.75],[{fixed:0},0],[{fixed:1},1]]){
      const f=unequal(reverse);
      const {measure:m,results}=await trial(f,'normal',{response,event});
      const {gate,base,contacts}=m.response;
      assert.deepEqual(gate,response);
      assert.equal(base,.5);
      assert.equal(f.p.cleaning,base);
      assert.equal(contacts.length,1);
      const [c]=contacts,[actual]=f.pass.rows;
      assert.ok(c.exact);
      assert.equal(c.dye,.25);
      assert.equal(c.ratio,ratio);
      near(c.match,.5);
      near(c.peak,event.cost);
      near(c.cost,event.cost*ratio);
      near(c.localDebit,c.cost);
      near(c.bodyDebit,c.cost);
      near(c.loadRemoved,c.cost/(2*f.q.radius**2));
      near(c.loadRemoved,reverse?actual.scrubA:actual.scrubB);
      assert.equal(actual.conductance,row.conductance);
      assert.equal(actual.tension,row.tension);
      assert.equal(reverse?actual.scrubB:actual.scrubA,reverse?row.scrubB:row.scrubA);
      assert.deepEqual(read(f.p),read(reference.p));
      near(f.a.energyCostFromBaseNodes,reference.a.energyCostFromBaseNodes-event.cost+c.cost);
      assert.deepEqual(f.pass.rows.slice(1),reference.pass.rows.slice(1));
      assert.deepEqual(f.c,reference.c);
      if(ratio===1){
        assert.deepEqual(f.world.population,reference.world.population);
        assert.deepEqual(f.world.clasps,reference.world.clasps);
        assert.deepEqual(results,ordinary.results);
        const {response:_,...untreated}=m;
        assert.deepEqual(untreated,ordinary.measure);
      }else assert.notEqual(actual.flow,row.flow);
    }
  }
});

test('secretion stops at available material or local energy and records zero-output contacts',async()=>{
  function limited(stock){
    const f=fixture();
    if(stock){
      for(const p of f.a.massPoints)p.localReserve=.0005;
      f.a.currentMaxEnergy=.002;f.a.creatureEnergy=.001;
    }else Object.assign(f.q,{dyeLoad:.0001,venomLoad:0,toxinLoad:0,fouling:0});
    f.p.permeability=0;
    return f;
  }
  for(const stock of [true,false]){
    const f=limited(stock),event=stroke(false,limited(stock));
    const {measure:m}=await trial(f,'normal',{event,response:'bare',ticks:2});
    const [first,next]=m.response.contacts;
    near(first.cap,stock ? .0005 : .0002);
    assert.ok(first.peak*first.ratio>first.cap);
    near(first.cost,first.cap);
    near(first.localDebit,first.cap);
    near(first.bodyDebit,first.cap);
    if(stock)assert.equal(f.p.localReserve,0);
    else{
      assert.equal(next.exact,false);
      assert.equal(next.cap,0);
      assert.equal(next.cost,0);
      assert.deepEqual(read(f.q),[0,0,0,0]);
    }
  }
});

test('the response begins at the named stroke and follows that cell across sites and partners only',async()=>{
  const f=fixture(),{world,p,q,a,c,pass}=f,step=world.step;
  const other={...q,policyOrigin:'new partner site'};
  c.massPoints.push(other);
  c.creatureEnergy+=other.localReserve;
  c.currentMaxEnergy+=10;
  const event=stroke(false,fixture(),2);
  world.step=function(){
    if(this.tick===2){
      a.massPoints.reverse();
      q.detached=true;
    }
    if(this.tick===3)pass.consider(a,p,c,other);
    if(this.tick===4){
      p.detached=true;
      a.massPoints[1]={...p,detached:false};
    }
    if(this.tick===5)pass.consider(a,a.massPoints[1],c,other);
    step.call(this);
  };
  const {measure:m}=await trial(f,'normal',{event,response:{fixed:0},ticks:6});
  assert.ok(m.doses.some(d=>d.tick===1 && d.cleaner===m.cleaner.index && d.cost>0));
  assert.deepEqual(m.response.contacts.map(x=>[x.tick,x.other,x.slot,x.locus,x.sourceSlot,x.exact,x.cost]),[
    [2,1,0,'target',0,true,0],[4,2,1,'new partner site',1,false,0],
  ]);
  assert.equal(m.deaths.cleaner,5);
  assert.ok(pass.rows.some(r=>r.a===0 && r.i===1 && r.b===2 && r.scrubB>0));
});

test('invalid responses and an incorrect opening contact fail without installing a lasting gate',async()=>{
  const event=stroke();
  for(const opts of [{response:null},{response:{fixed:-.01}},{response:{fixed:1.1}},{response:{fixed:NaN}},
    {response:'other'},{response:'coated',ticks:2,measure:1},{response:'bare',event:undefined,focus:[0,1]}]){
    await assert.rejects(trial(fixture(),'normal',opts),/cleaning response/);
  }
  await assert.rejects(trial(fixture(),'inert-all',{response:'bare'}),/cleaning response/);
  await assert.rejects(trial(fixture(),'normal',{response:'baseline',event:{...event,cost:7}}),/differs/);
  const wrong={...event,target:{id:1,locus:'other'}};
  await assert.rejects(trial(fixture(),'normal',{response:{fixed:0},event:wrong}),/physical stroke/);
});

test('failure during payment restores the cleaner and hooks, including when a debit is corrupted',async()=>{
  for(const abort of [true,false]){
    const f=fixture(),{grid,p,a}=f;
    grid.observeSurfacePulse=(body,point)=>{
      if(point!==p)return;
      if(abort)throw Error('stopped during secretion');
      body.creatureEnergy+=.001;
    };
    const saved=Object.getOwnPropertyDescriptors(grid);
    await assert.rejects(trial(f,'normal',{response:'coated'}),abort?/stopped during secretion/:/Unbalanced secretion/);
    assert.equal(p.cleaning,.5);
    assert.deepEqual(Object.getOwnPropertyDescriptors(grid),saved);
    assert.equal(Object.hasOwn(f.pass,'consider'),false);
    assert.equal(Object.hasOwn(f.b,'updateSelf'),false);
    assert.equal(a.massPoints[0],p);
  }
});

test('pay the original sequence on the selected cell only, preserving reverse cleaning and other partners',async()=>{
  for(const reverse of [false,true]){
    const baseline=fixture(reverse),fixed=fixture(reverse);
    const event=stroke(reverse),opts={event,ticks:4};
    const {measure:x}=await trial(baseline,'normal',opts);
    assert.equal(x.prices.length,4);
    const pre=read(fixed.q);
    const {measure:y}=await trial(fixed,'debit-only',{...opts,debits:x.prices});
    assert.deepEqual(y.prices,x.prices);
    assert.deepEqual(read(fixed.q),pre);
    // The coated recipient can wash back, at its own reduced activity.
    assert.ok(fixed.p.dyeLoad<.1 && fixed.p.dyeLoad>baseline.p.dyeLoad);
    assert.equal(fixed.p.cleaning,.5);
    assert.equal(fixed.a.energyCostFromBaseNodes,baseline.a.energyCostFromBaseNodes);
    for(const {tick,cost} of x.prices){
      const link=y.links.find(z=>z.tick===tick && [z.i,z.j].includes(y.cleaner.index));
      const side=link.i===y.cleaner.index?"P":"Q";
      near(link["pre"+side].localReserve-link["post"+side].localReserve,cost);
    }
    assert.deepEqual(y.doses,x.doses.filter(d=>d.cleaner!==x.cleaner.index));
    assert.equal(y.doses.length,4);
    assert.ok(!('omitCleaning' in fixed.grid));
  }
});

test('debits require matching ticks, affordable local reserves and contact at the selected sites',async()=>{
  const event=stroke(),d={tick:1,cost:event.cost};
  for(const debits of [[],[{...d,cost:0}],[d,d],[d,{tick:2,cost:NaN}]]){
    await assert.rejects(trial(fixture(),'debit-only',{debits,ticks:2}),/consecutive/);
  }
  const f=fixture();
  await assert.rejects(trial(f,'debit-only',{debits:[d,{tick:2,cost:100}],ticks:2}),/Unaffordable/);
  assert.equal(f.p.cleaning,.5);
  assert.ok(!('omitExchange' in f.grid));
  const g=fixture();
  g.p.adhesion=g.q.adhesion=0;
  await assert.rejects(trial(g,'debit-only',{debits:[d]}),/Missing physical contact/);
  assert.equal(g.p.cleaning,.5);
});
