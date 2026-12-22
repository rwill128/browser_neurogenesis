import test from 'node:test';
import assert from 'node:assert/strict';
import {organismDraws} from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import {shape} from '../siteSamples.mjs';
import {siteCensus} from '../siteCensus.mjs';

const key='site-0-0';
const gene=(rate=1,id=key,copied=null)=>({id,copied,rate,rest:'same'});
const person=(id,parent,sites,paid=1)=>({id,parent,donor:null,frame:null,born:id*10,conceived:id*10,
  release:null,sites,ages:[.002],gen:id,view:{work:sites.map(()=>({paid,roles:paid?['Eye']:[],growing:0})),
    rollFloor:paid,offspring:0}});
const sample=(tick,bodies,donors=[])=>({tick,bodies,donors,births:4,seed:1321,scale:12,rules:163,mutation:80});
const example={includeExamples:true};

test('one inherited name per child across multiple checkpoints, with a late reproducing descendant',()=>{
  const p=person(0,null,[gene()]),child=person(1,0,[gene(1.17)]),
    later=person(2,1,[gene(1.17)]),baby=person(3,2,[gene(1.17)]);
  const r=siteCensus([sample(40,[p,child,later,baby]),sample(22,[p,child]),sample(9,[p])],example);
  assert.deepEqual(r.ticks,[9,22,40]);
  assert.equal(r.observed,3);
  assert.equal(r.all.inherited,3);assert.equal(r.changed.inherited,1);
  assert.equal(r.changed.childProducedReproducer,1);
  assert.equal(r.changed.paidAndSameRatePaidAgain,1);
  assert.equal(r.changed.parentPaidBefore,1);
  assert.equal(r.examples.length,2);
  assert.deepEqual(r.examples[1].nextPaid,[2]);
});

test('terminally absent and copied instructions increase no inherited denominator',()=>{
  const p=person(0,null,[gene(),gene(.7,'site-0-1')]);
  const copy=gene(.7,'site-1-1','site-0-1');
  const child=person(1,0,[gene(),copy]);
  const absent=person(2,0,[]),missing=person(4,3,[gene()]);
  const s=sample(50,[p,child,absent,missing]);
  const r=siteCensus([s]);
  assert.equal(r.observed,3);assert.equal(r.programParentKnown,2);
  assert.equal(r.referenceSites,4);assert.equal(r.childSites,2);
  assert.equal(r.fresh,1);assert.equal(r.freshCopies,1);
  assert.equal(r.all.inherited,1);assert.equal(r.all.changed,0);
  assert.equal(r.all.singleSite,0);
  assert.equal(r.all.parentPaidBefore,0);
});

test('missing and duplicate addresses cannot turn site ordinals into rates',()=>{
  const p=person(0,null,[gene(),gene(1.2)]),child=person(1,0,[gene(.7),gene(.9,null)]);
  const r=siteCensus([sample(50,[p,child])]);
  assert.equal(r.all.inherited,0);assert.equal(r.ambiguous,2);
});

test('either pollen parent can supply the program regardless of the shared site name',()=>{
  for(const [donor,tick] of [[0,14],[9,346]]){
    const pr=person(1,null,[gene(.5)]),po=person(donor,null,[gene(2)]);
    const draw=organismDraws(1321).fertilize(donor,tick);
    const pollen=draw()<.5,frame=pollen?1:donor;
    assert(draw.growthRate()<.096);
    const next=(pollen?2:.5)*4**(.2*(draw.growthRate()-draw.growthRate()));
    const child={...person(10,1,[gene(next)]),born:400,donor,frame,release:tick,conceived:tick+3};
    const s=sample(500,[pr,po,child]),run=()=>siteCensus([s],{...example,checkPollen:true});
    const r=run();
    assert.equal(r.pollenChecks,1);assert.equal(r.all.bothParentsDiffer,1);
    assert.equal(r.examples[0].parent.id,pollen?donor:1);
    assert.equal(r.examples[0].at,pollen?tick:tick+3);
    child.sites[0].rate+=.01;
    assert.throws(run,/Pollen rate/);
    child.frame=pollen?donor:1;
    assert.throws(run,/inherited frame/);
  }
});

