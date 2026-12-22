// node scripts/replay-wash-site.mjs SOURCE.ngz NATURAL.json CLEANER_SITE TARGET_SITE FRESH_DIR
// Use the physical site IDs from replay-tip, not UI cell numbers. Only
// the ordinary approach is saved. Discard every treated world.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {replayWorld} from './grip-exposure.mjs';
import {replaySupport} from './replay-tip.mjs';

export function chooseWash(r,i,j){
  const cleaner=r.sites?.[i],target=r.sites?.[j];
  if(r.mode!=='natural' || ![i,j].every(Number.isSafeInteger) ||
      !cleaner?.origin || !target?.origin || cleaner.id!==r.id || cleaner.id===target.id)
    throw Error('Expected a natural replay and distinct physical cleaner and target');
  const first=r.washes.find(x=>x.cleaner===i && x.target===j);
  if(!first || !Number.isSafeInteger(first.tick) || !Number.isSafeInteger(r.to) ||
      !(first.tick>r.opening.tick && first.tick<=r.to && first.cost>0 && first.removed>0))
    throw Error('No paid stroke after the opening');
  return {cleaner,target,seed:r.seed,scale:r.scale,from:first.tick-1,to:r.to};
}

// Serialized for Playwright. Identify each cell once on this fork and
// thereafter compare actual references, even across aging or index shifts.
export async function washSite(w,{cleaner,target,seed,scale,from,to,mode,prices,parallel=true}){
  const priced=mode==='priced',silent=priced||mode==='skip';
  if(![161,165,166].includes(w.rules) || w.controller!=='adaptive' || w.seed!==seed || w.scale!==scale || w.tick!==from ||
     !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to<=from ||
     !['natural','inert','skip','priced'].includes(mode))
    throw Error('Expected a matched adaptive R161, R165 or R166 wash fork');
  if(priced ? !Array.isArray(prices)||!prices.length||!(prices[0]>0)||prices.length>to-from||
      Array.from(prices).some(v=>!Number.isFinite(v)||v<0) : prices!==undefined)
    throw Error('Expected one price for every tick of the opening attachment');
  const base=parallel?'./':'../sim-server/public/';
  const {tissueName}=await import(base+'observatory/tissues.mjs');
  const {sampleEnergy}=await import(base+'observatory/energyTrail.mjs');
  const {tissueActivity}=await import(base+'full-sim/js/classes/dyeChemistry.mjs');
  const {lastCellMeal}=await import(base+'full-sim/js/classes/uptake.mjs');
  const {motorFlow}=await import(base+'full-sim/js/classes/motorFlow.mjs');
  const {seedState}=await import(base+'observatory/seed-state.mjs');
  const grid=w.state.spatialGrid,undo=[];
  if(grid.omitCleaning || grid.omitExchange || grid.supportTreatment)throw Error('Intervention already active');
  function locate(s){
    const b=w.living.get(s?.id);
    const points=b?.massPoints.filter(p=>!p.detached && p.policyOrigin===s.origin);
    if(!s?.origin || points?.length!==1 || tissueName(points[0])!==s.role)
      throw Error('Missing or ambiguous physical wash site');
    return [b,points[0]];
  }
  const [a,p]=locate(cleaner),[b,q]=locate(target);
  if(a===b)throw Error('Expected distinct bodies');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const keys=['dyeLoad','venomLoad','toxinLoad','fouling'];
  const left=x=>x===a||x===b;
  const exact=(x,u,y,v)=>x===a&&u===p&&y===b&&v===q;
  const either=(x,u,y,v)=>exact(x,u,y,v)||exact(y,v,x,u);
  const near=(x,y)=>Number.isFinite(x-y)&&Math.abs(x-y)<1e-9;
  function watch(key,read){
    const desc=Object.getOwnPropertyDescriptor(grid,key),prior=grid[key];
    Object.defineProperty(grid,key,{configurable:true,value:function(...args){
      read(...args);
      return prior?.apply(this,args);
    }});
    undo.push(()=>desc?Object.defineProperty(grid,key,desc):delete grid[key]);
  }
  function surface(u){
    return {reserve:u.localReserve,power:u.localPower??1,activity:tissueActivity(u),
      ...Object.fromEntries(keys.map(k=>[k,u[k]??0]))};
  }
  function sample(body,u){
    if(w.living.get(body.id)!==body)return null;
    const data=[];
    sampleEnergy(data,body,body.observation.path.length);
    const [energy,capacity,food,seeds,prey,light,upkeep,motion,gifts,path]=data;
    const meal=lastCellMeal(u);
    // A new arrival or checkpoint has no observed stroke. Copy the
    // settled vector before the next tick reuses the flow object.
    const thrust = w.tick>from && !u.detached && body.massPoints.includes(u) && motorFlow(u);
    return {energy,capacity,food,seeds,prey,light,upkeep,motion,gifts,path,
      growth:body.totalGrowthEnergySpent,investment:body.autonomousInvestment??0,
      lostLight:body.observation.path.lostLight, cells:body.massPoints.length,
      cell:u.detached||!body.massPoints.includes(u)?null:surface(u),
      ...(thrust && { motor:{x:thrust.x,y:thrust.y,effort:u.currentExertionLevel} }),
      meal:meal?.tick===w.tick?meal:undefined};
  }
  const frames=[],grips=[],wounds=[],washes=[],spines=[],venom=[],births=[],sites=[];
  const ids=new WeakMap();
  function site(x,u){
    if(!ids.has(u)){
      ids.set(u,sites.length);
      sites.push({id:x.id,origin:u.policyOrigin,role:tissueName(u),slot:x.massPoints.indexOf(u),first:w.tick});
    }
    return ids.get(u);
  }
  site(a,p);site(b,q);
  const children=new Map(),motes=new Map();
  function seeds(){
    for(const m of w.dispersal.motes){
      if(m.kind!=='seed'||!m.journey||motes.has(m.journey))continue;
      const {parentBodyId:parent,pollenParentId:donor}=seedState(m);
      if([parent,donor].some(id=>id===a.id||id===b.id))
        motes.set(m.journey,{parent,donor,release:m.journey[0],fertilized:m.journey[3]});
    }
  }
  function admitted(child){
    if(!child || child.observation.tick!==w.tick)throw Error('Missing birth');
    const {parentBodyId:parent,pollenParentId:donor}=child,j=child.observation.journey;
    for(const id of new Set([parent,donor]))children.get(id)?.offspring.push(child.id);
    if(![parent,donor].some(id=>id===a.id||id===b.id))return;
    const r={id:child.id,parent,donor:donor??null,tick:w.tick,release:j?.[0]??null,
      fertilized:j?.[3]??null,offspring:[]};
    births.push(r);children.set(r.id,r);
  }
  const geometry=[];
  function sampleBoth(){
    frames.push({tick:w.tick,cleaner:sample(a,p),target:sample(b,q)});
    geometry.push([p,q].map((u,i)=>!frames.at(-1)[i?'target':'cleaner']?.cell?null:
      [u.pos.x,u.pos.y,u.prevPos.x,u.prevPos.y]));
  }
  let pending,first=false,next=w.state.nextSoftBodyId,pollinated=w.dispersal.stats.pollinated;
  let lastPair=from,blocked;
  sampleBoth();seeds();
  try{
    // R161 quotes reciprocal secretions before either acts. After both
    // have paid, the pore solver uses the already quoted conductance.
    watch('omitCleaning',(x,y,u,v)=>{
      if(pending)throw Error('Missing wash settlement');
      if(!either(x,u,y,v))return;
      pending={value:p.cleaning,cell:p.localReserve,body:a.creatureEnergy,
        base:a.energyCostFromBaseNodes,pre:surface(q),cost:0,attempt:0};
      if(silent)p.cleaning=0;
    });
    watch('observeSurfacePulse',(x,u,y,v,added,amount,poison,detail,before,after)=>{
      if(!amount || !(left(x)||left(y)))return;
      const selected=exact(x,u,y,v);
      if(selected){
        if(!pending||pending.attempt)throw Error('Unexpected wash payment');
        pending.cost=detail.cost;pending.attempt=amount;
      }
      // "before/after" and individual load fields describe the solver
      // quote here. Inert exposures are rolled back before transfer.
      // The selected grip's pre/post fields record the actual surface.
      washes.push({tick:w.tick,cleaner:site(x,u),target:site(y,v),attempt:amount,
        removed:selected&&mode==='inert'?0:amount,poison,before,after,...detail});
    });
    watch('omitExchange',(x,y,u,v)=>{
      if(!either(x,u,y,v))return;
      const t=pending;
      if(silent)p.cleaning=t.value;
      // Withhold only the outgoing stroke. A priced replay debits the
      // original paid amounts before exchange, never across a missing
      // contact and never beyond the observed attachment.
      if(priced){
        const cost=prices[w.tick-from-1]??0;
        if(cost>0){
          if(!(p.cleaning>0 && p.localReserve>=cost && a.creatureEnergy>=cost)){
            blocked={tick:w.tick,reason:'unaffordable'};
          }else{
            p.localReserve-=cost;
            a.creatureEnergy-=cost;
            a.energyCostFromBaseNodes+=cost;
            t.cost=cost;
          }
        }
      }
      const loss=keys.reduce((sum,k)=>sum+t.pre[k]-(q[k]??0),0);
      if(!near(loss,t.attempt)||!near(t.cell-p.localReserve,t.cost)||
         !near(t.body-a.creatureEnergy,t.cost)||!near(a.energyCostFromBaseNodes-t.base,t.cost)||
         (!priced && !near(t.cost,t.attempt*2*q.radius*q.radius)))throw Error('Wash budget mismatch');
      // Restore just these bound concentrations. No refund, no change
      // to the other stroke or subsequent pore flow. Native grip counters
      // still describe attempts in the discarded inert branch.
      if(mode==='inert' && t.attempt)for(const k of keys)if(t.pre[k]>0)q[k]=t.pre[k];
      t.post=surface(q);
    });
    watch('observeClasp',(r,x,u,y,v)=>{
      if(!(left(x)||left(y)))return;
      const selected=either(x,u,y,v),t=selected?pending:null;
      if(selected){
        if(!t?.post || (x===a?r.scrubB:r.scrubA)!==t.attempt)throw Error('Missing paired wash receipt');
        if(w.tick===from+1)first=silent?t.attempt===0:t.attempt>0;
        lastPair=w.tick;
        pending=null;
      }
      grips.push({tick:w.tick,anchor:site(x,u),attached:site(y,v),age:r.age,
        flow:r.flow,scrubA:r.scrubA,scrubB:r.scrubB,
        ...(t&&{cost:t.cost,attempt:t.attempt,removed:mode==='inert'?0:t.attempt,
          pre:t.pre,post:t.post,after:surface(q)})});
    });
    watch('observePartnerWound',(x,y,u,v,removed,credited,thorn)=>{
      if(left(x)||left(y))wounds.push({tick:w.tick,weapon:site(x,u),target:site(y,v),removed,credited,thorn});
    });
    // Read at the solver's pre-impact hook. Abrading shell can foul a
    // thorn between computing its puncture and receiving the receipt.
    let tip,preyCell,active;
    watch('omitFangFriction',(x,y,u,v)=>{
      if(!left(x)&&!left(y))return;
      tip=u;preyCell=v;active=tissueActivity(u);
    });
    watch('observeThorn',(x,y,u,v,tooth,load,before,after,paid)=>{
      if(!left(x)&&!left(y))return;
      if(tip!==u||preyCell!==v)throw Error('Missing pre-impact activity');
      spines.push({tick:w.tick,weapon:site(x,u),target:site(y,v),before,after,paid,
        active,work:load?.work??0,penetration:load?.penetration??0});
      tip=preyCell=undefined;
    });
    watch('observeVenom',(x,y,u,v,released,added)=>{
      if(left(x)||left(y))venom.push({tick:w.tick,weapon:site(x,u),target:site(y,v),released,added});
    });
    while(w.tick<to){
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
      if(!first||pending)throw Error('Expected exact opening wash and completed settlements');
      if(priced && w.tick<=from+prices.length && lastPair!==w.tick)
        blocked={tick:w.tick,reason:'detached'};
      // Censor the first unavailable tick. Events earlier in that tick
      // have already run and must not be reported as a complete treatment.
      if(blocked){
        if(w.tick===from+1)throw Error('Cannot pay opening wash price');
        for(const rows of [grips,washes,wounds,spines,venom])
          while(rows.at(-1)?.tick===w.tick)rows.pop();
        break;
      }
      sampleBoth();
      if(w.dispersal.stats.pollinated!==pollinated){seeds();pollinated=w.dispersal.stats.pollinated}
      while(next<w.state.nextSoftBodyId)admitted(w.living.get(next++));
    }
    // After an incomplete tick only events through the previous frame
    // are known. Don't count a death or germination at the censor time.
    for(const child of births)child.alive=blocked?null:w.living.has(child.id);
    const live=new Set(w.dispersal.motes.map(m=>m.journey));
    const seedHistory=Array.from(motes,([journey,row])=>({...row,
      sprout:journey[12]<=frames.at(-1).tick?journey[12]:null,pending:blocked?null:live.has(journey)}));
    return {seed,scale,from,to:frames.at(-1).tick,mode,sites,frames,geometry,washes,grips,wounds,spines,venom,
      births,seedHistory,...(blocked&&{blocked})};
  }finally{
    if(pending&&silent)p.cleaning=pending.value;
    for(const restore of undo.reverse())restore();
  }
}

