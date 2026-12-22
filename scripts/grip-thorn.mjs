// A private matched fork of a saved R166 world. No edits to the engine,
// treated archives or reproduction state. Every hook is restored on exit.
import {startChrome} from './webgpu-world.mjs';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export async function gripThorn(w,{x,y,ticks,mode,parallel=true,start=w.tick+1,jet}) {
  const from=w.tick,grid=w.state.spatialGrid,pass=w.state.claspPass;
  const a=w.living.get(x),b=w.living.get(y);
  if(!a||!b||a===b||!pass||w.rules!==166||!Number.isSafeInteger(ticks)||ticks<1||
      !Number.isSafeInteger(start)||start<=from||start>from+ticks||
      !['natural','apart','slack','pressureOnly','velocityOnly'].includes(mode))throw Error('Invalid grip study');
  for(const k of ['omitClasp','omitExchange','omitCleaning','omitFangFriction','renewalTrial'])
    if(grid[k])throw Error('Existing intervention '+k);
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const root=parallel?'./':'../sim-server/public/';
  const {washCosts}=await import(root+'observatory/washCosts.mjs');
  const {washLight}=await import(root+'observatory/washLight.mjs');
  const {tissueName}=await import(root+'observatory/tissues.mjs');
  const {projectFang}=await import(root+'full-sim/js/engine/fangPass.mjs');
  const {isThorn}=await import(root+'full-sim/js/classes/weaponGenes.mjs');
  const {wrapDelta}=await import(root+'full-sim/js/engine/topology.mjs');
  const {tissueActivity}=await import(root+'full-sim/js/classes/dyeChemistry.mjs');
  const cfg=w.fluid.config;
  const isPair=(l,r)=>l===a&&r===b||l===b&&r===a;
  const tracked=o=>o===a||o===b;
  const undo=[],owned=new Set(),sites=[],tags=new Map();
  const frames=[],disks=[],impulses=[],strikes=[],venom=[],probes=[];
  function hook(k,value,obj=grid){
    if(owned.has(k))throw Error('Duplicate hook '+k);
    owned.add(k);
    const desc=Object.getOwnPropertyDescriptor(obj,k);
    Object.defineProperty(obj,k,{configurable:true,value});
    undo.push(()=>{if(desc)Object.defineProperty(obj,k,desc);else delete obj[k]});
  }
  function observe(k,observer,obj=grid){
    const prior=obj[k];
    hook(k,function(...args){
      observer(...args);
      return prior?.apply(this,args);
    },obj);
  }
  function identity(body,p){
    if(!tags.has(p)){
      tags.set(p,sites.length);
      sites.push({id:body.id,slot:body.massPoints.indexOf(p),first:w.tick,
        origin:p.policyOrigin??null,role:tissueName(p)});
    }
    return tags.get(p);
  }
  function point(body,p){
    const fang=isThorn(p)?projectFang(body,p,cfg):null;
    return {k:identity(body,p),x:p.pos.x,y:p.pos.y,r:p.radius,vx:p.pos.x-p.prevPos.x,vy:p.pos.y-p.prevPos.y,
      active:tissueActivity(p),reserve:p.localReserve,load:p.impactLoad??0,
      ...(fang&&{tip:fang.tip,length:fang.length,ux:fang.ux,uy:fang.uy})};
  }
  function body(o){
    if(w.living.get(o.id)!==o)return null;
    return {id:o.id,energy:o.creatureEnergy,cells:o.massPoints.map(p=>point(o,p))};
  }
  function frame(){
    const links=[];
    for(const {a:l,b:r,p,q,row} of pass.links)if(tracked(l)||tracked(r))
      links.push({a:l.id,b:r.id,i:identity(l,p),j:identity(r,q),age:row.age,tension:row.tension,
        flow:row.flow,scrubA:row.scrubA,scrubB:row.scrubB});
    frames.push({tick:w.tick,a:body(a),b:body(b),links});
  }
  // Capture immediately before and after ClaspPass.pull. In R166 this
  // operation changes only the two Verlet histories and their pressure
  // inputs. Matching, strength and the release threshold remain physical.
  const pre=new Map(),fields=['impactLoad','pressureX','pressureY'];
  function remember(p){
    pre.set(p,{x:p.prevPos.x,y:p.prevPos.y,
      fields:fields.map(k=>Object.getOwnPropertyDescriptor(p,k))});
  }
  function record(o,p){
    const prior=pre.get(p);
    if(!prior)throw Error('Missing opening grip state');
    const change={k:identity(o,p),dx:prior.x-p.prevPos.x,dy:prior.y-p.prevPos.y,
      pressure:(p.impactLoad??0)-(prior.fields[0]?.value??0)};
    if(w.tick>=start){
      if(mode==='slack'||mode==='pressureOnly'){p.prevPos.x=prior.x;p.prevPos.y=prior.y}
      if(mode==='slack'||mode==='velocityOnly')for(let i=0;i<fields.length;i++){
        if(prior.fields[i])Object.defineProperty(p,fields[i],prior.fields[i]);
        else delete p[fields[i]];
      }
    }
    return change;
  }
  try{
    const study=washCosts(w,x,y,hook,washLight);
    const motor=jet===undefined?null:
      (await import(root+'observatory/jetTrial.mjs')).jetTrial(w,b,hook,jet);
    frame();
    // All disk contacts offered by CollisionPass, including busy sites
    // and failed attachments. Strut contacts use a different path.
    observe('consider',(l,p,r,q)=>{
      if(isPair(l,r))disks.push({tick:w.tick,i:identity(l,p),j:identity(r,q)});
    },pass);
    hook('omitClasp',(l,r,p,q)=>{
      if(!isPair(l,r))return false;
      if(mode==='apart'&&w.tick>=start)return true;
      remember(p);remember(q);return false;
    });
    hook('omitCleaning',(l,r,p,q)=>{
      if(isPair(l,r)){
        const dx=wrapDelta(q.pos.x-p.pos.x,cfg.WORLD_WIDTH),dy=wrapDelta(q.pos.y-p.pos.y,cfg.WORLD_HEIGHT);
        impulses.push({tick:w.tick,owner:l.id,stretch:Math.max(0,Math.hypot(dx,dy)-1.06*(p.radius+q.radius)),
          p:record(l,p),q:record(r,q)});
      }
      return false;
    });
    // Selected unshielded projected contacts, including those with no
    // approach speed. A pressure or proximity signal alone is not a hit.
    hook('omitFangFriction',(l,r,p,q)=>{
      if(isPair(l,r)&&isThorn(p))
        probes.push({tick:w.tick,i:identity(l,p),j:identity(r,q),active:tissueActivity(p)});
      return false;
    });
    observe('observeThorn',(l,r,p,q,t,load,before,after,paid)=>{
      if(!isPair(l,r))return;
      if(l===a)motor?.strike(q,paid);
      const {ux,uy,first,tip,length,x,y}=t;
      const {closing,centerClosing,impulse,friction,normalWork,work,penetration,width,available}=load;
      strikes.push({tick:w.tick,i:identity(l,p),j:identity(r,q),from:l.id,to:r.id,
        ux,uy,first,tip,length,x,y,closing,centerClosing,impulse,friction,normalWork,work,penetration,width,available,
        before,after,paid});
    });
    observe('observeVenom',(l,r,p,q,released,added)=>{
      if(isPair(l,r))venom.push({tick:w.tick,i:identity(l,p),j:identity(r,q),released,added});
    });
    for(let i=0;i<ticks;i++){
      pre.clear();w.step();
      if(parallel){await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost WebGPU')}
      study.sample();motor?.sample();frame();
    }
    const out=study.summary();
    if(out.contacts!==impulses.length)throw Error('Missed a successful pull');
    return {mode,seed:w.seed,rules:w.rules,start,scale:w.scale,width:cfg.WORLD_WIDTH,height:cfg.WORLD_HEIGHT,
      ...out,...(motor&&{motor:motor.summary()}),sites,frames,disks,probes,impulses,strikes,venom};
  }finally{
    for(const fn of undo.reverse())fn();
  }
}

async function main([resume,x,y,n,mode,out,start]){
  if(!out)throw Error('Usage: OPEN.ngz A B TICKS MODE RESULT.json [FIRST_TREATMENT_TICK]');
  const h=await startChrome({resume},{intervene:gripThorn});
  try{
    const d=await h.intervene({x:+x,y:+y,ticks:+n,mode,...(start?{start:+start}:{})});
    if(mode==='natural'){
      const digest=createHash('sha256');
      for await(const chunk of h.stream(false))digest.update(chunk);
      d.digest=digest.digest('hex');
    }
    await writeFile(out,JSON.stringify(d),{flag:'wx'});
    console.log(mode,d.seed,d.from,d.to,d.ticks,d.first,d.contacts,d.impulses.filter(r=>r.p.pressure||r.q.pressure).length,d.wounds,d.digest??'');
  }finally{await h.dispose()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
