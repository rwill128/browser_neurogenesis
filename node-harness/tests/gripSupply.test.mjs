import assert from 'node:assert/strict';
import test from 'node:test';
import { census, inspectSupply } from '../../scripts/grip-supply.mjs';

function fixture() {
  // Zero is both a real organism and a pollen donor. Its first child and a
  // former supplier died before the census. A prior conception sprouts later.
  const roster=Array.from({length:4},(_,id)=>({id,born:0,parent:null,donor:null,generation:0,anatomy:5}));
  roster.push({id:4,born:501,parent:1,donor:0,release:80,fertilized:190,generation:1,anatomy:4},
    {id:5,born:600,parent:0,donor:null,release:null,fertilized:null,generation:1,anatomy:4});
  const sample={seed:1329,scale:24,rules:168,tick:600,births:2,deaths:2};
  const here={...sample,n:4,roster,
    pairs:[{a:0,b:1,ticks:2,first:599,last:600,ab:2,ba:3},
      {a:0,b:2,ticks:2,first:599,last:600,ab:0,ba:4},
      {a:0,b:3,ticks:1,first:200,last:200,ab:0,ba:5}],
    washes:[{payer:0,target:1,cost:.1},{payer:2,target:0,cost:.2}],
    live:[{a:1,b:0,flow:.25},{a:1,b:0,flow:-.75},{a:0,b:2,flow:0}]};
  const later={seed:sample.seed,scale:sample.scale,rules:sample.rules,tick:1200,n:3,births:7,deaths:8,
    pairs:[{a:0,b:2,ticks:1,first:601,last:601,ab:1,ba:5}],washes:[],live:[],
    roster:[{id:6,born:610,parent:1,donor:0,release:430,fertilized:500},
      {id:7,born:920,parent:0,donor:null,release:null,fertilized:null},
      {id:8,born:930,parent:5,donor:null,release:null,fertilized:null},
      {id:9,born:950,parent:6,donor:null,release:null,fertilized:null},
      {id:10,born:970,parent:1,donor:2,release:800,fertilized:850}]};
  sample.bodies=[[0,12,2,3,.1,2],[1,2,3,2,0,1],[2,0,4,2,.2,0],[5,0,0,0,0,0]]
    .map(([id,received,sent,ticks,cost,offspring])=>{
      const b=roster[id];
      const row={...b,gen:b.generation,sites:[],ages:[],
        view:{age:600-b.born,n:3,frameSize:b.anatomy,offspring,region:2}};
      inspectSupply({creatureEnergy:15,currentMaxEnergy:100,
        energyGainedFromEating:3,energyGainedFromPhotosynthesis:4,energyGainedFromPredation:1,
        observation:{seedIntake:3,path:{energy:[100,0,0,0,0,0,0,0,0,0]},
          gripHistory:ticks?{received,sent,ticks,cost,meetings:4}:undefined}},row);
      return row;
    });
  const end=structuredClone(sample);
  end.tick=later.tick;end.births=later.births;end.deaths=later.deaths;
  end.bodies.shift(); // Two peers and one earlier child remain.
  for(const b of end.bodies)b.view.age+=600;
  Object.assign(end.bodies[0].view,{offspring:3});
  Object.assign(end.bodies[1].view,{offspring:1,gripped:3,incoming:1,outgoing:9});
  Object.assign(end.bodies[2].view,{offspring:1});
  return {sample,here,later,end};
}

test('count gross eating once, subtract exports to everyone, include birth reserve separately',()=>{
  const {sample,here}=fixture();
  const r=census(sample,[here]);
  assert.deepEqual(r.all,{living:4,gripped:3,received:2,netImporters:1,larger:1,parents:2});
  assert.equal(r.under600.living,1);
  assert.equal(r.atLeast600.living,3);
  const [c]=r.cases;
  assert.deepEqual([c.gathered,c.net,c.opening,c.netShare],[8,10,100,10/118]);
  assert.equal(r.selected.largerWithOpening,0);
  assert.equal(c.gripped,3); // Five pair ticks overlap on three actual ticks.
  assert.equal(c.peers.living,2);
  assert.equal(c.peers.parents,1);
  assert(!('later' in c));
});

