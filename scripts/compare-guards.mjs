// Find real interceptions. Replay a single pair from the same seed with
// only that pair's weapon crossings disabled from the specified tick.
import { startChrome } from './webgpu-world.mjs';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';

const [seed=17,until=18000,since,a,b,omit=0]=process.argv.slice(2).map(Number);
const output=process.env.GUARD_SAVE, resume=process.env.GUARD_RESUME;
if (![seed,until,...(since===undefined?[]:[since,a,b,omit])].every(Number.isSafeInteger)
  || until<1 || (output && (!since || since===1)) || (since!==undefined && (since<1 || since>until || a===b || ![0,1].includes(omit)))) throw Error('Expected seed, ticks [firstTick attacker defender omit]');
const host=await startChrome({resume,seed,scale:4,habitat:'tidelands',rules:202,controller:'adaptive'},{
  async intervene(w,{until,since,a,b,omit}){
    const g=w.state.spatialGrid;
    if (!w.watchGuard) {
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Workers unavailable');
      const prior=new WeakMap(), last=new WeakMap();
      const data=w.watchGuard={events:[],meals:[],intercept:0,loaded:0,behind:0,paid:0,removed:0,contacts:0};
      function pair(u,v){return since===undefined || (w.tick>=since && u.id===a && v.id===b)}
      g.omitInterception=(u,p,v,q,t)=>{
        if (!pair(u,v)) return false;
        // More than one guard can compete for the same strike. Preserve
        // the original target before any of them replace it.
        if (!prior.has(t)) prior.set(t,t.item?.pointRef ? t.item.bodyRef : undefined);
        return !!omit;
      };
      g.observeInterception=(u,p,v,q,t,load)=>{
        if (!pair(u,v))return;
        data.intercept++;
        if (!load) return;
        data.loaded++;
        const prev=last.get(p), direct=prior.get(t)===v;
        if (direct) data.behind++;
        last.set(p,{q,tick:w.tick,direct});
        if (prev && prev.q===q && prev.tick===w.tick-1 && prev.direct===direct) return;
        data.events.push({tick:w.tick,a:u.id,i:u.massPoints.indexOf(p),b:v.id,j:v.massPoints.indexOf(q),
          host:q.nodeType,direct,work:load.work,x:q.pos.x,y:q.pos.y});
      };
      if (since!==undefined) {
        const wound=g.observePartnerWound;
        g.observePartnerWound=(u,v,p,q,lost,gain,thorn)=>{
          wound?.(u,v,p,q,lost,gain,thorn);
          if (pair(u,v) && !thorn) {
            data.removed+=lost;
            data.paid+=gain;
            data.meals.push({tick:w.tick,i:u.massPoints.indexOf(p),j:v.massPoints.indexOf(q),lost,gain});
          }
        };
        g.observeLoad=(u,v)=>{if (pair(u,v)) data.contacts++};
      }
    }
    const d=w.watchGuard;
    function pose(){
      return [a,b].map(id=>{
        const v=w.living.get(id);
        if(v)return {energy:v.creatureEnergy,points:v.massPoints.map(p=>[p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y,p.localReserve])};
      });
    }
    while (w.tick<until) {
      if (w.tick===since-1) {
        d.opening=pose();
        if (!d.opening.every(Boolean)) throw Error('One of the specified animals is missing at the opening tick');
      }
      w.step(); await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost WebGPU');
    }
    return {seed:w.seed,tick:w.tick,...d,events:d.events.splice(0),meals:d.meals.splice(0),
      end:since<=w.tick?pose().map(v=>v?.energy):undefined};
  }
});
try {
  if (host.seed!==seed || host.rules!==202 || host.habitat!=='tidelands' || host.scale!==4 ||
      host.tick>=(since??until)) throw Error('Check world and start tick');
  for(let tick=host.tick;tick<until;){
    const next=output && tick<since-1?since-1:until;
    const result=await host.intervene({until:Math.min(next,tick+1000),since,a,b,omit});
    tick=result.tick;
    if(output && tick===since-1)await pipeline(host.stream(true),createWriteStream(output,{flags:'wx'}));
    console.log(JSON.stringify(result));
  }
} finally {await host.dispose()}
