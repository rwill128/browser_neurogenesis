// node scripts/replay-tip.mjs SAVE.ngz ID PURCHASE_TICK END_TICK FRESH_DIR
// A one-purchase comparison. Withhold the link only, then both link and
// price. All other construction, including later links, stays possible.
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {startChrome} from './webgpu-world.mjs';

export async function replaySupport(w,{id,when,to,mode,parallel=true}){
  if(w.rules!==161 || w.controller!=='adaptive' || ![id,when,to].every(Number.isSafeInteger) ||
     !(w.tick<when && when<=to) || !['natural','material','skip'].includes(mode))
    throw Error('Expected one future adaptive R161 purchase');
  const base=parallel?'./':'../sim-server/public/';
  const {limbFunction}=await import(base+'observatory/limbFunction.mjs');
  const {wrapDelta}=await import(base+'full-sim/js/engine/topology.mjs');
  const {motorFlow}=await import(base+'full-sim/js/classes/motorFlow.mjs');
  const {isThorn}=await import(base+'full-sim/js/classes/weaponGenes.mjs');
  const {tissueName}=await import(base+'observatory/tissues.mjs');
  const grid=w.state.spatialGrid,from=w.tick;
  if(grid.supportTreatment)throw Error('Another support trial is active');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const wounds=[],grips=[],purchases=[],births=[],frames=[],sites=[],washes=[],spines=[],venom=[];
  const names=new WeakMap(),restore=[];
  function site(b,p){
    if(!names.has(p)){
      names.set(p,sites.length);
      sites.push({id:b.id,first:w.tick,slot:b.massPoints.indexOf(p),role:tissueName(p),origin:p.policyOrigin});
    }
    return names.get(p);
  }
  function observe(key,callback){
    const desc=Object.getOwnPropertyDescriptor(grid,key),prior=grid[key];
    Object.defineProperty(grid,key,{configurable:true,value:function(a,...args){
      prior?.call(this,a,...args);
      if(focal)callback(a,...args);
    }});
    restore.push(()=>{if(desc)Object.defineProperty(grid,key,desc);else delete grid[key]});
  }
  let focal,tip,root,neighbor,use,death=null,opening,start;
  let next=w.state.nextSoftBodyId;
  function purchase({body,site},span,price){
    if(body.id!==id || w.tick<when)return 'support';
    const {p1,p2,length}=span;
    const record={tick:w.tick,site,price,length,origin:p2.policyOrigin,role:p2.nodeType,thorn:isThorn(p2),
      root:span.root.policyOrigin,neighbor:p1.policyOrigin,energy:body.creatureEnergy,
      cells:body.massPoints.length};
    purchases.push(record);
    if(w.tick!==when)return 'support';
    if(focal)throw Error('Multiple purchases from the focal body on this tick');
    focal=body;tip=p2;root=span.root;neighbor=p1;
    start=body.getAveragePosition();
    opening={...record,x:start.x,y:start.y,growth:body.totalGrowthEnergySpent,
      path:body.observation.path.length,food:body.energyGainedFromEating,
      light:body.energyGainedFromPhotosynthesis,prey:body.energyGainedFromPredation};
    return mode==='natural'?'support':mode==='material'?'cost':'original';
  }
  function position(p){
    return p.detached?null:[wrapDelta(p.pos.x-start.x,w.width),wrapDelta(p.pos.y-start.y,w.height)];
  }
  try{
    grid.supportTreatment=purchase;
    observe('observePartnerWound',(a,b,p,q,removed,credited,thorn)=>{
      if(a!==focal && b!==focal)return;
      const first=a===focal;
      wounds.push({tick:w.tick,partner:first?b.id:a.id,attacked:first,thorn,
        tip:(first?p:q)===tip,removed,credited,weapon:site(a,p),target:site(b,q)});
    });
    observe('observeThorn',(a,b,p,q,tooth,load,before,after,paid)=>{
      if(a===focal || b===focal)spines.push({tick:w.tick,weapon:site(a,p),target:site(b,q),before,after,paid});
    });
    observe('observeVenom',(a,b,p,q,released,added)=>{
      if(a===focal || b===focal)venom.push({tick:w.tick,weapon:site(a,p),target:site(b,q),released,added});
    });
    observe('observeSurfacePulse',(a,p,b,q,added,removed,poison,detail,before,after)=>{
      if(removed>0 && (a===focal || b===focal))
        washes.push({tick:w.tick,cleaner:site(a,p),target:site(b,q),removed,poison,before,after,...detail});
    });
    while(w.tick<to){
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
      if(w.tick<when){next=w.state.nextSoftBodyId;continue}
      if(w.tick===when){
        if(!focal)throw Error('Selected purchase did not occur');
        use=limbFunction(w,focal,new Set([tip]));
      }else use.sample(w);
      while(next<w.state.nextSoftBodyId){
        const b=w.living.get(next++);
        if(!b)throw Error('Missing newborn');
        const j=b.observation.journey;
        if(id===b.parentBodyId || id===b.pollenParentId)
          births.push({id:b.id,tick:w.tick,at:id===b.parentBodyId?(j?.[3]??w.tick):j[0],donor:b.pollenParentId??null});
      }
      if(w.living.get(id)!==focal){death??=w.tick;continue}
      const b=focal,c=b.getAveragePosition();
      const edge=b.springs.some(s=>s.p2===tip && s.p1===neighbor && s.closingSite===opening.site);
      const flow=w.tick>when && !tip.detached?motorFlow(tip):null;
      frames.push({tick:w.tick,x:wrapDelta(c.x-start.x,w.width),y:wrapDelta(c.y-start.y,w.height),
        path:b.observation.path.length-opening.path,energy:b.creatureEnergy,capacity:b.currentMaxEnergy,
        growth:b.totalGrowthEnergySpent-opening.growth,cells:b.massPoints.length,edge,
        tip:position(tip),neighbor:position(neighbor),root:position(root),
        flow:flow?[flow.x,flow.y]:null,light:b.energyGainedFromPhotosynthesis-opening.light,
        food:b.energyGainedFromEating-opening.food,prey:b.energyGainedFromPredation-opening.prey});
      if(w.tick===when){
        const paid=mode==='skip'?0:opening.price;
        if(edge!==(mode==='natural') || Math.abs(b.creatureEnergy-(opening.energy-paid))>1e-9 ||
           Math.abs(frames[0].growth-paid)>1e-9)throw Error('Wrong placement or debit');
        continue;
      }
      for(const {a,p,b:other,q,row} of w.state.claspPass.links){
        if(a!==b && other!==b)continue;
        const first=a===b,cell=first?p:q;
        grips.push({tick:w.tick,partner:first?other.id:a.id,tip:cell===tip,site:cell.policyOrigin,
          anchor:site(a,p),attached:site(other,q),
          age:row.age,sent:first?row.flow:-row.flow,washed:first?row.scrubB:row.scrubA,
          receivedWash:first?row.scrubA:row.scrubB});
      }
    }
    return {seed:w.seed,scale:w.scale,from,to,id,mode,opening,purchases,frames,death,
      activity:use.summary(),grips,wounds,births,population:w.living.size,sites,washes,spines,venom};
  }finally{
    delete grid.supportTreatment;
    for(const undo of restore.reverse())undo();
  }
}

async function main([resume,i,t,n,dir]){
  if(!dir)throw Error('Expected SAVE.ngz ID PURCHASE_TICK END_TICK FRESH_DIR');
  const [id,when,to]=[i,t,n].map(Number);
  await mkdir(dir);
  let reference;
  for(const mode of ['natural','material','skip']){
    const host=await startChrome({resume},{intervene:replaySupport});
    try{
      const r=await host.intervene({id,when,to,mode});
      if(reference)assert.deepEqual(r.opening,reference);
      else reference=r.opening;
      await writeFile(join(dir,mode+'.json'),JSON.stringify(r),{flag:'wx'});
      // Births settle before construction. A seed conceived earlier or
      // pollen released earlier can also be admitted after the purchase.
      const after=r.births.filter(b=>b.at>when).length;
      console.log(JSON.stringify({seed:r.seed,id,when,mode,to,death:r.death,push:r.activity.pushTicks,
        held:r.grips.filter(x=>x.tip).length,admissions:r.births.length,startedAfterPurchase:after}));
    }finally{await host.dispose()}
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
