// Measure cleaning in either direction and the yield from light after
// capacity clipping, while keeping the rest of the world active.
import {startChrome} from './webgpu-world.mjs';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export async function lightTrial(w,{x,y,ticks,mode,parallel=true}){
  const a=w.living.get(x),b=w.living.get(y);
  if(!a||!b||a===b||w.rules<166||!Number.isSafeInteger(ticks)||ticks<1||
      !['natural','neither','onlyA','onlyB','reference'].includes(mode))throw Error('Expected a pair and a trial');
  const grid=w.state.spatialGrid,from=w.tick;
  if(grid.omitCleaning||grid.omitExchange||grid.renewalTrial)throw Error('Conflicting experiment');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const root=parallel?'./':'../sim-server/public/';
  const {washLight}=await import(root+'observatory/washLight.mjs');
  const {washCosts}=await import(root+'observatory/washCosts.mjs');
  const original=new Map();
  function hook(name,value){
    if(original.has(name))throw Error('Duplicate hook '+name);
    original.set(name,Object.getOwnPropertyDescriptor(grid,name));
    Object.defineProperty(grid,name,{value,configurable:true});
  }
  let pending;
  function restore(){
    if(pending){
      pending.p.cleaning=pending.cleaning;
      pending=null;
    }
  }
  const isPair=(r,s)=>r===a&&s===b||r===b&&s===a;
  const children=[],nextGen=new Map(),snapshots=[];
  let next=w.state.nextSoftBodyId;
  const start=performance.now();
  try{
    const study=mode==='reference'?null:washCosts(w,x,y,hook,washLight);
    if(mode==='neither')hook('omitCleaning',isPair);
    if(mode==='onlyA'||mode==='onlyB'){
      const exclude=mode==='onlyA'?b:a;
      // The hook runs after recognition. Restore before pore gating and
      // after both directions have had the chance to pay on this link.
      hook('omitCleaning',(l,r,p,q)=>{
        if(pending)throw Error('Unrestored cleaning patch');
        if(!isPair(l,r))return false;
        const point=l===exclude?p:q;
        pending={p:point,cleaning:point.cleaning};
        point.cleaning=0;
        return false;
      });
      hook('omitExchange',()=>{restore();return false});
    }
    for(let i=1;i<=ticks;i++){
      w.step();
      if(parallel){await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost WebGPU')}
      if(pending)throw Error('Contact pass ended inside a wash');
      if(!study)continue;
      study.sample();
      while(next<w.state.nextSoftBodyId){
        const c=w.living.get(next++);
        if(c?.observation.tick!==w.tick)throw Error('Missed admission');
        const parents=new Set([c.parentBodyId,c.pollenParentId]);
        for(const p of parents)nextGen.get(p)?.offspring.push([c.id,w.tick]);
        if(parents.has(x)||parents.has(y)){
          const j=c.observation.journey;
          const birth={id:c.id,born:w.tick,parent:c.parentBodyId,donor:c.pollenParentId??null,
            release:j?.[0]??null,formed:j?.[3]??w.tick,offspring:[]};
          nextGen.set(c.id,birth);children.push(birth);
        }
      }
      if([1,2,10,30,60,120,235,246,600,1200].includes(i)&&i<ticks)snapshots.push(study.summary());
    }
    return {mode,seed:w.seed,scale:w.scale,from,to:w.tick,children,snapshots,...study?.summary(),
      seconds:(performance.now()-start)/1000};
  }finally{
    restore();
    for(const [name,desc] of original)if(desc)Object.defineProperty(grid,name,desc);else delete grid[name];
  }
}

async function main([resume,a,b,window,out,...modes]){
  if(!out||!modes.length)throw Error('Expected OPEN.ngz A B TICKS OUTPUT_PREFIX MODES...');
  for(const mode of modes){
    const h=await startChrome({resume},{intervene:lightTrial});
    try{
      const result=await h.intervene({x:Number(a),y:Number(b),ticks:Number(window),mode});
      if(mode==='natural'||mode==='reference'){
        const digest=createHash('sha256');
        for await(const chunk of h.stream(false))digest.update(chunk);
        result.digest=digest.digest('hex');
      }
      console.log(mode,result.seed,result.from,result.to,result.first,result.ticks,result.a?.pairCost,result.b?.pairCost,result.digest??'');
      await writeFile(out+'-'+mode+'.json',JSON.stringify(result),{flag:'wx'});
    }finally{await h.dispose()}
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
