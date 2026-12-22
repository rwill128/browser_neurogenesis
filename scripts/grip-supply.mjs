// node scripts/grip-supply.mjs DIR [TICK [THROUGH]] [--transfers]
// Default endpoint is the last witnessed save. Select living recipients at
// TICK, then follow those exact IDs through THROUGH, including after death.
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { readSample } from '../node-harness/siteSamples.mjs';
import { checkTransfers, digest, readHistory } from '../node-harness/claspHistory.mjs';
import { gripSupply } from '../sim-server/public/observatory/gripHistory.mjs';
import { YOUTH } from '../sim-server/public/full-sim/js/classes/firstMeals.mjs';
import { checkPaidTicks } from './grip-cohort.mjs';

const count=(rows,test)=>rows.filter(test).length;
const close=(x,y)=>Math.abs(x-y)<=1e-9*Math.max(1,x,y);
const group=(b,age=b.age)=>(b.parent==null?'founder':b.donor==null?'direct':'seed')+'/'+Math.floor(age/YOUTH);

// Retain no growth plans, genomes or live body references.
function trim(_,row) { delete row.sites; delete row.ages; }
export function inspectSupply(b,row) {
  trim(b,row);
  const {gripHistory:h,path}=b.observation;
  const supply=gripSupply(b,path);
  const {n,age,frameSize,offspring,region}=row.view;
  const incoming=h?.received??0, outgoing=h?.sent??0;
  assert([incoming,outgoing,b.energyGainedFromEating,b.energyGainedFromPhotosynthesis,b.energyGainedFromPredation]
    .every(v=>Number.isFinite(v)&&v>=0) && !!supply===(incoming>outgoing),'Bad lifetime totals');
  if(supply?.larger)assert(supply.opening!==undefined&&path.energy[9]===0,'Missing birth reserve');
  const reserve=b.creatureEnergy,capacity=b.currentMaxEnergy;
  assert(Number.isFinite(reserve)&&reserve>=0&&Number.isFinite(capacity)&&capacity>0,'Invalid reserves');
  row.view={n,age,frameSize,offspring,incoming,outgoing,supply,region,reserve,capacity,
    light:b.energyGainedFromPhotosynthesis,eating:b.energyGainedFromEating,prey:b.energyGainedFromPredation,
    gripped:h?.ticks??0,paid:h?.cost??0,meetings:h?.meetings??0};
}

function resources({region,n,reserve,capacity,light,eating,prey,incoming,outgoing}){
  return {region,cells:n,reserve,capacity,light,eating,prey,incoming,outgoing};
}

function counts(rows) {
  return {living:rows.length,gripped:count(rows,b=>b.gripped>0),received:count(rows,b=>b.incoming>0),
    netImporters:count(rows,b=>b.supply),larger:count(rows,b=>b.supply?.larger),
    parents:count(rows,b=>b.offspring>0)};
}

function period() { return {partners:new Map(),children:[]}; }
function summarize({partners,children}) {
  const rows=[...partners.values()];
  for(const p of rows)p.net=p.received-p.sent;
  rows.sort((a,b)=>b.net-a.net||a.id-b.id);
  // Positive on any physical connection, including opposing simultaneous flows.
  const donors={sending:[],attachedIdle:[],previous:[]};
  for(const p of rows)if(p.received>0)
    donors[p.inNow>0?'sending':p.attached?'attachedIdle':'previous'].push(p.id);
  return {children,donors,partners:rows};
}

function checkSnapshot(sample,at,life) {
  const {tick,bodies}=sample;
  assert(at.tick===tick&&at.n===bodies.length&&at.births===sample.births&&at.deaths===sample.deaths,'Wrong snapshot');
  for(const k of ['seed','rules','scale'])assert.equal(sample[k],at[k],k);
  const seen=new Set();
  for(const {id,parent,donor,born,gen,release,conceived,view:v} of bodies) {
    const s=life[id],r=s?.birth;
    assert(!seen.has(id)&&r?.id===id&&r.parent===parent&&r.donor===donor&&r.born===born&&
      r.generation===gen&&r.anatomy===v.frameSize&&v.age===tick-born&&
      (donor==null||(r.release===release&&r.fertilized===conceived)),'Admission #'+id);
    seen.add(id);
    // Distinct body ticks are bounded by pair exposures, never their sum.
    assert(close(s.received,v.incoming)&&close(s.sent,v.outgoing)&&close(s.paid,v.paid)&&
      s.minHeld<=v.gripped&&v.gripped<=Math.min(s.pairTicks,v.age)&&v.offspring===s.children.length,'Lifetime #'+id);
  }
  return seen;
}

