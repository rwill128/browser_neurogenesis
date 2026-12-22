import test from 'node:test';
import assert from 'node:assert/strict';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {observeOpportunities} from '../../scripts/observe-opportunities.mjs';

function cell(x, extra={}) {
  return {pos:{x,y:50},prevPos:{x,y:50},radius:1,invMass:1,localReserve:50,adhesion:.6,cleaning:.5,
    signature:.5,preference:.5,selectivity:0,permeability:.5,washBias:0,poreBias:0,nodeType:2,dyeLoad:.1,...extra};
}
function body(id,...massPoints){
  return {id,massPoints,creatureEnergy:massPoints.reduce((n,p)=>n+p.localReserve,0),energyCostFromBaseNodes:0,
    currentMaxEnergy:100*massPoints.length,observation:{tick:1,regionId:7}};
}
function fixture(bodies,offer){
  const receipts=[],state={claspPass:new ClaspPass(),spatialGrid:{
    recordWash(a,p,b,q,...rest){receipts.push([a.id,b.id,...rest])}
  },fluidField:{densityR:[8],densityG:[0],densityB:[0],IX:()=>0,scaleX:100,scaleY:100},nextSoftBodyId:100};
  return {rules:167,tick:100,births:0,width:100,height:100,population:bodies,receipts,state,
    step(){
      this.tick++;
      const consider=(x,i,y,j)=>state.claspPass.consider(bodies[x],bodies[x].massPoints[i],bodies[y],bodies[y].massPoints[j]);
      offer(consider,this);
      state.claspPass.finish(state,{EVOLUTION_RULES:167,WORLD_WIDTH:100,WORLD_HEIGHT:100},1/60);
    }};
}
const run=(w,ticks=1,begin=true,end=true)=>observeOpportunities(w,{ticks,parallel:false,begin,end});
const ofKind=(block,kind)=>block.events.filter(e=>e.kind===kind);

