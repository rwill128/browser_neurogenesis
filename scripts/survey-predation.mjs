#!/usr/bin/env node
// Parallel Chrome survey. Count every meal, including a predator's last one.
// Each contact is a fresh fang attempt on another body, including zero work.
// fed counts transfers, including repeated draws while lodged. pressureCost
// covers attacks on others. self counts wounds from both fangs and thorns.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { CURRENT_RULES, browserScales } from '../sim-server/public/observatory/dimensions.mjs';
const { values } = parseArgs({options:Object.fromEntries(Object.entries({
  seed:'1321', scale:'4', habitat:'archipelago', ticks:'18000', interval:'3000', rules:String(CURRENT_RULES)
}).map(([k,v])=>[k,{type:'string',default:v}]))});
const { habitat } = values;
const [seed,scale,ticks,interval,rules] = ['seed','scale','ticks','interval','rules'].map(k=>Number(values[k]));
if (!Number.isSafeInteger(seed) || seed<0 || seed>0xffffffff || !browserScales(habitat).includes(scale) ||
    ![ticks,interval,rules].every(x=>Number.isSafeInteger(x)&&x>0) || rules<177 || rules>CURRENT_RULES)
  throw Error('Invalid survey settings.');
const opts = { seed, scale, habitat, rules, controller:'adaptive' };
const host = await startChrome(opts, {
  async intervene(w, steps) {
    if (!w.huntSurvey) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Three workers required.');
      w.huntSurvey = { earned:[0,0,0], losses:new Map() };
    }
    const { earned, losses } = w.huntSurvey;
    const grid = w.state.spatialGrid, attacks = new Set(), meals = new Map(), pairs = new Set();
    const s = { contacts:0, loads:0, opened:0, fed:0, prey:0, potential:0, self:0, pressureCost:0, catches:0,
      held:0, heldPrey:0, closeKin:0, births:0, preyParent:0, primaryParent:0 };
    grid.observeLoad = (a,b,p,q,t,l,x,y,paid)=>{
      s.contacts++; attacks.add(a.id);
      if (!l) return;
      s.loads++;
      s.pressureCost+=l.driveCost??0;
      if (l.cutWork>0) s.opened++;
    };
    grid.observeStrike = (a,b,p,q,paid,x,y,potential)=>{s.potential+=potential;};
    grid.observeSelfStrike = (a,p,q,t,l,x,y,lost)=>{s.self+=lost;};
    grid.observeEmbedding = ()=>{s.catches++;};
    grid.observeEmbeddedMeal = (a,b,p,q,n)=>{s.heldPrey+=n;};
    grid.observeEmbeddedPull = ()=>{s.held++;};
    grid.observeExchange = (a,b,n)=>{
      s.fed++; s.prey+=n;
      const parents = b => [b.parentBodyId,b.pollenParentId].filter(id=>Number.isSafeInteger(id)&&id>=0);
      const bp=parents(b);
      if (bp.includes(a.id) || parents(a).some(id=>id===b.id||bp.includes(id))) s.closeKin+=n;
      meals.set(a.id,(meals.get(a.id)??0)+n);
      pairs.add(a.id+'/'+b.id);
      losses.set(b.id,(losses.get(b.id)??0)+n);
    };
    const primary = b => b.energyGainedFromPredation > b.energyGainedFromEating + b.energyGainedFromPhotosynthesis;
    const start=w.tick;
    for(let i=0;i<steps;i++){
      const births=w.births;
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver) throw Error('WebGPU lost.');
      if (w.births!==births) for(const b of w.population) if(b.observation.tick===w.tick){
        s.births++;
        const parent = w.living.get(b.parentBodyId);
        if (parent?.energyGainedFromPredation>0) s.preyParent++;
        if (parent && primary(parent)) s.primaryParent++;
      }
    }
    const { photosynthesis, eating, predation } = w.state.globalEnergyGains;
    const gross=[photosynthesis,eating,predation];
    const live = { n:w.population.length, armed:0, used:0, majority:0, netMajority:0, noLeaves:0 };
    let best=null;
    for(const b of w.population){
      gross[0]+=b.energyGainedFromPhotosynthesis;
      gross[1]+=b.energyGainedFromEating;
      gross[2]+=b.energyGainedFromPredation;
      if(b.massPoints.some(p=>p.nodeType===0 && !p.thorn)) live.armed++;
      if(b.energyGainedFromPredation>0) live.used++;
      if(primary(b)){
        live.majority++;
        if(!b.massPoints.some(p=>p.nodeType===2)) live.noLeaves++;
        if(b.energyGainedFromPredation-(losses.get(b.id)??0)>b.energyGainedFromEating+b.energyGainedFromPhotosynthesis) live.netMajority++;
      }
      const n=meals.get(b.id);
      if(n>(best?.received??0)) best={id:b.id,received:n,lost:losses.get(b.id)??0,
        born:b.observation.tick,offspring:b.observation.offspring,majority:primary(b)};
    }
    const intake=gross.map((v,i)=>v-earned[i]);
    if(Math.abs(s.prey-intake[2])>1e-7*Math.max(1,s.prey)) throw Error('Unmatched prey intake');
    w.huntSurvey.earned=gross;
    for(const id of losses.keys()) if(!w.living.has(id)) losses.delete(id);
    return {start,tick:w.tick,live,intake,...s,attackers:attacks.size,feeders:meals.size,pairs:pairs.size,best};
  }
});
try {
  for(let from=0;from<ticks;from+=interval) {
    const row=await host.intervene(Math.min(ticks-from,interval));
    console.log(JSON.stringify({...opts,...row}));
  }
} finally {await host.dispose();}
