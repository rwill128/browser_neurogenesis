import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleTips } from '../../scripts/mature-tips.mjs';
import { testSupport } from '../../scripts/test-tip-support.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { prepareReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

// Shorten the clocks, keeping the actual paid growth, movement, reproduction,
// connected-component shedding and water updates. No synthetic step function.
async function fixture(){
  const w=await createBasin({seed:1321,scale:2,rules:160,controller:'adaptive',gpu:false});
  try{
    assert.ok(w.population.length>=128); // exercise the indexed path
    const b=w.living.get(174),g=b.growthGenome;
    g.growthStages=[];
    g.growthChancePerTick=1;
    g.nodesPerGrowthWeights=[{count:1,weight:1}];
    Object.assign(g.growthPlan,{symmetryMode:'none',appendageBias:1,bend:1.4,
      branchDepthCap:3,extension:.78,taper:.85});
    b.creatureEnergy=b.currentMaxEnergy;
    assert.ok(withRandomSource(mulberry32(14),()=>b._attemptGrowthStep(DT,w.fluid)));
    const bud=b.maturation.active;
    assert.equal(bud.rods.length,1);
    bud.elapsed=bud.seconds-.5*DT;
    bud.rods[0].s.p1.maxAgeTicks=2;
    // In reverse execution order this birth comes after the tip matures.
    const parent=w.living.get(8);
    parent.canReproduce=true;
    parent.creatureEnergy=parent.currentMaxEnergy;
    const start=await digest(w);
    const ngz=new Uint8Array(await new Response(saveStream(w)).arrayBuffer());
    return {start,ngz};
  }finally{w.dispose()}
}

// Observe the index's real construction and queries without replacing their
// results. The solver reuses the population's own scratch instance on reset.
function watchIndex(w){
  const index=prepareReproductionIndex(w.population,w.population,w.fluid.config);
  const calls=[];
  for(const key of ['reset','isBudClear','countNearby']){
    const original=index[key];
    index[key]=function(...args){
      if(w.tick===1)calls.push([key,args[0].id,w.living.get(8).absoluteAgeTicks]);
      return original.apply(this,args);
    };
  }
  return calls;
}

test('opening the live placement index early leaves a same-tick birth and a later shed byte-exact',async()=>{
  const {start,ngz}=await fixture();
  const source=ngz.slice();
  const ticks=4;
  let expected,tip;
  for(const mode of ['off','sample','original','cost','support']){
    const stream=new ReadableStream({start(c){c.enqueue(ngz);c.close()}});
    const w=await loadStream(stream,undefined,{gpu:false});
    try{
      assert.equal(await digest(w),start);
      const calls=watchIndex(w);
      if(mode==='off'){
        for(let i=0;i<ticks;i++)w.step();
      }else if(mode==='sample'){
        const r=await sampleTips(w,{ticks,parallel:false});
        tip=r.rows.find(row=>row.id===174);
        assert.deepEqual([tip.code,tip.tick,tip.end,tip.reason,tip.rootExpired,tip.targetKept],
          ['clear',1,2,'shed',true,true]);
      }else{
        const only=mode==='original'?undefined:174;
        const r=await testSupport(w,{offer:1,ticks,mode,only,parallel:false});
        const {ready,losses}=r.opening.find(row=>row.id===174);
        assert.deepEqual([ready.tick,ready.origin,ready.target,ready.rootGone],[1,tip.origin,tip.targetOrigin,2]);
        const rescued=mode==='support';
        assert.equal(ready.tipGone,rescued?null:2);
        assert.equal(ready.activity.cellTicks,rescued?3:1);
        assert.equal(ready.afterLoss?.cellTicks,rescued?2:undefined);
        if(only!==undefined){
          assert.equal(r.trace[1].edge,rescued);
          assert.equal(r.trace[1].root,null);
        }else assert.equal(r.opening.find(row=>row.id===8).children[0].id,176);
        assert.deepEqual(losses.map(row=>row.tip),rescued?[]:['shed']);
      }
      // With observers the first query occurs before #8 has advanced.
      // Without them the first query is #8's own fertility check.
      const birth=['countNearby',8,1];
      const order=mode==='off'?[['reset',undefined,1],birth]:
        [['reset',undefined,0],['isBudClear',174,0],birth];
      assert.deepEqual(calls.slice(0,order.length),order);
      assert.equal(w.births,1);
      assert.equal(w.living.get(176).parentBodyId,8);
      assert.equal(w.tick,ticks);
      for(const field of ['observeMature','observeBranchLoss'])
        assert.equal(Object.hasOwn(w.state.spatialGrid,field),false);
      // Never checkpoint a treated world. Compare the two untreated scripts
      // with plain advancement both at observer removal and one tick later.
      if(mode==='off'||mode==='sample'||mode==='original'){
        const end=await digest(w);
        w.step();
        const next=await digest(w);
        if(mode==='off')expected=[end,next];
        else assert.deepEqual([end,next],expected);
      }
    }finally{w.dispose()}
    assert.ok(Buffer.from(source).equals(ngz),'source .ngz changed during '+mode);
  }
});