test('opening quotes agree with bills even when one payment alters activity, owner ties and distinct links',async()=>{
  const setup=()=>{
    const a=body(0,cell(1),cell(2,{dyeLoad:0}));
    const b=body(2,cell(99),cell(4,{adhesion:.95,selectivity:1,preference:0}));
    b.pollenParentId=0;
    return fixture([a,b],consider=>{consider(1,0,0,0);consider(1,1,0,1)});
  };
  const w=setup(),baseline=setup(),pass=w.state.claspPass,original=w.state.spatialGrid.recordWash;
  const a=await run(w,1,true,false),b=await run(w,2,false,true);
  for(let i=0;i<3;i++)baseline.step();
  assert.deepEqual(w.population,baseline.population);
  assert.deepEqual(w.receipts,baseline.receipts);
  assert.deepEqual(pass.rows,baseline.state.claspPass.rows);
  assert.equal(Object.hasOwn(pass,'consider'),false);
  assert.equal(w.state.spatialGrid.recordWash,original);
  assert.deepEqual(Object.keys(w.state.spatialGrid),['recordWash']);
  const [r,s]=ofKind(a,'grip');
  assert.deepEqual([r.owner,r.kin,r.paid,r.gap],[0,'pollen',3,0]);
  const p=s.a.id===2?s.a:s.b;
  assert.deepEqual([p.dry,p.wet,p.reason,p.clearScore],[0,.5,'clear target',0]);
  assert(p.score>0);
  assert.ok(r.a.receipt.after>r.b.activity);
  assert.notEqual(s.link,r.link);
  assert.equal(s.firstGrip,r.tick);
  assert.equal(a.counts.firstPayments,3);
  assert.equal(b.events.length,0);
  assert.equal(b.counts.sameLink,4);
});
test('free refusal stages and provisional use of endpoints before peeling',async()=>{
  const a=body(0,cell(1,{adhesion:0}),cell(1,{adhesion:.02}),cell(1),cell(1));
  const b=body(1,cell(3,{adhesion:0}),cell(3,{adhesion:.01}),cell(4),cell(3,{prevPos:{x:3,y:46}}),cell(3));
  const w=fixture([a,b],offer=>{for(let i=0;i<4;i++)offer(0,i,1,i);offer(0,3,1,4)});
  const out=await run(w,3);
  assert.deepEqual(ofKind(out,'offer').map(r=>r.reason),['noAdhesion','weak adhesion','out of reach','did not hold','claimed earlier']);
  assert.deepEqual([out.counts.disk,out.counts.queued,out.counts.free,out.counts.openings],[15,12,9,0]);
  assert.ok(out.events[1].a.opportunity&&!out.events[1].a.receipt);
});
test('new payment at a retained link, later release, renumbering and fresh reattachment keep material identity',async()=>{
  const a=body(0,cell(0),cell(1,{dyeLoad:0})),b=body(1,cell(3)),c=body(2,cell(3));
  const w=fixture([a,b,c],offer=>{offer(0,a.massPoints.length-1,1,0);offer(0,a.massPoints.length-1,2,0)});
  w.step();
  a.massPoints.shift();
  a.massPoints[0].dyeLoad=.1;
  const x=await run(w,1,true,false);
  const [carry]=ofKind(x,'resume'),[r]=ofKind(x,'continued');
  assert.equal(carry.start,101);
  assert.equal(carry.priorPayments,1);
  assert.equal(carry.a,r.a.site);
  assert.deepEqual([r.link,r.history,r.firstGrip,r.paid,r.first,r.a.slot],[carry.link,'prior',101,3,3,0]);
  b.massPoints[0].pos.x=9;
  const y=await run(w,2,false,true);
  const [closed]=ofKind(y,'release'),[next]=ofKind(y,'grip');
  assert.equal(closed.link,r.link);
  assert.notEqual(next.link,r.link);
  assert.equal(next.a.site,r.a.site);
  assert.deepEqual(ofKind(y,'offer').find(e=>e.link===next.link).first,false);
  assert.equal(next.firstDisk,102);
});
test('opening reason and exact first later payment on either side; no prior inference from stale records',async()=>{
  const modes=[{localPower:0},{selectivity:1,preference:0},{localReserve:100,washBias:-1},{cleaning:0},{localReserve:0}];
  const a=body(1,...modes.map(m=>cell(1,{adhesion:0,...m}))),b=body(2,...modes.map(()=>cell(3)));
  a.parentBodyId=0;b.pollenParentId=0;
  const w=fixture([a,b],offer=>{for(let i=0;i<5;i++)offer(0,i,1,i)});
  w.state.fluidField.densityR[0]=0;
  const ob=await run(w,1,true,false);
  const grips=ofKind(ob,'grip');
  assert.deepEqual(grips.map(e=>e.b.reason),['inactive','no recognition','gate shut','no tissue','no reserve']);
  assert.ok(grips.every(e=>e.history==='unknown'&&e.kin==='shared'));
  a.massPoints[0].localPower=1;
  const p=await run(w,3,false,true);
  const payment=ofKind(p,'payment').find(e=>e.link===grips[0].link);
  assert.equal(payment.first,2);
  assert.equal(payment.age,2);
  assert.deepEqual([payment.b.reason,payment.b.receipt.cost],[null,payment.b.quote]);
});
test('hooks are removed after an exception; refuse interventions and incompatible rules',async()=>{
  const w=fixture([],()=>{throw Error('abort')});
  await assert.rejects(()=>run(w),/abort/);
  assert.deepEqual(Object.keys(w.state.spatialGrid),['recordWash']);
  w.state.spatialGrid.omitCleaning=()=>true;
  await assert.rejects(()=>run(w),/intervention/);
  w.rules=166;
  await assert.rejects(()=>run(w),/R167/);
});

test('the first settled sample includes intervening depletion and all four loads without charging quotes',async()=>{
  const payer=body(3,cell(1,{dyeLoad:0}));
  const target=body(4,cell(3,{adhesion:0,venomLoad:.1,toxinLoad:.1,fouling:.1,cleaning:0}));
  const w=fixture([payer,target],offer=>{
    offer(0,0,1,0);
    // A fang pass can withdraw energy after disk contact, before proposals.
    payer.massPoints[0].localReserve=.001;
  });
  const result=await run(w);
  const [offered]=ofKind(result,'offer'),[paid]=ofKind(result,'grip');
  assert.equal(offered.a.quote,.001);
  assert.equal(offered.a.receipt,undefined);
  assert.equal(paid.a.receipt.mask,15);
  assert.equal(paid.a.receipt.cost,.001);
  assert.equal(payer.energyCostFromBaseNodes,.001);
  assert.equal(w.receipts.length,1);
});

test('new admissions establish first-ever coverage while receipts left by prior partners override an unknown history',async()=>{
  const a=body(0,cell(1),cell(5)),b=body(2,cell(3)),child=body(100,cell(7));
  a.observation.gripHistory={washes:[{id:b.id}]};
  const w=fixture([a,b],(offer,w)=>{
    offer(0,0,1,0);
    if(w.tick===101){
      child.parentBodyId=0;
      child.observation.tick=w.tick;
      w.population.push(child);
      w.living=new Map([[child.id,child]]);
      w.state.nextSoftBodyId++; w.births++;
    }else offer(0,1,2,0);
  });
  const result=await run(w,2);
  const [old,newly]=ofKind(result,'grip');
  assert.deepEqual([old.history,newly.history,newly.kin],['prior','covered','parent']);
  assert.equal(result.people.find(p=>p.id===100).parent,0);
});
