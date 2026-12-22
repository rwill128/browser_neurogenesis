import test from 'node:test';
import assert from 'node:assert/strict';
import { gripFamilies } from '../gripFamilies.mjs';
import { parseArgs } from '../../scripts/grip-cohort.mjs';

const born = (id,parent=null,t=0,donor=null,fertilized=null,release=null) =>
  ({id,parent,born:t,donor,fertilized,release,root:parent??id,region:9,anatomy:7});
const chain = (x,id,y,first,n=60,wash=0) => ({kind:'chain',x,id,y,first,last:first+n-1,ticks:n,
  left:{gross:15,back:{ticks:wash?1:0,first:wash||null}},right:{gross:12}});
function book(people,end=4000) {
  const pairs=new Map();
  function connect(a,b,t) {
    const side=first=>({extension:{energy:{first}}});
    const p={a,b,first:t,ab:side(t),ba:side(0)};
    pairs.set(a+'/'+b,p);
  }
  return {people,pairs,from:0,end,connect};
}

test('three distinct replacements require the prior sustained route strictly before conception',()=>{
  const p=[born(0),born(1),born(2),born(3,0,120),born(4,1,180,0,110,90),born(5,2,195)];
  const b=book(p), e=[chain(0,1,2,50),chain(3,4,5,200),chain(3,4,5,300)];
  b.connect(0,1,50); b.connect(1,2,50);
  const r=gripFamilies(b,e).sustained;
  assert.deepEqual([r.categories.all.runs,r.categories.all.triples,r.categories.all.disjoint],[3,2,1]);
  assert.deepEqual([r.distinctParents,r.linked,r.flowed,r.matched.length],[1,1,1,1]);
  assert.equal(r.matched[0].earlyPollen,true);
  b.people[4].fertilized=109; // tick 60 of the chain
  assert.equal(gripFamilies(b,e).sustained.matched.length,0);
  assert.equal(gripFamilies(b,e).all.matched.length,1);
  assert.equal(gripFamilies(b,[e[0],chain(3,4,2,200)]).sustained.distinctParents,0);
});

test('first wash, prior conception and admitted offspring by either route respect the age limit',()=>{
  const p=[born(0),born(1),born(2),born(3,1,120),born(4,1,121),born(5,1,122),
    born(6,2,3120,3,600,580),born(7,2,3122,4,610,590)];
  const b=book(p,3122);
  b.connect(0,3,200); b.connect(2,3,200); b.connect(0,4,300); b.connect(2,4,300);
  const e=[chain(0,1,2,50,80,120),chain(0,3,2,200,70,201),chain(0,4,2,300,59)];
  const report=gripFamilies(b,e,[0,1,2]), {cohort,partial,repeated,focal}=report.sustained;
  assert.deepEqual([cohort,partial],[3,2]);
  assert.deepEqual([repeated.middle.exposed.repeat,repeated.middle.exposed.newParents],[1,1]);
  assert.equal(report.all.repeated.middle.exposed.repeat,2);
  const k=repeated.cleaner;
  assert.deepEqual([k.exposed.n,k.others.repeat,k.stratified.expected,k.twoPartners.expected],[2,1,2,1]);
  assert.equal(focal.family[1].children[0].offspring[0].donor,3);
  assert.throws(()=>gripFamilies(b,e,[2,1,0]),/No 60-tick/);
});

test('chain selection belongs to one directory and requires three different nonnegative IDs',()=>{
  const base=['--families','600','3600','a'];
  assert.deepEqual(parseArgs([...base,'--chain=0,2,1','b']).dirs,[{dir:'a',chain:[0,2,1]},{dir:'b'}]);
  for (const value of ['1,1,2','1,2','1,-2,3','1,2,3,4','1,2,9007199254740992'])
    assert.throws(()=>parseArgs([...base,'--chain='+value]));
  assert.throws(()=>parseArgs(['--networks',...base.slice(1),'--chain=0,2,1']));
  assert.throws(()=>parseArgs([...base,'--chain=1,2,3','--chain=1,2,4']));
});

test('equal size and actual concurrent partners can exclude otherwise similar controls',()=>{
  const p=[born(0),born(1),born(2),born(3,1,120),born(4,1,130),born(5,1,140)];
  p[4].anatomy=12;
  const b=book(p);
  for(const id of [3,4,5]){b.connect(0,id,200);b.connect(2,id,300)}
  const e=[chain(0,1,2,50,80,125),chain(0,3,2,200,70,202),chain(0,4,2,300,60,350)];
  const k=gripFamilies(b,e).sustained.repeated.cleaner;
  assert.deepEqual([k.twoPartners.exposed.n,k.sameSize.exposed.n,k.inChain.exposed.n],[2,1,1]);
  assert.equal(k.inChainSameSize.strata,0);
  assert.equal(k.inChain.expected,1);
});
