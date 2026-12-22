// node scripts/replay-brace.mjs WORLD.ngz TICKS NEW_DIRECTORY [ID]
// Never save a treated world. Each comparison opens the same archive.
import { mkdir,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

export async function observeBrace(w,{ticks,id,mode,parallel=true}) {
  if(!Number.isSafeInteger(ticks) || ticks<=0 || !['original','support','control'].includes(mode))
    throw Error('Expected a positive observation window and one brace arm');
  const base=parallel?'./':'../sim-server/public/';
  const {prepareBrace}=await import(base+'observatory/braceExperiment.mjs');
  const {braceCandidate}=await import(base+'observatory/braceCandidates.mjs');
  const {limbFunction}=await import(base+'observatory/limbFunction.mjs');
  const {wrapDelta}=await import(base+'full-sim/js/engine/topology.mjs');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const considered=[],eligible=[];
  for(const b of w.population){
    if(id!==undefined && b.id!==id)continue;
    const c=braceCandidate(b);
    if(!c)continue;
    considered.push(b.id);
    try{prepareBrace(w,b.id,'original')}
    catch(e){
      if(e.message!=='An opening brace is obstructed for #'+b.id)throw e;
      continue;
    }
    eligible.push(c);
  }
  eligible.sort((a,b)=>a.left-b.left || a.id-b.id);
  if(!eligible.length)throw Error('No matched opening geometry');
  const grid=w.state.spatialGrid;
  if(grid.renewalTrial)throw Error('Another experiment is observing light');
  const {body:b,candidate,pivot,branch,edge}=prepareBrace(w,eligible[0].id,mode);
  const original=b.massPoints.slice(), risk=new Set(branch), from=w.tick;
  const alive=()=>w.living.get(b.id)===b;
  const functionAll=limbFunction(w,b,risk);
  let functionLater=null, afterSlots;
  let solar=0, laterSolar=0, retained=0, wake=0, loss=null, death=null;
  let next=w.state.nextSoftBodyId;
  const children=[],byId=new Map(),frames=[],contacts=[];
  const start=b.getAveragePosition(),startPath=b.observation.path.length;
  const light=b.energyGainedFromPhotosynthesis,food=b.energyGainedFromEating,prey=b.energyGainedFromPredation;
  const shedding=b.energyLostToShedding??0;
  function frame(){
    const center=b.getAveragePosition();
    const n=branch.filter(p=>b.massPoints.includes(p)).length;
    if(w.tick>from) {
      retained+=n;
      wake+=b.fluidCouplingSwimToFluidImpulse??0;
    }
    frames.push({tick:w.tick,cells:b.massPoints.length,retained:n,pivot:b.massPoints.includes(pivot),
      edge:!!edge && b.springs.includes(edge),energy:b.creatureEnergy,cap:b.currentMaxEnergy,
      x:wrapDelta(center.x-start.x,w.width),y:wrapDelta(center.y-start.y,w.height),
      path:b.observation.path.length-startPath,wake,light:b.energyGainedFromPhotosynthesis-light,
      branchLight:solar,food:b.energyGainedFromEating-food,prey:b.energyGainedFromPredation-prey,
      shed:(b.energyLostToShedding??0)-shedding});
  }
  // Keep the identity of a branch even if membership or cell order changes.
  grid.renewalTrial={light(body,p,v){
    if(body===b && risk.has(p)){
      solar+=v;
      if(loss!==null && w.tick>loss)laterSolar+=v;
    }
  }};
  try {
    frame();
    for(let i=0;i<ticks;i++){
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('WebGPU lost');
      }
      functionAll.sample(w);
      functionLater?.sample(w);
      if(alive()){
        if(loss===null && !b.massPoints.includes(pivot)){
          loss=w.tick;
          // Physical output on the loss tick precedes senescence.
          afterSlots=b.massPoints.map(p=>original.indexOf(p));
          functionLater=limbFunction(w,b,new Set(branch.filter(p=>b.massPoints.includes(p))));
        }
        frame();
        for(const {a,p,b:other,q,row} of w.state.claspPass.links){
          const first=a===b && risk.has(p);
          if(!first && !(other===b && risk.has(q)))continue;
          contacts.push({tick:w.tick,slot:original.indexOf(first?p:q),partner:first?other.id:a.id,
            flow:first?row.flow:-row.flow,washed:first?row.scrubB:row.scrubA,
            receivedWash:first?row.scrubA:row.scrubB});
        }
      } else if(death===null){
        death=w.tick;
        if(loss===null && pivot.detached)loss=w.tick;
      }
      while(next<w.state.nextSoftBodyId){
        const child=w.living.get(next++);
        if(!child)throw Error('Missed admission');
        const parents=new Set([child.parentBodyId,child.pollenParentId]);
        for(const parent of parents)byId.get(parent)?.children.push(child.id);
        if(parents.has(b.id)){
          const row={id:child.id,tick:w.tick,seed:!!child.observation.journey,
            fertilized:child.observation.journey?.[3]??null,children:[]};
          children.push(row);byId.set(row.id,row);
        }
      }
    }
  }finally{delete grid.renewalTrial}
  for(const c of children)c.alive=w.living.has(c.id);
  // The one-based mesh number at the start of each observation may change.
  // Use the same zero-based opening slot as the contact records in both.
  const activity=functionAll.summary(),afterLoss=functionLater?.summary()??null;
  for(const p of activity.cells)p.slot=p.cell-1;
  if(afterLoss)for(const p of afterLoss.cells)p.slot=afterSlots[p.cell-1];
  return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,mode,considered,eligible:eligible.map(c=>c.id),
    candidate,branch:branch.map(p=>({index:original.indexOf(p),origin:p.policyOrigin,nodeType:p.nodeType})),
    material:edge&&{length:edge.restLength,stiffness:edge.stiffness,damping:edge.dampingFactor},
    loss,death,children,retained,solar,laterSolar,contacts,activity,afterLoss,frames};
}

async function run([resume,duration,directory,target,...extra]) {
  const ticks=Number(duration),id=target===undefined?undefined:Number(target);
  if(!resume || !directory || !Number.isSafeInteger(ticks) || ticks<=0 || extra.length ||
     (id!==undefined && !(Number.isSafeInteger(id) && id>=0)))throw Error('Expected WORLD.ngz TICKS NEW_DIRECTORY [ID]');
  await mkdir(directory);
  let reference;
  for(const mode of ['original','support','control']){
    const h=await startChrome({resume},{intervene:observeBrace});
    try{
      const r=await h.intervene({ticks,id,mode});
      const opening=[r.from,r.seed,r.candidate,r.eligible,r.branch,{...r.frames[0],edge:false}];
      if(reference)assert.deepEqual(opening,reference);
      else reference=opening;
      await writeFile(join(directory,mode+'.json'),JSON.stringify(r),{flag:'wx'});
      console.log(r.seed,r.candidate.id,mode,r.loss,r.death,r.retained,r.solar,r.laterSolar,r.children.length);
    }finally{await h.dispose()}
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await run(process.argv.slice(2));
