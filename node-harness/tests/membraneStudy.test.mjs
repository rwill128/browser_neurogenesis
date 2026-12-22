import test from 'node:test';
import assert from 'node:assert/strict';
import {membraneReport,observeMembranes} from '../../scripts/membrane-study.mjs';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';

const cfg={WORLD_WIDTH:100,WORLD_HEIGHT:100,EVOLUTION_RULES:162};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' versus '+b);
function fixture(before=()=>{}){
  function cell(x,reserve,poreBias){
    return {localReserve:reserve,poreBias,washBias:0,policyOrigin:'locus/'+x+'/1',nodeType:x?N.PREDATOR:N.EATER,
      thorn:true,pos:{x,y:0},prevPos:{x,y:0},invMass:1,radius:1,adhesion:1,preference:0,signature:0,
      permeability:1,cleaning:0,selectivity:1};
  }
  const body=(id,p)=>({id,lineageRootId:id,observation:{tick:1,ancestors:[]},generation:1,
    creatureEnergy:p.localReserve,currentMaxEnergy:10,massPoints:[p],energyCostFromBaseNodes:0});
  const p=cell(0,8,-.5),q=cell(2,2,.25);
  const a=body(0,p),b=body(1,q);
  const grid={},pass=new ClaspPass(),state={spatialGrid:grid,claspPass:pass};
  const w={tick:9,rules:162,seed:1,scale:12,state,step(){
    this.tick++;
    before({tick:this.tick,a,p,b,q,pass,grid});
    if(!pass.links.length)pass.consider(a,p,b,q);
    pass.finish(state,cfg,1/60);
  }};
  return {w,a,p,b,q,pass,grid,run:ticks=>observeMembranes(w,{ticks,parallel:false})};
}
test('native quotes isolate sender and receiver gates without changing the observed pass',async()=>{
  const x=fixture(),y=fixture();
  const raw=await x.run(1),report=membraneReport(raw);
  y.w.step();
  assert.deepEqual([x.a,x.b,x.pass.rows],[y.a,y.b,y.pass.rows]);
  assert.deepEqual(Object.keys(x.grid),[]);
  assert.deepEqual(raw.sites.map(s=>s.role),['Mouth','Thorn']);
  near(report.total.flow.baseline,.24);
  near(report.total.flow.actual,.09);
  near(report.senderEffect,.09);
  near(report.receiverEffect,.03);
  assert.equal(report.total.flow.affected,1);
  assert.equal(report.strong.flow[0].largest.tick,10);
});
test('a capped receiver and a tiny coating can entirely hide strong membrane traits',async()=>{
  const f=fixture();
  f.b.creatureEnergy=9.98;
  f.p.cleaning=1;
  f.p.washBias=1;
  f.q.dyeLoad=.002;
  const {total,history}=membraneReport(await f.run(1));
  assert.equal(total.flow.affected,0);
  assert.equal(total.wash.affected,0);
  near(total.flow.actual,.02);
  near(total.wash.baseline,.004);
  assert.deepEqual(history.none.wash,total.wash);
  const full=fixture();
  full.b.creatureEnergy=10;
  assert.equal(membraneReport(await full.run(1)).total.flow.funded,0);
});
test('both cleaners quote against the opening surface, pores use the post-payment sign',async()=>{
  const f=fixture(),g=fixture();
  for(const x of [f,g]){
    x.p.cleaning=x.q.cleaning=1;
    x.p.washBias=1;
    x.q.washBias=-1;
    x.p.dyeLoad=x.q.dyeLoad=.2;
    x.p.localReserve=x.a.creatureEnergy=5.001;
    x.q.localReserve=x.b.creatureEnergy=5;
    x.q.cleaning=.1;
  }
  const raw=await f.run(1),r=membraneReport(raw);
  g.w.step();
  assert.deepEqual([f.a,f.b,f.pass.rows],[g.a,g.b,g.pass.rows]);
  near(r.total.wash.baseline,.033);
  near(r.total.wash.actual,.03*.5001+.003*.5);
  assert.equal(r.total.wash.affected,2);
  assert.equal(r.both.afterPaymentFlips,1);
  assert.equal(raw.episodes[0].backward.flow.paid,1);
  assert.equal(raw.episodes[0].forward.flow.paid,0);
  assert.equal(r.total.flow.affected,0);
});
test('track funded sign reversals across zeros, carried grips, and a completely closed gate',async()=>{
  const f=fixture(({tick,a,p,b,q})=>{
    if(tick===12){a.creatureEnergy=p.localReserve=5;b.creatureEnergy=q.localReserve=5}
    if(tick===13){a.creatureEnergy=p.localReserve=2;b.creatureEnergy=q.localReserve=8}
  });
  f.p.poreBias=-1;
  f.w.step();
  const r=membraneReport(await f.run(3));
  assert.equal(r.carried,1);
  assert.equal(r.both.opportunityReversals,1);
  assert.equal(r.both.reversals,0);
  assert.deepEqual(r.cells.funded,{any:2,both:2});
  assert.deepEqual(r.cells.paid,{any:2,both:0});
  assert.equal(r.strong.reversal[0].first,11);
});
test('a real reversal can leave the net opposite in sign to the neutral local quotes',async()=>{
  const f=fixture(({tick,a,p,b,q})=>{
    if(tick===11){a.creatureEnergy=p.localReserve=4;b.creatureEnergy=q.localReserve=6}
  });
  f.p.poreBias=0;
  f.q.poreBias=.95;
  const r=membraneReport(await f.run(2));
  assert.equal(r.both.oppositeNet,1);
  assert.equal(r.both.differentNoKnownOverlapOppositeNet,1);
  assert.equal(r.strong.oppositeNet[0].firstReversal,11);
  near(r.strong.oppositeNet[0].quoted,.16);
  near(r.strong.oppositeNet[0].actual,-.068);
});
test('strictly earlier harm is separate from same-tick wounds, even with repeated attacks',async()=>{
  const f=fixture(({a,p,b,q,grid})=>grid.observePartnerWound(b,a,q,p,1,0,true));
  f.p.cleaning=1;
  f.q.dyeLoad=.4;
  f.b.parentBodyId=0;
  let hits=0;
  const prior=f.grid.observePartnerWound=()=>{hits++};
  const raw=await f.run(2),r=membraneReport(raw);
  assert.equal(hits,2);
  assert.equal(f.grid.observePartnerWound,prior);
  assert.equal(r.history.sameTickOnly.wash.paid,1);
  assert.equal(r.history.site.wash.paid,1);
  assert.equal(r.kin.differentWithOverlap.wash.paid,2);
  assert.equal(r.strong.prior[0].after.firstPayment.hit.tick,10);
  assert.deepEqual(r.history.site.wash.payers,{directedEpisodes:1,directedPairs:1,bodies:1,cells:1});
});
test('unsupported worlds, concurrent treatments, and a failure during a payment leave no active hooks',async()=>{
  const f=fixture();
  f.w.rules=161;
  await assert.rejects(f.run(2),/R162/);
  const g=fixture();
  g.grid.omitCleaning=()=>true;
  await assert.rejects(g.run(2),/treatment/);
  const h=fixture(),prior=()=>{throw Error('interrupt')};
  h.grid.observeSurfacePulse=prior;
  h.p.cleaning=1;
  h.q.dyeLoad=.2;
  const desc=Object.getOwnPropertyDescriptors(h.grid);
  await assert.rejects(h.run(1),/interrupt/);
  assert.deepEqual(Object.getOwnPropertyDescriptors(h.grid),desc);
});
