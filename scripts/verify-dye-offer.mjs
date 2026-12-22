// node scripts/verify-dye-offer.mjs STUDY_DIR ORIGINAL_18000.ngz [OPEN_17368.ngz]
// Verify the R167 offer forks entirely offline. The digest covers the
// uncompressed checkpoint; the other arms are compared by saved traces.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGunzip} from 'node:zlib';
import {readSample} from '../node-harness/siteSamples.mjs';
import {tissueName} from '../sim-server/public/observatory/tissues.mjs';
import {tissueActivity} from '../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';

const first=17369,last=17844,start=first-1;
const actors={a:[4722,13,'Eye'],b:[4900,8,'Chloroplast']};
const factors=['natural','noWash','noFlow','neither'];
const masks={eye:1,leaf:2,both:3};
const groups={release:[last,factors],tests:[18000,[...factors,...Object.keys(masks),'clearEye','clearBoth']],
  future:[21000,[...factors,'clearEye']]};
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
const near=(x,y)=>assert(Math.abs(x-y)<1e-7,'Receipt mismatch '+x+' vs '+y);
const sample=(d,t)=>d.samples[t-d.from];
const ordered=(d,f)=>['a','b'].map(k=>f(d[k],k));
const quote=({tick,a,b})=>({tick,a,b});

async function checkpoint(file,tick,frame){
  const found={},births=[];
  const s=await readSample(file,(body,row)=>{
    if(row.born>=first&&[row.parent,row.donor].some(x=>x===4722||x===4900))
      births.push([row.id,row.born,row.parent,row.donor]);
    for(const [k,[id,slot,role]] of Object.entries(actors))if(body.id===id){
      const p=body.massPoints[slot];
      assert.equal(tissueName(p),role);
      assert.deepEqual(frame[k],{energy:body.creatureEnergy,offspring:row.view.offspring,slot,x:p.pos.x,y:p.pos.y,
        reserve:p.localReserve,dye:p.dyeLoad??0,activity:tissueActivity(p)});
      found[k]=p.policyOrigin;
    }
  });
  assert(s.rules===167&&s.seed===1339&&s.scale===12&&s.tick===tick&&found.a&&found.b,'Wrong R167 archive');
  const hash=createHash('sha256');
  for await(const bytes of createReadStream(file).pipe(createGunzip()))hash.update(bytes);
  return {digest:hash.digest('hex'),found,births:births.sort((a,b)=>a[0]-b[0])};
}

// Bit 1 blanks only the eye owner's adhesion score, bit 2 the
// chloroplast owner's score. The existing grip still sees the water.
export function checkOffers(mode,offers){
  assert(groups.tests[1].includes(mode)&&offers[0]?.tick===first,'Missing opening offer');
  const accepted=[];
  for(const [i,o] of offers.entries()){
    const dry=mode==='clearEye'?1:mode==='clearBoth'?3:o.tick===first?(masks[mode]??0):0;
    assert.equal(o.dry,dry,'Unexpected recognition mask');
    assert(!i||o.tick>offers[i-1].tick,'Repeated offer tick');
    for(const q of [o.a,o.b]){
      assert([q.wet,q.dry,q.wetScore,q.dryScore].every(x=>Number.isFinite(x)&&x>=0&&x<=1));
      near(q.wet*q.dryScore,q.dry*q.wetScore);
    }
    const a=dry&1?o.a.dryScore:o.a.wetScore,b=dry&2?o.b.dryScore:o.b.wetScore;
    if(Math.max(a,b)>.09){assert(a>=b,'Unexpected offer owner');accepted.push(o.tick)}
  }
  return accepted;
}