// Reference JSON has an independent site table. Compare pointers by
// identity within each replay, never by common slot or ordinal alone.
export function verifyLead(raw,lead,from){
  assert.equal(lead.to,from);
  for(const key of ['seed','scale','id','from','opening','mode'])assert.deepEqual(lead[key],raw[key],key);
  assert.deepEqual(lead.sites,raw.sites.filter(s=>s.first<=from));
  for(const key of ['frames','purchases','wounds','spines','venom','washes','grips','births'])
    assert.deepEqual(lead[key],raw[key].filter(e=>e.tick<=from),key+' on approach');
}

export function verifyNatural(raw,i,j,run){
  const {seed,scale,from,to,cleaner,target}=chooseWash(raw,i,j);
  assert.deepEqual([run.seed,run.scale,run.from,run.to,run.mode],[seed,scale,from,to,'natural']);
  for(const [actual,source] of [[run.sites[0],cleaner],[run.sites[1],target]])
    for(const key of ['id','origin','role'])assert.equal(actual[key],source[key],key);
  const ref=k=>raw[k].filter(e=>e.tick>from && e.tick<=to);
  function compare(kind,start,end,fields){
    const pick=(list,a,b)=>list.filter(e=>e[start]===a&&e[end]===b)
      .map(e=>[e.tick,...fields.map(k=>e[k])]);
    assert.deepEqual(pick(run[kind],0,1),pick(ref(kind),i,j),kind+' forward');
    assert.deepEqual(pick(run[kind],1,0),pick(ref(kind),j,i),kind+' reverse');
  }
  compare('washes','cleaner','target',['cost','removed','poison','dyeBefore','dyeAfter','toxin','mucus','before','after']);
  compare('wounds','weapon','target',['thorn','removed','credited']);
  compare('spines','weapon','target',['before','after','paid']);
  compare('venom','weapon','target',['released','added']);
  const links=run.grips.filter(g=>g.attempt!==undefined).map(g=>[g.tick,g.age,g.anchor===0,
    (g.anchor===0?g.flow:-g.flow)||0,g.attempt,g.anchor===0?g.scrubA:g.scrubB]);
  assert.deepEqual(links,ref('grips').filter(g=>g.anchor===i&&g.attached===j || g.anchor===j&&g.attached===i)
    .map(g=>[g.tick,g.age,g.anchor===i,g.sent||0,g.washed,g.receivedWash]),'Exact grip or flow changed');
  const expected=raw.frames.filter(f=>f.tick>=from&&f.tick<=to);
  const frames=run.frames.filter(f=>f.cleaner);
  assert.equal(frames.length,expected.length);
  for(const [n,{tick,cleaner:c}] of frames.entries()){
    const f=expected[n];
    assert.equal(tick,f.tick);
    for(const k of ['energy','capacity','cells'])assert.equal(c[k],f[k],k+' at '+tick);
    for(const k of ['path','growth','light','food','prey'])assert.equal(c[k]-raw.opening[k],f[k],k+' at '+tick);
  }
}

