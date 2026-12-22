import test from 'node:test';
import assert from 'node:assert/strict';
import {createBasin,DT} from '../../sim-server/public/observatory/world.mjs';
import {SoftBody} from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import {modes,returnIndex,selectPair,replayVisits} from '../../sim-server/public/observatory/visitReplay.mjs';
import {roster,validate} from '../../scripts/visits/replay-visits.mjs';
import {compare} from '../../scripts/visits/compare-visits.mjs';
import {digest} from '../../scripts/replay-world.mjs';

const open=(scale=1)=>createBasin({seed:1321,scale,rules:163,gpu:false,controller:'adaptive'});
const opt=(mode,ticks=10,cap=3)=>({mode,ticks,cap,parallel:false});
function pair(w,{id=8,passed=false,p=0}={}){
  const b=w.living.get(id),g=b.growthGenome;
  Object.assign(g,{growthStages:[],growthChancePerTick:p,minEnergyRatioToGrow:.001});
  const a=g.growthProgram[0],z=structuredClone(a);
  z.site.id='site-'+id+'-1';
  z.chanceScale=.1;
  g.growthProgram=[a,z];
  if(passed)b.growthProgramState={ip:1,halted:false,executed:1,opCounts:{GROW:1},regs:[0,0,0,0],backwardsJumpsInWindow:0};
  b.creatureEnergy=300;
  return b;
}
test('target is a stable address and becomes dormant on loss, ambiguity or branch',()=>{
  const a={op:'GROW',site:{id:'site-0-0'}},z={op:'GROW',site:{id:'site-0-1'}};
  const sample=(p,s)=>selectPair({growthGenome:{growthProgram:p},growthProgramState:s});
  const p=[a,z],key=a.site.id;
  assert.equal(returnIndex(p,key),0);
  assert.equal(returnIndex([{op:'WAIT'},a,z],key),1);
  assert.equal(returnIndex([z],key),null);
  assert.equal(returnIndex([a,a,z],key),null);
  assert.equal(returnIndex([a,{op:'GOTO',line:0},z],key),null);
  assert.equal(returnIndex(p,z.site.id),null);
  assert.equal(sample(p).group,'before');
  assert.equal(sample(p,{ip:1}).group,'passed');
  assert.equal(sample(p,{halted:true}),'halted');
  assert.equal(sample([{...a,attempts:2},z]),'alreadyExtended');
  assert.equal(sample([a,a]),'ambiguous');
  assert.equal(sample([{op:'IF_ENERGY_GOTO',line:1},...p]),'branch');
  assert.equal(sample([a,{op:'GOTO',line:0}]),'notAdjacent');
});

test('one dispatch per tick with exact ordinary digest, bounded exposure and matched signatures',async()=>{
  const runs=[];
  let endpoint;
  for(const mode of ['off',...modes]){
    const w=await open(),b=pair(w),source=await digest(w),proto=SoftBody.prototype,base=proto._executeGrowthProgramStep;
    const sequence=[];
    try{
      if(mode==='off'){
        for(let i=0;i<10;i++)w.step();
        endpoint=await digest(w);continue;
      }
      proto._executeGrowthProgramStep=function(g,e){
        const step=base.call(this,g,e);
        if(this===b&&step.allowGrowth)sequence.push(step.site.id.at(-1));
        return step;
      };
      const r=await replayVisits(w,opt(mode));
      r.source=source;r.roster=roster(r.rows);
      if(mode==='ordinary'){
        r.expected=endpoint;r.endpoint=await digest(w);
        assert.equal(r.endpoint,endpoint);r.verified=true;
      }
      assert.equal(r.rows.length,1);
      const row=r.rows[0];
      assert.equal(row.actionCount,10);
      assert.equal(row.early.calls+row.last.calls,10);
      assert.equal(row.total.calls,10);
      assert.equal(row.early.draws,row.early.calls);
      assert.equal(sequence.join(''),{ordinary:'0111111111',budget:'0001111111',once:'0101111111',
        burst:'0100011111',spaced:'0101010111',return:'0101010101'}[mode]);
      assert.equal(b.growthGenome.growthProgram[0].attempts,undefined);
      runs.push(r);
    }finally{proto._executeGrowthProgramStep=base;w.dispose()}
  }
  const summary=compare(runs);
  assert.equal(summary.arms.spaced.before.early.calls,4);
  assert.equal(summary.arms.spaced.passed.n,0);
  runs.at(-1).rows[0].opening.early='other';
  assert.throws(()=>compare(runs),/Unmatched arm/);
  runs[0].verified=false;
  assert.throws(()=>validate(runs[0],runs[0]),/not verified/);
});