// Enrollment and exposure use the first save only. Count a joint child
// once within a group. A seed can germinate after one or both parents die.
function outcomes(ids,life,survivors,tick) {
  const recipients=ids.map(id=>life[id].children);
  const children=[...new Set(recipients.flat())];
  function after(kids){return kids.some(x=>x.born>tick)}
  function childrenOf(kids){
    return {n:kids.length,alive:count(kids,k=>survivors.has(k.id)),
      reproducedLater:count(kids,k=>after(life[k.id].children))};
  }
  return {n:ids.length,alive:count(ids,id=>survivors.has(id)),laterParents:count(recipients,after),
    firstTimeParents:count(recipients,list=>list[0]?.born>tick),
    earlier:childrenOf(children.filter(k=>k.born<=tick)),later:childrenOf(children.filter(k=>k.born>tick)),
    conceivedLater:count(children,k=>(k.fertilized??k.born)>tick)};
}

// Blocks passed by the CLI have already passed readHistory. In particular,
// every admission, even one absent at the next save, is present exactly once.
export function census(sample,blocks,endpoint=sample) {
  const {tick,seed,scale,rules,bodies}=sample, at=blocks.find(b=>b.tick===tick),end=blocks.at(-1);
  assert(at&&endpoint.tick===end.tick,'Missing endpoint snapshot');
  const follow=tick<end.tick,life=[],entries=new Map();
  for(const {id,parent,donor,born,view:v} of bodies)if(v.supply?.larger) {
    const {opening,gathered,net}=v.supply;
    entries.set(id,{id,parent,donor,born,age:v.age,cells:v.n,opening,gathered,net,
      netShare:net/(net+gathered+opening),gripped:v.gripped,meetings:v.meetings,
      paid:v.paid,atSelection:resources(v),before:period(),later:period()});
  }
  let survivors;
  for(const block of blocks) {
    const phase=block.tick<=tick?'before':'later';
    for(const birth of block.roster){
      life.push({birth,children:[],received:0,sent:0,paid:0,pairTicks:0,minHeld:0});
      for(const role of ['parent','donor']){
        const parent=birth[role];
        if(parent!=null)life[parent].children.push(birth);
      }
    }
    const longest=new Map();
    function link(id,other,received,sent,p) {
      const s=life[id];
      s.received+=received;s.sent+=sent;s.pairTicks+=p.ticks;
      longest.set(s,Math.max(longest.get(s)??0,p.ticks));
      const map=entries.get(id)?.[phase].partners;
      if(!map)return;
      if(!map.has(other))map.set(other,{id:other,firstGrip:p.first,gripTicks:0,received:0,sent:0,
        washPaid:0,partnerPaid:0,attached:false,inNow:0,outNow:0});
      const q=map.get(other);
      q.lastGrip=p.last;q.gripTicks+=p.ticks;q.received+=received;q.sent+=sent;
    }
    for(const p of block.pairs){link(p.a,p.b,p.ba,p.ab,p);link(p.b,p.a,p.ab,p.ba,p)}
    for(const [s,n] of longest)s.minHeld+=n;
    for(const {payer,target,cost} of block.washes){
      life[payer].paid+=cost;
      const s=entries.get(payer),t=entries.get(target);
      if(s)s[phase].partners.get(target).washPaid+=cost;
      if(t)t[phase].partners.get(payer).partnerPaid+=cost;
    }
    if(block===at||block===end){
      survivors=checkSnapshot(block===at?sample:endpoint,block,life);
      for(const {a,b,flow} of block.live)for(const [i,j,n] of [[a,b,flow],[b,a,-flow]]){
        const s=entries.get(i);
        if(!s)continue;
        const q=s[phase].partners.get(j);
        assert(q?.lastGrip===block.tick&&Number.isFinite(n),'Unmatched live grip');
        q.attached=true;
        if(n>0)q.outNow+=n;else q.inNow-=n;
      }
    }
  }
  // Same 600-tick age band and admission route. A group is reused for
  // all of its cases. Grip and inward flow are measured by selection.
  const cases=[...entries.values()],all=bodies.map(r=>r.view),peers=new Map();
  const results=ids=>outcomes(ids,life,survivors,tick);
  function controls(rows){
    const p=counts(rows.map(r=>r.view));
    if(follow){
      p.follow=results(rows.map(r=>r.id));
      p.grippedFollow=results(rows.filter(r=>r.view.gripped>0).map(r=>r.id));
      p.receivedFollow=results(rows.filter(r=>r.view.incoming>0).map(r=>r.id));
    }
    return p;
  }
  for(const b of bodies)if(!entries.has(b.id)){
    const key=group(b,b.view.age);
    if(!peers.has(key))peers.set(key,[]);
    peers.get(key).push(b);
  }
  const byId=new Map(endpoint.bodies.map(b=>[b.id,b.view]));
  const summaries=new Map();
  for(const c of cases){
    for(const {id,born,parent,release,fertilized} of life[c.id].children){
      const child={id,role:c.id===parent?'parent':'donor',born,release,fertilized};
      if(follow){
        child.alive=survivors.has(id);
        child.firstAdmissionInWindow=life[id].children.find(k=>k.born>tick)?.born??null;
      }
      c[born<=tick?'before':'later'].children.push(child);
    }
    c.before=summarize(c.before);
    const key=group(c),rows=peers.get(key)??[];
    if(!summaries.has(key))summaries.set(key,controls(rows));
    c.peers=summaries.get(key);
    if(follow){
      c.alive=survivors.has(c.id);
      if(c.alive)c.atEnd=resources(byId.get(c.id));
      c.later=summarize(c.later);
      // Poorly supplied recipients may already be near death. Match
      // exposure, prior parenthood and reserve fraction at enrollment.
      // Conditioning on reserves after an initial transfer precludes
      // interpreting this as an effect of that transfer.
      const s=c.atSelection;
      const similar=rows.filter(({view:v})=>v.incoming>0 &&
        !!v.offspring===!!c.before.children.length &&
        Math.abs(v.reserve/v.capacity-s.reserve/s.capacity)<=.1);
      c.similar=results(similar.map(b=>b.id));
      c.sameRegion=results(similar.filter(b=>b.view.region===s.region).map(b=>b.id));
    }else delete c.later;
  }
  return {seed,scale,rules,tick,through:end.tick,all:counts(all),under600:counts(all.filter(b=>b.age<YOUTH)),
    atLeast600:counts(all.filter(b=>b.age>=YOUTH)),
    selected:{count:cases.length,parents:count(cases,c=>c.before.children.length),
      receivingNow:count(cases,c=>c.before.partners.some(p=>p.inNow>0)),
      washedNetSupplier:count(cases,c=>c.before.partners.some(p=>p.net>0&&p.washPaid>0)),
      largerWithOpening:count(cases,c=>c.net>c.opening+c.gathered),
      ...(follow&&{follow:results([...entries.keys()])})},cases};
}

