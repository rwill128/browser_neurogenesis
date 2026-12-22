// Offline census for one R167 world. Read from each full archive, never
// restore a solver. Count each body and (body, locus) only once across saves.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readSample} from '../node-harness/siteSamples.mjs';
import {tissueName} from '../sim-server/public/observatory/tissues.mjs';
import {expressedRenewal,withinRenewalBudget,mutateRenewalBias} from '../sim-server/public/full-sim/js/classes/renewal.mjs';
import {organismDraws} from '../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import config from '../sim-server/public/full-sim/js/config.js';

const count=(xs,f)=>xs.filter(f).length;
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
const index=xs=>new Map(xs.map(x=>[x.key,x]));
const hasBias=b=>b.plan.some(p=>p.bias!==0);

export function inspectBias(b,row){
  delete row.ages;
  delete row.sites;
  const plan=b.blueprintPoints.map(p=>({key:p.policyLocus,bias:p.renewalBias,tissue:tissueName(p)}));
  const genes=index(plan);
  assert(genes.size===plan.length&&plan.every(p=>/^locus\/\d+\/\d+$/.test(p.key)&&Number.isFinite(p.bias)&&Math.abs(p.bias)<=1));
  row.plan=plan;
  if(!row.view)return; // A frozen gamete is evidence of the plan only.
  row.imported=b.alleleSource?.loci??[];
  const base=b.surfaceGenes.renewal, cost=b.energyCostFromRenewal??0;
  const cells=[];
  for(const p of b.massPoints){
    const gene=genes.get(p.policyOrigin);
    if(!gene)continue; // Postnatal outgrowths have different material addresses.
    assert.equal(p.renewalBias,gene.bias,'Living point differs from germline');
    if(!gene.bias)continue;
    const {ageTicks:age,maxAgeTicks:life,renewedTicks:paid=0}=p;
    const strength=expressedRenewal(base,gene.bias);
    assert(age-paid<life&&paid>=0&&withinRenewalBudget(age,life,strength,paid));
    if(paid)assert(cost>0);
    // Neutral ceiling assumes full power and unlimited spare material. A
    // cell can exceed it for paid work without yet depending on it to live.
    cells.push({key:gene.key,tissue:tissueName(p),age,life,paid,wear:age-paid,strength,
      oldEnough:(age-1)*5>3*life,exceedsNeutral:!withinRenewalBudget(age,life,base,paid),
      requiresBias:age>life&&!withinRenewalBudget(age,life,base,age-life)});
  }
  assert.equal(index(cells).size,cells.length);
  const {n,region,offspring}=row.view;
  row.view={n,region,offspring,base,cost,cells};
}

export const readBias=path=>readSample(path,inspectBias,inspectBias);

function collect(samples){
  const people=new Map(),snapshots=[];
  let tick=-1,births=0;
  for(const s of samples){
    assert(s.rules===167&&s.tick>tick&&s.births>=births,'Expected consecutive archives from one R167 world');
    for(const k of ['seed','scale','habitat','controller'])assert.equal(s[k],samples[0][k]);
    tick=s.tick;births=s.births;
    for(const {view,plan,id,...origin} of [...s.bodies,...s.donors]){
      const b=people.get(id)??{id,plan,genes:index(plan),history:[],children:[]};
      assert.deepEqual(plan,b.plan,'Germline changed within life');
      people.set(id,b);
      if(!view)continue;
      const prev=b.history.at(-1);
      if(prev){
        assert.deepEqual(origin,b.origin);
        assert(prev.tick<tick&&view.base===prev.base&&prev.cost<=view.cost);
      }
      b.origin=origin;
      b.history.push({...view,tick});
    }
    snapshots.push({tick,living:s.bodies.length,carriers:count(s.bodies,hasBias),
      paid:count(s.bodies,b=>b.view.cells.some(p=>p.paid>0)),
      requiresBias:count(s.bodies,b=>b.view.cells.some(p=>p.requiresBias))});
  }
  const observed=[...people.values()].filter(b=>b.history.length).sort((a,b)=>a.id-b.id);
  for(const b of observed){
    const {parent,donor}=b.origin;
    if(parent==null)assert(!hasBias(b),'Expected neutral founders');
    for(const id of [parent,donor])people.get(id)?.children.push(b);
  }
  return {people,observed,snapshots};
}

