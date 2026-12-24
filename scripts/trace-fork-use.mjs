#!/usr/bin/env node
// Observe a family in an isolated continuation. Read the real intake
// and recoil callbacks on each cell. Never infer feeding from the number of tips.
import { startChrome } from './webgpu-world.mjs';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';

const [resume,until,at,...ids]=process.argv.slice(2);
if (!resume || !ids.length || ![until,at,...ids].every(x=>Number.isSafeInteger(+x)))
  throw Error('Usage: node scripts/trace-fork-use.mjs START.ngz END_TICK SAVE_TICK_OR_ZERO ID [...]');
const host=await startChrome({resume},{
  async intervene(w,{tick,ids}){
    if(!w.forkMeals){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {tissueName}=await import('./observatory/tissues.mjs');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      const grid=w.state.spatialGrid, seen=new Set(), records=new Map();
      if(grid.observeFood||grid.observeSeedBite||grid.observeRecoil)throw Error('Need a private world');
      function visit(b) {
        if(!b || seen.has(b))return;
        seen.add(b);
        const cells=b.blueprintPoints.map((p,i)=>({
          i,origin:p.policyLocus,tissue:tissueName(p),site:p.fork,plankton:0,remains:0,seed:0,
        }));
        records.set(b.id,{id:b.id,born:b.observation.tick,parent:b.parentBodyId,gen:b.generation,cells});
      }
      const cell=(b,p)=>records.get(b.id)?.cells.find(c=>c.origin===p.policyOrigin);
      grid.observeRecoil=(b,p,x,y)=>{
        const c=cell(b,p);
        if (!c || !(x || y)) return;
        c.pulses=(c.pulses ?? 0)+1;
        c.impulse=(c.impulse ?? 0)+Math.hypot(x,y);
      };
      grid.observeFood={
        sight(){},
        bite(b,p,food,gain){
          const c=cell(b,p);
          if(!c)return;
          c[food.detritusEnergy===undefined?'plankton':'remains']+=gain;
          c.firstParticle ??= w.tick;
        }
      };
      grid.observeSeedBite=(b,p,m,child,when,gain)=>{
        const c=cell(b,p);
        if(c)c.seed+=gain;
      };
      w.forkMeals={records,poll(){
        for(const id of ids)visit(w.living.get(id));
        for(const row of records.values())if(!w.living.has(row.id))row.gone ??= w.tick;
      }};
      w.forkMeals.poll();
    }
    while(w.tick<tick){
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('Lost WebGPU');
      w.forkMeals.poll();
    }
    return {seed:w.seed,tick:w.tick,meals:[...w.forkMeals.records.values()]};
  },
});
try{
  const run=tick=>host.intervene({tick,ids:ids.map(Number)});
  if(+at){
    if(!(+at>host.tick && +at<=+until && process.env.FORK_SAVE))throw Error('Need a future tick and FORK_SAVE path');
    await run(+at);
    await pipeline(host.stream(true),createWriteStream(process.env.FORK_SAVE,{flags:'wx'}));
  }
  const result=await run(+until);
  if(result.meals.length!==ids.length)throw Error('Replay missed a requested animal');
  console.log(JSON.stringify(result));
}finally{await host.dispose();}