export function reportWash(r){
  const links=r.grips.filter(g=>g.attempt!==undefined);
  const sum=(rows,fn)=>rows.reduce((s,x)=>s+fn(x),0);
  const flow=g=>g.anchor===0?g.flow:-g.flow;
  const shots=r.wounds.filter(e=>e.weapon===1&&e.target===0);
  const other=r.wounds.filter(e=>e.weapon===1&&e.target!==0&&r.sites[e.target].id===r.sites[0].id);
  function budget(side){
    const id=r.sites[side==='cleaner'?0:1].id;
    const start=r.frames[0][side],last=r.frames.findLast(f=>f[side]),end=last[side];
    const own=site=>r.sites[site].id===id;
    const admitted=r.births.filter(x=>x.parent===id||x.donor===id);
    const after=admitted.filter(x=>(x.parent===id?x.fertilized??x.tick:x.release)>r.from);
    const newSeeds=r.seedHistory.filter(x=>x.parent===id&&x.fertilized>r.from);
    return {id,through:last.tick,death:r.frames.find(f=>!f[side])?.tick??null,
      lostCell:r.frames.find(f=>!f[side]?.cell)?.tick??null,opening:start.energy,closing:end.energy,
      // Motion and cleaning are included in upkeep. Growth is part of
      // investment. These are gross counters, not a cash reconciliation.
      ...Object.fromEntries(['food','seeds','light','lostLight','prey','upkeep','motion','growth','investment','gifts','path']
        .map(k=>[k,end[k]-start[k]])),
      washCost:sum(r.washes,w=>own(w.cleaner)?w.cost:0)+
        (r.mode==='priced'&&side==='cleaner'?sum(links,g=>g.cost):0),
      lostToAttacks:sum(r.wounds,w=>own(w.target)?w.removed:0),
      inflicted:sum(r.wounds,w=>own(w.weapon)?w.removed:0),
      credited:sum(r.wounds,w=>own(w.weapon)?w.credited:0),
      sent:sum(r.grips,g=>own(g.anchor)?Math.max(0,g.flow):own(g.attached)?Math.max(0,-g.flow):0),
      received:sum(r.grips,g=>own(g.anchor)?Math.max(0,-g.flow):own(g.attached)?Math.max(0,g.flow):0),
      seedsMade:newSeeds.length,pendingSeeds:r.blocked?null:newSeeds.filter(x=>x.pending).length,
      admitted:admitted.length,newChildren:after.length,aliveChildren:r.blocked?null:after.filter(x=>x.alive).length,
      reproducing:after.filter(x=>x.offspring.length).length};
  }
  return {mode:r.mode,start:r.from,end:r.to,...(r.blocked&&{blocked:r.blocked}),
    first:links[0].tick,last:links.at(-1).tick,grips:links.length,
    strokes:links.filter(g=>g.attempt>0).length,debits:links.filter(g=>g.cost>0).length,
    cost:sum(links,g=>g.cost),removed:sum(links,g=>g.removed),
    sent:sum(links,g=>Math.max(0,flow(g))),received:sum(links,g=>Math.max(0,-flow(g))),
    exactWoundTicks:shots.map(s=>s.tick),
    wounds:shots.length,withdrawn:sum(shots,s=>s.removed),credited:sum(shots,s=>s.credited),
    otherWounds:other.length,otherCellsLostEnergy:sum(other,s=>s.removed),
    cleanerMeals:Object.fromEntries(['plankton','remains','seeds','prey'].map(k=>
      [k,sum(r.frames,f=>f.cleaner?.meal?.[k]??0)])),
    cleaner:budget('cleaner'),target:budget('target')};
}