// The frame provides the named organ except on copied tracts. The seed
// bearer may supply either part. The pollen clock starts at release.
function source(o,key){
  if(o.donor==null)return {route:'direct',source:o.parent,at:o.born};
  assert([o.parent,o.donor].includes(o.frame)&&o.release!=null&&o.release<=o.conceived&&o.conceived<=o.born);
  const imported=o.imported.includes(key);
  const pollen=(o.frame===o.donor)!==imported;
  return {route:pollen?'pollen':'bearer',source:pollen?o.donor:o.parent,at:pollen?o.release:o.conceived,imported};
}

// Seed conceptions have their own draw address. Direct siblings share a
// sequence including rejected or unsampled children and cannot be checked.
function checkSeed(o,entries,draws,mutation){
  const rows=[...entries.values()];
  // Mutation draws do not depend on the starting value. Preserve the slot
  // and its draws for each unknown site, but test only known predecessors.
  const blueprintPoints=rows.map(r=>({renewalBias:r.before??0}));
  mutateRenewalBias({blueprintPoints,massPoints:rows.map(()=>({}))},
    config.MUTATION_RATE_PERCENT*(mutation/100),draws.fertilize(o.donor,o.release).renewalBias);
  for(const [i,r] of rows.entries())if(r.before!=null){
    assert.equal(r.bias,blueprintPoints[i].renewalBias,'Bias discrepancy at #'+r.id+' '+r.key);
    r.checked=true;
  }
}

function lineage(children,people,draws,mutation){
  const edges=[],byBody=new Map();
  for(const b of children){
    const entries=new Map();
    byBody.set(b.id,entries);
    for(const {key,bias} of b.plan){
      const fresh=key.startsWith('locus/'+b.id+'/');
      const transfer=fresh?{route:'newSlot'}:source(b.origin,key),p=people.get(transfer.source);
      const before=p?.genes.get(key)?.bias;
      const branch=fresh?'newSlot':!p?'unknownParent':before==null?'missingSlot':
        before===bias?(bias?'retained':'neutral'):!before?'fromZero':!bias?'toZero':'changed';
      const row={id:b.id,key,bias,before,branch,...transfer,frozenOnly:!!p&&!p.history.length};
      entries.set(key,row);
      edges.push(row);
      if(!bias)continue;
      row.born=b.origin.born;
      if(!fresh&&b.origin.donor!=null){
        const other=transfer.route==='pollen'?b.origin.parent:b.origin.donor;
        row.alternative=people.get(other)?.genes.get(key)?.bias;
      }
      const seen=b.history.flatMap(v=>v.cells.filter(c=>c.key===key).map(c=>({...c,tick:v.tick,base:v.base,bodyCost:v.cost})));
      row.last=seen.at(-1);
      row.aboveNeutral=seen.find(v=>v.exceedsNeutral);
      row.firstPaid=seen.find(v=>v.paid>0)?.tick;
      row.transfers=[];
      if(branch==='retained'){
        const prior=byBody.get(p.id)?.get(key);
        row.inheritedLinks=(prior?.inheritedLinks??0)+1;
        if(prior){
          prior.transfers.push({id:b.id,route:transfer.route,at:transfer.at,paid:row.firstPaid});
          row.sourcePaid=prior.firstPaid;
          row.origin=prior.origin;
        }
      }else if(branch==='fromZero'||branch==='changed')row.origin=b.id;
    }
    if(draws&&b.origin.donor!=null)checkSeed(b.origin,entries,draws,mutation);
  }
  return edges;
}

function geneCounts(xs){
  const biased=xs.filter(x=>x.bias!==0);
  return {loci:xs.length,biased:biased.length,newSlot:count(xs,x=>x.branch==='newSlot'),
    unknownParent:count(xs,x=>x.branch==='unknownParent'),missingSlot:count(xs,x=>x.branch==='missingSlot'),
    comparable:count(xs,x=>x.before!=null),imported:count(xs,x=>x.imported),
    frozenOnly:count(xs,x=>x.frozenOnly),fromZero:count(xs,x=>x.branch==='fromZero'),
    changed:count(xs,x=>x.branch==='changed'),toZero:count(xs,x=>x.branch==='toZero'),
    retained:count(xs,x=>x.branch==='retained'),checked:count(xs,x=>x.checked),material:count(biased,x=>x.last),
    oldEnough:count(biased,x=>x.last?.oldEnough),paid:count(biased,x=>x.firstPaid!=null),
    exceedsNeutral:count(biased,x=>x.aboveNeutral),requiresBias:count(biased,x=>x.last?.requiresBias),
    inheritedAtLeastTwice:count(biased,x=>x.inheritedLinks>=2),
    retainedOverDifferentAlternative:count(biased,x=>x.inheritedLinks&&x.alternative!=null&&x.bias!==x.alternative),
    passed:count(biased,x=>x.transfers.length),passedToPaid:count(biased,x=>x.transfers.some(t=>t.paid!=null)),
    bothPaid:count(biased,x=>x.firstPaid!=null&&x.sourcePaid!=null),
    paidBeforeTransferAndChildPaid:count(biased,x=>x.firstPaid!=null&&x.sourcePaid<x.at)};
}

