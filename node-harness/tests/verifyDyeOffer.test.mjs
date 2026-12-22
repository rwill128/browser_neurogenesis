import assert from 'node:assert/strict';
import test from 'node:test';
import {checkOffers,energies,familyReport} from '../../scripts/verify-dye-offer.mjs';

const offer=(tick,dry)=>({tick,dry,
  a:{wet:.6,dry:.3,wetScore:.18,dryScore:.09},
  b:{wet:.2,dry:.25,wetScore:.04,dryScore:.05}});

test('an exact 0.09 score fails, and first-offer blanking allows a later retry',()=>{
  assert.deepEqual(checkOffers('natural',[offer(17369,0)]),[17369]);
  assert.deepEqual(checkOffers('both',[offer(17369,3),offer(17370,0)]),[17370]);
  assert.deepEqual(checkOffers('clearEye',[offer(17369,1),offer(17370,1)]),[]);
  assert.throws(()=>checkOffers('eye',[offer(17369,1),offer(17370,1)]),/recognition mask/);
  assert.throws(()=>checkOffers('leaf',[offer(17369,1)]),/recognition mask/);
  assert.throws(()=>checkOffers('eye',[offer(17369,1),offer(17369,1)]),/Repeated offer/);
});

test('energy contrasts use the requested tick and preserve death as missing',()=>{
  const arm=(a,b)=>({from:20,a:{},b:{},samples:[{a:{energy:100},b:{energy:91}},{a:{energy:a},b:b&&{energy:b}}]});
  const ref=arm(98,95);
  assert.deepEqual(energies(arm(99,93),ref,21),{values:[99,93],delta:[1,-2]});
  assert.deepEqual(energies(arm(99,null),ref,21),{values:[99,null],delta:[1,null]});
});

test('an admission can be both direct and a grandchild, with reproduction outside the fixed window',()=>{
  const d={from:0,to:3200,a:{id:1},b:{id:2},
    family:[
      {id:3,parent:1,donor:null,tick:100,present:true,offspring:1},
      {id:4,parent:1,donor:3,tick:3150,journey:[2300,4,7,2400],present:false},
    ],
    samples:[{tick:0,a:{offspring:2},b:{offspring:0}},{tick:3200,a:{offspring:4},b:{offspring:0}}],
    attempts:[{id:1,tick:100,kids:1,empty:0,fertility:0,placementDelay:0}]};
  const r=familyReport(d),p=r.perParent[0];
  assert.deepEqual([r.admitted,r.direct,r.grandchildren,r.alsoDirect],[2,2,1,[4]]);
  assert.deepEqual([p.admissions,p.present,p.reproduced,p.full3000,p.reproducedWithin3000],[2,1,1,1,0]);
  d.family[1].journey[3]=3151;
  assert.throws(()=>familyReport(d));
  d.family[1].journey[3]=2400;
  d.attempts[0].kids=0;
  assert.throws(()=>familyReport(d));
});
