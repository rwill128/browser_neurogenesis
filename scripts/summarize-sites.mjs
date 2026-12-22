// node scripts/summarize-sites.mjs ordinary.json half.json double.json [--examples]
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {roster} from './site-replay.mjs';

const sum=(a,f)=>a.reduce((v,x)=>v+Number(f(x)),0);
const count=(a,f)=>sum(a,x=>!!f(x));
const mean=(a,f)=>a.length?sum(a,f)/a.length:null;
const living=r=>r.death===null;
const settled=p=>p.mature!==null&&p.lost===null;
const activity=p=>p.light>0||p.held>0||p.work?.paidTicks>0||p.work?.pushTicks>0||p.work?.sawTicks>0||p.work?.grippedTicks>0;
const retained=r=>count(r.buds,settled);
const children=r=>r.children.filter(c=>['seed','direct','pollen'].includes(c.role));
const second=r=>count(children(r),c=>c.offspring.length);
const shape=r=>r.snapshots.at(-1).geometry;
const forms=['n','edges','span','tips','junctions','minorMajor'];

function validate(r,to){
  assert.equal(r.low+r.draws,r.tries);
  assert.equal(r.draws,r.chance+r.events.length);
  assert.equal(r.events.length,r.price+r.placement+r.paid+r.cap);
  assert.equal(r.paid,count(r.events,e=>e.code==='paid'));
  assert.equal(r.through,r.death??to);
  assert(r.pending>=0 && r.all.paid>=r.paid);
  assert.equal(sum(r.events,e=>e.purchased??0),r.buds.length+r.cancelled.length+r.pending);
  if(living(r)){
    assert.equal(r.snapshots.at(-1).tick,to);
    assert.equal(r.snapshots.at(-1).matureNew,retained(r));
  }else assert(!r.buds.some(b=>b.lost===null));
}
function brood(rows) {
  const out={};
  for(const role of ['direct','seed','pollen','earlier','unknown']){
    const a=rows.flatMap(r=>r.children.filter(c=>c.role===role).map(c=>({r,c})));
    out[role]={admitted:a.length,alive:count(a,x=>x.c.alive),
      reproducing:count(a,x=>x.c.offspring.length),
      withSite:count(a,x=>x.c.inheritedScale!==null&&(x.c.donor==null||x.c.frame!=null)),
      alteredSiteScale:count(a,({r,c})=>c.inheritedScale!==null&&(c.donor==null||c.frame!=null)&&c.inheritedScale!==r.base)};
  }
  return out;
}
function table(rows,run){
  const buds=rows.flatMap(r=>r.buds),purchases=rows.flatMap(r=>r.events.filter(e=>e.code==='paid'));
  const live=rows.filter(living),z=rows.flatMap(children);
  const geometry=Object.fromEntries(forms.map(k=>[k,mean(live,r=>shape(r)[k])]));
  return {
    n:rows.length,entered:count(rows,r=>r.tries),attempts:sum(rows,r=>r.tries),
    low:sum(rows,r=>r.low),drew:count(rows,r=>r.draws),draws:sum(rows,r=>r.draws),
    strokeDraws:sum(rows,r=>r.strokeDraws),sumOfProbabilities:sum(rows,r=>r.hazard),
    placement:sum(rows,r=>r.placement),price:sum(rows,r=>r.price),cap:sum(rows,r=>r.cap),
    paid:purchases.length,duringStroke:count(purchases,e=>e.stroke),
    builders:count(rows,r=>r.paid),repeatBuilders:count(rows,r=>r.paid>1),
    otherPaid:sum(rows,r=>r.all.paid-r.paid),allPaid:sum(rows,r=>r.all.paid),cost:sum(rows,r=>r.cost),
    purchased:sum(purchases,e=>e.purchased),emerged:buds.length,
    supportedByOne:count(buds,b=>b.rods===1),mature:count(buds,b=>b.mature!==null),
    cancelled:sum(rows,r=>r.cancelled.length),unfinishedOrUnresolved:sum(rows,r=>r.pending),
    retainedMature:count(buds,settled),retainedWithRecordedActivity:count(buds,b=>settled(b)&&activity(b)),
    retainedAsTips:count(buds,b=>settled(b)&&b.finalDegree===1),
    retainedAsJunctions:count(buds,b=>settled(b)&&b.finalDegree>=3),
    bodiesRetainingMature:count(rows,retained),survived:live.length,
    lifeTicks:sum(rows,r=>r.through-run.from),survivorMean:geometry,
    contributions:z.length,contributionsWithLivingChild:count(z,c=>c.alive),
    contributionsWithReproducingChild:count(z,c=>c.offspring.length),
    withReproducingChild:count(rows,second),byRole:brood(rows)
  };
}
function compare(pairs,mode){
  const a=pairs.map(p=>[p.ordinary,p[mode]]);
  const survivors=a.filter(([r,t])=>living(r)&&living(t));
  const contrast=(arr,f)=>({
    n:arr.length,higher:count(arr,([r,t])=>f(t)>f(r)),lower:count(arr,([r,t])=>f(t)<f(r)),
    meanDelta:mean(arr,([r,t])=>f(t)-f(r))});
  return {sitePayments:contrast(a,r=>r.paid),allPayments:contrast(a,r=>r.all.paid),
    matureRetained:contrast(a,retained),residence:contrast(a,r=>r.through),
    survival:contrast(a,r=>Number(living(r))),reproducingChildren:contrast(a,second),
    bothSurvive:survivors.length,
    amongBothSurviving:Object.fromEntries(forms.map(k=>[k,contrast(survivors,r=>shape(r)[k])]))};
}
export function summarize(runs,examples=false) {
  const ref=runs[0],modes=runs.map(r=>r.mode);
  assert.equal(ref.mode,'ordinary');
  assert(ref.verified!==false,'Reference endpoint failed');
  assert.equal(modes.length,new Set(modes).size);
  for(const r of runs){
    for(const k of ['source','seed','rules','from','to','controller','scale','roster'])
      assert.equal(ref[k],r[k],'Different '+k);
    assert.equal(roster(r.rows),r.roster);
    for(const a of r.rows)validate(a,r.to);
  }
  const perArm=f=>Object.fromEntries(runs.map(r=>[r.mode,f(r)]));
  const pairs=ref.rows.map((row,i)=>perArm(r=>r.rows[i]));
  const group=a=>({
    arms:perArm(r=>table(a.map(p=>p[r.mode]),r)),
    pairedVsOrdinary:Object.fromEntries(modes.slice(1).map(m=>[m,compare(a,m)]))});
  const strata={all:()=>true,loop:r=>r.kind==='loop',finite:r=>r.kind==='finite',
    terminal:r=>r.kind==='terminal',everPaidBefore:r=>r.uses>0,neverPaidBefore:r=>!r.uses,
    finite16:r=>r.kind==='finite'&&(r.remaining||r.limit)>=16,oneReachable:r=>r.candidates===1};
  const byKind=Object.fromEntries(Object.entries(strata).map(([k,f])=>[k,group(pairs.filter(p=>f(p.ordinary)))]));
  const result={seed:ref.seed,from:ref.from,to:ref.to,scale:ref.scale,rules:ref.rules,
    verified:ref.verified??null,roster:ref.roster,excluded:ref.excluded,
    performance:perArm(r=>r.ticksPerSecond),byKind};
  if(examples)result.builders=pairs.filter(p=>modes.some(m=>p[m].paid)).map(p=>{
    const {id,site,kind,base,age,initial}=p.ordinary;
    return {id,site,kind,base,age,initial,arms:perArm(({mode:m})=>{
      const r=p[m];
      return {draws:r.draws,paid:r.paid,paidAll:r.all.paid,retained:retained(r),death:r.death,
        firstBuild:r.firstBuild,children:children(r).length,breeding:second(r),end:living(r)?shape(r):null};
    })};
  });
  return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2),runs=[];
  for(const arg of args)if(arg!=='--examples')runs.push(JSON.parse(await readFile(arg,'utf8')));
  console.log(JSON.stringify(summarize(runs,args.includes('--examples')),null,2));
}