test('parents known only through stored gametes enter the expanded analysis separately',()=>{
  const p=person(0,null,[gene()]);
  const s=sample(100,[person(1,0,[gene(.9)],0)],[{id:0,ages:p.ages,sites:p.sites}]);
  const r=siteCensus([s]);
  assert.equal(r.fromLiving,0);assert.equal(r.bodyToBody.inherited,0);
  assert.equal(r.programParentKnown,1);assert.equal(r.all.inherited,1);
  assert.equal(r.all.down,1);assert.equal(r.all.singleSite,1);
  assert.equal(r.all.atLeastOneRoll,0);
  assert.equal(r.all.childKeptMaterial,0);
});

test('mature tissue excludes nested origins, the emerging bud and unpaid addresses',()=>{
  const p=(site,use,x,nodeType=0)=>({pos:{x,y:0},nodeType,radius:2,thorn:true,
    policyOrigin:'dev/'+site+'/'+use+'/2/1/tip/1/23_dev/'+key+'/0/4/0/brace/0/a'});
  const pts=[p(key,1,0),p(key,0,5,1),p(key,2,10),p('site-0-1',0,15),p(key,0,20)];
  const b={massPoints:pts,maturation:{active:{point:pts[4]}},
    springs:pts.slice(1).map((q,i)=>({p1:pts[i],p2:q})),growthProgramState:{siteUses:new Map([[key,2]])}};
  const g=shape(b,[gene()]);
  assert.deepEqual(g.work,[{paid:2,roles:['Thorn','Mouth'],growing:1}]);
  assert.deepEqual([g.span,g.edges,g.tips,g.junctions],[24,4,2,0]);
});

test('reject different worlds or rates changing after birth',()=>{
  const a=sample(20,[person(1,0,[gene(.9)])]),b=sample(30,[person(1,0,[gene()])]);
  assert.throws(()=>siteCensus([a,b]),/Growth program changed/);
  assert.throws(()=>siteCensus([a,{...b,seed:222}]));
});

test('a generated CPU checkpoint yields only observed admissions and checks its trailer', async()=>{
  const {createBasin}=await import('../../sim-server/public/observatory/world.mjs');
  const {saveStream}=await import('../../sim-server/public/observatory/checkpoints.mjs');
  const {sampleStream}=await import('../siteSamples.mjs');
  for(const rules of [162,163,164]){
    const w=await createBasin({rules,seed:1321,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false});
    try{
      for(const b of w.population){b.creatureEnergy=b.currentMaxEnergy;b.canReproduce=true}
      w.step();
      const bytes=Buffer.from(await new Response(saveStream(w)).arrayBuffer());
      const s=await sampleStream([bytes]);
      const r=siteCensus([s]);
      assert.equal(r.observed,w.births);
      assert.equal(r.bodyToBody.inherited,5);
      assert.equal(r.bodyToBody.changed,rules===162?0:2);
      await assert.rejects(sampleStream([bytes.subarray(0,bytes.length-8)]));
    }finally{w.dispose()}
  }
});


test('joint inheritance counts silent matches and separates new, lost, moved and angled preferences',()=>{
  const parent=person(0,null,[0,1,2,3,4,5].map(i=>gene(1,'site-0-'+i)),0);
  for(const q of parent.sites.slice(1))q.mount={row:2,angle:-.1};
  const child=person(1,0,structuredClone(parent.sites),0);
  const a=child.sites;
  a[0].mount={row:2,angle:.2};
  delete a[1].mount;
  a[2].mount.row++;
  a[3].mount.angle=0;
  a[4].mount={row:3,angle:.2};
  const result=siteCensus([{...sample(100,[parent,child]),rules:164}]);
  assert.deepEqual(result.joints,{new:1,lost:1,unchanged:1,rowOnly:1,angleOnly:1,both:1});
  assert.equal(result.all.childPaid,0);
});
