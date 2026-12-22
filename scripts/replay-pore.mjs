// node scripts/replay-pore.mjs START.ngz STUDY/raw.json EPISODE SITE_INDEX FRESH_DIR
// Change one directional restriction only on that pair of physical cells,
// including any later attachment of those exact cells to each other.
// Leave all subsequent interactions with other sites and inheritance intact.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {replayWorld} from './grip-exposure.mjs';

export function selectPore(data,episode,site){
  assert(data.rules===162 && Number.isSafeInteger(episode) && Number.isSafeInteger(site));
  const e=data.episodes[episode];
  assert(e && !e.heldAtLoad && e.openingAge===1 && e.first>data.from && e.last<=data.to);
  const direction=[e.forward,e.backward].find(x=>x.i===site);
  assert(direction,'Selected site does not belong to this encounter');
  const actor=data.sites[site],partner=data.sites[direction.j];
  assert(actor?.locus && partner?.locus && actor.poreBias && actor.body!==partner.body);
  return {seed:data.seed,scale:data.scale,from:data.from,to:data.to,when:e.first,actor,partner};
}

export async function trial(w,{seed,scale,from,to,when,actor,partner,mode,parallel=true}){
  if(w.rules!==162 || w.seed!==seed || w.scale!==scale || w.tick!==from ||
      ![from,when,to].every(Number.isSafeInteger) || !(when>from && when<=to) ||
      !actor?.locus || !partner?.locus || actor.body===partner.body ||
      !actor.poreBias || !Number.isFinite(actor.poreBias) || Math.abs(actor.poreBias)>1 ||
      !['natural','neutral','opposite'].includes(mode))throw Error('Invalid pore trial');
  const {tissueName}=await import((parallel?'./':'../sim-server/public/')+'observatory/tissues.mjs');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Missing workers');
  }
  const grid=w.state.spatialGrid;
  if(grid.omitCleaning || grid.omitExchange || grid.omitClasp || grid.observeClasp)throw Error('Existing intervention');
  const actual=actor.poreBias,bias=mode==='neutral'?0:mode==='opposite'?-actual:actual;
  const links=[],frames=[],births=[],wounds=[],early=[],openingWounds=[],undo=[];
  let a,b,p,q,pending,opening,next=w.state.nextSoftBodyId;
  function hook(k,fn){
    const desc=Object.getOwnPropertyDescriptor(grid,k),prior=grid[k];
    Object.defineProperty(grid,k,{configurable:true,value:function(...args){
      fn(...args);
      return prior?.apply(this,args);
    }});
    undo.push(()=>desc?Object.defineProperty(grid,k,desc):delete grid[k]);
  }
  function snapshot(body,cell){
    if(w.living.get(body.id)!==body)return null;
    const {x,y}=body.getAveragePosition();
    return {x,y,cells:body.massPoints.length,energy:body.creatureEnergy,capacity:body.currentMaxEnergy,
      food:body.energyGainedFromEating,light:body.energyGainedFromPhotosynthesis,prey:body.energyGainedFromPredation,
      cell:cell.detached||!body.massPoints.includes(cell)?null:cell.localReserve};
  }
  function eligible(body,cell,ref){
    return body.id===ref.body && cell.policyOrigin===ref.locus && cell.poreBias===ref.poreBias &&
      tissueName(cell)===ref.role && !!cell.canBeGrabber===ref.grabber && cell.cleaning===ref.cleaning &&
      cell.permeability===ref.permeability && cell.washBias===ref.washBias && !cell.detached;
  }
  try{
    hook('omitExchange',(x,y,u,v)=>{
      if(pending)throw Error('Unsettled transfer');
      if(w.tick<when)return;
      if(x.id===partner.body)[x,y,u,v]=[y,x,v,u];
      if(w.tick===when && !p && eligible(x,u,actor) && eligible(y,v,partner)){
        a=x;b=y;p=u;q=v;
        for(const [body,cell] of [[a,p],[b,q]])
          if(body.massPoints.filter(t=>t.policyOrigin===cell.policyOrigin).length!==1)
            throw Error('Nonunique tissue');
        opening={a:snapshot(a,p),b:snapshot(b,q)};
        if(!opening.a||!opening.b)throw Error('Missing living body');
        for(const {u,v,hit} of early)openingWounds.push({...hit,exact:u===p&&v===q||u===q&&v===p});
        early.length=0;
      }
      if(x!==a || y!==b || u!==p || v!==q)return;
      pending={tick:w.tick,left:p.localReserve,right:q.localReserve,leftBody:a.creatureEnergy,rightBody:b.creatureEnergy};
      if(bias!==actual)p.poreBias=bias;
    });
    hook('observeClasp',(row,x,u,y,v)=>{
      if(!pending)return;
      if(bias!==actual)p.poreBias=actual;
      if(!links.length && row.age!==1)throw Error('Expected a fresh attachment');
      const direct=x===a && u===p && y===b && v===q;
      if(!direct && !(y===a && v===p && x===b && u===q))throw Error('Wrong transfer');
      const flow=direct?row.flow:-row.flow;
      if(![p.localReserve-pending.left+flow,q.localReserve-pending.right-flow,
        a.creatureEnergy-pending.leftBody+flow,b.creatureEnergy-pending.rightBody-flow].every(x=>Math.abs(x)<=1e-9))
        throw Error('Broken conservation');
      links.push({...pending,age:row.age,flow,conductance:row.conductance});
      pending=null;
    });
    hook('observePartnerWound',(x,y,u,v,removed,credited,thorn)=>{
      // Fangs settle before grips. An opening wound is evidence of an
      // earlier attack, never an effect of the first pore intervention.
      if(w.tick===when&&!p&&((x.id===actor.body&&y.id===partner.body)||(x.id===partner.body&&y.id===actor.body)))
        early.push({u,v,hit:{tick:w.tick,owner:x.id,removed,credited,thorn}});
      if(!p || !((a===x && b===y)||(b===x && a===y)))return;
      wounds.push({tick:w.tick,owner:x.id,removed,credited,thorn,exact:u===p && v===q || u===q && v===p});
    });
    while(w.tick<to){
      w.step();
      if(parallel){await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost WebGPU')}
      if(pending)throw Error('Missing exchange');
      if(w.tick<when){next=w.state.nextSoftBodyId;continue}
      if(!p || p.poreBias!==actual)throw Error('Expected encounter unavailable');
      frames.push({tick:w.tick,a:snapshot(a,p),b:snapshot(b,q)});
      while(next<w.state.nextSoftBodyId){
        const c=w.living.get(next++);
        if(!c)throw Error('Missing admission');
        for(const id of [a.id,b.id]){
          const j=c.observation.journey;
          const at=id===c.parentBodyId?(j?.[3]??w.tick):id===c.pollenParentId?j[0]:null;
          if(at!=null)births.push({parent:id,id:c.id,tick:w.tick,at,
            via:id===c.pollenParentId?'pollen':j?'seed':'direct'});
        }
      }
    }
    return {seed,scale,from,to,when,actor,partner,mode,bias,opening,openingWounds,frames,links,wounds,births};
  }finally{
    if(pending&&bias!==actual)p.poreBias=actual;
    for(const fn of undo.reverse())fn();
  }
}

