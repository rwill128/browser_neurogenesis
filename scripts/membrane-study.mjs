// node scripts/membrane-study.mjs SOURCE.ngz TICKS FRESH_DIR [EXPECTED_END.ngz]
// Local quotes on the observed state, not a replay with the genes removed.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {pathToFileURL} from 'node:url';
import {createGunzip} from 'node:zlib';
import {replayWorld} from './grip-exposure.mjs';

// Playwright serializes this function alone. Never write a cell or body.
// Native payment functions run on detached scalar records. Later links
// in a tick see the actual effects of earlier links, never their quotes.
export async function observeMembranes(w,{ticks,parallel=true}) {
  if(w.rules!==162 || !Number.isSafeInteger(ticks) || ticks<1)throw Error('Expected R162 and positive ticks');
  const base=parallel?'./':'../sim-server/public/';
  const {MAX_CONDUCTANCE,surfaceOpenness}=await import(base+'full-sim/js/classes/claspGenes.mjs');
  const {poreGate,washGate,validResponse}=await import(base+'full-sim/js/classes/membraneResponse.mjs');
  const {tissueActivity}=await import(base+'full-sim/js/classes/dyeChemistry.mjs');
  const {recognition,exchange,scrub}=await import(base+'full-sim/js/engine/clasps.mjs');
  const {tissueName}=await import(base+'observatory/tissues.mjs');
  const grid=w.state.spatialGrid,water=w.state.fluidField;
  if(grid.omitClasp||grid.omitExchange||grid.omitCleaning)throw Error('Grip treatment active');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Missing parallel water');
  }
  const from=w.tick,sites=[],episodes=[],siteIds=new WeakMap(),links=new WeakMap(),undo=[];
  const injuries=new Map(),woundedSites=new Map(),epsilon=1e-12;
  const check=(ok,m)=>{if(!ok)throw Error(m+' at '+w.tick)};
  const near=(x,y)=>Math.abs(x-y)<1e-9;
  function hook(name,f){
    const desc=Object.getOwnPropertyDescriptor(grid,name),prior=grid[name];
    Object.defineProperty(grid,name,{configurable:true,value:function(...args){
      f(...args);
      return prior?.apply(this,args);
    }});
    undo.push(()=>desc?Object.defineProperty(grid,name,desc):delete grid[name]);
  }
  function site(b,p){
    if(!siteIds.has(p)){
      check(validResponse(p),'Invalid membrane');
      siteIds.set(p,sites.length);
      sites.push({body:b.id,root:b.lineageRootId,parent:b.parentBodyId??null,donor:b.pollenParentId??null,
        generation:b.generation,born:b.observation.tick,seen:w.tick,cells:b.massPoints.length,
        slot:b.massPoints.indexOf(p)+1,locus:p.policyOrigin,role:tissueName(p),grabber:!!p.canBeGrabber,
        permeability:p.permeability,cleaning:p.cleaning,poreBias:p.poreBias,washBias:p.washBias});
    }
    return siteIds.get(p);
  }
  function kin(a,b){
    const recent=x=>new Set([x.id,x.parentBodyId,x.pollenParentId,
      ...(x.observation.ancestors??[]).map(r=>r.id)].filter(Number.isSafeInteger));
    const shared=recent(a);
    return {sameRoot:Number.isSafeInteger(a.lineageRootId)&&a.lineageRootId===b.lineageRootId,
      overlap:[...recent(b)].some(id=>shared.has(id))};
  }
  function remember(map,key,hit){
    const prev=map.get(key);
    map.set(key,{last:hit,prior:prev?.last.tick===w.tick?prev.prior:prev?.last});
  }
  const earlier=x=>x?.last.tick===w.tick?x.prior:x?.last;
  // A payer may have been wounded on another cell or by another weapon
  // of the same partner. Strictly earlier wounds only, since load.
  function history(i,j){
    const exact=woundedSites.get(j+'/'+i),pair=injuries.get(sites[j].body+'/'+sites[i].body);
    const direct=earlier(exact),other=earlier(pair);
    return {kind:direct?'site':other?'body':pair?'sameTickOnly':'none',hit:direct??other??pair?.last};
  }
  function metric(){
    return {funded:0,paid:0,affected:0,baseline:0,actual:0,largest:null};
  }
  function direction(i,j){
    return {i,j,wash:metric(),flow:{...metric(),senderEffect:0,receiverEffect:0},history:{}};
  }
  function count(d,kind,baseline,actual,detail){
    check(Number.isFinite(actual)&&Number.isFinite(baseline)&&actual>=0&&actual<=baseline+epsilon,'Invalid quote');
    if(!(baseline>0))return;
    const m=d[kind],h=history(d.i,d.j);
    const row=d.history[h.kind]??={wash:metric(),flow:metric()};
    const delta=baseline-actual;
    for(const x of [m,row[kind]]){
      x.funded++;
      if(actual>0)x.paid++;
      if(delta>epsilon)x.affected++;
      x.baseline+=baseline;
      x.actual+=actual;
    }
    if(delta>epsilon&&(!m.largest||delta>m.largest.delta))
      m.largest={tick:w.tick,baseline,actual,delta,...detail,...h};
    if(h.hit&&actual>0&&!row[kind].firstPayment)
      row[kind].firstPayment={tick:w.tick,baseline,actual,...h};
  }
  function episode(r,a,p,b,q){
    let e=links.get(r);
    if(!e){
      const i=site(a,p),j=site(b,q);
      e={first:w.tick,last:w.tick-1,heldAtLoad:r.age>1,openingAge:r.age,...kin(a,b),forward:direction(i,j),
        backward:direction(j,i),reversals:0,opportunityReversals:0,afterPaymentFlips:0};
      links.set(r,e);episodes.push(e);
    }
    check(e.last===w.tick-1 && e.forward.i===siteIds.get(p)&&e.forward.j===siteIds.get(q),'Reused connection');
    e.last=w.tick;
    return e;
  }
  const fill=(a,p)=>p.localReserve/(a.currentMaxEnergy/a.massPoints.length);
  function opening(a,p,q,match){
    const gate=washGate(a,p);
    function quote(factor){
      if(!p.cleaning)return {cost:0,amount:0};
      const body={creatureEnergy:a.creatureEnergy,energyCostFromBaseNodes:0};
      const point={radius:p.radius,localReserve:p.localReserve,cleaning:p.cleaning};
      const target={radius:q.radius,dyeLoad:q.dyeLoad,toxinLoad:q.toxinLoad,venomLoad:q.venomLoad,fouling:q.fouling};
      const amount=scrub(body,point,target,match*factor,1/60,tissueActivity(p));
      return {cost:body.energyCostFromBaseNodes,amount};
    }
    const actual=quote(gate);
    return {gate,fill:fill(a,p),local:p.localReserve,energy:a.creatureEnergy,charge:a.energyCostFromBaseNodes,
      actual,baseline:gate===1?actual:quote(1)};
  }
  function balance(a,p){
    return {localReserve:p.localReserve,poreBias:p.poreBias,creatureEnergy:a.creatureEnergy,
      currentMaxEnergy:a.currentMaxEnergy,massPoints:{length:a.massPoints.length}};
  }
  function settleWash(d,t,observed){
    check(observed===t.actual.amount,'Scrub quote');
    count(d,'wash',t.baseline.cost,t.actual.cost,{gate:t.gate,fill:t.fill,local:t.local});
  }
  function track(e,key,series,amount){
    if(!amount)return;
    const sign=Math.sign(amount);
    if(e[key]&&e[key]!==sign){
      e[series]++;
      e[series+'First']??=w.tick;
    }
    e[key]=sign;
  }
  let pending;
  function settle(r,a,p,b,q){
    const t=pending;
    check(t?.p===p&&t.q===q&&t.x&&t.y,'Missing settlement');
    pending=null;
    const e=episode(r,a,p,b,q);
    settleWash(e.forward,t.ab,r.scrubB);
    settleWash(e.backward,t.ba,r.scrubA);
    const {x,y}=t;
    const c=MAX_CONDUCTANCE*Math.sqrt(p.permeability*q.permeability)*r.match*t.reverse*
      (1-.7*r.tension)*t.open[0]*t.open[1];
    const gate=poreGate(x,x,y,y);
    check(c*gate===r.conductance,'Conductance quote');
    // Native exchange applies local stock, body stock, destination room
    // and representability checks, including when a gate masks all flow.
    const quote=k=>exchange({...x},{...x},{...y},{...y},c*k);
    check(quote(gate)===r.flow,'Flow quote');
    const base=gate===1?r.flow:quote(1);
    if(!base)return;
    const d=base>0?e.forward:e.backward;
    const forward=base>0;
    const source=forward?x:y,target=forward?y:x;
    // Marginals can overlap. Neither is an allocation of the joint effect.
    const sourceGate=1+Math.min(0,source.poreBias),targetGate=1-Math.max(0,target.poreBias);
    const sent=Math.abs(r.flow),available=Math.abs(base);
    const sender=sourceGate===1?0:Math.abs(quote(targetGate))-sent;
    const receiver=targetGate===1?0:Math.abs(quote(sourceGate))-sent;
    d.flow.senderEffect+=sender;
    d.flow.receiverEffect+=receiver;
    count(d,'flow',available,sent,{gate,sender,receiver,sourceFill:fill(source,source),
      targetFill:fill(target,target),room:target.currentMaxEnergy-target.creatureEnergy});
    track(e,'lastOpportunity','opportunityReversals',base);
    track(e,'lastFlow','reversals',r.flow);
    if((t.ab.fill-t.ba.fill)*base<0)e.afterPaymentFlips++;
  }
  try{
    hook('observePartnerWound',(a,b,p,q,removed,credited,thorn)=>{
      if(!(removed>0)||a===b)return;
      const weapon=site(a,p),victim=site(b,q);
      const hit={tick:w.tick,weapon,victim,removed,credited,thorn};
      remember(injuries,a.id+'/'+b.id,hit);
      remember(woundedSites,weapon+'/'+victim,hit);
    });
    hook('omitCleaning',(a,b,p,q)=>{
      check(!pending,'Abandoned contact');
      const reverse=recognition(q,p,water);
      pending={p,q,reverse,open:[surfaceOpenness(p),surfaceOpenness(q)],
        ab:opening(a,p,q,recognition(p,q,water)),ba:opening(b,q,p,reverse)};
    });
    hook('omitExchange',(a,b,p,q)=>{
      const t=pending;
      check(t?.p===p&&t.q===q,'Wrong exchange');
      for(const [body,point,c] of [[a,p,t.ab],[b,q,t.ba]]){
        const cost=c.actual.cost;
        check(near(c.local-point.localReserve,cost)&&near(c.energy-body.creatureEnergy,cost)&&
          near(body.energyCostFromBaseNodes-c.charge,cost),'Wash debit');
      }
      t.x=balance(a,p);t.y=balance(b,q);
    });
    hook('observeClasp',settle);
    for(let n=0;n<ticks;n++){
      w.step();
      check(!pending,'Unsettled contact');
      if(parallel){await w.fluid.settled();check(w.fluid.solver,'WebGPU lost')}
    }
    return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,sites,episodes};
  }finally{for(const f of undo.reverse())f()}
}

