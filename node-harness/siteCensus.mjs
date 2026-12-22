// Descriptive parent → child comparisons among admissions seen alive at
// least once. No missing transmission is imputed from a relative.
import assert from 'node:assert/strict';
import {growthSource} from '../scripts/support-descent.mjs';
import {organismDraws} from '../sim-server/public/full-sim/js/engine/organismDraws.mjs';

const count=(xs,p)=>xs.reduce((n,x)=>n+Number(!!p(x)),0);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const owner=(id,body)=>id.startsWith('site-'+body+'-');
const known=b=>b?.views.size>0;
const roles=(b,i)=>[...b.views.values()].map(v=>v.work[i]);

function cohort(samples) {
  const people=new Map(),h=samples[0],draws=organismDraws(h.seed);
  let tick=-1,births=-1;
  for(const s of samples){
    for(const key of ['seed','rules','scale','controller','habitat'])assert.equal(s[key],h[key]);
    assert(tick<s.tick&&births<=s.births);
    tick=s.tick;births=s.births;
    for(const {view,...row} of [...s.bodies,...s.donors]){
      const b=people.get(row.id)??{views:new Map(),genes:new Map(),children:[]};
      if(b.sites){
        assert.deepEqual(row.ages,b.ages);
        assert.deepEqual(row.sites,b.sites,'Growth program changed during life');
      }else{
        for(const [i,g] of row.sites.entries()) {
          if(!/^site-\d+-\d+$/.test(g.id))continue;
          b.genes.set(g.id,b.genes.has(g.id)?null:i);
        }
      }
      if(view){
        assert(!b.views.has(tick)&&view.work.length===row.sites.length);
        if(known(b))assert(row.parent===b.parent&&row.donor===b.donor&&row.born===b.born&&row.frame===b.frame);
        b.views.set(tick,view);
        b.offspring=view.offspring;
      }
      Object.assign(b,row);
      people.set(row.id,b);
    }
  }
  const observed=[...people.values()].filter(b=>known(b)&&b.parent!=null);
  for(const b of observed) {
    const cross=b.donor!=null;
    if(cross)assert(b.frame!=null&&b.release<=b.conceived&&b.conceived<=b.born);
    const {source,at,pollen}=growthSource(b,draws);
    b.route=cross?(pollen?'pollen':'bearer'):'direct';
    b.at=at;
    b.source=people.get(source);
    if(known(b.source))assert(b.source.born<at);
    if(cross)b.other=people.get(b.frame);
    people.get(b.parent)?.children.push(b);
    if(cross)people.get(b.donor)?.children.push(b);
  }
  assert(observed.length<=births);
  return observed;
}

// In the unmodified pilots, mutation control stays fixed. Crossed embryos
// each have their own address. A direct sibling shares a sequence with
// other, potentially unsampled or rejected siblings, so skip that check.
export function checkCross(h,b) {
  if(!b.source||h.rules<163||b.donor==null)return 0;
  const draw=organismDraws(h.seed).fertilize(b.donor,b.release).growthRate;
  const magnitude=0.25*h.mutation/100, chance=0.12*h.mutation/100;
  let tests=0;
  for(const g of b.sites){
    if(!g.id||owner(g.id,b.id))continue;
    const j=b.source.genes.get(g.id);
    if(j==null||b.genes.get(g.id)==null)break;
    let expected=b.source.sites[j].rate;
    if(chance>0&&magnitude>0&&draw()<chance)
      expected=Math.min(4,Math.max(.1,expected*4**(magnitude*(draw()-draw()))));
    assert(Math.abs(expected-g.rate)<1e-12,'Pollen rate disagreement for #'+b.id);
    tests++;
  }
  return tests;
}
function paid(b,i) { return roles(b,i).some(r=>r.paid>0); }
const reproduced=b=>b.offspring>0||b.children.length>0;
function matches(children) {
  const out=[];
  for(const child of children){
    const source=child.source;
    if(!source)continue;
    for(const [id,i] of child.genes){
      const j=source.genes.get(id);
      if(i===null||j==null||owner(id,child.id))continue;
      const before=source.sites[j],after=child.sites[i],other=child.other;
      const k=other?.genes.get(id);
      const following=child.children.filter(c=>c.source===child&&c.genes.get(id)!=null);
      const sameRate=following.filter(c=>c.sites[c.genes.get(id)].rate===after.rate);
      const nextPaid=sameRate.filter(c=>paid(c,c.genes.get(id)));
      const samples=roles(child,i);
      const co=[];
      for(const [tick,v] of child.views){
        const p=source.views.get(tick);
        if(p&&p.work[j].roles.length&&v.work[i].roles.length)co.push(tick);
      }
      out.push({child,source,id,i,j,co,old:before.rate,rate:after.rate,
        changed:before.rate!==after.rate,onlyRateWithinOp:before.rest===after.rest,
        sameProfileRates:same(source.ages,child.ages),
        sameAddressInBothParents:k!=null,differentParentalRates:k!=null&&other.sites[k].rate!==before.rate,
        prior:[...source.views].some(([t,v])=>t<child.at&&v.work[j].paid>0),
        built:samples.some(r=>r.paid>0),retained:samples.some(r=>r.roles.length),
        following:following.length,sameRate:sameRate.map(b=>b.id),
        laterPaid:nextPaid.map(b=>b.id),
        paidBeforeNext:nextPaid.some(c=>[...child.views].some(([t,v])=>t<c.at&&v.work[i].paid>0))});
    }
  }
  return out;
}

