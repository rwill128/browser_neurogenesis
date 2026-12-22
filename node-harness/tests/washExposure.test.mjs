import assert from 'node:assert/strict';
import test from 'node:test';
import {completeWashBlocks, washExposure, matchWashes, washStats} from '../washExposure.mjs';

const birth=(id,born=0,parent=null,donor=null,release=null,fertilized=null)=>
  ({id,born,parent,donor,release,fertilized});
const block=(tick,births,roster,deaths=0)=>({
  seed:9,scale:12,rules:166,mode:'normal',tick,births,n:4+births-deaths,deaths,
  roster,pairs:[],washes:[],events:{siteTicks:0,cleanTicks:0},
});
function fixture(){
  const a=block(600,2,[birth(0),birth(1),birth(2),birth(3),
    birth(4,5,0,1,1,4),birth(5,8,3,1,1,6)]);
  a.pairs.push(
    {a:1,b:4,first:11,last:12,ticks:2,contacts:3,eligible:0,clean:.1,firstRegion:[3,0]},
    {a:4,b:5,first:40,last:40,ticks:1,contacts:1,eligible:1,clean:.1,firstRegion:[null,null]},
  );
  a.washes.push(
    {payer:1,target:4,first:11,last:11,ticks:1,payments:2,cost:.04},
    {payer:5,target:4,first:40,last:40,ticks:1,payments:1,cost:.02},
  );
  a.events={siteTicks:4,cleanTicks:3};
  const b=block(1200,6,[birth(6,645,1),birth(7,650,4,1,580,600),birth(8,700,7),birth(9,715,1)],4);
  b.pairs.push({a:1,b:4,first:640,last:655,ticks:5,contacts:8,eligible:4,simultaneous:1,clean:.1,firstRegion:[4,4]});
  b.washes.push(
    {payer:4,target:1,first:645,last:645,ticks:1,payments:1,cost:.1},
    {payer:1,target:4,first:645,last:655,ticks:2,payments:2,cost:.2},
  );
  b.events={siteTicks:8,cleanTicks:2};
  return [a,b];
}

test('complete lines only, full admissions, donor parent and shared pollen parent',()=>{
  const raw=fixture().map(r=>JSON.stringify(r)+'\n').join('')+'{"tick":1800,';
  const blocks=completeWashBlocks(raw);
  assert.equal(blocks.length,2);
  const h=washExposure(blocks);
  assert.equal(h.roster.length,10);
  const [p,q]=h.pairs;
  assert.ok(p.direct && !p.shared && q.shared && !q.direct);
  assert.equal(p.region,'0/3');
  assert.equal(q.region,null);
  assert.deepEqual([p.first,p.last,p.ticks,p.contacts,p.eligible,p.simultaneous],[11,655,7,11,4,1]);
  assert.equal(p.washAB.ticks,3);
  assert.equal(p.washAB.payments,4);
  assert.equal(p.washBA.first,645);
  assert.equal(p.firstTwoWay,645);
  assert.equal(q.directions,1);
  assert.equal(washStats(h).regionMatched,null);
  assert.equal(washStats(h).groups[2].withSimultaneous,1);
});

test('after means strictly later admission, even for a prior seed, joint children count once',()=>{
  const blocks=fixture();
  const h=washExposure(blocks);
  const p=h.pairs[0];
  assert.deepEqual(p.after.map(c=>c.id),[7,9]);
  assert.deepEqual([p.after[0].release,p.after[0].fertilized,p.after[0].reproduced],[580,600,700]);
  assert.deepEqual(washStats(h).follow,{pairs:1,both:1,admitted:2,reproduced:1});
  assert.deepEqual(washStats(h).formedFollow,{pairs:1,both:0,admitted:1,reproduced:0});
  assert.equal(washStats(h).fixedFollow.pairs,0);
  blocks.push(block(1800,6,[],4),block(2400,7,[birth(10,2300,9)],4),
    block(3000,7,[],4),block(3600,7,[],4),block(4200,7,[],4));
  const end=washStats(washExposure(blocks));
  assert.equal(end.follow.reproduced,2);
  assert.deepEqual(end.fixedFollow,{pairs:1,both:1,admitted:2,reproduced:1});
  assert.deepEqual(end.fixedFormedFollow,{pairs:1,both:0,admitted:1,reproduced:0});
  blocks[1].roster[1].fertilized=645;
  assert.equal(washStats(washExposure(blocks)).formedFollow.admitted,1);
  blocks[1].roster[1].fertilized=646;
  assert.equal(washStats(washExposure(blocks)).formedFollow.admitted,2);
});

test('first and last, duration and optional dual-surface and geography all matter',()=>{
  const row=(name,change)=>({name,first:1000,last:3000,ticks:100,eligible:0,directions:1,region:'0/0',direct:false,close:false,...change});
  const rows=[
    row('two',{directions:2,close:true,direct:true}),
    row('x',{first:400,last:2400,ticks:200,close:true}),row('y',{first:1600,last:3600,ticks:50,eligible:1}),
    row('z',{region:'1/1'}),row('short',{ticks:49}),row('late',{last:3601}),row('early',{first:399}),
    row('unpaid',{directions:0}),row('different',{directions:2,first:2001,eligible:5}),
  ];
  const m=matchWashes(rows);
  assert.equal(m.n,2);
  assert.deepEqual(m.matches[0].controls.toSorted(),['x','y','z']);
  assert.equal(m.matchedClose,1/6); // equal weight per case
  assert.equal(m.direct,1);
  assert.deepEqual(matchWashes(rows,{surface:true,region:true}).matches,[{name:'two',controls:['x']}]);
});

test('interrupted, mixed, missing, duplicated and inconsistent histories fail closed',()=>{
  for(const breakIt of [
    a=>a.shift(),a=>a[1].tick+=600,a=>a[1].seed++,a=>a[1].mode='unclean',
    a=>a[0].roster.pop(),a=>a[1].roster[1].donor=7,a=>a[0].pairs.push(a[0].pairs[0]),
    a=>a[1].washes.pop(),a=>a[0].events.siteTicks++,a=>a[0].washes[0].first=1,
    a=>a[0].washes.push(a[0].washes[0]),a=>a[1].pairs[0].eligible=0,
  ]){
    const blocks=fixture();breakIt(blocks);
    assert.throws(()=>washExposure(blocks),/Incomplete wash history/);
  }
});
