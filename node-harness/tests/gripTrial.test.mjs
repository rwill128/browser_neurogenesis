import assert from 'node:assert/strict';
import test from 'node:test';
import { gripTrial } from '../gripTrial.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function fixture() {
  const grid={}, a={id:0,creatureEnergy:10,observation:{offspring:0}},
    b={id:1,creatureEnergy:20,observation:{offspring:0}},living=new Map([[0,a],[1,b]]);
  const early={kind:'seed',journey:[2,0,0,4,0,0,0,0],get embryo(){throw Error('woke a seed')}};
  dormantSeeds.set(early,{parentBodyId:1,pollenParentId:0});
  const late={kind:'seed',journey:[6,0,0,6,0,0,0,0],embryo:{parentBodyId:1,pollenParentId:0}};
  const third={kind:'seed',journey:[6,1,0,6,0,0,0,0],embryo:{parentBodyId:0,pollenParentId:3}};
  const w={tick:5,living,population:[a,b],state:{nextSoftBodyId:2,spatialGrid:grid},
    births:0,deaths:0,dispersal:{stats:{pollinated:1},motes:[early]},
    clasps:[{a:1,b:0,forward:1,backward:0}],step(){
      this.tick++;
      if(this.tick===6) {
        this.dispersal.stats.pollinated+=2;
        this.dispersal.motes.push(late,third);
        grid.observeClasp({a:1,b:0,flow:grid.omitExchange?.(b,a)?0:2,scrubA:0,scrubB:.2});
        grid.observeClasp({a:0,b:1,flow:grid.omitExchange?.(a,b)?0:1,scrubA:0,scrubB:.1});
      } else if(this.tick===7){
        living.clear();this.deaths+=2;
      } else if (this.tick<=9){
        const m=this.dispersal.motes.shift();
        m.journey.push(7,0,0,1,this.tick,0,0);
        add(1,0,m.journey);
      } else if(this.tick===10)add(3,2);
    }};
  function add(parentBodyId,pollenParentId,journey) {
    const id=w.state.nextSoftBodyId++;
    w.births++;
    living.set(id,{id,parentBodyId,pollenParentId,observation:{journey,tick:w.tick}});
  }
  return w;
}

test('a joint seed can sprout after both parents die and later reproduce through either parent role',async()=>{
  const run=await gripTrial(fixture(),{ticks:5,parallel:false});
  const [p]=run.results;
  assert.equal(p.attached,1);assert.equal(p.ab,1);assert.equal(p.ba,2);
  assert.equal(p.cleanA,.2);assert.equal(p.cleanB,.1);
  for(const x of [p.a,p.b]){
    assert.equal(x.end,null);
    assert.equal(x.alive,1);
    assert.equal(x.kids,0);
    assert.equal(x.admitted,2);
    assert.equal(x.reproducing,2);
    assert.deepEqual(x.children.map(c=>[c.id,c.before,c.offspring]),[[2,true,[4]],[3,false,[4]]]);
    assert.deepEqual(x.seeds.slice(0,2).map(m=>[m.before,m.sprout,m.pending]),[[true,8,false],[false,9,false]]);
  }
  assert.equal(p.a.seeds.length,3);assert.equal(p.a.seeds[2].pending,true);
  assert.equal(p.b.seeds.length,2);
});

test('the cohort and named control close just the requested pore pair',async()=>{
  for(const opts of [{closed:'0/1'},{focus:[1,0],mode:'closed'}]){
    const w=fixture(),step=w.step;
    w.step=function(){
      assert.equal(this.state.spatialGrid.omitExchange({id:1},{id:2}),false);
      step.call(this);
    };
    const {results:[p]}=await gripTrial(w,{ticks:1,parallel:false,...opts});
    assert.equal(p.ab+p.ba,0);assert.equal(p.attached,1);
    assert.equal(w.state.spatialGrid.omitExchange,undefined);
    assert.ok(p.cleanA && p.cleanB);
  }
});

test('following a pair from before its first contact leaves the whole simulation unchanged',async t=>{
  const cfg={seed:1321,habitat:'archipelago',scale:1,gpu:false,rules:156,controller:'adaptive'};
  const w=await createBasin(cfg),reference=await createBasin(cfg);
  t.after(()=>{w.dispose();reference.dispose()});
  const ticks=20;
  for(let i=0;i<ticks;i++)reference.step();
  await gripTrial(w,{ticks,focus:[0,1],parallel:false});
  assert.equal(await digest(w),await digest(reference));
});

