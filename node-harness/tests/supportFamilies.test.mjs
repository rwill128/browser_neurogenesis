import assert from 'node:assert/strict';
import test from 'node:test';
import { families } from '../../scripts/support-families.mjs';
import { supportDescent } from '../../scripts/support-descent.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

// Make a paid, single-rod tip finish on tick 1, then expire its root on
// tick 2. An unrelated birth replaces a death on the same tick, so the
// observer cannot learn which animals survived from population size.
function prepare(w){
  const b=w.living.get(174),g=b.growthGenome;
  g.growthStages=[];
  g.growthChancePerTick=1;
  g.nodesPerGrowthWeights=[{count:1,weight:1}];
  Object.assign(g.growthPlan,{symmetryMode:'none',appendageBias:1,bend:1.4,
    branchDepthCap:3,extension:.78,taper:.85});
  for(const op of g.growthProgram)if(op.site)op.site.closingReach=9;
  b.creatureEnergy=b.currentMaxEnergy;
  assert.ok(withRandomSource(mulberry32(14),()=>b._attemptGrowthStep(DT,w.fluid)));
  const a=b.maturation.active;
  assert.equal(a.rods.length,1);
  a.elapsed=a.seconds-.5*DT;
  const root=a.rods[0].s.p1;
  root.maxAgeTicks=2;
  const parent=w.living.get(8);
  parent.creatureEnergy=parent.currentMaxEnergy;
  parent.canReproduce=true;
  for(const p of w.living.get(7).massPoints)p.maxAgeTicks=1;
  return {b,tip:a.point,root,spent:b.totalGrowthEnergySpent};
}

async function run(mode){
  const w=await createBasin({seed:1321,scale:2,rules:161,controller:'adaptive',gpu:false});
  try{
    const {b,tip,root,spent}=prepare(w);
    const grid=w.state.spatialGrid,hashes={0:await digest(w)};
    let result;
    for(const ticks of mode==='once'?[4]:[1,1,2]){
      if(mode==='off'){
        for(let i=0;i<ticks;i++)w.step();
      }else{
        const finish=w.tick+ticks===4;
        result=await families(w,{ticks,parallel:false,finish});
        assert.deepEqual([result.tick,result.completed,result.built,result.installed],[w.tick,1,1,1]);
        assert.deepEqual([result.living,result.births,result.deaths],[176,1,1]);
        assert.equal(Object.hasOwn(grid,'observeMature'),!finish);
        assert.equal(Object.hasOwn(grid,'supportCohort'),!finish);
        assert.equal(Object.hasOwn(result,'records'),finish);
        assert.equal(Object.hasOwn(result,'tips'),finish);
      }
      hashes[w.tick]=await digest(w);
    }
    const edge=b.springs.find(s=>s.closingSite);
    assert.equal(edge.p2,tip);
    assert.ok(root.detached);
    assert.equal(w.living.get(176).parentBodyId,8);
    if(result){
      const stats=supportDescent(JSON.parse(JSON.stringify(result)));
      assert.deepEqual([stats.builders,stats.afterRootLoss.tips,stats.near,stats.within],[1,1,1,1]);
      const rows=new Map(result.records.map(r=>[r.id,r]));
      assert.equal(rows.size,177);
      assert.equal(result.records.length,rows.size);
      assert.deepEqual(result.records.filter(r=>r.death!==null).map(r=>[r.id,r.death]),[[7,1]]);
      const child=rows.get(176);
      assert.deepEqual([child.born,child.conceived,child.generation,child.parent,child.donor,child.release],
        [1,1,1,8,null,null]);
      assert.equal(child.sites.length,1);
      assert.deepEqual(child.sites,rows.get(8).sites);
      assert.deepEqual(rows.get(174).sites,[[edge.closingSite,9]]);
      const [row]=result.tips,{built}=row;
      assert.deepEqual([row.id,row.tick,row.role,row.origin,row.site,row.reach],
        [174,1,tip.nodeType,tip.policyOrigin,edge.closingSite,9]);
      assert.ok(row.nearest<built.length); // the nearest geometric span is obstructed
      assert.equal(built.length,edge.restLength);
      assert.equal(spent+built.price,b.totalGrowthEnergySpent);
      assert.deepEqual([built.root,built.neighbor,built.rootGone,built.ended],
        [root.nodeType,edge.p1.nodeType,2,'censored']);
      for(const [use,start] of [[built.use,1],[built.afterLoss,2]]){
        assert.deepEqual([use.start,use.end,use.cellTicks,use.remaining],[start,4,4-start,1]);
        assert.equal(use.cells[0].origin,tip.policyOrigin);
      }
      assert.notEqual(built.use.cells[0].cell,built.afterLoss.cells[0].cell);
    }
    w.step();
    hashes[5]=await digest(w);
    return {hashes,records:result?.records,tips:result?.tips};
  }finally{w.dispose()}
}

test('family snapshots match one uninterrupted report and preserve full CPU state during and after observation',async()=>{
  const plain=await run('off'),chunks=await run('chunks'),once=await run('once');
  assert.deepEqual(chunks.hashes,plain.hashes);
  for(const tick of [0,4,5])assert.equal(once.hashes[tick],plain.hashes[tick]);
  assert.deepEqual(chunks.records,once.records);
  assert.deepEqual(chunks.tips,once.tips);
});

test('the one-purchase replay preserves the intact world and withholds only paid material or the spring',async()=>{
  const {replaySupport}=await import('../../scripts/replay-tip.mjs');
  let plain,opening,paid;
  for(const mode of ['off','natural','material','skip','miss']){
    const w=await createBasin({seed:1321,scale:2,rules:161,controller:'adaptive',gpu:false});
    try{
      const {b}=prepare(w),grid=w.state.spatialGrid;
      const prior=grid.observePartnerWound;
      if(mode==='off'){
        for(let i=0;i<4;i++)w.step();
        plain=await digest(w);
        continue;
      }
      if(mode==='miss')await assert.rejects(replaySupport(w,{
        id:174,when:2,to:4,mode:'skip',parallel:false}),/did not occur/);
      else{
        const r=await replaySupport(w,{id:174,when:1,to:4,mode,parallel:false});
        opening??=r.opening;
        assert.deepEqual(r.opening,opening);
        const f=r.frames[0];
        paid??=f.energy;
        assert.equal(f.edge,mode==='natural');
        assert.equal(f.energy,mode==='skip'?opening.energy:paid);
        assert.equal(r.frames[1].root,null);
        assert.equal(!!r.frames[1].tip,mode==='natural');
        assert.equal(w.living.get(174),b);
        if(mode==='natural')assert.equal(await digest(w),plain);
      }
      assert.equal(grid.observePartnerWound,prior);
      assert.ok(!Object.hasOwn(grid,'supportTreatment'));
    }finally{w.dispose()}
  }
});
