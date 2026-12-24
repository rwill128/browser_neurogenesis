import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames,loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { startWeaponAudit } from '../../sim-server/public/observatory/weaponAudit.mjs';
import { tissueBasalRate } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { inspectMembrane } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { drawThroughFang, strike } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { digest } from '../../scripts/replay-world.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' vs '+b);
const fang=p=>p.nodeType===N.PREDATOR && !p.thorn;

test('socket maintenance follows inherited reach and actual opening extension, with a positive floor',()=>{
  const p={nodeType:N.PREDATOR,thorn:false,currentExertionLevel:1};
  for(const rules of [153,201,202])close(tissueBasalRate(60,p,rules),60);
  close(tissueBasalRate(60,p,203),12);
  for(const reach of [.7,1,2]) {
    p.fangReach=reach;
    for(const extension of [0,.2,.5,1]) {
      p.fangExtension=extension;
      close(tissueBasalRate(60,p,203),6+6*reach*extension);
      close(tissueBasalRate(60,{...p,thorn:true},203),21);
      close(tissueBasalRate(60,{...p,nodeType:N.EATER,thorn:true,fangBias:.98},203),60);
    }
  }
});

const make=async (t,rules)=>{
  const w=await createBasin({rules,scale:1,seed:1321,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
};

test('the real budget charges the opening quote once and the full-price replay stays on one animal',async t=>{
  const w=await make(t,203);
  const [b,neighbor]=w.population.filter(b=>b.massPoints.some(fang));
  let deployed=0;
  for(const p of b.massPoints.filter(fang)) {
    p.fangReach=2;
    p.fangExtension=deployed++%2;
  }
  const grid=w.state.spatialGrid;
  const charges=new Map(), all=new Map();
  grid.observeRecycling=(b,p,trait,before,after,dt,reused,price,billed)=>all.set(p,billed);
  grid.weaponAudit={upkeep:(b,p,cost)=>charges.set(p,cost),spend(){}};
  function bill(body,legacy){
    const quote=inspectMembrane(body,legacy?202:203,w.fluid).basal;
    const balance=body.energyCostFromBaseNodes;
    body._updateEnergyBudget(DT,w.fluid,body.nutrientField,body.lightField);
    // The body counter also includes links and chemical protection.
    assert.ok(body.energyCostFromBaseNodes-balance>=quote.current*DT);
    close(body.massPoints.reduce((s,p)=>s+all.get(p),0),quote.current);
    for(const [i,p] of body.massPoints.entries())if(fang(p))close(charges.get(p),quote.cells[i]*DT);
  }
  bill(b,false);
  grid.fullFangBillAt=b;
  bill(neighbor,false);
  bill(b,true);
});

test('the meal control forfeits only the income from live prey, including through an embedded tooth',()=>{
  for(const embedded of [false,true]) {
    function trial(omit) {
      const p={nodeType:N.PREDATOR,radius:2,intakeLastTick:0},q={radius:1,shell:0};
      const b={creatureEnergy:10,currentMaxEnergy:100,energyGainedFromPredation:0};
      const v={creatureEnergy:20};
      const tooth={tip:.3,radius:1,ux:1,uy:0,x:3,y:0,d2:9,item:{bodyRef:v,pointRef:q}};
      const grid={surfaceTick:1,forfeitFangMeal:actor=>omit && actor===b};
      const amount=embedded ? drawThroughFang(tooth,b,p,grid,{depth:1,head:1},10,10,1)
        : strike(tooth,b,p,grid,1,10);
      return {amount,loss:20-v.creatureEnergy,income:b.energyGainedFromPredation,receipt:p.intakeLastTick,gain:b.creatureEnergy-10};
    }
    const control=trial(false),omit=trial(true);
    assert.ok(control.amount>0);
    close(control.amount,omit.amount);
    close(control.loss,omit.loss);
    for(const key of ['income','receipt','gain']){
      close(control[key],control.amount);
      close(omit[key],0);
    }
  }
});

test('the audit counts the last meal of a dead owner and dates only meals outside immediate family',()=>{
  const p={nodeType:N.PREDATOR},q={nodeType:N.EATER},grid={};
  const owner={id:0,massPoints:[p]},child={id:1,parentBodyId:0,massPoints:[q]};
  const w={population:[owner,child],living:new Map([[0,owner],[1,child]]),state:{spatialGrid:grid},tick:0,rules:203};
  const a=startWeaponAudit(w,2);
  w.tick++;
  grid.observeExchange(owner,child,1,p,q);
  assert.equal(a.owners.get(0).firstOutsideMeal,null);
  assert.equal(a.owners.get(1).parentBodyId,0);
  w.tick++;
  grid.observeExchange(owner,{id:2},3,p,q);
  owner.energyGainedFromPredation=4;
  w.population=[child];
  w.living.delete(0);
  a.census();
  assert.equal(a.owners.get(0).intakePrey,4);
  assert.equal(a.owners.get(0).firstOutsideMeal,2);
});

test('old and new saved worlds resume their own fang pricing and local reserves',async t=>{
  for(const rules of [202,203]){
    const w=await make(t,rules);
    w.step();
    const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
    t.after(()=>copy.dispose());
    assert.equal(copy.rules,rules);
    w.step();copy.step();
    assert.equal(await digest(copy),await digest(w));
  }
});
