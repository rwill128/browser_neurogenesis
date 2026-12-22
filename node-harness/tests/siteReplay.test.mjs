import assert from 'node:assert/strict';
import test from 'node:test';
import {replaySite,selectSite,geometry,inheritedScale} from '../../sim-server/public/observatory/siteReplay.mjs';
import {createBasin,DT} from '../../sim-server/public/observatory/world.mjs';
import {SoftBody} from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import {digest} from '../../scripts/replay-world.mjs';
import {roster} from '../../scripts/site-replay.mjs';
import {summarize} from '../../scripts/summarize-sites.mjs';

const open=()=>createBasin({seed:1321,scale:2,rules:162,gpu:false,controller:'adaptive'});
const options=(mode='ordinary',ticks=6)=>({mode,ticks,parallel:false});
const focus=(r,id=174)=>r.rows.find(x=>x.id===id);
function prime(w,{N=4,grant=510,nodes=1,probability=1}={}){
  const b=w.living.get(174),g=b.growthGenome;
  Object.assign(g,{growthStages:[],growthChancePerTick:probability,minEnergyRatioToGrow:.001,
    nodesPerGrowthWeights:[{count:nodes,weight:1}],newNodeTypeWeights:[{nodeType:2,weight:1}]});
  Object.assign(g.growthPlan,{symmetryMode:'none',appendageBias:1,bend:1.4,
    branchDepthCap:3,extension:.78,taper:.85});
  Object.assign(g.growthProgram[0],{attempts:N,chanceScale:1});
  g.growthProgram[1]={op:'HALT'};
  b.creatureEnergy=grant;
  return b;
}
test('entry uses current instruction reachability; no body state or random draws are needed',()=>{
  const g={op:'GROW',site:{id:'site-8-0'},attempts:62};
  const other={op:'GROW',site:{id:'site-8-1'}};
  const jump=line=>({op:'GOTO',line});
  function sample(p,s){return selectSite({id:8,growthGenome:{growthProgram:p},growthProgramState:s},3)}
  const before=Math.random;
  Math.random=()=>{throw Error('Unexpected RNG')};
  try{
    assert.equal(sample([]),'absent');assert.equal(sample([g],{halted:true}),'halted');
    assert.equal(sample([g]).kind,'terminal');
    assert.equal(sample([g,jump(0)]).kind,'loop');
    assert.equal(sample([g,jump(1)]).kind,'finite');
    assert.equal(sample([g,jump(1)],{ip:1}),'noPath');
    assert.equal(sample([g,g,jump(0)]),'ambiguous');
    const p=[g,other,jump(0)],a=sample(p);
    assert.equal(a.candidates,2);
    assert.equal(sample(p).site,a.site);
    assert.equal(sample([other,g,jump(0)]).site,a.site);
    assert.equal(sample([g,other],{ip:1}).site,other.site.id);
    const v=sample([g,jump(1)],{ip:0,growRemaining:5,siteUses:new Map([[g.site.id,3]])});
    assert.deepEqual([v.remaining,v.uses,v.limit],[5,3,62]);
  }finally{Math.random=before}
});
test('physical diameter and covariance are invariant to rotation and translation',()=>{
  const p=[0,1,2].map(i=>({pos:{x:5*i,y:1},radius:2}));
  const b={massPoints:p,springs:[{p1:p[0],p2:p[1]},{p1:p[1],p2:p[2]}]};
  const a=geometry(b);
  assert.equal(a.span,14);assert.equal(a.tips,2);assert(a.minorMajor<.3);
  for(const q of p)q.pos={x:102,y:q.pos.x+210};
  assert.deepEqual(geometry(b),a);
});
test('complete ordinary digest, stable opening roster and matched unconditional contrasts',async()=>{
  const runs=[];
  let endpoint;
  for(const mode of ['off','ordinary','half','double']){
    const w=await open();
    try{
      const source=await digest(w);
      if(mode==='off'){
        for(let i=0;i<6;i++)w.step();
        endpoint=await digest(w);continue;
      }
      const r=await replaySite(w,options(mode));
      r.source=source;r.roster=roster(r.rows);
      if(mode==='ordinary')assert.equal(await digest(w),endpoint);
      if(mode==='double')assert(r.summary.paid>0);
      assert.equal(r.summary.n,w.population.length);
      runs.push(r);
    }finally{w.dispose()}
  }
  const result=summarize(runs);
  assert.equal(result.byKind.all.arms.double.paid,1);
  assert.equal(result.byKind.loop.arms.double.n,runs[0].summary.n);
  runs[1].rows[0].index++;
  assert.throws(()=>summarize(runs));
});

