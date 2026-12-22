// First attached tick only. No later duration, eligible-link totals,
// peak, eventual payment or final roster determines matching.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {completeWashBlocks,washExposure} from '../node-harness/washExposure.mjs';
import {recognition} from '../sim-server/public/full-sim/js/engine/clasps.mjs';
import {join} from 'node:path';
import {readSample} from '../node-harness/siteSamples.mjs';
import {tissueActivity,dyeTarget} from '../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';

// Read actual living sites from the last saved state strictly before contact.
// No outcome or later changes to the grip can affect these covariates.
async function previous(folder,h,tick){
  const bodies=new Map();
  const sample=await readSample(join(folder,'tick-'+tick+'.ngz'),b=>{
    const sites=[];
    for(const p of b.massPoints)if(p.cleaning>0){
      const {signature,preference,selectivity}=p;
      const dye=p.dyeLoad??0,load=dye+(p.fouling??0)+(p.venomLoad??0)+(p.toxinLoad??0);
      sites.push({signature,preference,selectivity,dye,load,role:dyeTarget(p.nodeType),
        active:tissueActivity(p),energy:p.localReserve??0});
    }
    bodies.set(b.id,{region:b.observation.regionId,n:b.massPoints.length,sites});
  });
  assert.deepEqual([sample.seed,sample.scale,sample.tick,sample.rules],[h.seed,h.scale,tick,h.rules]);
  return bodies;
}

const count=(xs,f)=>xs.filter(f).length;
const avg=(xs,f)=>xs.length?xs.reduce((n,x)=>n+Number(f(x)),0)/xs.length:null;
const within2=(x,y)=>Math.max(x,y)<=2*Math.min(x,y);
const before=t=>Math.floor((t-1)/3000)*3000;
const capacity=b=>b.sites.some(p=>p.active>0&&p.energy>0&&p.load>0);
const impaired=b=>b.sites.some(p=>p.dye>=.08);
// Red dye inhibits photosynthesis. This counts cleaning sites on chloroplasts.
const red=b=>b.sites.some(p=>p.role==='Red');
// One sensitivity analysis excludes the dominant region in the observed seed 1339.
const riskKey=r=>[r.seed,r.stamp,r.region,r.close].join(':');

export function opening(p,prior,stamp,seed){
  assert.equal(stamp,before(p.first),'Use only the preceding archive');
  const a=prior.get(p.a),b=prior.get(p.b);
  if(!stamp||!a?.sites.length||!b?.sites.length||a.region==null||b.region==null)return;
  const ageA=p.first-p.bornA,ageB=p.first-p.bornB;
  assert(ageA>=ageB&&p.bornB<=stamp);
  const pair=[a,b];
  const combos=a.sites.flatMap(x=>b.sites.map(y=>[recognition(x,y),recognition(y,x)]));
  const endpoints=pair.map((q,i)=>({id:i?p.b:p.a,pays:(i?p.washBA:p.washAB)?.first===p.first,
    recognition:avg(combos,d=>d[i]),impaired:impaired(q),loaded:capacity(q),red:red(q),
    age:i?ageB:ageA,n:q.n,coverage:q.sites.length/q.n}));
  return {seed,stamp,first:p.first,a:p.a,b:p.b,ageA,ageB,close:p.close,
    region:pair.map(q=>q.region).sort((x,y)=>x-y).join('/'),
    directions:Number(p.washAB?.first===p.first)+Number(p.washBA?.first===p.first),
    endpoints,coverage:combos.length/(a.n*b.n),shape:Math.sqrt(a.n*b.n),recognition:avg(combos,([x,y])=>Math.sqrt(x*y)),
    loaded:count(pair,capacity),red:count(pair,red),impaired:count(pair,impaired)};
}

// Both endpoints must already have reached the retrospective window at
// the first grip. Do not condition on either surviving the prospective one.
export function windows(row,roster,end,width=600){
  const {a,b,first}=row;
  if(roster[b].born>first-width||first+width>end)return;
  const ids=new Set([...roster[a].children,...roster[b].children]);
  const result={pre:0,post:0,preBoth:0,postBoth:0};
  for(const [name,l,r] of [['pre',first-width,first-1],['post',first+1,first+width]]){
    const parents=new Set();
    for(const id of ids){
      const c=roster[id];
      if(id===a||id===b||(c.release??c.born)<l||c.born>r)continue;
      result[name]++;
      for(const pid of c.parents)if(pid===a||pid===b)parents.add(pid);
    }
    result[name+'Both']=Number(parents.size===2);
  }
  return result;
}

// One-to-one with controls already encountered in the previous 600 ticks
// or on the same tick. Cases processed chronologically. No organism may
// enter any other matched comparison within this analysis of this seed.
export function match(rows,{directions=2,burden=false,history=false,window=false}={}){
  const seen=new Set(),matched=[];
  const disjoint=p=>!seen.has(p.a)&&!seen.has(p.b);
  const groups=Map.groupBy(rows,riskKey);
  const cases=rows.filter(p=>p.directions===directions&&(!window||p.pre!==undefined))
    .sort((p,q)=>p.first-q.first||p.a-q.a||p.b-q.b);
  for(const p of cases){
    if(!disjoint(p))continue;
    let best,distance=Infinity;
    for(const q of groups.get(riskKey(p))){
      if(q.directions||q.first>p.first||p.first-q.first>600||!disjoint(q)||
         q.a===p.a||q.a===p.b||q.b===p.a||q.b===p.b)continue;
      if(!within2(p.ageA,q.ageA)||!within2(p.ageB,q.ageB)||
         !within2(p.shape,q.shape)||!within2(p.coverage,q.coverage))continue;
      if(burden&&(p.loaded!==q.loaded||p.impaired!==q.impaired||p.red!==q.red))continue;
      if(window&&q.pre===undefined||history&&p.pre!==q.pre)continue;
      const d=(p.first-q.first)/600+['ageA','ageB','shape','coverage'].reduce(
        (s,k)=>s+Math.abs(Math.log2(p[k]/q[k])),0);
      if(d<distance||d===distance&&(q.a<best.a||q.a===best.a&&q.b<best.b)){best=q;distance=d}
    }
    if(!best)continue;
    for(const id of [p.a,p.b,best.a,best.b])seen.add(id);
    matched.push({p,q:best});
  }
  return matched;
}

