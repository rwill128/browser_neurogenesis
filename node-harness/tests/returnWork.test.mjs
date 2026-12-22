import test from 'node:test';
import {verifyWork} from '../../scripts/visits/verify-work.mjs';
import assert from 'node:assert/strict';
import {createObserver,preceding,contribution,phase,plan} from '../../sim-server/public/observatory/returnWork.mjs';

// Feed a fixed hook transcript. No solver, archive or browser.
const a='site-0-0',z='site-0-1';
function person(id,tick,parent=null,suffix=null){
  const first={op:'GROW',site:{id:a}},last={op:'GROW',site:{id:z}};
  if(suffix)last.site.resumeAt=a;
  return {id,parentBodyId:parent,observation:{tick,parent,donor:null,offspring:0},
    massPoints:[{policyOrigin:'locus/0/8'}],absoluteAgeTicks:0,creatureEnergy:60,currentMaxEnergy:100,
    growthProgramState:{siteUses:new Map()},growthGenome:{growthProgram:[first,last]}};
}
function fixture(){
  const p=person(0,0),w={rules:165,tick:0,births:0,seed:1338,scale:12,population:[p],living:new Map([[0,p]]),
    state:{nextSoftBodyId:1,spatialGrid:{}},dispersal:{motes:[]}};
  const observer=createObserver(w);
  function admit(b){w.births++;w.living.set(b.id,b);w.state.nextSoftBodyId++}
  return {w,g:w.state.spatialGrid,admit,observer};
}
test('same-tick returns do not explain terminal purchases',()=>{
  assert.equal(preceding([12],12),null);
  assert.equal(preceding([12,22],22),12);
  assert.equal(preceding([12,22],23),22);
  assert.equal(phase(4,4),'sameTick');assert.equal(phase(1,null),'noObservedEvent');
});
test('supplier and clocks keep the original release and formation dates',()=>{
  const b={observation:{tick:200,parent:4,donor:1,journey:[30,0,0,50]}};
  assert.deepEqual(contribution(1,b),{role:'pollen',at:30});
  assert.deepEqual(contribution(4,b),{role:'seed',at:50});
  const donor=person(1,10,0,true);
  donor.growthGenome.growthProgram[1].site.copiedFrom=a;
  assert.equal(plan(donor).sites[1].copy,a);
});
test('capture an admitted carrier, payment, maturation, loss and later pollen offspring',()=>{
  const {w,g,admit,observer:o}=fixture();
  try{
    const b=person(1,1,0,true);
    w.tick=1;admit(b);o.afterTick();
    w.tick=2;g.observeGrowthReturn(b,0);o.afterTick();
    w.tick=3;
    const site=b.growthGenome.growthProgram[0].site;
    g.observeGrowthRoll(b,{site},{},.21,.1);
    const p={policyOrigin:'dev/'+a+'/0',nodeType:2,ageTicks:0};
    const item={point:p,links:[{p1:b.massPoints[0]}]};
    const m=b.maturation={active:{point:p},perCell:3};
    b.massPoints.push(p);
    g.observeBud(b,item,m.active,m);
    b.growthProgramState.siteUses.set(a,1);
    g.observeGrowthPurchase(b,site,3);
    o.afterTick();
    w.tick=4;p.ageTicks=1;
    g.observeMature(b,m.active);g.renewalTrial.light(b,p,1.5);o.afterTick();
    w.tick=5;w.living.delete(1);o.afterTick();
    const c=person(2,6,0,true);
    c.pollenParentId=1;c.observation.donor=1;c.observation.journey=[4,0,0,5];
    c.alleleSource={frame:0,loci:[]};c.blueprintPoints=[];
    w.tick=6;admit(c);o.afterTick();
    // Pollen offspring c supplies the frame but not the program of d.
    const d=person(3,7,0,true);
    d.pollenParentId=2;d.observation.donor=2;d.observation.journey=[6,0,0,7];
    d.alleleSource={frame:2,loci:[]};d.blueprintPoints=[];
    w.tick=7;admit(d);o.afterTick();
    const r=o.finish();
    assert.equal(r.admitted,3);
    assert.equal(r.summary.paidTargetAfterReturn,1);
    const [x,y]=r.rows,t=x.builds[0].cells[0];
    assert.equal(x.source,0);assert.equal(x.sameCycle,false);
    assert.equal(x.death,5);assert.equal(x.firstTarget,3);assert.equal(x.trajectory.length,5);
    assert.deepEqual([t.emerged,t.mature,t.lost,t.light,t.work.cellTicks],[3,4,5,1.5,1]);
    assert.equal(x.children[0].posthumous,true);
    assert.equal(x.children[0].vsTarget,'after');
    assert.equal(y.source,1);assert.equal(y.sameCycle,true);
    assert.deepEqual(x.children[0].offspring,[3]);
    const [child]=x.children[0].descendants;
    assert.equal(child.role,'pollen');assert.equal(child.at,6);
    assert.equal(child.source,0);assert.equal(child.sameCycle,false);
    assert.equal(y.children[0].sameCycle,false);
    const replay={...r,verified:true,endpoint:'abc',expected:'abc'};
    const meta={seed:1338,rules:165,mode:'normal',scale:12};
    const log=[{...meta,tick:0,births:0},{...meta,tick:7,births:3,returns:[
      {id:1,path:[a,z],count:1,first:2,last:2,builds:[{tick:3,site:a,cost:3}]}
    ]}];
    assert.equal(verifyWork(replay,log).builds,1);
    log[1].returns[0].builds[0].cost=4;
    assert.throws(()=>verifyWork(replay,log),assert.AssertionError);
  }finally{o.dispose()}
  assert.equal('observeGrowthReturn' in g,false);assert.equal('renewalTrial' in g,false);
});
