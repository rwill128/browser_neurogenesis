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
    const w=fixture();
    const {results:[p]}=await gripTrial(w,{ticks:1,parallel:false,...opts});
    assert.equal(p.ab+p.ba,0);assert.equal(p.attached,1);
    assert.equal(w.state.spatialGrid.omitExchange({id:1},{id:2}),false);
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