test('budget alone cannot revive a past instruction, elapsed terminal action still respects energy gate',async()=>{
  let endpoint;
  for(const mode of ['ordinary','budget','spaced']){
    const w=await open(),b=pair(w,{passed:true});
    try{
      b.growthGenome.minEnergyRatioToGrow=1;
      b.creatureEnergy=50;
      const r=await replayVisits(w,opt(mode,9));
      const row=r.rows[0];
      assert.equal(r.summary.passed,1);
      assert.equal(row.last.draws+row.early.draws,0);
      assert.equal(row.early.low+row.last.low,9);
      if(mode==='ordinary')endpoint=await digest(w);
      if(mode==='budget')assert.equal(await digest(w),endpoint);
      if(mode==='spaced'){
        assert.equal(row.firstChange,1);assert.equal(row.firstRetry,2);
        assert.equal(row.early.low,3);assert.equal(row.retries,3);
      }else assert.equal(row.early.calls,0);
    }finally{w.dispose()}
  }
});

test('stroke onset and cooldown hold the natural cursor without spending a return',async()=>{
  const w=await open(),b=pair(w);
  try{
    b.growthGenome.growthProgram[0].site.stroke={enabled:true,onset:6,duration:4};
    b.growthCooldownRemaining=2;
    const r=await replayVisits(w,opt('return'));
    const row=r.rows[0];
    assert.equal(row.early.firstCall,6);assert.equal(row.onsetWait,3);
    assert.equal(row.firstChange,7);assert.equal(row.firstRetry,8);
    assert.equal(row.actionCount,5);
  }finally{w.dispose()}
});

test('a paid first retry ends both limited treatments and produces real tissue',async()=>{
  for(const mode of ['burst','spaced']){
    const w=await open(2),b=pair(w,{id:174,passed:true,p:1}),g=b.growthGenome;
    const step=w.step;
    Object.assign(g,{nodesPerGrowthWeights:[{count:1,weight:1}],newNodeTypeWeights:[{nodeType:2,weight:1}]});
    Object.assign(g.growthPlan,{symmetryMode:'none',appendageBias:1,bend:1.4,branchDepthCap:3,extension:.78,taper:.85});
    b.creatureEnergy=510;
    try{
      w.step=()=>{
        step();
        if(w.tick===2)b.maturation.active.elapsed=b.maturation.active.seconds-.5*DT;
        if(w.tick>2)b.growthCooldownRemaining=0;
      };
      const r=await replayVisits(w,opt(mode,7));
      const row=r.rows[0],bud=row.early.buds[0];
      assert.equal(row.early.paid,1);assert.equal(row.retries,1);
      assert.equal(row.returns,1);assert.equal(row.repeatPaid,1);
      assert(row.last.calls>1);assert.equal(row.early.firstBuy,2);
      assert(row.early.cost>0);
      assert.equal(bud.mature,3);assert.equal(bud.lost,null);assert(bud.work.cellTicks>0);
      assert.equal(b.growthProgramState.ip,1);assert(!b.growthProgramState.growRemaining);
    }finally{w.dispose()}
  }
});

test('GOTO and branch loops retain their original result across all return settings',async()=>{
  let endpoint;
  for(const mode of ['off','return']){
    const w=await open(),b=pair(w);
    b.growthGenome.growthProgram.unshift({op:'GOTO',line:0});
    try{
      if(mode==='off'){
        for(let i=0;i<68;i++)w.step();
        endpoint=await digest(w);
      }else{
        const r=await replayVisits(w,opt(mode,68));
        assert.equal(r.summary.n,0);
        assert.equal(await digest(w),endpoint);
      }
      assert(b.growthProgramState.halted);
    }finally{w.dispose()}
  }
});