// Same focal organism, two distinct partners. Use only a different,
// earlier first grip at which this focal did not clean that partner.
// The reverse direction is free to pay at either encounter.
export function sameActor(rows,burden=false){
  const directions=rows.flatMap(r=>r.endpoints.map((actor,i)=>({r,actor,target:r.endpoints[1-i]})));
  directions.sort((u,v)=>u.r.first-v.r.first||u.actor.id-v.actor.id||u.target.id-v.target.id);
  const seen=new Set(),pool=new Map(),chosen=[];
  for(const p of directions){
    const {r,actor,target}=p;
    const key=riskKey(r)+'/'+actor.id;
    if(!actor.pays){
      if(!pool.has(key))pool.set(key,[]);
      pool.get(key).push(p);
      continue;
    }
    if(seen.has(actor.id)||seen.has(target.id))continue;
    const controls=(pool.get(key)??[]).filter(q=>q.r.first<r.first&&r.first-q.r.first<=600&&
      !seen.has(q.target.id)&&q.target.id!==target.id&&target.red===q.target.red&&
      within2(actor.age,q.actor.age)&&within2(target.age,q.target.age)&&
      within2(target.n,q.target.n)&&within2(target.coverage,q.target.coverage)&&
      (!burden||target.impaired===q.target.impaired&&target.loaded===q.target.loaded));
    if(!controls.length)continue;
    const q=controls.at(-1);
    for(const id of [actor.id,target.id,q.target.id])seen.add(id);
    chosen.push({p,q});
  }
  const fields={impaired:e=>e.target.impaired,loaded:e=>e.target.loaded,recognition:e=>e.actor.recognition,
    reverse:e=>e.target.recognition};
  return {n:chosen.length,region15:count(chosen,c=>c.p.r.region==='15/15'),
    scores:Object.fromEntries(Object.entries(fields).map(([k,f])=>
      [k,[avg(chosen,c=>f(c.p)),avg(chosen,c=>f(c.q))]])),
    ids:chosen.map(({p,q})=>[p.actor.id,p.target.id,p.r.first,q.target.id,q.r.first])};
}

export function describe(matched){
  const fields={bothImpaired:r=>r.impaired===2,bothLoaded:r=>r.loaded===2,bothRed:r=>r.red===2,
    coverage:r=>r.coverage,recognition:r=>r.recognition,ageB:r=>r.ageB};
  if(matched.length&&matched.every(x=>x.p.pre!==undefined&&x.q.pre!==undefined)){
    Object.assign(fields,{pre:r=>r.pre,post:r=>r.post,preBoth:r=>r.preBoth,postBoth:r=>r.postBoth,
      change:r=>r.post-r.pre});
  }
  const scores=Object.fromEntries(Object.entries(fields).map(([key,f])=>
    [key,[avg(matched,x=>f(x.p)),avg(matched,x=>f(x.q))]]));
  return {n:matched.length,regions:new Set(matched.map(({p})=>p.region)).size,
    region15:count(matched,({p})=>p.region==='15/15'),scores,
    ids:matched.map(({p,q})=>[[p.a,p.b,p.first],[q.a,q.b,q.first]])};
}

export async function survey(folder){
  const h=washExposure(completeWashBlocks(readFileSync(folder+'.log','utf8')));
  const {seed}=h;assert.equal(h.rules,166);
  const rows=[];
  for(const [stamp,pairs] of Map.groupBy(h.pairs,p=>before(p.first))){
    if(!stamp)continue;
    const prior=await previous(folder,h,stamp);
    for(const p of pairs){
      const r=opening(p,prior,stamp,seed);
      if(r)rows.push({...r,...windows(r,h.roster,h.tick)});
    }
  }
  const event=p=>Number(p.washAB?.first===p.first)+Number(p.washBA?.first===p.first);
  const summary={seed,end:h.tick,all:h.pairs.length,observed:rows.length,
    initial:[0,1,2].map(d=>count(h.pairs,p=>event(p)===d)),
    measured:[0,1,2].map(d=>count(rows,p=>p.directions===d)),
    eligible:[0,1,2].map(d=>count(rows,p=>p.pre!==undefined&&p.directions===d)),
    sameActor:sameActor(rows),sameActorBurden:sameActor(rows,true),
    sameActorOutside15:sameActor(rows.filter(r=>r.region!=='15/15'))};
  for(const directions of [1,2]){
    const test=(opts,eligible=rows)=>describe(match(eligible,{directions,...opts}));
    summary[directions===1?'single':'mutual']={archive:test({}),burden:test({burden:true}),
      follow:test({burden:true,window:true}),equalPre:test({burden:true,window:true,history:true}),
      outside15:test({burden:true,window:true},rows.filter(p=>p.region!=='15/15'))};
  }
  return summary;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const studies=[],inputs=process.argv.slice(2);
  if(!inputs.length)throw Error('Provide one or more R166 archive directories with adjacent .log histories');
  for(const folder of inputs)studies.push(await survey(folder));
  console.log(JSON.stringify(studies,null,2));
}
