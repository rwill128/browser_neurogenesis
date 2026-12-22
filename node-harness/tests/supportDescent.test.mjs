import test from 'node:test';
import assert from 'node:assert/strict';
import {supportDescent} from '../../scripts/support-descent.mjs';

function history(){
  const records=[],tips=[];
  function body(parent,born,reach=8,donor=null,release=null,conceived=born){
    records.push({id:records.length,parent,born,donor,release,conceived,sites:[['a',reach]]});
  }
  function tip(id,tick,nearest=6,build=true){
    const use={cellTicks:1,prey:0,intake:0};
    tips.push({id,tick,nearest,site:'a',reach:records[id].sites[0][1],
      ...(build && {built:{length:7,held:1,washed:1,sent:0,received:0,use}})});
  }
  body(null,0);body(null,0);
  // Earlier pollen and late germination cannot confer later credit.
  body(0,9,8,1,1,3);
  body(0,10,8,1,6,8);
  body(0,11,7,1,8,9);
  body(3,13);
  body(3,15);
  // Parent 0 is the donor only, before it developed.
  body(1,18,9,0,2,17);
  tip(0,3);tip(0,5);
  tip(2,11);
  tip(3,12);
  tip(4,14);
  tip(5,16);
  tip(6,17,null,false);
  return {seed:1349,rules:161,records,tips,completed:tips.length,built:6,living:8,deaths:0};
}

test('distinguish site recurrence, mutated reach, proximity, purchase and conception before settlement',()=>{
  const r=supportDescent(history());
  assert.deepEqual([r.completed,r.near,r.within,r.purchases,r.builders],[7,6,6,6,5]);
  assert.deepEqual([r.admissionsAfterPurchase,r.withChildren],[4,1]);
  const s=r.sites;
  assert.deepEqual([s.sameSite,s.unchanged,s.different,s.completed,s.reachable,s.again,s.parents],[4,3,1,3,2,2,2]);
  assert.deepEqual(s.longest.map(b=>b.id),[0,3,5]);
});

test('exclude conception on construction tick and count a joint child only once across qualifying parents',()=>{
  const h=history();
  h.tips[1].id=1;
  const r=supportDescent(h);
  assert.equal(r.admissionsAfterPurchase,5);
  assert.equal(r.builders,6);
  assert.equal(r.sites.longest.length,3);
  assert.equal(r.sites.different,2);
});

test('a mislabeled, ambiguous or out-of-reach purchase invalidates the report',()=>{
  const h=history();
  h.tips[0].nearest=8.01;
  assert.throws(()=>supportDescent(h));
  h.tips[0].nearest=6;
  h.records[0].sites.push(['a',8]);
  assert.throws(()=>supportDescent(h));
});

test('a pollen program follows the donor and requires a purchase before release',()=>{
  const h=history();
  h.seed=1338;
  h.tips[1].id=1;
  const r=supportDescent(h);
  assert.deepEqual(r.sites.longest.map(b=>b.id),[1,3,5]);
  assert.equal(r.sites.pollenAgain,1); // #2 used pollen from tick 1
  assert.equal(r.sites.longest[1].pollen,true);
  h.records[3].frame=0;
  assert.deepEqual(supportDescent(h),r);
  h.records[3].frame=1;
  assert.throws(()=>supportDescent(h),/inherited frame/);
});

test('a lost site still counts among the possible transmissions',()=>{
  const h=history();
  h.records[6].sites=[];
  h.tips.pop();
  h.completed--;
  const {possible,sameSite}=supportDescent(h).sites;
  assert.deepEqual([possible,sameSite],[4,3]);
});
