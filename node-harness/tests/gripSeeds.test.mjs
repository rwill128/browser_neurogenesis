import test from 'node:test';
import assert from 'node:assert/strict';
import { gripMeter } from '../../sim-server/public/observatory/claspFilm.mjs';
import { recordChild } from '../../sim-server/public/observatory/experience.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';

function fixture(){
  const motes=[], stats={pollinated:0};
  const living=new Map([0,1,2].map(id=>[id,{id,observation:{offspring:0}}]));
  const world={tick:100,rules:165,living,dispersal:{motes,stats},state:{nextSoftBodyId:3}};
  const meter=gripMeter(world,0,1);
  function frame(){
    const row=meter.observe();
    world.tick++;
    return row;
  }
  function seed(parent=1,donor=0,tick=world.tick){
    const m={kind:'seed',x:7,y:9,journey:[tick-3,3,4,tick,1,2,7,9],
      get embryo(){throw Error('Woke a dormant seed')}};
    dormantSeeds.set(m,{parentBodyId:parent,pollenParentId:donor});
    stats.pollinated++;
    motes.push(m);
    return m;
  }
  function remove(m){
    const i=motes.indexOf(m);
    assert.notEqual(i,-1);
    motes.splice(i,1);
  }
  function land(m){
    m.landed=true;
    m.journey.push(world.tick,m.x,m.y,0);
  }
  function admit(parent,donor,journey){
    const id=world.state.nextSoftBodyId++;
    living.set(id,{id,parentBodyId:parent,pollenParentId:donor,
      observation:{tick:world.tick,parent,donor:donor??null,journey,offspring:0,experience:{first:null}}});
    if(living.has(parent))recordChild(living.get(parent),id,journey?'seed':'direct');
    if(living.has(donor))recordChild(living.get(donor),id,'pollen');
    return id;
  }
  function sprout(m){
    const {parentBodyId,pollenParentId}=dormantSeeds.get(m);
    remove(m);
    m.journey[11]++;
    m.journey.push(world.tick,m.x,m.y);
    return admit(parentBodyId,pollenParentId,m.journey);
  }
  return {frame,seed,remove,land,admit,sprout,living};
}

test('only joint seeds seen forming join the brood, with newest live seed in shared',()=>{
  const {frame,seed,remove,land}=fixture();
  seed(0,1,99);
  seed(2,0);
  seed(1,2);
  assert.equal(frame().brood,undefined);
  const a=seed();
  const first=frame();
  const original={parent:1,donor:0,x:7,y:9,release:98,fertilized:101,landed:false};
  assert.deepEqual(first.shared,original);
  assert.deepEqual(first.brood,[{number:1,...original,status:'floating',seen:101,journey:[98,3,4,101,1,2,7,9]}]);
  a.x=22;
  land(a);
  const b=seed(0,1);
  const second=frame();
  const later={parent:0,donor:1,x:7,y:9,release:99,fertilized:102,landed:false};
  assert.deepEqual(second.shared,later);
  const landed={...original,x:22,landed:true};
  assert.deepEqual(second.brood,[
    {number:1,...landed,status:'landed',seen:102,journey:a.journey},{number:2,...later,status:'floating',seen:102,journey:b.journey}]);
  b.consumed=true;
  remove(b);
  const eaten=frame();
  assert.deepEqual(eaten.shared,landed);
  assert.deepEqual(eaten.brood.map(s=>s.status),['landed','eaten']);
  remove(a);
  const gone=frame();
  assert.equal(gone.shared,undefined);
  assert.deepEqual(gone.brood.map(s=>s.status),['missing','eaten']);
  assert.equal(second.brood[1].status,'floating');
  assert.deepEqual(first.brood,[{number:1,...original,status:'floating',seen:101,journey:[98,3,4,101,1,2,7,9]}]);
});

test('identical seed journeys sprouting in reverse order match by reference only',()=>{
  const {frame,seed,land,admit,sprout}=fixture();
  const a=seed(), b=seed();
  frame();
  land(a);
  land(b);
  frame();
  const childB=sprout(b);
  const childA=sprout(a);
  assert.deepEqual(a.journey,b.journey);
  admit(1,0,a.journey.slice());
  const result=frame();
  assert.equal(result.children,undefined);
  assert.equal(result.shared,undefined);
  assert.equal(result.brood[0].landed,true);
  assert.deepEqual(result.brood[1].journey,b.journey);
  assert.notEqual(result.brood[1].journey,b.journey);
  assert.deepEqual(result.brood.map(s=>[s.number,s.status,s.child,s.born]),
    [[1,'sprouted',childA,102],[2,'sprouted',childB,102]]);
});

test('a later seed and an earlier sprout keep independent histories through reproduction and death',()=>{
  const {frame,seed,land,admit,sprout,living}=fixture();
  const a=seed();
  frame();
  land(a);
  frame();
  const child=sprout(a), b=seed();
  const birth=frame();
  assert.equal(birth.shared.fertilized,102);
  assert.deepEqual(birth.brood.map(s=>s.status),['sprouted','floating']);
  land(b);
  admit(2);
  const grandchild=admit(child);
  const parent=frame();
  assert.equal(parent.children,undefined);
  assert.equal(parent.brood[0].firstChild,grandchild);
  assert.equal(parent.brood[1].firstChild,undefined);
  admit(child);
  const sibling=sprout(b);
  const both=frame();
  assert.deepEqual(both.brood.map(s=>s.child),[child,sibling]);
  living.delete(child);
  const final=frame();
  assert.deepEqual(final.brood.map(s=>[s.status,s.child,s.born,s.death,s.firstChild]),
    [['died',child,102,105,grandchild],['sprouted',sibling,104,undefined,undefined]]);
  assert.equal(birth.brood[0].firstChild,undefined);
  assert.equal(both.brood[0].status,'sprouted');
});

test('pollen from a sprout can produce its first child after it dies',()=>{
  const {frame,seed,land,sprout,living}=fixture();
  const a=seed();
  frame();
  land(a);
  frame();
  const donor=sprout(a);
  frame();
  const b=seed(2,donor);
  b.journey[0]=102;
  frame();
  living.delete(donor);
  land(b);
  const before=frame();
  const child=sprout(b);
  const after=frame();
  assert.equal(after.brood.length,1);
  const [r]=after.brood;
  assert.deepEqual([r.status,r.child,r.death,r.firstChild,r.reproduced],['died',donor,104,child,105]);
  assert.equal(before.brood[0].firstChild,undefined);
});

test('a rupture on the first landing retains location and depth even if the seed immediately disappears',()=>{
  const {frame,seed,land,remove}=fixture();
  const a=seed(),b=seed();
  const before=frame();
  a.x=23;a.y=4;
  for(const m of [a,b]){land(m);remove(m)}
  a.ruptureDepth=.95;a.exposure=580;
  const [failed,unknown]=frame().brood;
  assert.equal(failed.status,'ruptured');
  assert.equal(failed.ended,101);
  assert.equal(failed.depth,.95);
  assert.equal(failed.exposure,580);
  assert.equal(failed.landed,true);
  assert.deepEqual(failed.journey.slice(8),[101,23,4,0]);
  assert.deepEqual([failed.x,failed.y],[23,4]);
  assert.equal(unknown.status,'missing');
  assert.equal(before.brood[0].journey.length,8);
});
