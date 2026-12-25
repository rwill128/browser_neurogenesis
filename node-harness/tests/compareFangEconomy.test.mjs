import assert from 'node:assert/strict';
import test from 'node:test';
import { compareEconomies, fangEconomy } from '../../scripts/compare-fang-economy.mjs';

function world(seed=17) {
  const owner=(id,fields)=>({id,born:0,last:8,parentBodyId:null,pollenParentId:null,children:0,
    intakeLight:0,intakeOther:0,intakePrey:0,firstOutsideMeal:null,...fields});
  const owners=[
    owner(0,{children:1,firstOutsideMeal:3,intakePrey:13,intakeLight:10,intakeOther:2}),
    owner(1,{children:1,firstOutsideMeal:4,intakePrey:5,intakeLight:4,intakeOther:1}),
    owner(2,{born:4,last:10,parentBodyId:1,pollenParentId:0,intakePrey:9,firstOutsideMeal:9}),
    owner(3,{intakePrey:5}),
    owner(4),
  ];
  const rows=[];
  function fang(id,values){
    rows.push({key:rows.length,id,start:owners[id].born,thorn:false,surface:false,ticks:2,
      base:2,protection:0,point:0,motor:0,drive:0,resistance:0,venom:0,clean:0,repair:0,
      prey:0,preyKin:0,seed:0,self:0,returned:0,loss:0,hits:0,encounters:0,
      stopped:0,paidFull:0,empty:0,poses:2,near:1,poweredNear:1,supportNear:1,aimed:1,projected:1,armed:2,...values});
  }
  fang(0,{prey:13,preyKin:3,motor:1,drive:1,resistance:1,clean:1,repair:1});
  fang(0,{self:1}); // Lifetime income outside kin exactly meets the combined bill of 10.
  fang(1,{prey:5});
  fang(2,{prey:9});
  fang(3,{prey:5,preyKin:4,seed:90}); // Only one unit of live prey outside immediate kin.
  fang(4,{thorn:true,surface:true});
  return {seed,rules:203,tick:10,history:[{pop:4}],births:1,scale:4,owners,rows,episodes:[]};
}

test('pool all feeding fangs per owner and separate outside prey from family meals and seeds',()=>{
  const {worldPreyShare,completed:c,includingSurvivors:s}=fangEconomy([world()]);
  assert.equal(worldPreyShare,32/49);
  assert.deepEqual([c.multipleFangs,c.coveredWithMultipleFangs],[1,1]);
  assert.deepEqual([c.owners,c.parents,c.fangs,c.fangTicks],[3,2,4,8]);
  assert.deepEqual([c.coveredPrey,c.coveredOutside,c.coveredOutsideParents],[3,2,2]);
  assert.equal(c.fangEnergy.outside,16);
  assert.equal(c.fangEnergy.netOutside,2);
  assert.deepEqual(c.outsideLeaders,{seed:17,id:0,share:10/16,ownersForHalf:1});
  assert.deepEqual([c.majorityPrey,c.majorityPreyParents],[2,1]);
  assert.deepEqual([c.majorityOutside,c.majorityOutsideParents],[0,0]);
  assert.deepEqual([s.majorityOutside,s.majorityOutsideParents],[1,0]);
  assert.deepEqual([s.owners,s.coveredOutside,s.majorityPrey,s.outsideLeaders.ownersForHalf],[4,3,3,2]);
});

test('pollen parent zero counts, same-tick offspring do not follow a meal, and the child needs its own fang',()=>{
  const w=world();
  const measure=()=>{
    const c=fangEconomy([w]).completed;
    return [c.coveredParentsWithChildAfterMeal,c.coveredParentsWithFangChildAfterMeal];
  };
  assert.deepEqual(measure(),[1,1]);
  const {completed,includingSurvivors}=fangEconomy([w]);
  assert.equal(completed.coveredParentsWithCoveredChildAfterMeal,0);
  assert.equal(includingSurvivors.coveredParentsWithCoveredChildAfterMeal,1);
  w.owners[2].last=9;
  assert.equal(fangEconomy([w]).completed.coveredParentsWithCoveredChildAfterMeal,1);
  w.owners[2].last=10;
  w.owners[1].firstOutsideMeal=2;
  assert.deepEqual(measure(),[2,2]);
  w.rows.find(r=>r.id===2).thorn=true;
  assert.deepEqual(measure(),[2,0]);
});

test('match by world seed, never pool identical owner IDs across seeds or impute legacy observations',()=>{
  const old=[world(2),world(1)];
  for(const w of old)for(const o of w.owners){
    delete o.firstOutsideMeal; delete o.intakeLight;
  }
  const data=compareEconomies(old,[world(1),world(2)]);
  assert.deepEqual(data.map(r=>r.seed),[1,2,'all']);
  const {before,after}=data.at(-1);
  assert.equal(before.completed.coveredParentsWithFangChildAfterMeal,null);
  assert.equal(before.completed.majorityPrey,null);
  assert.equal(before.completed.majorityOutsideParents,null);
  assert.equal(after.completed.coveredParentsWithFangChildAfterMeal,2);
  assert.equal(after.completed.coveredOutside,4);
  assert.equal(after.completed.outsideLeaders.ownersForHalf,2);
  assert.throws(()=>compareEconomies(old,[world(2),world(2)]),/Duplicate/);
  assert.throws(()=>compareEconomies(old,[world(2),world(3)]),/Unmatched/);
  assert.throws(()=>compareEconomies(old,[world(2),{...world(1),tick:5}]),/duration/);
});

test('absence of feeding fangs has no leading owner and no fabricated prey share',()=>{
  const w=world();
  w.rows=[];
  const c=fangEconomy([w]).completed;
  assert.equal(c.owners,0);
  assert.equal(c.outsideLeaders,null);
  assert.equal(c.fangEnergy.netOutside,0);
});

test('a chain requires an outside meal before each birth and an independent surplus in every generation',()=>{
  const w=world();
  w.owners[2].last=9;
  w.owners[2].firstOutsideMeal=6;
  Object.assign(w.owners[3],{born:7,parentBodyId:2,last:9});
  const fang=w.rows.find(r=>r.id===3);
  fang.start=7;
  const chain=()=>fangEconomy([w]).completed.longestCoveredChain.map(o=>o.id);
  assert.deepEqual(chain(),[0,2]);
  fang.preyKin=0;
  assert.deepEqual(chain(),[0,2,3]);
  w.owners[2].firstOutsideMeal=7;
  assert.deepEqual(chain(),[0,2]);
});