test('only the chosen site changes across every return to a two-site loop',async()=>{
  const w=await open(),b=prime(w,{N:1,probability:0}),g=b.growthGenome;
  const second=structuredClone(g.growthProgram[0]);
  second.site.id='site-174-1';
  g.growthProgram=[g.growthProgram[0],second,{op:'GOTO',line:0}];
  const original=SoftBody.prototype._executeGrowthProgramStep,observed=[];
  SoftBody.prototype._executeGrowthProgramStep=function(...args){
    const q=original.apply(this,args);
    if(this===b&&q.allowGrowth)observed.push(q);
    return q;
  };
  try{
    const r=focus(await replaySite(w,options('half',8)));
    assert.equal(r.tries,3);assert.equal(r.visits,3);
    assert.equal(r.chance,3);assert.equal(r.all.chance,6);
    for(const q of observed)assert.equal(q.growPatch.chanceScale,q.site.id === r.site ? .5 : 1);
    assert.equal(g.growthProgram[0].chanceScale,1);assert.equal(second.chanceScale,1);
  }finally{SoftBody.prototype._executeGrowthProgramStep=original;w.dispose()}
});

test('cells, pending material and unsupported cancellations stay paired with the paid site',async()=>{
  const w=await open(),b=prime(w,{nodes:3}),step=w.step;
  try{
    w.step=()=>{
      step();
      const m=b.maturation;
      if(!m?.active)return;
      m.active.elapsed=m.active.seconds-.5*DT;
      if(w.tick===1)for(const plan of m.pending)plan.axis=null;
    };
    const r=focus(await replaySite(w,options()));
    assert.equal(r.paid,1);assert.equal(r.events[0].purchased,3);
    assert.equal(r.buds.length,1);assert.equal(r.cancelled.length,2);assert.equal(r.pending,0);
    assert.equal(r.buds[0].mature,2);assert.equal(r.buds[0].work.cellTicks,5);
    assert(r.buds[0].light>0);assert.equal(r.snapshots[0].matureNew,1);
  }finally{w.dispose()}
});

test('an unavailable quote, first gate refusal and death are distinguishable',async()=>{
  const w=await open(),b=prime(w,{grant:5}),step=w.step;
  try{
    b.growthGenome.growthStages=[{startAgeTicks:0,endAgeTicks:1,profile:{minEnergyRatioToGrow:.9}}];
    w.step=()=>{if(w.tick===3)b._markUnstable('fixture');step()};
    const r=focus(await replaySite(w,options()));
    assert.deepEqual([r.low,r.draws,r.price,r.paid,r.death],[1,2,2,0,4]);
    assert.equal(r.buds.length,0);
  }finally{w.dispose()}
});

test('a real post-fork offspring inherits the unedited multiplier and is never enrolled',async()=>{
  const w=await open(),b=w.living.get(8);
  try{
    b.canReproduce=true;b.creatureEnergy=b.currentMaxEnergy;
    const r=await replaySite(w,options('double',3));
    const p=focus(r,8),child=p.children[0];
    assert.equal(child.role,'direct');
    assert.equal(child.inheritedScale,p.base);
    assert.notEqual(child.inheritedScale,p.target);
    assert.equal(focus(r,child.id),undefined);
  }finally{w.dispose()}
});

test('throwing an update restores the original engine and removes every private observer',async()=>{
  const w=await open(),proto=SoftBody.prototype,g=w.state.spatialGrid;
  const execute=proto._executeGrowthProgramStep,attempt=proto._attemptGrowthStep;
  try{
    w.step=()=>{throw Error('fixture')};
    await assert.rejects(replaySite(w,options()),/fixture/);
    assert.equal(proto._executeGrowthProgramStep,execute);
    assert.equal(proto._attemptGrowthStep,attempt);
    for(const key of ['observeBud','observeMature','observeBudWait','renewalTrial'])assert(!(key in g));
  }finally{w.dispose()}
});

test('a shared address cannot credit a second rate to the frame donor', () => {
  const key = 'site-0-0';
  const op = {op:'GROW', site:{id:key}, chanceScale:0.87};
  const child = {id:8, parentBodyId:0, pollenParentId:2, alleleSource:{frame:0,loci:[]},
    blueprintPoints:[], growthGenome:{growthProgram:[op]}};
  assert.equal(inheritedScale(child,0,key,162),null);
  assert.equal(inheritedScale(child,2,key,162),0.87);
  child.alleleSource.frame = 2;
  assert.equal(inheritedScale(child,0,key,162),0.87);
  assert.equal(inheritedScale(child,2,key,162),null);
  child.growthGenome.growthProgram.push(op);
  assert.equal(inheritedScale(child,0,key,162),null);
  child.growthGenome.growthProgram.pop();
  delete child.alleleSource;
  assert.equal(inheritedScale(child,0,key,162),null);
});
