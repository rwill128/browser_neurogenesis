// Inspect each block once. Link identity is independent of pair identity.
// Multiple physical links can open in one tick with opposite owners.
import assert from 'node:assert/strict';
import { matching, pairing } from './opportunity-matching.mjs';
import { waterScreen } from './opportunity-water.mjs';

const bump=(o,k,m=1)=>o[k]=(o[k]??0)+m;
const group=(o,k)=>o[k]??={};
const nbits=m=>(m&1)+(m>>1&1);
const key=(p,q)=>Math.min(p.id,q.id)+'/'+Math.max(p.id,q.id);

function summarizePairs(rows,out){
  for(const {kin,history,mask,same,multi,clean,active,region} of rows.values()){
    const kind=['neither','one','both'][nbits(mask)];
    bump(out,kind);
    bump(group(out,'kin'),kin);
    bump(group(group(out,'history'),history),kind);
    if(multi)bump(out,'multipleLinks');
    if(mask===3){
      bump(out,same?'bothOnSame':'bothAcrossLinks');
      bump(group(out,'bothRegion'),region);
      bump(group(out,'bothKin'),kin);
    }
    if(clean)bump(group(out,'twoCleaningSites'),kind);
    if(active)bump(group(out,'twoLoadedActiveCleaningSites'),kind);
  }
}

function addLink(r,e,out){
  const {a,b,paid}=e;
  // Convert owner-first receipt bits to lower-ID-first before combining.
  r.mask|=a.id<b.id?paid:((paid&1)<<1)|(paid>>1);
  if(paid===3)r.same=true;
  if(a.cleaning&&b.cleaning){
    r.clean=true;
    if(a.loaded&&b.loaded&&a.activity&&b.activity&&a.reserve>0&&b.reserve>0)r.active=true;
  }
  bump(out,'total');
  if(paid)bump(out,'paid');
  for(const [which,p] of [['owner',a],['other',b]]){
    bump(group(out,which),p.reason??'paid');
    if(p.cleaning)bump(group(out,'couldClean'),p.reason??'paid');
  }
}

function validateBill(e,h){
  const {a,b,owner,tick,paid,first}=e;
  assert(h&&a.site===h.a&&b.site===h.b&&owner===a.id,'Lost link identity');
  assert.equal(e.start,h.start);
  assert.equal(e.age,tick-h.start+1);
  assert.equal(e.priorPayments,h.prior);
  assert.equal(paid&~h.paid,first);
  assert.equal(paid,Number(a.opportunity)+2*Number(b.opportunity));
  if(e.kind==='payment')assert(first,'Expected newly observed direction');
  for(const x of [a,b]){
    assert.equal(x.opportunity,!!x.receipt);
    if(x.receipt)assert.equal(x.receipt.cost,x.quote);
  }
  h.paid|=paid;
}

export function opportunityAnalysis(){
  const people=new Map(),sites=new Map(),held=new Map(),pairs=new Map();
  const firstFree={},firstContact={},onsets={},onsetLinks={},observations={},carried={};
  const shuffle=pairing(sites),matches=matching(people,sites),water=waterScreen(people,sites);
  let start,living;

  function offer(e){
    const why=e.reason??'held';
    if(e.first)bump(firstContact,why);
    if(!e.free)return;
    const r=group(firstFree,why);
    bump(r,'total');
    bump(group(r,'quotedDirections'),Number(e.a.opportunity)+Number(e.b.opportunity));
    if(!e.close)return;
    water.offer(e);
    if(e.reason&&!pairs.has(key(e.a,e.b)))matches.add(e);
  }
  function opening(e,first){
    const {a,b,tick}=e,pair=key(a,b);
    if(!pairs.has(pair))pairs.set(pair,tick);
    assert.equal(e.firstGrip,pairs.get(pair));
    if(tick!==e.firstGrip)return;
    let r=first.get(pair);
    if(!r){
      shuffle.add(e);
      water.opening(e);
      r={kin:e.kin,history:e.history,mask:0,region:[a.region,b.region].sort((x,y)=>x-y).join('/')};
      first.set(pair,r);
    }else r.multi=true;
    addLink(r,e,onsetLinks);
    matches.add(e);
  }
  function block({from,to,people:births,sites:created,events,counts,living:end,population}){
    start??=from;
    assert(!living,'Block after final census');
    for(const p of births){
      assert(!people.has(p.id)&&p.born<=to);
      people.set(p.id,p);
    }
    for(const s of created){
      assert(!sites.has(s.serial)&&people.has(s.id));
      sites.set(s.serial,s);
    }
    if(end){
      living=new Set(end);
      assert(end.length===population&&living.size===population&&end.every(id=>people.has(id)),'Invalid census');
    }
    const first=new Map();
    let previous=from,opens=0,closes=0,payments=0;
    for(const e of events){
      const {a,b,tick,kind,link}=e;
      assert(tick>=previous&&tick<=to&&Number.isSafeInteger(tick),'Events out of order');
      previous=tick;
      if(kind==='resume'){
        assert(!held.has(link)&&tick===from&&from===start&&e.start<=from&&sites.get(a)?.id===e.owner);
        held.set(link,{a,b,start:e.start,paid:0,prior:e.priorPayments});
        pairs.set(key(sites.get(a),sites.get(b)),start);
        bump(carried,'links');
        bump(group(carried,'prior'),nbits(e.priorPayments));
        continue;
      }
      assert(tick>from);
      if(kind==='release'){
        assert(held.delete(link),'Duplicate or missing release');
        water.release(e);
        closes++;
        continue;
      }
      assert(a.id!==b.id&&sites.get(a.site)?.id===a.id&&sites.get(b.site)?.id===b.id);
      if(kind==='offer'){offer(e);continue}
      if(kind==='grip'){
        assert(!held.has(link)&&e.age===1&&e.start===tick);
        opens++;
        held.set(link,{a:a.site,b:b.site,start:tick,paid:0,prior:0});
      }else if(kind==='continued')assert.equal(tick,start+1);
      else assert.equal(kind,'payment');
      validateBill(e,held.get(link));
      payments+=nbits(e.first);
      if(e.first)bump(observations,kind,nbits(e.first));
      if(kind==='grip')opening(e,first);
    }
    assert.equal(opens,counts.openings);
    assert.equal(closes,counts.releases);
    assert.equal(payments,counts.firstPayments);
    summarizePairs(first,onsets);
    matches.prune(to);
  }
  function finish(){
    assert(living,'Missing final census');
    return {people:people.size,sites:sites.size,carried,linksAtEnd:held.size,
      firstContact,firstFree,shuffled:shuffle.finish(),firstObservedPaidDirections:observations,
      onsets,onsetLinks,...matches.finish(),encounters:water.finish(living)};
  }
  return {block,finish};
}
