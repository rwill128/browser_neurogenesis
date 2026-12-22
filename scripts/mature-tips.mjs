// node scripts/mature-tips.mjs SAVE.ngz TICKS OUTPUT.json
// One untreated continuation. Count opportunities at the end of actual
// growth, before a new bud can emerge in the same tick.
import { startChrome } from './webgpu-world.mjs';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export async function sampleTips(w,{ticks,parallel=true}) {
  const base=parallel?'./':'../sim-server/public/';
  const {closingSpan}=await import(base+'full-sim/js/engine/closingSpan.mjs');
  if(!Number.isSafeInteger(ticks)||ticks<=0)throw Error('Use a positive whole observation window');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const from=w.tick,grid=w.state.spatialGrid,rows=[],active=[],losses=[];
  if(grid.observeMature || grid.observeBranchLoss)throw Error('Observer already active');
  const record=(body,a,config,reefs)=>{
    const report={},s=closingSpan(body,a,9,config,reefs,report);
    const p=a.point,r=a.rods[0].s.p1;
    const row={tick:w.tick,id:body.id,generation:body.generation,age:body.absoluteAgeTicks,size:body.massPoints.length,
      origin:p.policyOrigin,role:p.nodeType,index:body.massPoints.indexOf(p),root:body.massPoints.indexOf(r),
      rootOrigin:r.policyOrigin,energy:body.creatureEnergy,rods:a.rods.length,...report,
      ...(s?{length:s.length,target:body.massPoints.indexOf(s.p1),targetOrigin:s.p1.policyOrigin}:{}),
      end:null,reason:null};
    rows.push(row);
    active.push({body,p,r,q:s?.p1,row});
  };
  // Capture the actual identities of cells shed on the expiry tick. The
  // order in the removal set is expired cells followed by shed tissue.
  const cuts=(body,removed,expired,energy)=>{
    const gone=[...removed];
    losses.push({id:body.id,tick:w.tick,expired,loss:gone.length-expired,energy});
    for(const {body:b,p,r,q,row} of active)if(b===body && removed.has(p)){
      const i=gone.indexOf(p);
      row.cut=i<expired?'expired':'shed';
      row.rootExpired=gone.indexOf(r)>=0 && gone.indexOf(r)<expired;
      if(q)row.targetKept=!removed.has(q) && !q.detached && body.massPoints.includes(q);
    }
  };
  Object.defineProperties(grid,{
    observeMature:{value:record,configurable:true},
    observeBranchLoss:{value:cuts,configurable:true},
  });
  const start=performance.now();
  try{
    for(let i=0;i<ticks;i++){
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('WebGPU lost');
      }
      for(let j=active.length-1;j>=0;j--){
        const {body,p,row}=active[j];
        if(p.detached || w.living.get(body.id)!==body){
          row.end=w.tick;
          row.reason=row.cut ?? (p.detached?'expired':'death');
          active[j]=active.at(-1);
          active.pop();
        }
      }
    }
  }finally{
    delete grid.observeMature;
    delete grid.observeBranchLoss;
  }
  return {seed:w.seed,rules:w.rules,from,to:w.tick,scale:w.scale,living:w.population.length,
    births:w.births,deaths:w.deaths,rows,losses,elapsed:performance.now()-start};
}

async function main([resume,duration,out,...extra]){
  const ticks=Number(duration);
  if(!resume||!out||!Number.isSafeInteger(ticks)||ticks<1||extra.length)throw Error('Expected SAVE.ngz TICKS OUTPUT.json');
  const h=await startChrome({resume},{intervene:sampleTips});
  try{
    const r=await h.intervene({ticks});
    await writeFile(out,JSON.stringify(r),{flag:'wx'});
    console.log(r.seed,r.from,r.to,r.living,r.rows.length,r.rows.filter(p=>p.code==='clear').length,
      r.losses.length,Math.round(r.elapsed));
  }finally{await h.dispose()}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