// Match the opening uninterrupted attachment, including ticks without
// secretion. The fork may outlive that attachment or lose it early.
export function washPrices(normal){
  assert.equal(normal.mode,'natural');
  const prices=[];
  let age;
  for(const g of normal.grips){
    if(g.attempt===undefined)continue;
    if(g.tick!==normal.from+1+prices.length || (prices.length && g.age!==age+1))break;
    assert.ok(Number.isFinite(g.cost)&&g.cost>=0&&((g.attempt>0)===(g.cost>0)));
    prices.push(g.cost);
    age=g.age;
  }
  assert.ok(prices[0]>0,'Missing opening debit');
  return prices;
}

export function verifyIntervention(normal,control){
  const skip=control.mode==='skip',priced=control.mode==='priced';
  assert.ok(skip||priced||control.mode==='inert');
  assert.equal(control.from,normal.from);
  assert.deepEqual(control.sites.slice(0,2),normal.sites.slice(0,2));
  assert.deepEqual(control.frames[0],normal.frames[0]);
  if(normal.geometry && control.geometry)assert.deepEqual(normal.geometry[0],control.geometry[0]);
  const first=r=>r.grips.find(g=>g.attempt!==undefined);
  const a=first(normal),b=first(control);
  assert.equal(a.tick,normal.from+1);
  assert.ok(a.cost>0&&a.removed>0);
  for(const key of ['tick','pre','age','anchor','attached'])assert.deepEqual(a[key],b[key],key);
  assert.equal(b.removed,0);
  assert.equal(b.cost,skip?0:a.cost);
  assert.equal(b.attempt,skip||priced?0:a.attempt);
  for(const key of ['dyeLoad','toxinLoad','venomLoad','fouling','activity'])assert.equal(b.post[key],b.pre[key],key);
  if(!skip){
    assert.equal(b.flow,a.flow);
    const reverse=a.anchor===0?'scrubA':'scrubB';
    assert.equal(b[reverse],a[reverse]);
    assert.equal(b.after.reserve,a.after.reserve);
    for(const k of ['cleaner','target'])assert.equal(normal.frames[1][k]?.energy,control.frames[1][k]?.energy);
  }
  if(priced){
    const prices=washPrices(normal);
    const links=control.grips.filter(g=>g.attempt!==undefined);
    if(control.blocked){
      assert.equal(control.blocked.tick,control.to+1);
      assert.ok(control.to<control.from+prices.length);
    }else assert.equal(control.to,normal.to);
    for(const [i,cost] of prices.slice(0,control.to-control.from).entries()){
      assert.equal(links[i]?.tick,control.from+1+i);
      assert.equal(links[i].age,b.age+i);
      assert.equal(links[i].cost,cost);
    }
    for(const g of links){
      assert.equal(g.attempt,0);
      assert.equal(g.removed,0);
      if(g.tick>control.from+prices.length)assert.equal(g.cost,0);
    }
  }
}

