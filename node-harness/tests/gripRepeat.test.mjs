import test from 'node:test';
import assert from 'node:assert/strict';
import { indexGrips } from '../gripCohort.mjs';
import { gripRepeat } from '../gripRepeat.mjs';

const born = (id,parent=null,t=0,donor=null) => ({id,parent,born:t,donor,anatomy:4});
const pair = (a,b,first) => ({a,b,first,firstRegion:[0,0]});
const wash = (payer,target,first) => ({payer,target,first});
const block = (tick,roster=[],pairs=[],washes=[]) => ({tick,roster,pairs,washes});

function report(blocks,payments) {
  const book = indexGrips(blocks,600);
  book.observe({flows:[],payments});
  return gripRepeat(book,blocks);
}

test('reversed ID order preserves direction through a seed and three consecutive pairs',()=>{
  const blocks = [
    block(600,[born(0),born(1),born(2),born(3,1,99),born(4,0,101,2),born(5,4,390),born(6,3,400)],
      [pair(0,1,70),pair(3,4,220)],[wash(0,1,74),wash(4,3,245)]),
    block(1200,[],[pair(5,6,601)],[wash(5,6,610)]),
    block(1800,[],[pair(5,6,1201)],[wash(5,6,1201)]),
  ];
  const r = report(blocks,[[610,5,0,6,1,.25],[610,5,1,6,0,.25],[1200,5,1,6,0,.5],[1201,5,1,6,0,3]]);
  assert.equal(r.firstGrips,1);
  assert.deepEqual(r.prior,{directions:1,paid:1});
  assert.deepEqual(r.noPrior,{directions:1,paid:0});
  assert.deepEqual(r.episodes[0].map(e=>[e.payer,e.target,e.grip,e.wash]),
    [[0,1,70,74],[4,3,220,245],[5,6,601,610]]);
  assert.deepEqual(r.episodes[0][1].donors,[2,null]);
  assert.equal(r.episodes[0][2].cost,1);
  assert.equal(r.episodes[0][2].paidTicks,2);
  assert.throws(()=>report(blocks,[]),/wash trace/);
});

test('strictly before both births, not a wash on the birth tick or a pollen donor substitution',()=>{
  const prior = block(600,[born(0),born(1),born(2),born(3,0,200,2),born(4,1,210)],
    [pair(0,1,75),pair(1,2,80)],[wash(0,1,200),wash(2,1,90)]);
  const later = block(1200,[],[pair(3,4,601)],[wash(3,4,601)]);
  const r = report([prior,later],[[601,3,0,4,0,.2]]);
  assert.equal(r.parentsMet,1);
  assert.deepEqual(r.noPrior,{directions:2,paid:1});
  assert.equal(r.episodes.length,0);
});

test('two reciprocal directions count as one pair, even when the parent wash was in the current window',()=>{
  const blocks = [block(600,[born(0),born(1)]),
    block(1200,[born(2,0,605),born(3,1,606)],[pair(0,1,601),pair(2,3,640)],
      [wash(0,1,603),wash(1,0,604),wash(2,3,640),wash(3,2,640)]),block(1800)];
  const r = report(blocks,[[603,0,0,1,0,.1],[604,1,0,0,0,.4],[640,2,1,3,0,.2],[640,3,0,2,1,.5]]);
  assert.equal(r.excluded.founder,1);
  assert.equal(r.repeatingPairs,1);
  assert.equal(r.episodes.length,2);
  assert.deepEqual(r.prior,{directions:2,paid:2});
});

test('shared ancestry, old grips, detached fragments and partial follow-up cannot create repeat cases',()=>{
  const roster = [born(0),born(1),born(2),born(3,0,50),born(4,3,80),born(5,4,120),
    born(6,1,150,0),born(7,6,200),born(8,7,240),born(9,0,250),born(10,2,300)];
  const prior = block(600,roster,[pair(3,10,515)]);
  prior.splits=[{id:3,tick:490,gone:[['locus/0/4']]}];
  const current = block(1200,[],[pair(3,9,601),pair(5,9,601),pair(5,8,601),pair(3,10,601),
    pair(5,10,602),pair(6,10,601)]);
  const r=report([prior,current],[]);
  assert.deepEqual(r.excluded,{closeKin:1,sharedPrimary:1,sharedPollen:1,founder:0});
  assert.equal(r.firstGrips,4);
  assert.equal(r.partial,1);
  assert.equal(r.offspringPairs,1);
  assert.equal(r.parentsMet,0);
});

test('a shared seed can sprout long after a wash which followed fertilization',()=>{
  const seed=(id,release,fertilized,tick)=>({...born(id,3,tick,2),release,fertilized});
  const blocks=[block(600,[born(0),born(1),born(2,0,300),born(3,1,310)],
    [pair(0,1,44)],[wash(0,1,50)]),
    block(1200,[seed(4,450,550,601),seed(5,460,560,701),seed(6,570,601,702),
      seed(7,580,700,703),seed(8,670,690,1200)],[pair(2,3,601)],[wash(2,3,604)]),
    block(1800,[seed(9,400,411,1201)])];
  const r=report(blocks,[[604,2,0,3,0,.1]]);
  assert.deepEqual(r.jointAdmissions,{before:1,sameTick:1,earlierPollen:1,laterPollen:1});
  const last=r.episodes[0].at(-1);
  assert.equal(last.observedThrough,1800);
  assert.equal(last.joint.length,6);
  assert.equal(last.joint.find(c=>c.id===6).relativeToWash,'before');
  assert.deepEqual(last.joint.at(-1),{id:9,parent:3,donor:2,release:400,fertilized:411,
    born:1201,relativeToWash:'before'});
});