test('offspring receive the unmodified program and are never added to the roster',async()=>{
  const w=await open(2),b=pair(w,{id:8});
  try{
    b.canReproduce=true;b.creatureEnergy=b.currentMaxEnergy;
    const r=await replayVisits(w,opt('budget',3));
    assert.equal(r.rows.length,1);const c=r.rows[0].children[0];
    assert.equal(c.role,'direct');assert.equal(c.early,1);
    const gene=w.living.get(c.id).growthGenome.growthProgram.find(q=>q.site?.id===r.rows[0].early.id);
    assert.notEqual(gene.attempts,3);
    assert.equal(b.growthGenome.growthProgram[0].attempts,undefined);
  }finally{w.dispose()}
});
test('cleanup restores the uninstrumented engine on exceptions',async()=>{
  const w=await open(),p=SoftBody.prototype,g=w.state.spatialGrid;
  const execute=p._executeGrowthProgramStep,attempt=p._attemptGrowthStep;
  try{
    w.step=()=>{throw Error('failed advance')};
    await assert.rejects(replayVisits(w,opt('return')),/failed advance/);
    assert.equal(p._executeGrowthProgramStep,execute);assert.equal(p._attemptGrowthStep,attempt);
    for(const key of ['observeBud','observeMature','observeGrowthRoll','renewalTrial'])assert(!(key in g));
  }finally{w.dispose()}
});

test('R164 full ordinary endpoint agrees and an unexecuted enrollment survives in the denominator',async()=>{
  let reference;
  for(const mode of ['off','ordinary','return']){
    const w=await createBasin({seed:1321,scale:1,rules:164,gpu:false,controller:'adaptive'});
    const b=pair(w,{passed:true});
    try{
      b.growthCooldownRemaining=20;
      if(mode==='off'){
        for(let i=0;i<4;i++)w.step();
        reference=await digest(w);
      }else{
        const r=await replayVisits(w,opt(mode,4));
        assert.equal(r.rules,164);assert.equal(r.rows.length,1);
        assert.equal(r.rows[0].firstChange,null);
        assert.equal(r.rows[0].actionCount,0);
        assert.equal(await digest(w),reference);
      }
    }finally{w.dispose()}
  }
});
test('a terminal payment executes before redirect, leaving the next attempt behind maturation',async()=>{
  const w=await open(2),b=pair(w,{id:174,passed:true,p:1});
  try{
    const g=b.growthGenome;
    g.growthProgram[1].chanceScale=1;
    g.nodesPerGrowthWeights=[{count:1,weight:1}];
    b.creatureEnergy=510;
    const r=await replayVisits(w,opt('return',2));
    const x=r.rows[0];
    assert.equal(x.last.paid,1);assert.equal(x.firstTerminal,1);
    assert.equal(x.returns,1);assert.equal(x.retries,0);assert.equal(x.early.calls,0);
    assert.equal(b.growthProgramState.ip,0);assert(b.maturation);
    assert(x.last.buds.length===1&&x.last.cost>0);
  }finally{w.dispose()}
});

test('a single earlier visit can replace just one scheduled call in one opening resident',async()=>{
  const w=await open(),a=pair(w,{id:8,passed:true}),b=pair(w,{id:9,passed:true});
  try{
    const focus={id:a.id,tick:5};
    const run=await replayVisits(w,{...opt('once'),focus});
    assert.deepEqual(run.focus,focus);
    const row=run.rows.find(r=>r.opening.id===a.id);
    assert.equal(row.firstRetry,5);
    assert.equal(row.early.calls,1);
    assert.equal(row.last.calls,9);
    const other=run.rows.find(r=>r.opening.id===b.id);
    assert.equal(other.early.calls,0);
    assert.equal(other.last.calls,10);
    assert.equal(other.firstChange,null);
    await assert.rejects(replayVisits(w,{...opt('return'),focus:{id:a.id,tick:11}}),/single/);
  }finally{w.dispose()}
});