// Compare end-of-tick trajectories up to the shared horizon. Compare
// contacts at settlement, including a contact present in only one arm.
// First differences are exact, even when numerically tiny.
export function firstWashDifferences(normal,control){
  assert.equal(normal.from,control.from);
  const through=Math.min(normal.to,control.to);
  const out={through};
  function compare(name,arrA,arrB,read){
    out[name]=null;
    for(let tick=normal.from;tick<=through;tick++){
      const a=read(arrA,tick),b=read(arrB,tick);
      if(JSON.stringify(a)!==JSON.stringify(b)){
        out[name]={tick,natural:a??null,control:b??null};
        break;
      }
    }
  }
  for(const [index,side] of ['cleaner','target'].entries()){
    const n=t=>t-normal.from;
    for(const k of ['energy','path','upkeep','food'])
      compare(side+'_'+k,normal,control,(r,t)=>r.frames[n(t)][side]?.[k]);
    if(normal.geometry && control.geometry){
      for(const [k,offset] of [['position',0],['prevPos',2]])
        compare(side+'_'+k,normal,control,(r,t)=>r.geometry[n(t)]?.[index]?.slice(offset,offset+2));
    }
  }
  const grip=r=>new Map(r.grips.filter(g=>g.attempt!==undefined).map(g=>[g.tick,g]));
  const a=grip(normal),b=grip(control);
  compare('cost',a,b,(g,t)=>g.get(t)?.cost??0);
  compare('flow',a,b,(g,t)=>g.has(t)?g.get(t).flow*(g.get(t).anchor===0?1:-1):0);
  compare('age',a,b,(g,t)=>g.get(t)?.age);
  for(const key of ['dyeLoad','activity'])compare(key,a,b,(g,t)=>g.get(t)?.post[key]);
  const hit=r=>new Map(r.spines.filter(g=>g.weapon===1&&g.target===0)
    .map(g=>[g.tick,[g.work,g.active,g.paid]]));
  compare('thornWorkActivityPaid',hit(normal),hit(control),(h,t)=>h.get(t));
  return out;
}