function verifyTrace(d,opening,origins){
  assert.match(d.digest,/^[0-9a-f]{64}$/);
  assert(d.from===start&&d.samples.length===d.to-start+1&&d.offers.at(-1).tick<=d.to);
  assert.deepEqual(d.samples[0],opening);
  for(const [k,[id,slot,role]] of Object.entries(actors)){
    const p=d[k],site=p.sites[slot],r=p.ledger;
    assert(p.id===id&&site.role===role&&site.origin===origins[k]&&p.opening===opening[k].energy);
    near(r.charged,sum(Object.values(r.paid),x=>x));
    near(r.netFlow,p.received+p.otherReceived-p.sent-p.otherSent);
    near(p.usable,p.light-p.lost);
    near(r.injuries,r.bySelf+r.byPartner+r.byOthers);
    assert.equal(p.closing,d.samples.at(-1)[k]?.energy??null);
    if(p.death==null){
      near(r.residual,0);
      near(p.closing,p.opening+p.usable+p.food+p.prey+r.netFlow-r.charged-r.injuries-r.excess);
    }else assert(p.closing===null&&r.residual===null);
  }
  const accepted=checkOffers(d.mode,d.offers);
  const begin=['clearEye','clearBoth'].includes(d.mode)?null:['eye','both'].includes(d.mode)?first+1:first;
  assert.deepEqual(accepted,begin?[begin]:[]);
  let held=0,paid=0,dye=0,sent=0,received=0;
  const periods=[];
  for(const [i,s] of d.samples.entries()){
    assert.equal(s.tick,start+i);
    for(const k of ['a','b'])assert.equal(s[k]===null,d[k].death!=null&&s.tick>=d[k].death);
    const pair=s.links.filter(l=>l.from===4722&&l.to===4900||l.from===4900&&l.to===4722);
    assert.equal(s.links.filter(l=>l.selected).length,pair.length);
    assert.equal(pair.length,Number(!!begin&&s.tick>=begin&&s.tick<=last),'Unexpected grip timing');
    if(!pair.length)continue;
    const [l]=pair;
    assert(l.selected&&l.from===4722&&l.i===s.a.slot&&l.j===s.b.slot&&l.age===++held);
    assert(l.washedOwner===0&&l.washedOther>=0&&Number.isFinite(l.flow));
    if(l.washedOther>0)paid++;
    dye+=l.washedOther;
    const sign=Math.sign(l.flow);
    if(periods.at(-1)?.sign!==sign)periods.push({tick:s.tick,sign,amount:0});
    periods.at(-1).amount+=Math.abs(l.flow);
    sent+=Math.max(0,l.flow);
    received+=Math.max(0,-l.flow);
  }
  assert(d.contacts===held&&d.ticks===held&&d.first===begin&&d.latest===(begin?last:null));
  assert(d.a.payments===paid&&d.b.washes===paid&&d.b.payments===0&&d.b.pairCost===0);
  assert.equal(paid>0,!!begin&&!['noWash','neither'].includes(d.mode),'Cleaning condition');
  assert.equal(d.a.pairCost>0,paid>0);
  assert.equal(received>0&&sent>0,!!begin&&!['noFlow','neither'].includes(d.mode),'Exchange condition');
  if(['noFlow','neither'].includes(d.mode))assert(received===0&&sent===0);
  near(sent,d.a.sent);near(sent,d.b.received);near(received,d.b.sent);near(received,d.a.received);
  near(dye,d.b.dye);near(dye,d.b.removed);
  return {offers:d.offers.length,lastOffer:d.offers.at(-1).tick,begin,held,paid,dye,cost:d.a.pairCost,
    sent,received,netToEyeOwner:received-sent,periods};
}

const parents=c=>[c.parent,c.donor].filter(x=>x!=null);
const childOf=(c,id)=>c.parent===id||c.donor===id;

