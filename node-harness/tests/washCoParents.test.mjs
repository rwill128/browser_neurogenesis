import assert from 'node:assert/strict';
import test from 'node:test';
import {washExposure} from '../washExposure.mjs';
import {washCoParents} from '../washCoParents.mjs';

function history() {
  // #0 first paid #1 at 100. #1 first paid #0 at 200, on a separate grip.
  const births=[
    [0],[0],[0],
    [90,0,1,50,60],[200,1,0,146,170],[205,0,1,150,180],[210,0,1,159,200],
    [215,1,0,199,201],[220,0,1,200,201],[260,0,1,201,202],
    [275,1,0,201,203],[320,0,1,207,211],[385,0,2,207,211],[401,0],
    [600,0,1,213,215],[605,0,1,213,215],[610,1,0,213,215],
    [3260,9],[3276,10],[3290,2,11,2800,3000],[3300,15],
  ].map(([born,parent,donor,release,fertilized],id)=>({id,born,parent,donor,release,fertilized}));
  const blocks=Array.from({length:6},(_,i)=>{
    const tick=(i+1)*600, n=births.filter(x=>x.born<=tick).length;
    return {seed:1,scale:12,rules:166,mode:'normal',tick,n,deaths:0,births:n-3,
      roster:births.filter(x=>x.born<=tick && (!i||x.born>tick-600)),
      pairs:[],washes:[],events:{siteTicks:0,cleanTicks:0}};
  });
  blocks[0].pairs=[1,2].map(b=>({a:0,b,first:100,last:200,ticks:2,contacts:2,eligible:2,clean:.1}));
  blocks[0].washes=[[0,1,100],[1,0,200],[0,2,100]].map(([payer,target,t])=>({
    payer,target,first:t,last:t,ticks:1,payments:1,cost:.1}));
  blocks[0].events={siteTicks:4,cleanTicks:3};
  return washExposure(blocks);
}

test('both directions have paid, including earlier children, ties and a delayed seed',()=>{
  const h=history(), copy=structuredClone(h);
  const r=washCoParents(h);
  assert.deepEqual(h,copy);
  assert.equal(r.twoWayPairs,1);
  assert.equal(r.all.pairs,1);
  assert.equal(r.all.children,12);
  assert.equal(r.bornAfter.children,10);
  assert.equal(r.fertilizedAfter.children,8);
  assert.equal(r.releasedAfter.children,6);
  assert.deepEqual(r.children.map(c=>c.id),[3,4,5,6,7,8,9,11,15,10,14,16]);
  assert.ok(r.children.every(c=>c.pair==='0/1' && c.firstTwoWay===200));
  const c=id=>r.children.find(x=>x.id===id);
  assert.equal(c(4).admission,'sameTick');
  assert.equal(c(5).fertilization,'before');
  assert.equal(c(5).admission,'after');
  assert.equal(c(6).fertilization,'sameTick');
  assert.equal(c(7).fertilization,'after');
  assert.equal(c(7).pollen,'before');
  assert.equal(c(7).donor,0);
  assert.equal(c(8).pollen,'sameTick');
});

test('first admitted grandchild includes direct births and pollen, with strict follow-up denominators',()=>{
  const r=washCoParents(history());
  const c=id=>r.children.find(x=>x.id===id);
  assert.deepEqual(c(9).firstGrandchild,{id:17,born:3260,parents:[9]});
  assert.equal(c(9).within,true); // exactly 3,000 after birth
  assert.equal(c(10).firstGrandchild.born,3276);
  assert.equal(c(10).within,false); // 3,001
  assert.deepEqual(c(11).firstGrandchild.parents,[2,11]);
  assert.equal(c(11).within,true);
  assert.equal(c(14).complete,true);
  assert.equal(c(14).within,false);
  assert.equal(c(15).complete,false);
  assert.equal(c(15).within,true); // known early success, incomplete window
  assert.equal(c(16).within,null);
  assert.deepEqual(r.releasedAfter,{pairs:1,children:6,reproduced:4,complete:4,
    succeeded:2,earlySuccess:1,unresolved:1});
});

test('one-way contacts alone, including a known shared child, do not qualify',()=>{
  const h=history();
  const r=washCoParents({...h,pairs:h.pairs.filter(p=>p.directions===1)});
  assert.equal(r.twoWayPairs,0);
  assert.deepEqual(r.children,[]);
  assert.equal(r.all.pairs,0);
  assert.equal(r.all.children,0);
});
