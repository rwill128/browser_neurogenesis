import {test} from 'node:test';
import assert from 'node:assert/strict';
import {washCosts} from '../../sim-server/public/observatory/washCosts.mjs';
import {washLight} from '../../sim-server/public/observatory/washLight.mjs';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
const near=(x,y=0)=>assert(Math.abs(x-y)<1e-10,x+' vs '+y);
function pair(){
  function body(id,x,n){
    const p={nodeType:N.PHOTOSYNTHETIC,policyOrigin:'cell/'+id,radius:1,invMass:1,
      pos:{x,y:1},prevPos:{x,y:1},localReserve:n,cleaning:1,dyeLoad:.3,
      permeability:.5,preference:.1,signature:.1,selectivity:.5,adhesion:1};
    return {id,currentMaxEnergy:100,massPoints:[p],creatureEnergy:n,energyCostFromBaseNodes:10,
      energyGainedFromPhotosynthesis:9,energyGainedFromEating:10,energyGainedFromPredation:11};
  }
  const a=body(1,5,80),b=body(2,7,40),c=body(3,9,90);
  const grid={},w={living:new Map([a,b,c].map(x=>[x.id,x])),rules:166,tick:5,state:{spatialGrid:grid}};
  const prior={foreign:0,own:0,loss:0};
  grid.observePartnerWound=function(x,y,p,q,n){assert.equal(this,grid);prior.foreign+=n};
  grid.observeSelfStrike=function(){assert.equal(this,grid);prior.own++};
  grid.observeLightLoss=(x,n)=>prior.loss+=n;
  const seen=new Set();
  const study=washCosts(w,1,2,(k,v)=>{assert(!seen.has(k));seen.add(k);grid[k]=v},washLight);
  const light=(x,n)=>{x.energyGainedFromPhotosynthesis+=n;x.creatureEnergy+=n;grid.renewalTrial.light(x,x.massPoints[0],n)};
  return {study,w,a,b,c,grid,prior,light};
}

test('paid bilateral R166 grip, flow and overlapping bills are counted once',()=>{
  const {w,a,b,c,study,grid}=pair();
  const pass=new ClaspPass();
  w.tick++;
  pass.consider(a,a.massPoints[0],b,b.massPoints[0]);
  pass.finish(w.state,{EVOLUTION_RULES:166,WORLD_WIDTH:200,WORLD_HEIGHT:200},1/60);
  a.energyCostFromBaseNodes+=3;a.energyCostFromRenewal=2;a.energyCostFromSwimmerNodes=4;
  a.energyCostFromActuationEvents=1;a.energyCostFromMuscleWork=2;a.energyCostFromMuscleTension=1;
  a.autonomousInvestment=5;a.totalGrowthEnergySpent=3;a.energyTransferredToOffspring=4;
  a.creatureEnergy-=19;
  b.filterWeb={cost:1};b.energyLostToShedding=3;b.creatureEnergy-=4;
  c.creatureEnergy+=.05;b.creatureEnergy-=.05;
  grid.observeClasp({flow:.05},b,b.massPoints[0],c,c.massPoints[0]);
  study.sample();
  const f=study.summary();
  assert(f.a.pairCost>0&&f.b.pairCost>0&&f.a.sent>0);
  near(f.a.ledger.netFlow,-f.a.sent);
  near(f.b.ledger.netFlow,f.a.sent-.05);
  near(f.a.ledger.charged,19+f.a.pairCost);
  near(f.b.ledger.charged,4+f.b.pairCost);
  near(f.a.ledger.residual);near(f.b.ledger.residual);
});

test('observer chains real callback signatures and separates wounds and already-packed meals',()=>{
  const {w,a,b,c,study,grid,prior}=pair();
  const [p,q,r]=[a,b,c].map(x=>x.massPoints[0]);
  w.tick++;
  grid.observePartnerWound(a,b,p,q,11,0,true);
  grid.observePartnerWound(c,b,r,q,2,1.5,false);
  grid.observePartnerWound(b,a,q,p,7,6,false);
  grid.observeSelfStrike(a,p,p,{thorn:false},{},0,0,3);
  grid.observeSelfStrike(a,p,p,{thorn:true},{},0,0,0);
  b.energyGainedFromPredation+=7;b.autonomousInvestment=1;b.creatureEnergy+=6-13;
  a.creatureEnergy-=10;
  study.sample();
  const f=study.summary();
  assert.deepEqual(prior,{foreign:20,own:2,loss:0});
  assert.equal(f.wounds.length,4);
  assert.equal(f.wounds[0].thorn,true);
  assert.equal(f.wounds[2].credited,6);
  near(f.a.ledger.bySelf,3);near(f.a.ledger.byPartner,7);near(f.b.ledger.byPartner,11);
  near(f.b.ledger.byOthers,2);near(f.a.ledger.residual);near(f.b.ledger.residual);
  f.wounds[0].removed=100;
  assert.equal(study.summary().wounds[0].removed,11);
});

test('a shrinking body can lose more than the entire light gain, with opaque costs left visible',()=>{
  const {w,a,b,study,grid,prior,light}=pair();
  w.tick++;
  a.currentMaxEnergy=50;
  light(a,8);light(b,70);
  grid.observeLightLoss(a,8);grid.observeLightLoss(b,10);
  a.creatureEnergy=50;b.creatureEnergy=100;
  study.sample();
  const f=study.summary();
  near(prior.loss,18);near(f.a.lost,8);near(f.a.ledger.excess,30);
  near(f.a.ledger.residual);near(f.b.ledger.residual);
  assert.deepEqual(f.capacityChanges,[{tick:6,id:1,from:100,to:50}]);
  w.tick++;a.creatureEnergy-=.05;w.living.delete(b.id);study.sample();
  near(study.summary().a.ledger.residual,-.05);assert.equal(study.summary().b.ledger.residual,null);
  near(f.a.ledger.residual);
});
