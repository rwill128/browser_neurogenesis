import test from 'node:test';
import assert from 'node:assert/strict';
import {compareSupport} from '../../scripts/support-outcomes.mjs';

function runs(){
  const ready={tick:12,price:3,origin:'eye',role:6,root:'center',target:'side',
    rootGone:14,tipGone:null,washed:0,washedBy:0,held:1,sent:0,received:1,
    activity:{cellTicks:8,remaining:1,waterImpulse:0,pushTicks:0,sawTicks:2,intake:0}};
  const child=(id,release,fertilized,offspring=[])=>({id,release,fertilized,born:17,offspring});
  return ['original','cost','support'].map(mode=>{
    const parent=(id)=>({id,energy:200,age:5,size:3,death:null,final:{size:2},children:[],losses:[]});
    const a=parent(0),b=parent(1),c=parent(2);
    a.ready=structuredClone(ready);
    b.ready={...structuredClone(ready),target:mode==='cost'?'other':'side'};
    c.final=null;c.death=12;
    a.children=[child(5,5,7,[9]),child(6,8,13,[10]),child(7,14,15),child(8,null,null,[11])];
    b.children=[a.children[2]];
    c.losses=[{tick:11,shed:1,energy:20}];
    a.losses=[{tick:14,shed:2,energy:7}];
    return {seed:1,from:10,end:12,to:20,mode,opening:[a,b,c],finals:{ready:2},
      pending:[{a:0,b:1,fertilized:15},{a:0,b:2,fertilized:8}]};
  });
}
test('every opening animal contributes to survival including deaths during offers',()=>{
  const r=compareSupport(runs());
  assert.deepEqual(r.matched,[0]);
  const {all,available,matched}=r.arms.cost;
  assert.equal(all.n,3);
  assert.deepEqual([all.alive,all.survivorTicks,all.shed,all.lostReserve],[2,16,2,7]);
  assert.equal(available.paid,6);
  assert.equal(r.arms.original.available.paid,0);
  assert.equal(matched.paid,3);
  assert.equal(matched.tipOutlastedRoot,1);
});
test('count a shared child once and separate earlier fertilization from earlier pollen',()=>{
  const {all}=compareSupport(runs()).arms.support;
  assert.equal(all.admissions,4);
  assert.equal(all.fromEarlierSeeds,1);
  assert.equal(all.conceived,3);
  assert.equal(all.reproduced,2);
  assert.equal(all.afterOffer,2);
  assert.equal(all.afterOfferReproduced,1);
  assert.equal(all.pendingNewSeeds,1);
});
test('reject mismatched opening bodies, missing results and unequal shared-child outcomes',()=>{
  let r=runs();
  r[1].opening[0].energy++;
  assert.throws(()=>compareSupport(r));
  r=runs();
  r[2].opening[1].children[0]={...r[2].opening[1].children[0],offspring:[12]};
  assert.throws(()=>compareSupport(r));
  assert.throws(()=>compareSupport(runs().slice(0,2)));
});