// Each funded flow is counted once, on the sending side. A wash is
// counted on the cleaner's side. Prices and flows are both energy units.
// Site identities are local to this file. Locus and slot are descriptors,
// never sufficient to infer descent or continued attachment.
export function membraneReport(raw) {
  const {sites,episodes}=raw;
  const metrics=()=>({funded:0,paid:0,affected:0,baseline:0,actual:0,withheld:0});
  const bin=()=>({flow:metrics(),wash:metrics()});
  const total=bin(),kin={},history={},roles={},opportunities=new Map();
  const strong={wash:[],flow:[],prior:[],reversal:[],oppositeNet:[]};
  const both={funded:0,paid:0,opportunityReversals:0,reversals:0,afterPaymentFlips:0,
    oppositeNet:0,differentNoKnownOverlapOppositeNet:0};
  let carried=0,contacts=0,senderEffect=0,receiverEffect=0;
  const payers=new Map();
  function add(m,v,d){
    for(const k of ['funded','paid','affected','baseline','actual'])m[k]+=v[k];
    m.withheld+=v.baseline-v.actual;
    if(!v.paid)return;
    if(!payers.has(m))payers.set(m,{directedEpisodes:0,bodies:new Set(),directedPairs:new Set(),cells:new Set()});
    const p=payers.get(m);
    p.directedEpisodes++;
    p.bodies.add(sites[d.i].body);
    p.directedPairs.add(sites[d.i].body+'/'+sites[d.j].body);
    p.cells.add(d.i);
  }
  function rank(key,score,row){
    if(!(score>1e-12))return;
    const list=strong[key];
    list.push({score,...row});
    list.sort((a,b)=>b.score-a.score);
    if(list.length>5)list.pop();
  }
  function masks(id){
    if(!opportunities.has(id))opportunities.set(id,{funded:0,paid:0});
    return opportunities.get(id);
  }
  for(const [episode,e] of episodes.entries()){
    if(e.heldAtLoad)carried++;
    contacts+=e.last-e.first+1;
    const group=(e.sameRoot?'same':'different')+(e.overlap?'WithOverlap':'NoKnownOverlap');
    for(const d of [e.forward,e.backward]){
      const row={episode,first:e.first,last:e.last,heldAtLoad:e.heldAtLoad,group,
        payer:sites[d.i],partner:sites[d.j]};
      for(const kind of ['wash','flow']){
        const m=d[kind];
        if(!m.funded)continue;
        add(total[kind],m,d);
        add((kin[group]??=bin())[kind],m,d);
        add((roles[sites[d.i].role]??=bin())[kind],m,d);
        rank(kind,m.baseline-m.actual,{...row,...m});
        for(const [key,h] of Object.entries(d.history)){
          if(!h[kind].funded)continue;
          add((history[key]??=bin())[kind],h[kind],d);
          if(kind==='wash' && (key==='site'||key==='body'))
            rank('prior',h.wash.actual,{...row,kind:key,after:h.wash});
        }
      }
      senderEffect+=d.flow.senderEffect;
      receiverEffect+=d.flow.receiverEffect;
      for(const k of ['paid','funded']){
        if(!d.flow[k])continue;
        masks(d.i)[k]|=1;
        masks(d.j)[k]|=2;
      }
    }
    if(e.opportunityReversals)both.funded++;
    if(e.reversals)both.paid++;
    for(const k of ['reversals','opportunityReversals','afterPaymentFlips'])both[k]+=e[k];
    if(e.opportunityReversals){
      const forward=e.forward.flow,backward=e.backward.flow;
      const row={episode,first:e.first,last:e.last,heldAtLoad:e.heldAtLoad,group,
        a:sites[e.forward.i],b:sites[e.forward.j],forward:e.forward.flow,backward:e.backward.flow,
        reversals:e.reversals,firstReversal:e.reversalsFirst,opportunityReversals:e.opportunityReversals};
      rank('reversal',Math.min(forward.baseline,backward.baseline),row);
      const quoted=forward.baseline-backward.baseline,actual=forward.actual-backward.actual;
      if(quoted*actual<0 && Math.min(Math.abs(quoted),Math.abs(actual))>1e-12){
        both.oppositeNet++;
        if(!e.sameRoot&&!e.overlap)both.differentNoKnownOverlapOppositeNet++;
        rank('oppositeNet',Math.abs(quoted-actual),{...row,quoted,actual});
      }
    }
  }
  for(const [metric,p] of payers){
    metric.payers={directedEpisodes:p.directedEpisodes,directedPairs:p.directedPairs.size,
      bodies:p.bodies.size,cells:p.cells.size};
  }
  const cells={};
  for(const k of ['funded','paid']){
    const values=[...opportunities.values()].map(x=>x[k]);
    cells[k]={any:values.filter(Boolean).length,both:values.filter(x=>x===3).length};
  }
  return {seed:raw.seed,scale:raw.scale,rules:raw.rules,from:raw.from,to:raw.to,
    contacts,episodes:episodes.length,carried,cells,both,total,senderEffect,receiverEffect,
    history,kin,roles,strong};
}