// The family log starts at the fork. It includes new admissions only.
// A child can also be a grandchild via the other parent.
export function familyReport(d){
  const ids=new Set([d.a.id,d.b.id]),children=new Map();
  let previous=d.from;
  for(const c of d.family){
    const sources=parents(c);
    assert(c.tick>=previous&&c.tick>d.from&&c.tick<=d.to&&!ids.has(c.id)&&sources.some(x=>ids.has(x)));
    assert(Number.isSafeInteger(c.id)&&typeof c.present==='boolean');
    assert(c.parent!=null&&c.parent!==c.donor&&sources.every(x=>x<c.id));
    if(c.donor!=null)assert(c.journey[0]<c.journey[3]&&c.journey[3]<c.tick);
    else assert(c.journey==null);
    previous=c.tick;
    ids.add(c.id);
    for(const id of sources){
      if(!children.has(id))children.set(id,[]);
      children.get(id).push(c);
    }
  }
  const kids=id=>children.get(id)??[];
  const callKeys=new Set();
  for(const v of d.attempts){
    const key=v.id+'/'+v.tick;
    assert((v.id===d.a.id||v.id===d.b.id)&&!callKeys.has(key),'Unmatched reproduction call');
    callKeys.add(key);
  }
  for(const c of d.family)if(c.present)assert.equal(c.offspring,kids(c.id).length,'Offspring receipt');
  const direct=d.family.filter(c=>childOf(c,d.a.id)||childOf(c,d.b.id));
  const grandchildren=new Set(direct.flatMap(c=>kids(c.id)));
  const perParent=ordered(d,({id,death},k)=>{
    const admissions=kids(id),calls=d.attempts.filter(v=>v.id===id);
    const byBirth=admissions.filter(c=>c.donor==null);
    for(const v of calls)assert(v.tick>d.from&&v.tick<=d.to&&v.kids===byBirth.filter(c=>c.tick===v.tick).length);
    assert.equal(sum(calls,c=>c.kids),byBirth.length);
    for(const s of d.samples)if(s[k])
      assert.equal(s[k].offspring,d.samples[0][k].offspring+admissions.filter(c=>c.tick<=s.tick).length);
    const complete=admissions.filter(c=>c.tick+3000<=d.to);
    return {id,death,admissions:admissions.length,first:admissions[0]?.tick??null,
      firstDirect:byBirth[0]?.tick??null,
      firstSeedAdmissionConceived:admissions.find(c=>c.donor!=null)?.journey[3]??null,
      seeds:admissions.filter(c=>c.donor!=null).length,pollenParent:admissions.filter(c=>c.donor===id).length,
      fertilizedBeforeFork:admissions.filter(c=>c.journey?.[3]<=d.from).length,
      present:admissions.filter(c=>c.present).length,reproduced:admissions.filter(c=>kids(c.id).length).length,
      full3000:complete.length,reproducedWithin3000:complete.filter(c=>kids(c.id).some(g=>g.tick<=c.tick+3000)).length,
      directCalls:calls.length,resourceGate:sum(calls,c=>c.empty),fertilityMisses:sum(calls,c=>c.fertility),
      failedCooldowns:calls.filter(c=>c.placementDelay>0).length,directBirths:byBirth.length};
  });
  return {admitted:d.family.length,direct:direct.length,grandchildren:grandchildren.size,
    alsoDirect:direct.filter(c=>grandchildren.has(c)).map(c=>c.id),perParent};
}

function prefix(short,long){
  for(const key of ['samples','offers','attempts','wounds','capacityChanges']){
    if(key==='attempts'&&(!short[key]||!long[key]))continue; // The first 18000 run predates birth watches.
    assert.deepEqual(short[key],long[key].filter(q=>q.tick<=short.to),short.mode+' changed '+key);
  }
  const born=xs=>xs.map(({present,offspring,...identity})=>identity);
  if(short.family&&long.family)assert.deepEqual(born(short.family),born(long.family.filter(c=>c.tick<=short.to)));
}

export function energies(d,ref,tick){
  const values=ordered(d,(_,k)=>sample(d,tick)[k]?.energy??null);
  const delta=values.map((v,i)=>{
    const r=sample(ref,tick)[i?'b':'a']?.energy;
    return v==null||r==null?null:v-r;
  });
  return {values,delta};
}

