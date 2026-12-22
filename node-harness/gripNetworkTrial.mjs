// Runs inside an independent Chrome world. Keep observers local and restore
// any prior hook without changing the live simulation or creating a save.
export async function gripNetworkTrial(w,{ids,ticks,quiet=[],stopWash=false}) {
  if(w.rules<166 || ids.length<3 || new Set(ids).size!==ids.length ||
     !ids.every(id=>w.living.has(id)) || !Number.isSafeInteger(ticks) || ticks<1 ||
     quiet.some(edge=>edge.length!==2 || edge[0]===edge[1] || !edge.every(id=>w.living.has(id))))
    throw Error('Expected a bounded replay with distinct living subjects and valid edges');
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  const {looseStock}=await import('./full-sim/js/classes/plankton.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  const grid=w.state.spatialGrid, undo=[];
  const from=w.tick,frames=[],slots=new Map(),sites=[];
  if(grid.omitExchange||grid.omitCleaning||grid.omitClasp)throw Error('Conflicting intervention');
  function watch(key,fn){
    const descriptor=Object.getOwnPropertyDescriptor(grid,key);
    undo.push(()=>descriptor ? Object.defineProperty(grid,key,descriptor) : delete grid[key]);
    Object.defineProperty(grid,key,{value:fn,writable:true,configurable:true});
  }
  function site(b,p){
    if(!slots.has(p)){
      slots.set(p,sites.length);
      sites.push({id:b.id,slot:b.massPoints.indexOf(p),locus:p.policyOrigin,type:p.nodeType,first:w.tick});
    }
    return slots.get(p);
  }
  function pose(id){
    const b=w.living.get(id);
    if(!b)return null;
    const {x,y}=b.getAveragePosition();
    return {id,x,y,energy:b.creatureEnergy,capacity:b.currentMaxEnergy,
      wasted:b.observation.path.lostLight,light:b.energyGainedFromPhotosynthesis,
      food:b.energyGainedFromEating,prey:b.energyGainedFromPredation,
      cells:b.massPoints.map(p=>({site:site(b,p),reserve:p.localReserve,activity:tissueActivity(p),power:p.localPower??1}))};
  }
  const start=ids.map(pose),affected=quiet.map(()=>0);
  // Serial numbers are valid within this replay only. For food that
  // already existed at the fork retain its exact opening index as well.
  const food=new Map(),bites=[];
  const opening=new WeakMap(w.state.particles.map((p,i)=>[p,i]));
  const seeds=new Map(),seedMeals=[];
  const atStart=new WeakMap(w.dispersal.motes.map((m,i)=>[m,i]));
  let contact;
  let work;
  try{
    const oldSeed=grid.observeSeedBite;
    watch('observeSeedBite',function(b,p,m,child,tick,gain,match,power){
      if(ids.includes(b.id)){
        if(!seeds.has(m))seeds.set(m,seeds.size);
        seedMeals.push({tick,id:b.id,site:site(b,p),seed:seeds.get(m),opening:atStart.get(m)??null,
          parent:child.parentBodyId,donor:child.pollenParentId,release:m.journey?.[0],formed:m.journey?.[3],
          x:m.x,y:m.y,coat:m.coat,landed:!!m.landed,match,power,gain,after:child.creatureEnergy});
      }
      return oldSeed?.apply(this,arguments);
    });
    const old=grid.observeFood;
    if(old)throw Error('Existing food observer');
    watch('observeFood',{
      sight(){},
      contact(b,p,q){
        if(!ids.includes(b.id))return;
        contact={b,p,q,stock:looseStock(q),power:tissueActivity(p)};
      },
      bite(b,p,q,gain){
        if(!ids.includes(b.id))return;
        if(contact?.q!==q||contact.b!==b||contact.p!==p)throw Error('Missing mouth contact');
        if(!food.has(q))food.set(q,food.size);
        bites.push({tick:w.tick,id:b.id,site:site(b,p),particle:food.get(q),opening:opening.get(q)??null,
          key:q.walkKey,age:q.walkAge,x:q.pos.x,y:q.pos.y,remains:q.detritusEnergy!==undefined,
          before:contact.stock,after:looseStock(q),power:contact.power,gain});
        contact=null;
      },
    });
    const recoil=grid.observeRecoil;
    watch('observeRecoil',function(b,p,x,y,angular,...rest){
      if(ids.includes(b.id))work.push({site:site(b,p),x,y,angular});
      return recoil?.call(this,b,p,x,y,angular,...rest);
    });
    if(quiet.length)watch(stopWash?'omitCleaning':'omitExchange',(a,b)=>{
      for(let i=0;i<quiet.length;i++){
        const [x,y]=quiet[i];
        if((x===a.id&&y===b.id)||(x===b.id&&y===a.id)){affected[i]++;return true}
      }
      return false;
    });
    for(let i=0;i<ticks;i++){
      work=[];
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
      const links=[];
      for(const r of w.clasps)if(ids.includes(r.a)||ids.includes(r.b))
        links.push({a:r.a,i:r.i,b:r.b,j:r.j,flow:r.flow,scrubA:r.scrubA,scrubB:r.scrubB});
      frames.push({tick:w.tick,animals:ids.map(pose),work,links});
    }
    return {seed:w.seed,rules:w.rules,scale:w.scale,from,to:w.tick,ids,start,sites,quiet,stopWash,affected,frames,bites,seedMeals};
  }finally{
    for(const reset of undo.reverse())reset();
  }
}