export async function main(args) {
  const [dir,a,b,...rest]=args.filter(v=>v!=='--transfers');
  assert(dir&&!rest.length,'Expected DIR [TICK [THROUGH]] [--transfers]');
  const files=await readdir(dir);
  const ends=files.map(f=>/^tick-(\d+)\.history\.json$/.exec(f)).filter(Boolean).map(m=>Number(m[1]));
  const end=Number(b??Math.max(...ends)),tick=Number(a??end);
  assert(ends.includes(tick)&&ends.includes(end)&&tick<=end,'Expected witnessed selection and follow-up ticks');
  const file=t=>join(dir,'tick-'+t+'.ngz');
  const receipt=t=>join(dir,'tick-'+t+'.history.json');
  const sample=await readSample(file(tick),inspectSupply,trim);
  const endpoint=tick===end?sample:await readSample(file(end),inspectSupply,trim);
  const {proof,blocks,raw}=await readHistory(join(dir,'history.log'),file(end),receipt(end));
  assert.equal(proof.tick,end);
  // Verify the earlier archive against the very same history. Avoid
  // parsing two overlapping complete runs into memory at once.
  let start=proof;
  if(tick<end){
    start=JSON.parse(await readFile(receipt(tick),'utf8'));
    const prefix=raw.subarray(0,start.history.bytes);
    assert.equal(prefix.at(-1),10,'Incomplete history prefix');
    const history=await digest([prefix]),save=await digest(createReadStream(file(tick)));
    assert.deepEqual(start,{...proof,tick,history,save},'Selection receipt mismatch');
    assert.equal(JSON.parse(prefix.subarray(prefix.lastIndexOf(10,-2)+1)).tick,tick,'Wrong selection boundary');
  }
  const result=census(sample,blocks,endpoint);
  result.selection=start;
  if(end>tick)result.followup=proof;
  if(args.includes('--transfers')){
    const first=result.cases.reduce((t,c)=>Math.min(t,c.born),Infinity);
    const verified=result.transfers={blocks:0,digests:0};
    for(const row of blocks)if(row.tick>first){
      const raw=gunzipSync(await readFile(join(dir,'transfers-'+row.tick+'.json.gz')));
      if(Object.hasOwn(row,'transferDigest')){
        assert.deepEqual(await digest([raw]),row.transferDigest);verified.digests++;
      }
      const data=JSON.parse(raw);
      checkTransfers(row,data);checkPaidTicks(row,data);
      verified.blocks++;
    }
  }
  return result;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await main(process.argv.slice(2)),null,2));