export async function verifyDyeOffer(dir,original,open=join(dir,'eye','tick-17368.ngz')){
  const traces={};
  for(const [folder,[end,modes]] of Object.entries(groups)){
    const group=traces[folder]={};
    for(const mode of modes){
      const d=JSON.parse(await readFile(join(dir,folder,mode+'.json'),'utf8'));
      assert(d.mode===mode&&d.to===end,'Wrong mode or horizon in '+folder+'/'+mode);
      if(folder!=='tests')assert(Array.isArray(d.family)&&Array.isArray(d.attempts),'Missing family records');
      group[mode]=d;
    }
  }
  const {tests,release,future}=traces,n=tests.natural,opening=n.samples[0];
  const before=await checkpoint(open,start,opening);
  const endpoint=await checkpoint(original,n.to,n.samples.at(-1));
  assert.equal(endpoint.digest,n.digest,'Original world diverged');
  assert.deepEqual(endpoint.found,before.found);
  assert.deepEqual(endpoint.births,future.natural.family.filter(c=>c.tick<=n.to)
    .map(c=>[c.id,c.tick,c.parent,c.donor]));
  const stats=new Map(),family=new Map();
  for(const group of Object.values(traces))for(const d of Object.values(group)){
    assert.deepEqual(quote(d.offers[0]),quote(n.offers[0]),'Opening quotes differ');
    stats.set(d,verifyTrace(d,opening,before.found));
    if(d.family)family.set(d,familyReport(d));
  }
  for(const [mode,d] of Object.entries(release)){
    prefix(d,tests[mode]);prefix(d,future[mode]);
  }
  for(const [mode,d] of Object.entries(future))prefix(tests[mode],d);
  // These interventions differ in the offer mask alone. Independently
  // compare the recorded paths as well as final whole-world digests.
  const normalize=({mode,offers,...d})=>({...d,offers:offers.map(quote)});
  const same=[['natural','leaf'],['eye','both'],['clearEye','clearBoth']];
  for(const [a,b] of same)assert.deepEqual(normalize(tests[a]),normalize(tests[b]),'Mismatched '+a+'/'+b);
  assert.equal(new Set(Object.values(tests).map(d=>d.digest)).size,groups.tests[1].length-same.length);
  const modes={};
  for(const [mode,d] of Object.entries(tests)){
    const e=release[mode],f=future[mode],site=e?.b.sites[8],ref=release.neither.b.sites[8];
    modes[mode]={...stats.get(d),
      lastHeldTime:energies(d,tests.neither,last),firstFreeTime:energies(d,tests.neither,last+1),
      at18000:energies(d,tests.neither,n.to),
      ...(e&&{lightDelta:e.b.usable-release.neither.b.usable,
        siteLightDelta:site.light-ref.light,
        siteUsableDeltaBounds:[site.usableMin-ref.usableMax,site.usableMax-ref.usableMin]}),
      ...(f&&{at21000:energies(f,future.neither,f.to),family:family.get(f)})};
  }
  return {start,first,lastAttached:last,firstDetached:last+1,order:[4722,4900],energyReference:'neither',
    openingDigest:before.digest,endpointDigest:endpoint.digest,offer:quote(n.offers[0]),
    groups,identicalEndpointsAt18000:same,throughLastAttached:family.get(release.natural),
    interpretation:[
      'One encounter. Replays share a starting state. The long outcomes include all later interactions.',
      'eye, leaf and both remove dye from the first adhesion quote only. clearEye and clearBoth do so on every eligible offer.',
      'noFlow closes pair exchange, noWash closes pair cleaning, neither closes both. Physical holding and water continue.',
      'Period sign +1 sends from the eye owner to the chloroplast owner. Direct calls exclude cooldown ticks.',
      'Times 17844 and 17845 refer to the natural grip. Clear controls never held. Energy deltas are whole-body values.',
      'Family counts cover admissions after the fork. Children can share ancestry. Later births have less follow-up.',
    ],modes};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [dir,original,open]=process.argv.slice(2);
  if(!original)throw Error('Usage: STUDY_DIR ORIGINAL_18000.ngz [OPEN_17368.ngz]');
  console.log(JSON.stringify(await verifyDyeOffer(dir,original,open),null,2));
}