// Enroll once on first live observation; eligibility depends only on
// whether the archive at +lag exists. Energy deltas require two live views.
function follow(bodies,samples,lag){
  const ticks=new Set(samples.map(s=>s.tick));
  const pairs=bodies.map(b=>[b.history[0],b.history.find(v=>v.tick===b.history[0].tick+lag)])
    .filter(([a])=>ticks.has(a.tick+lag));
  const live=pairs.filter(([,z])=>z);
  return {observed:bodies.length,bodyRenewalAtLastSight:sum(bodies,b=>b.history.at(-1).cost),
    withObservedChild:count(bodies,b=>b.children.length),
    withObservedReproducingChild:count(bodies,b=>b.children.some(c=>c.children.length||c.history.at(-1).offspring)),
    eligible:pairs.length,aliveLater:live.length,renewalCostChangeAmongSurvivors:sum(live,([a,z])=>z.cost-a.cost),
    survivorOffspringIncrease:sum(live,([a,z])=>z.offspring-a.offspring)};
}

export function renewalBias(input,{lag=3000,limit=8,checkSeeds=false}={}){
  const samples=input.slice().sort((a,b)=>a.tick-b.tick),end=samples.at(-1);
  assert(end&&Number.isSafeInteger(lag)&&lag>0&&Number.isSafeInteger(limit)&&limit>=0);
  const {people,observed,snapshots}=collect(samples);
  const children=observed.filter(b=>b.origin.parent!=null),carriers=children.filter(hasBias);
  if(checkSeeds)assert(Number.isFinite(end.mutation)&&samples.every(s=>s.mutation===end.mutation));
  const edges=lineage(children,people,checkSeeds&&organismDraws(end.seed),end.mutation);
  const innovations=edges.filter(r=>r.branch==='fromZero'||r.branch==='changed');
  const rank=r=>8*!!r.last?.requiresBias+4*!!r.aboveNeutral+
    2*r.transfers.some(t=>t.paid!=null)+Number(r.firstPaid!=null);
  const examples=xs=>xs.filter(r=>r.bias!==0).sort((a,b)=>rank(b)-rank(a)||a.id-b.id).slice(0,limit);
  return {seed:end.seed,scale:end.scale,rules:end.rules,snapshots,admissions:end.births,
    sampledChildren:children.length,carrierBodies:carriers.length,innovationBodies:new Set(innovations.map(x=>x.id)).size,
    all:geneCounts(edges),routes:Object.fromEntries(['direct','bearer','pollen'].map(route=>
      [route,geneCounts(edges.filter(x=>x.route===route))])),
    innovations:geneCounts(innovations),inherited:geneCounts(edges.filter(r=>r.branch==='retained')),
    positive:geneCounts(edges.filter(r=>r.bias>0)),negative:geneCounts(edges.filter(r=>r.bias<0)),
    followUp:{lag,carriers:follow(carriers,samples,lag),neutral:follow(children.filter(b=>!hasBias(b)),samples,lag)},
    examples:{innovations:examples(innovations),transmissions:examples(edges.filter(r=>r.branch==='retained')),
      pollen:examples(edges.filter(r=>r.route==='pollen'&&r.branch==='retained'))}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const samples=[];
  const args=process.argv.slice(2);
  for(const file of args)if(file!=='--check-seeds')samples.push(await readBias(file));
  if(!samples.length)throw Error('Expected R167 checkpoints for one world');
  console.log(JSON.stringify(renewalBias(samples,{checkSeeds:args.includes('--check-seeds')}),null,2));
}