async function digest(file){
  const hash=createHash('sha256');
  await pipeline(createReadStream(file),createGunzip(),hash);
  return hash.digest('hex');
}
export async function verifyMembranes(dir,expected,raw){
  const save=(name,obj)=>writeFile(join(dir,name+'.json'),JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
  if(expected){
    const endpoint={tick:raw.to,replay:await digest(join(dir,'end.ngz')),expected:await digest(expected)};
    await save('endpoint',endpoint);
    assert.equal(endpoint.replay,endpoint.expected,'Observed replay differs from original archive');
  }
  const report=membraneReport(raw);
  await save('summary',report);
  console.log(raw.seed,raw.from,raw.to,report.total,report.both,expected?'archive matched':'unverified');
}
async function main([source,n,dir,expected,...rest]){
  const ticks=Number(n);
  if(!source||!dir||rest.length||!Number.isSafeInteger(ticks)||ticks<1)
    throw Error('Expected SOURCE.ngz TICKS FRESH_DIR [EXPECTED_END.ngz]');
  await mkdir(dir);
  const raw=await replayWorld(source,observeMembranes,{ticks},join(dir,'end.ngz'));
  await writeFile(join(dir,'raw.json'),JSON.stringify(raw),{flag:'wx'});
  await verifyMembranes(dir,expected,raw);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
