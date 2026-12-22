import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextDirection,overlap,summarize,reversals} from '../gripOverlap.mjs';

const flow=(t,a,b,f=1,i=0,j=0)=>[t,a,i,b,j,f];
const wash=(t,a,b,i=0,j=0)=>[t,a,i,b,j,1,0.5,.7,.8];

test('seed cost follows the bearer at fertilization, separate from donor, release and sprouting',()=>{
  const watch=nextDirection([{parent:0,donor:2,release:2,fertilized:3,born:5},
    {parent:4,donor:0,release:2,fertilized:3,born:5}]);
  const m=overlap(0,watch);
  const chain=t=>[flow(t,0,1,t===3?-1:1),flow(t,1,2),flow(t,3,4),flow(t,4,5)];
  m.observe({from:0,to:5,flows:[1,2,3,4,5].flatMap(chain),payments:[]});
  assert.equal(watch.totals.sourceFertilized.reversed,1);
  assert.equal(watch.totals.middleFertilized.same,1);
  assert.equal(watch.totals.sourceSeed.same,1);
  assert.equal(watch.totals.other.same,4);
});

test('sign and additional sites, reverse legs and same-tick payment multiplicity',()=>{
  const m=overlap(9);
  m.observe({from:9,to:10,flows:[
    flow(10,5,1,-3),flow(10,1,5,2,1,1),flow(10,5,1,4,2,2),flow(10,4,1,-7,0,3)],
    payments:[wash(10,5,1),wash(10,5,1,1,1),wash(10,4,1,0,3)]});
  const r=summarize(m);
  assert.equal(m.episodes.length,2);
  assert.equal(r.chain.actors,1);
  assert.equal(r.fork.actors,1);
  assert.equal(r.stats.both,1);
  assert.equal(r.fork.repeatedWash,0);
  assert.equal(r.fork.sameTickBothWash,1);
  const fork=r.fork.examples[0],chain=r.chain.examples[0];
  assert.deepEqual([fork.x,fork.id,fork.y],[4,1,5]);
  assert.deepEqual([chain.x,chain.id,chain.y],[5,1,4]);
  assert.equal(fork.left.gross,7);assert.equal(fork.right.gross,5);
  assert.equal(fork.right.reverse,4);
  assert.equal(fork.right.multiple,1);
  assert.equal(fork.right.back.ticks,1);assert.equal(fork.right.back.cost,2);
  assert.equal(chain.left.gross,4);assert.equal(chain.left.reverse,5);
  assert.equal(chain.right.gross,7);
});

test('one pair with both flow directions is neither fork nor chain',()=>{
  const m=overlap(0);
  m.observe({from:0,to:1,flows:[flow(1,4,7),flow(1,4,7,-2,1,1)],payments:[]});
  assert.deepEqual(m.episodes,[]);
});

test('carry over block, stop at an empty tick and end at reverse direction',()=>{
  const m=overlap(2998);
  const row=t=>[flow(t,0,1),flow(t,1,2,5,1,0)];
  m.observe({from:2998,to:3000,flows:[...row(2999),...row(3000)],payments:[wash(2999,1,0)]});
  m.observe({from:3000,to:3004,flows:[...row(3001),...row(3003),flow(3004,1,0),flow(3004,1,2,5,1,0)],
    payments:[wash(3001,1,0),wash(3003,0,1)]});
  assert.deepEqual(m.episodes.map(e=>[e.kind,e.first,e.last]),[
    ['chain',2999,3001],['chain',3003,3003],['fork',3004,3004]]);
  const r=summarize(m,[[{payer:1,target:0,grip:2999}]]);
  assert.equal(r.chain.repeatedWash,1);
  assert.equal(r.chain.leftEdge,1);assert.equal(r.fork.rightEdge,1);
  assert.deepEqual(m.episodes[0].cuts,[[3000,[0,0,1],[1,0,1]]]);
  assert.deepEqual(r.generational[0].matches,[['chain',1,0,2,2999,3001,2999,3001,2]]);
  assert.throws(()=>m.observe({from:3005,to:3006,flows:[],payments:[]}),/Missing interval/);
});

test('third recipient expands triples without splitting uninterrupted pair runs',()=>{
  const m=overlap(0);
  const two=t=>[flow(t,4,1),flow(t,4,2,1,1)];
  m.observe({from:0,to:3,flows:[...two(1),...two(2),flow(2,4,3,1,2),...two(3)],payments:[]});
  const r=summarize(m);
  assert.equal(r.fork.actors,3);assert.equal(r.fork.world,3);
  assert.equal(r.fork.episodes,3);assert.equal(r.fork.tripleTicks,5);
  assert.equal(r.fork.max,3);
});

test('same pair paying in opposite directions on two ticks counts as any, not repeated',()=>{
  const m=overlap(2);
  m.observe({from:2,to:4,flows:[flow(3,7,1),flow(3,1,3,1,1),flow(4,7,1),flow(4,1,3,1,1)],
    payments:[wash(3,7,1),wash(4,1,7)]});
  const r=summarize(m);
  assert.equal(r.chain.anyWash,1);assert.equal(r.chain.repeatedWash,0);
});

test('a new fork at the chain exit tick is one reversal for several ongoing recipients',()=>{
  const a=[
    {kind:'chain',x:6,id:2,y:3,last:9,ticks:100},
    {kind:'chain',x:6,id:2,y:5,last:9,ticks:99},
    {kind:'fork',x:3,id:2,y:6,first:10,ticks:34},
    {kind:'fork',x:5,id:2,y:6,first:10,ticks:66}
  ];
  const r=reversals(a,[{id:10,parent:6,donor:null,born:10},{id:11,parent:2,donor:6,born:10}]);
  assert.deepEqual(r.all,{pairs:1,aBorn:1,bBorn:0});
  assert.equal(r.atLeast60BothSides.pairs,1);
  assert.equal(r.longest[0].continuous.length,2);
});

test('next tick includes lost routes and deduplicates siblings, contacts and continuing recipients across blocks',()=>{
  const watch=nextDirection([{parent:0,donor:null,born:2},{parent:0,donor:null,born:2},
    {parent:9,donor:0,born:2},{parent:11,donor:null,born:2}]);
  const m=overlap(0,watch);
  m.observe({from:0,to:1,flows:[
    flow(1,0,2),flow(1,2,0,-1),flow(1,2,3),flow(1,2,4),
    flow(1,9,7),flow(1,7,6),flow(1,10,11),flow(1,11,12),
    flow(1,13,14),flow(1,14,13),flow(1,14,15)],payments:[]});
  m.observe({from:1,to:2,flows:[flow(2,2,0),flow(2,2,3),flow(2,2,4),
    flow(2,9,7),flow(2,7,9),flow(2,14,13)],payments:[]});
  assert.deepEqual(watch.totals.sourceBirth,{trials:1,same:0,both:0,silent:0,reversed:1,continued:1});
  assert.equal(watch.totals.middleBirth.silent,1);
  assert.equal(watch.totals.sourceSeed.both,1);
  assert.equal(watch.totals.other.trials,0);
});