function tallies(rows) {
  const single=rows.filter(r=>r.child.sites.length===1);
  const exposed=single.filter(r=>[...r.child.views.values()].some(v=>v.rollFloor>0));
  return {inherited:rows.length,children:new Set(rows.map(r=>r.child.id)).size,
    parents:new Set(rows.map(r=>r.source.id)).size,
    changed:count(rows,r=>r.changed),up:count(rows,r=>r.rate>r.old),down:count(rows,r=>r.rate<r.old),
    bothParentsShareName:count(rows,r=>r.sameAddressInBothParents),
    bothParentsDiffer:count(rows,r=>r.differentParentalRates),
    otherwiseSameInstruction:count(rows,r=>r.onlyRateWithinOp),
    sameProfileRates:count(rows,r=>r.sameProfileRates),
    parentPaidBefore:count(rows,r=>r.prior),childPaid:count(rows,r=>r.built),
    parentPaidBeforeAndChildPaid:count(rows,r=>r.prior&&r.built),
    childKeptMaterial:count(rows,r=>r.retained),bothWithMaterialSameTick:count(rows,r=>r.co.length),
    singleSite:single.length,atLeastOneRoll:exposed.length,
    exposedPaid:count(exposed,r=>r.built),exposedKeptMaterial:count(exposed,r=>r.retained),
    childReproduced:count(rows,r=>reproduced(r.child)),
    childProducedReproducer:count(rows,r=>r.child.children.some(reproduced)),
    passedOnSite:count(rows,r=>r.following),passedOnSameRate:count(rows,r=>r.sameRate.length),
    paidBeforeSameRatePaidAgain:count(rows,r=>r.paidBeforeNext),
    paidAndSameRatePaidAgain:count(rows,r=>r.built&&r.laterPaid.length)};
}

function current(b,index,tick) {
  const {work,...shape}=b.views.get(tick);
  return {id:b.id,born:b.born,gen:b.gen,site:b.sites[index].id,rate:b.sites[index].rate,
    ...shape,...work[index]};
}
function examples(rows) {
  return rows.filter(r=>r.changed&&r.co.length).flatMap(r=>r.co.map(tick=>({
    tick,route:r.child.route,otherParent:r.child.frame,at:r.child.at,
    parent:current(r.source,r.j,tick),child:current(r.child,r.i,tick),
    otherwiseSameInstruction:r.onlyRateWithinOp,sameProfileRates:r.sameProfileRates,
    nextWithSameRate:r.sameRate,nextPaid:r.laterPaid})));
}

// Count inherited preferences even when the receiving frame lacks the
// required joints. Activation and actual payments require solver records.
function jointPreferences(rows) {
  const result={new:0,lost:0,unchanged:0,rowOnly:0,angleOnly:0,both:0};
  for (const {child,source,i,j} of rows) {
    const a=source.sites[j].mount, b=child.sites[i].mount;
    if (!a && !b) continue;
    if (!a) result.new++;
    else if (!b) result.lost++;
    else if (a.angle===b.angle && a.row===b.row) result.unchanged++;
    else if (a.angle===b.angle) result.rowOnly++;
    else if (a.row===b.row) result.angleOnly++;
    else result.both++;
  }
  return result;
}

export function siteCensus(input,{includeExamples=false,checkPollen=false}={}) {
  const samples=input.slice().sort((a,b)=>a.tick-b.tick),end=samples.at(-1);
  assert(samples.length&&[162,163,164,165,166].includes(end.rules));
  const children=cohort(samples),rows=matches(children);
  const mapped=children.filter(b=>b.source),primary=rows.filter(r=>known(r.source));
  let checked=0;
  if(checkPollen){
    assert(samples.every(s=>s.mutation===end.mutation),'Changed mutation settings');
    for(const child of mapped)checked+=checkCross(end,child);
  }
  const routes={};
  for(const route of ['direct','bearer','pollen']){
    const offspring=children.filter(b=>b.route===route),eligible=offspring.filter(b=>b.source);
    routes[route]={sampled:offspring.length,withProgramParent:eligible.length,
      parentSeenAlive:count(eligible,b=>known(b.source)),
      ...tallies(rows.filter(r=>r.child.route===route))};
  }
  const totalSites=xs=>xs.reduce((n,b)=>n+b.sites.length,0);
  const comparable=rows.filter(r=>r.changed);
  return {seed:end.seed,scale:end.scale,rules:end.rules,ticks:samples.map(s=>s.tick),
    admissions:end.births,observed:children.length,programParentKnown:mapped.length,
    fromLiving:count(mapped,b=>known(b.source)),pollenChecks:checked,
    referenceSites:totalSites(mapped.map(b=>b.source)),childSites:totalSites(mapped),
    fresh:mapped.reduce((n,b)=>n+count(b.sites,s=>s.id&&owner(s.id,b.id)),0),
    freshCopies:mapped.reduce((n,b)=>n+count(b.sites,s=>s.id&&owner(s.id,b.id)&&s.copied),0),
    ambiguous:mapped.reduce((n,b)=>n+count(b.sites,s=>b.genes.get(s.id)==null||
      (!owner(s.id,b.id)&&b.source.genes.get(s.id)==null)),0),
    ...(end.rules>=164&&{joints:jointPreferences(rows)}),
    bodyToBody:tallies(primary),routes,all:tallies(rows),changed:tallies(comparable),
    upward:tallies(comparable.filter(r=>r.rate>r.old)),downward:tallies(comparable.filter(r=>r.rate<r.old)),
    ...(includeExamples&&{examples:examples(comparable)})};
}