async function main([resume,reference,x,y,dir]){
  if(!resume||!reference||!dir||!/^\d+$/.test(x)||!/^\d+$/.test(y))
    throw Error('Expected SOURCE.ngz NATURAL.json CLEANER_SITE TARGET_SITE FRESH_DIR');
  const raw=JSON.parse(await readFile(reference,'utf8')),i=Number(x),j=Number(y);
  const options=chooseWash(raw,i,j);
  await mkdir(dir);
  const write=(file,r)=>writeFile(join(dir,file+'.json'),JSON.stringify(r),{flag:'wx'});
  const fork=join(dir,'before.ngz');
  const lead=await replayWorld(resume,replaySupport,{id:raw.id,when:raw.opening.tick,to:options.from,mode:'natural'},fork);
  verifyLead(raw,JSON.parse(JSON.stringify(lead)),options.from);
  await write('lead',lead);
  const summary={options,arms:[],differences:{}};
  let normal;
  for(const mode of ['natural','inert','priced','skip']){
    const prices=mode==='priced'?washPrices(normal):undefined;
    const r=await replayWorld(fork,washSite,{...options,mode,prices});
    if(mode==='natural'){verifyNatural(raw,i,j,r);normal=r}
    else{
      verifyIntervention(normal,r);
      summary.differences[mode]=firstWashDifferences(normal,r);
    }
    await write(mode,r);
    const arm=reportWash(r);
    summary.arms.push(arm);
    console.log(mode,arm.grips,arm.strokes,arm.withdrawn,arm.cleaner.closing,arm.target.closing);
  }
  await write('summary',summary);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
