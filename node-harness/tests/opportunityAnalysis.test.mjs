import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {gzipSync} from 'node:zlib';
import {readOpportunities} from '../../scripts/grip-opportunities.mjs';
import {opportunityAnalysis} from '../../scripts/opportunity-analysis.mjs';
import {pairing} from '../../scripts/opportunity-matching.mjs';
const people=Array.from({length:9},(_,id)=>({id,born:0}));
const sites=Array.from({length:9},(_,serial)=>({serial,id:Math.min(serial,6),role:'Mouth'}));
sites[7].id=0;sites[8].id=1;
function side(i,cleaning,paid,score=.4){
  return {site:i,slot:0,id:sites[i].id,region:1,n:10,dye:.1,loaded:true,activity:1,gate:1,reserve:1,body:10,wet:1,dry:1,score,
    cleaning,opportunity:paid,quote:paid?0.2:0,...(paid?{receipt:{cost:.2,mask:4,before:.5,after:.6}}:{reason:'clear target'})};
}
function grip(link,tick,i,j,paid){
  return {kind:'grip',link,tick,age:1,start:tick,priorPayments:0,firstGrip:tick,owner:sites[i].id,kin:'none recorded',history:'covered',
    a:side(i,.5,!!(paid&1),.6),b:side(j,.5,!!(paid&2)),first:paid,paid};
}
test('split-direction opening counts two directions on separate links, even with reversed owner',()=>{
  const analysis=opportunityAnalysis();
  analysis.block({from:10,to:20,living:[],population:0,people,sites,events:[grip(1,11,0,1,1),grip(2,11,8,7,1)],
    counts:{openings:2,releases:0,firstPayments:2}});
  const o=analysis.finish();
  assert.deepEqual([o.onsets.multipleLinks,o.onsets.bothAcrossLinks,o.onsets.both,o.shuffled.count],[1,1,1,1]);
});
test('strictly earlier, different partner, stable site across blocks and single-use control',()=>{
  const analysis=opportunityAnalysis();
  const earlier=grip(1,1200,0,1,0);
  const failed=grip(2,1200,0,3,0);
  Object.assign(failed,{kind:'offer',free:true,close:true,reason:'did not hold',first:true});
  const regrip=grip(2,1201,0,1,1);
  regrip.firstGrip=1200;
  analysis.block({from:1199,to:1200,people,sites,events:[earlier,failed],counts:{openings:1,releases:0,firstPayments:0}});
  analysis.block({from:1200,to:1210,living:[],population:0,people:[],sites:[],
    events:[{kind:'release',link:1,tick:1201},regrip,{kind:'release',link:2,tick:1202},grip(3,1203,0,2,1),
      {kind:'release',link:3,tick:1204},grip(4,1205,0,5,1)],
    counts:{openings:3,releases:3,firstPayments:3}});
  const o=analysis.finish();
  assert.deepEqual(o.washedVsUnwashed.ids,[[0,0,2,2,1203,1,1,1200]]);
  assert.deepEqual(o.heldVsRejected.ids,[[0,0,2,2,1203,3,3,1200]]);
  assert.equal(o.onsets.one,2);
});
test('exact marginal product and informative strata under endpoint permutation',()=>{
  const c=pairing(new Map(sites.map(s=>[s.serial,s])));
  c.add(grip(1,600,0,1,3));
  const other=grip(2,595,2,3,0);
  other.a.loaded=other.b.loaded=false;
  c.add(other);
  c.add(grip(3,601,0,5,3));
  const o=c.finish();
  assert.deepEqual([o.all.n,o.all.both,o.all.expected,o.all.informative,o.once.n,o.once.expected],[3,2,1.5,2,2,.5]);
});

function tape(){
  const failed=grip(7,11,0,1,0);
  Object.assign(failed,{kind:'offer',free:true,close:true,first:true,reason:'weak adhesion'});
  delete failed.owner;
  failed.a.score=failed.b.score=.04;
  const earlier={from:10,to:11,people,sites,events:[failed],
    counts:{openings:0,releases:0,firstPayments:0}};
  const opened=grip(8,12,0,1,1);
  opened.a.clearScore=.01;
  opened.b.clearScore=.05;
  const later={from:11,to:12,people:[],sites:[],events:[opened],living:[0,1],population:2,
    counts:{openings:1,releases:0,firstPayments:1}};
  const meta={from:10,to:12,rules:167,chunk:1,totals:later.counts};
  return {earlier,later,meta};
}
const stream=(...rows)=>Readable.from(rows.map(row=>gzipSync(JSON.stringify(row)+'\n')));
test('concatenated gzip members preserve a rejected first offer, later paid grip and exact clear scores',async()=>{
  const {earlier,later,meta}=tape();
  const r=await readOpportunities(stream(earlier,later),meta);
  assert.equal(r.encounters.armed.bothFail,1);
  assert.equal(r.encounters.switches.length,1);
  const [e]=r.encounters.switches;
  assert.equal(e.release,null);
  assert.equal(e.firstFreeInRange.tick,11);
  assert.equal(e.owner.aliveAtEnd,true);
  assert.equal(e.owner.slot,1);
  assert.equal(e.owner.clearScore,.01);
  assert.equal(r.linksAtEnd,1);
  assert.equal(r.shuffled.count,1);
});

test('carried links and their later reattachments cannot enter the opening sample',async()=>{
  const {earlier,later,meta}=tape();
  const resume={tick:10,kind:'resume',owner:0,a:0,b:1,start:4,link:1,priorPayments:1};
  earlier.events=[resume,{kind:'release',link:1,tick:11}];
  earlier.counts.releases=1;
  later.events[0].firstGrip=10;
  const r=await readOpportunities(stream(earlier,later),{...meta,totals:{...meta.totals,releases:1}});
  assert.equal(r.shuffled.count,0);
  assert.equal(r.encounters.switches.length,0);
  assert.equal(r.carried.prior[1],1);
});

test('incomplete streams, corrupt chronology, invoices, counters and reused link slots fail closed',async()=>{
  const {earlier,later,meta}=tape();
  await assert.rejects(()=>readOpportunities(stream(earlier),meta),/Incomplete/);
  await assert.rejects(()=>readOpportunities(stream(later),meta),/Expected/);
  await assert.rejects(()=>readOpportunities(stream(earlier,later),{...meta,rules:166}),/Expected/);
  await assert.rejects(()=>readOpportunities(stream(earlier,later),{...meta,totals:{}}),/Expected/);
  for(const mutate of [
    event=>event.a.receipt.cost++,
    event=>event.first=2,
    event=>event.tick--,
    event=>event.a.site=1,
    event=>event.paid=0,
  ]){
    const copy=structuredClone(later);
    mutate(copy.events[0]);
    await assert.rejects(()=>readOpportunities(stream(earlier,copy),meta));
  }
});
