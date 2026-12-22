import test from 'node:test';
import assert from 'node:assert/strict';
import { renewalCohort } from '../../scripts/renewalCohort.mjs';

function trial(seed=1,n=2){
  const runs={};
  for(const [mode,d] of [['ordinary',0],['pivot',.2],['other',-.2]]){
    const results=Array.from({length:n},(_,id)=>({
      id,born:1,generation:1,trait:.5,initialKids:0,energy:100,size:5,
      pivot:0,other:1,drop:[2,3],lifeLeft:6,contrast:1,amount:.2,
      points:[0,1].map(i=>({role:2,locus:'a'+i,life:56+i,age:50,prior:0,expressed:.5+(i?-d:d),gone:null})),
      limb:{start:100,end:200,cellTicks:200,pushTicks:80,waterImpulse:4,intake:3,
        cells:[3,4].map(cell=>({cell,type:2,origin:'o'+cell}))},
      livingTicks:100,dead:null,cellTicks:500,applied:100,shed:0,food:3,prey:0,light:20,
      renewalCost:11,lostEnergy:0,children:[],
    }));
    runs[mode]={mode,seed,from:100,to:200,rules:165,scale:12,results};
  }
  runs.ordinary.digest='a'.repeat(64);
  return runs;
}

function child(id,tick,offspring=[],parent=0,donor=null,fertilized=null,release=null){
  return {id,tick,parent,donor,fertilized,release,offspring,alive:true};
}

test('co-parent and grandchild IDs count once per world, never across worlds',()=>{
  const g=trial();
  const shared=child(10,110,[19],0,1,101,100);
  const preformed=child(11,112,[19],9,1,100,97);
  const fresh=child(12,113,[],0,7,104,101);
  g.ordinary.results[0].children=[shared,fresh,child(13,125)];
  g.ordinary.results[1].children=[preformed,{...shared}];
  const h=structuredClone(g);
  for(const w of Object.values(h))w.seed=2;
  const {arms}=renewalCohort([g,h],50);
  const {all,during,preformed:old,newPollen,oldPollen,direct,fresh:recent}=arms.ordinary.children;
  assert.deepEqual([all.admitted,all.reproduced,all.grandchildren],[8,4,2]);
  assert.deepEqual([all.primaryOnly,all.pollenOnly,all.both],[4,2,2]);
  assert.equal(old.admitted,2);
  assert.equal(during.admitted,6);
  assert.equal(during.reproduced,2);
  assert.equal(arms.ordinary.totals.withReproducingChild,4);
  assert.deepEqual([newPollen.admitted,oldPollen.admitted,direct.admitted,recent.admitted],[2,2,2,4]);
  assert.equal(arms.pivot.children.all.admitted,0);
});

test('fixed-age follow-up brackets undated grandchildren, even for a dead child',()=>{
  const g=trial();
  g.ordinary.results[0].children=[
    {...child(10,110,[11]),alive:false}, // ID 11 arrived by 120, at most 10 ticks later
    child(12,120,[13]),                   // ID 13 between ticks 120 and 160
    child(14,160,[17]),                   // ID 17 at or after 190
    child(15,180,[18]),                   // by the end, at age 20
    child(16,190,[19]),                   // too young even with a known success
  ];
  const a=renewalCohort([g],20).arms.ordinary.children.during;
  assert.deepEqual([a.reproduced,a.alive,a.eligible,a.byAgeMin,a.byAgeMax],[5,4,4,2,3]);
});

test('work on a loss tick counts independently from post-step attachment',()=>{
  const g=trial(1,1), r=g.pivot.results[0];
  r.limb.cells[0].lostAt=102;
  r.limb.cells[1].lostAt=107;
  r.limb.cellTicks=9;
  const a=renewalCohort([g],20).arms.pivot.totals;
  assert.deepEqual([a.limbTicks,a.limbIntact,a.limbAny],[9,1,6]);
});

test('pair by ID, weight world means equally and separate comparison cells on the limb',()=>{
  const g=trial(), h=trial(2,1);
  g.pivot.results[0].limb.waterImpulse+=4;
  g.pivot.results.reverse();
  for(const w of Object.values(h)){
    w.results[0].other=2;
    w.results[0].points[1].locus='o3';
  }
  h.pivot.results[0].limb.waterImpulse-=1;
  const r=renewalCohort([h,g],20);
  assert.equal(r.otherOnLimb,1);
  assert.deepEqual(r.paired.pivotVsOrdinary.waterImpulse,
    {delta:3,up:1,down:1,tied:1,meanPerWorld:.5,worldsUp:1,worldsDown:1,worldsTied:0});
  assert.equal(r.outside.pivotVsOrdinary.waterImpulse.meanPerWorld,2);
  assert.equal(r.worlds[1].outside,null);
});

test('reject mixed cohorts, malformed histories and repeated worlds',()=>{
  const g=trial();
  assert.throws(()=>renewalCohort([g,g],20),/Repeated/);
  assert.throws(()=>renewalCohort([g],101),/age/);
  for(const change of [
    w=>w.clip={},
    w=>w.from++,
    w=>w.results[1].points[0].expressed=.5,
    w=>w.results[1].points[0].locus='wrong',
    w=>w.results[1].energy++,
    w=>w.results[1].id=0,
    w=>w.results[1].children=[child(12,113,[],0,1,104,101)],
    w=>w.results[1].children=[child(12,113,[],1,3)],
    w=>w.results[1].children=[child(12,113,[],1),child(14,111,[],1)],
    w=>w.results[1].children=[child(12,113,[],1),child(12,113,[],1)],
  ]){
    const copy=structuredClone(g);
    change(copy.other);
    assert.throws(()=>renewalCohort([copy],20));
  }
});