test('opposing live flows, currently idle and no longer attached are distinct',()=>{
  const {sample,here}=fixture();
  const r=census(sample,[here]);
  const {partners,donors}=r.cases[0].before;
  assert.deepEqual(donors,{sending:[1],attachedIdle:[2],previous:[3]});
  const p=partners.find(x=>x.id===1);
  assert.deepEqual([p.inNow,p.outNow,p.net,p.washPaid],[.25,.75,1,.1]);
  assert.equal(partners.find(x=>x.id===2).partnerPaid,.2);
  assert.equal(r.selected.washedNetSupplier,1);
});

test('use either parent, dead offspring, and record prior conception in later admissions',()=>{
  const {sample,here,later,end}=fixture();
  const {before,later:follow}=census(sample,[here,later],end).cases[0];
  assert.deepEqual(before.children.map(c=>[c.id,c.role]),[[4,'donor'],[5,'parent']]);
  assert.deepEqual(follow.children.map(c=>[c.id,c.fertilized]),[[6,500],[7,null]]);
  assert.deepEqual(follow.partners.map(p=>[p.id,p.net]),[[2,4]]);
});

test('require birth evidence and reconcile lifetime totals even on nonselected bodies',()=>{
  assert.throws(()=>inspectSupply({observation:{gripHistory:{received:1,sent:0}},
    energyGainedFromEating:0,energyGainedFromPredation:0,energyGainedFromPhotosynthesis:0},
    {view:{}}),/Missing birth reserve/);
  for(const k of ['incoming','outgoing','age','offspring','paid','gripped']){
    const {sample,here}=fixture();
    sample.bodies[1].view[k]++;
    assert.throws(()=>census(sample,[here]),/Lifetime|Admission/,k);
  }
});

test('fix peer exposure before follow-up, count shared offspring once, distinguish admission from conception',()=>{
  const {sample,here,later,end}=fixture();
  const r=census(sample,[here,later],end);
  assert.equal(r.cases[0].alive,false);
  assert.deepEqual(r.selected.follow,{n:1,alive:0,laterParents:1,firstTimeParents:0,
    earlier:{n:2,alive:1,reproducedLater:1},later:{n:2,alive:0,reproducedLater:1},conceivedLater:1});
  const {before,later:follow,peers}=r.cases[0];
  assert.deepEqual(before.children.map(k=>k.firstAdmissionInWindow),[null,930]);
  assert.deepEqual(follow.children.map(k=>k.firstAdmissionInWindow),[950,null]);
  assert.equal(peers.follow.n,2);
  assert.equal(peers.follow.alive,2);
  assert.equal(peers.follow.laterParents,2);
  assert.equal(peers.follow.firstTimeParents,1);
  assert.equal(peers.follow.later.n,2);
  assert.equal(peers.follow.later.reproducedLater,1);
  assert.deepEqual(peers.grippedFollow,peers.follow);
  assert.equal(peers.receivedFollow.n,1);
  assert.equal(peers.receivedFollow.firstTimeParents,0);
});

test('require a real endpoint, matching both roster and energy before reporting survival',()=>{
  const {sample,here,later,end}=fixture();
  assert.throws(()=>census(sample,[here,later]),/Missing endpoint/);
  end.bodies[1].view.incoming=0;
  assert.throws(()=>census(sample,[here,later],end),/Lifetime #2/);
  end.bodies[1].id=1;
  assert.throws(()=>census(sample,[here,later],end),/Admission #1/);
});

test('reserve, prior parenthood, exposure and region refer only to the selection tick',()=>{
  const {sample,here,later,end}=fixture();
  const result=()=>census(sample,[here,later],end).cases[0];
  assert.equal(result().similar.n,1);
  assert.equal(result().sameRegion.alive,1);
  assert.equal(result().atEnd,undefined);
  Object.assign(end.bodies[0].view,{reserve:100,region:4});
  assert.equal(result().sameRegion.n,1);
  const v=sample.bodies[1].view;
  v.region=4;
  assert.equal(result().similar.laterParents,1);
  assert.equal(result().sameRegion.n,0);
  v.reserve=27;
  assert.equal(result().similar.n,0);
  v.capacity=200;
  assert.equal(result().similar.n,1);
});