async function main([resume,path,e,s,out]){
  const data=JSON.parse(await readFile(path,'utf8')),episode=Number(e),site=Number(s);
  const spec=selectPore(data,episode,site);
  await mkdir(out);
  let opening;
  for(const mode of ['natural','neutral','opposite']){
    const r=await replayWorld(resume,trial,{...spec,mode});
    const before={opening:r.opening,wounds:r.openingWounds};
    if(!opening)opening=before;
    else assert.deepEqual(before,opening);
    if(mode==='natural'){
      const ref=data.episodes[episode];
      const matched=r.links.filter(x=>x.tick<=ref.last);
      assert.equal(matched.length,ref.last-ref.first+1);
      for(const [i,x] of matched.entries())assert.deepEqual([x.tick,x.age],[ref.first+i,i+1]);
      assert(!r.links.some(x=>x.tick===ref.last+1 && x.age>1),'Unexpected continued attachment');
      for(const x of [ref.forward,ref.backward]){
        const value=matched.reduce((sum,t)=>sum+Math.max(0,t.flow*(site===x.i?1:-1)),0);
        assert.equal(value,x.flow.actual);
      }
    }
    await writeFile(join(out,mode+'.json'),JSON.stringify(r),{flag:'wx'});
    // A child of both subjects can have two distinct parental events.
    const children=new Set(r.births.filter(x=>x.at>r.when).map(x=>x.id));
    console.log(mode,r.links.length,r.links.reduce((s,t)=>s+t.flow,0),children.size);
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