test('a comparison intervention affects only the disjoint pair and detects opportunities',async()=>{
  for(const mode of ['closed','unclean']){
    for(const control of [[1,3],[3,3],[3],[3,-1]]){
      await assert.rejects(gripTrial(fixture(),{ticks:1,parallel:false,focus:[0,1],mode,control}),/disjoint/);
    }
    const w=fixture(),step=w.step,control=[3,4];
    w.step=function(){
      step.call(this);
      const grid=this.state.spatialGrid;
      const hook=mode==='closed'?grid.omitExchange:grid.omitCleaning;
      for(const [a,b,want] of [[4,3,true],[3,4,true],[3,1,false],[0,1,false]])
        assert.equal(hook({id:a},{id:b}),want);
    };
    const result=await gripTrial(w,{ticks:1,parallel:false,focus:[0,1],mode,control});
    assert.equal(result.affected,2);
    assert.equal(result.results[0].ab,1);
    assert.equal(result.results[0].ba,2);
  }
  await assert.rejects(gripTrial(fixture(),{ticks:1,parallel:false,focus:[0,0]}),/distinct/);
  const w=fixture(),grid=w.state.spatialGrid,step=w.step;
  w.step=function(){
    for(const hook of [grid.omitCleaning,grid.omitExchange]){
      assert.equal(hook({id:0},{id:1}),true);
      assert.equal(hook({id:0},{id:3}),false);
    }
    assert.equal(grid.omitClasp,undefined);
    step.call(this);
  };
  await gripTrial(w,{ticks:1,parallel:false,focus:[0,1],mode:'grip-only'});
  assert.deepEqual(Reflect.ownKeys(grid),[]);
});

test('measuring a real first grip preserves state, income, and the built-in wound observer',async t=>{
  const cfg={seed:1321,habitat:'archipelago',scale:2,gpu:false,rules:158,controller:'adaptive'};
  const w=await createBasin(cfg),reference=await createBasin(cfg);
  t.after(()=>{w.dispose();reference.dispose()});
  while(!reference.clasps.length && reference.tick<600)reference.step();
  const {a,b}=reference.clasps[0];
  const ticks=reference.tick+12;
  const strikes=[],grid=w.state.spatialGrid,observe=grid.observePartnerWound;
  grid.observePartnerWound=(...args)=>{
    observe(...args);
    if(args[0].id===a && args[1].id===b || args[0].id===b && args[1].id===a)
      strikes.push([w.tick,...args.slice(4)]);
  };
  const {measure,results:[p]}=await gripTrial(w,{ticks,measure:ticks,focus:[a,b],parallel:false});
  assert.equal(measure.frames.length,ticks);
  assert.equal(measure.links[0].tick,reference.tick);
  assert.deepEqual(measure.strikes.map(x=>[x.tick,x.removed,x.credited,x.thorn]),strikes);
  const flows=measure.links.map(x=>x.row.a===a?x.row.flow:-x.row.flow);
  assert.equal(p.ab,flows.reduce((n,f)=>n+Math.max(0,f),0));
  assert.equal(p.ba,flows.reduce((n,f)=>n-Math.min(0,f),0));
  for(const {row,quoted} of measure.links){
    assert.ok(Number.isFinite(quoted));
    if(!row.scrubA && !row.scrubB)assert.equal(quoted,row.flow);
  }
  while(reference.tick<ticks)reference.step();
  assert.equal(await digest(w),await digest(reference));
});

test('previous co-parented survivors have their own follow-up and never count as new admissions',async()=>{
  const w=fixture();
  const old={id:9,parentBodyId:1,pollenParentId:0,creatureEnergy:7,observation:{tick:3,offspring:2}};
  w.living.set(9,old);
  const result=await gripTrial(w,{ticks:5,focus:[0,1],parallel:false,trackExistingChildren:true});
  assert.equal(result.existing.length,1);
  const [child]=result.existing;
  assert.equal(child.id,9);
  assert.equal(child.born,3);
  assert.equal(child.alive,1);
  assert.equal(child.kids,0);
  assert.equal(child.admitted,0);
  for(const p of [result.results[0].a,result.results[0].b]){
    assert.deepEqual(p.children.map(c=>c.id),[2,3]);
  }
});
