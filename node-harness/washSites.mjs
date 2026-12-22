// Runs inside a private Chrome world. Record both sides of every living
// grip with a cleaning surface, including inactive or unfunded surfaces.
// The solver alone decides whether either patch actually pays.
export async function washSites(w,{ticks,parallel=true}){
  if(![158,159,160].includes(w.rules) || !Number.isSafeInteger(ticks) || ticks<1)
    throw Error('Expected a positive R158–160 window');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const root=parallel?'./full-sim/js/':'../sim-server/public/full-sim/js/';
  const {recognition}=await import(root+'engine/clasps.mjs');
  const {tissueActivity}=await import(root+'classes/dyeChemistry.mjs');
  const {isThorn}=await import(root+'classes/weaponGenes.mjs');
  const {NodeType}=await import(root+'classes/constants.js');
  const {spatialGrid:grid,fluidField}=w.state;
  const from=w.tick,sites=[],ids=new WeakMap(),restore=[];
  let count=0,patches=0,skipped=0;
  function tag(body,p){
    if(ids.has(p))return ids.get(p);
    const id=sites.length;
    const role=isThorn(p)?'THORN':Object.keys(NodeType).find(k=>NodeType[k]===p.nodeType);
    sites.push({body:body.id,slot:body.massPoints.indexOf(p),locus:p.policyOrigin,role,
      cleaning:p.cleaning,selectivity:p.selectivity,first:w.tick,contacts:[]});
    ids.set(p,id);
    return id;
  }
  function read(q){
    return (q.venomLoad??0)+(q.toxinLoad??0)+(q.dyeLoad??0)+(q.fouling??0);
  }
  function quote(a,p,b,q){
    if(!(p.cleaning>0))return;
    patches++;
    const index=tag(a,p),other=tag(b,q),load=read(q);
    const match=recognition(p,q,fluidField),dye=Math.min(1,Math.max(0,q.dyeLoad??0));
    const peak=2*1.2*(1/60)*p.radius*p.radius*p.cleaning*match*tissueActivity(p);
    const area=q.radius*q.radius;
    const cap=Math.max(0,Math.min(2*area,2*area*load,p.localReserve,a.creatureEnergy));
    return {index,other,area,peak,cap,match,dye,load,local:p.localReserve,body:a.creatureEnergy};
  }
  function settle(s,a,p,q){
    if(!s)return;
    const cost=s.local-p.localReserve;
    const expected=Math.min(s.peak,s.cap);
    if(!(expected>=0 && Number.isFinite(cost) && Math.abs(cost-expected)<=1e-9 &&
         Math.abs(s.body-a.creatureEnergy-expected)<=1e-9 &&
         Math.abs(s.load-read(q)-expected/(2*s.area))<=1e-9))
      throw Error('Surface debit or load mismatch at '+w.tick);
    // No dirty surface or no active power means every tested response
    // pays zero here. Preserve its identity and tick regardless.
    if(!expected)skipped++;
    sites[s.index].contacts.push([w.tick,s.other,s.peak,s.cap,s.dye,s.match,s.load,cost]);
  }
  function observe(key,fn){
    const prior=Object.getOwnPropertyDescriptor(grid,key),old=grid[key];
    grid[key]=function(...args){fn(...args);return old?.apply(this,args)};
    restore.push(()=>prior?Object.defineProperty(grid,key,prior):delete grid[key]);
  }
  let pending=false,left,right;
  try{
    observe('omitCleaning',(a,b,p,q)=>{
      if(pending)throw Error('Unsettled contact');
      count++;
      pending=true;
      left=quote(a,p,b,q);
      right=quote(b,q,a,p);
    });
    observe('omitExchange',(a,b,p,q)=>{
      if(!pending)throw Error('Missing contact');
      settle(left,a,p,q);
      settle(right,b,q,p);
      pending=false;
    });
    for(let t=0;t<ticks;t++){
      w.step();
      if(pending)throw Error('Missing pore phase');
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
    }
  }finally{for(const undo of restore.reverse())undo()}
  return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,n:w.population.length,
    births:w.births,deaths:w.deaths,count,patches,skipped,sites};
}
