// Isolated replay. Set one existing organ's renewal to the body setting.
// The gene, prior work, other cells and descendants are untouched.
import { startChrome } from './webgpu-world.mjs';
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createGunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export async function siteTrial(w,{id,locus,mode,ticks,parallel=true,record=false}){
  const body=w.living.get(id),site=body?.massPoints.find(p=>p.policyOrigin===locus);
  if(w.rules<167 || !site?.renewalBias || site.detached || !Number.isSafeInteger(ticks) || ticks<1 ||
     !['inherited','base'].includes(mode))throw Error('Expected one living biased cell and a positive window');
  const grid=w.state.spatialGrid;
  if(grid.renewalTrial||grid.expressRenewal)throw Error('Renewal trial in progress');
  const root=parallel?'./':'../sim-server/public/';
  const {limbFunction}=await import(root+'observatory/limbFunction.mjs');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const watch=limbFunction(w,body,new Set([site]));
  const base=body.surfaceGenes.renewal,bias=site.renewalBias;
  const opening={id,locus,type:site.nodeType,base,bias,age:site.ageTicks,life:site.maxAgeTicks,
    prior:site.renewedTicks??0,cost:body.energyCostFromRenewal??0,energy:body.creatureEnergy};
  const allocation=new Map(),frames=[],family=new Map(),from=w.tick;
  if(mode==='base')allocation.set(site,base);
  const saved=new Map();
  function hook(key,value){
    saved.set(key,Object.getOwnPropertyDescriptor(grid,key));
    Object.defineProperty(grid,key,{value,configurable:true});
  }
  if(record && grid.observeBranchLoss)throw Error('Conflicting branch observer');
  let next=w.state.nextSoftBodyId,death=null,lost=null,attached=0,washed=0,cleanedBy=0;
  function capture(){
    const held=lost==null;
    frames.push({tick:w.tick,age:site.ageTicks,postponed:site.renewedTicks??0,
      cost:(body.energyCostFromRenewal??0)-opening.cost,
      power:held?site.senescenceScale:null,energy:death==null?body.creatureEnergy:null,
      count:death==null?body.massPoints.length:0,food:watch.summary().intake});
  }
  capture();
  const start=performance.now();
  try{
    hook('renewalTrial',{allocation});
    const clip=record?(await import(root+'observatory/renewalClip.mjs')).traceChoices(w,id,allocation,hook):null;
    if(clip)hook('observeBranchLoss',clip.cut);
    for(let i=1;i<=ticks;i++){
      w.step();
      if(parallel){await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost WebGPU')}
      clip?.sample();
      while(next<w.state.nextSoftBodyId){
        const c=w.living.get(next++);
        if(c?.observation.tick!==w.tick)throw Error('Missing admission');
        const parents=new Set([c.parentBodyId,c.pollenParentId]);
        for(const p of parents)family.get(p)?.offspring.push([c.id,w.tick]);
        if(parents.has(id)){
          const j=c.observation.journey;
          family.set(c.id,{id:c.id,born:w.tick,donor:c.pollenParentId??null,
            release:j?.[0]??null,formed:j?.[3]??w.tick,
            bias:c.blueprintPoints.find(p=>p.policyLocus===locus)?.renewalBias??null,offspring:[]});
        }
      }
      if(death==null){
        watch.sample(w);
        if(w.living.get(id)!==body)death=w.tick;
        if(lost==null){
          for(const {p,q,row} of w.state.claspPass.links){
            if(p!==site&&q!==site)continue;
            attached++;
            washed+=p===site?row.scrubB:row.scrubA;
            cleanedBy+=p===site?row.scrubA:row.scrubB;
          }
          if(death!=null || site.detached || !body.massPoints.includes(site)){
            lost={tick:w.tick,reason:death!=null?'death':site.ageTicks-(site.renewedTicks??0)>=site.maxAgeTicks?'wear':'disconnected'};
            allocation.clear();
          }
        }
        if(!(i%60)||i===ticks||lost?.tick===w.tick||death!=null)capture();
      }
    }
    return {seed:w.seed,scale:w.scale,from,to:w.tick,mode,opening,lost,death,attached,washed,cleanedBy,
      ...(clip&&{clip:clip.finish()}),frames,children:[...family.values()],work:watch.summary(),seconds:(performance.now()-start)/1000};
  }finally{
    for(const [key,prior] of saved){
      if(prior)Object.defineProperty(grid,key,prior);
      else delete grid[key];
    }
  }
}

async function digest(stream){
  const hash=createHash('sha256');
  for await(const chunk of stream)hash.update(chunk);
  return hash.digest('hex');
}

async function main([resume,end,id,locus,ticks,mode,out,flag]){
  if(!out||(flag&&flag!=='--record'))throw Error('Expected START.ngz END.ngz ID LOCUS TICKS MODE OUTPUT.json [--record]');
  const host=await startChrome({resume},{intervene:siteTrial});
  try{
    const r=await host.intervene({id:Number(id),locus,ticks:Number(ticks),mode,record:!!flag});
    if(mode==='inherited'){
      r.digest=await digest(host.stream(false));
      assert.equal(r.digest,await digest(createReadStream(end).pipe(createGunzip())));
    }
    await writeFile(out,JSON.stringify(r),{flag:'wx'});
    console.log(r.from,r.to,r.opening,r.lost,r.death,r.children.length,r.seconds,r.digest??'');
  }finally{await host.dispose()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
