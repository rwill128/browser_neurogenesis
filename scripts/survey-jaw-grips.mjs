#!/usr/bin/env node
// Observe the initiator of each animal grip. Fang resolution precedes
// clasp resolution. Count only grips already present at the start of a
// tick and still present at its end, never the initial collision itself.
import {mkdir,writeFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {startChrome} from './webgpu-world.mjs';

const [dir,...args]=process.argv.slice(2);
const [seed,ticks=12000,scale=4,rules=200]=args.map(Number);
if(!dir || ![seed,ticks,scale,rules].every(Number.isSafeInteger) || ticks<1 || ![199,200].includes(rules))
  throw Error('Usage: node scripts/survey-jaw-grips.mjs NEW_DIR SEED [TICKS SCALE RULES]');
const settings={seed,scale,rules,habitat:'tidelands',controller:'adaptive'};
await mkdir(dir);
const host=await startChrome(settings,{
  async intervene(w,steps){
    if(!w.gripSurvey){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
      const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
      const {projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
      const {default:config}=await import('./full-sim/js/config.js');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      const s=w.gripSurvey={bonds:0,events:[],meals:[],total:0,opposed:[],live:new WeakMap(),hits:[]};
      const dist=(p,q)=>Math.hypot(wrapDelta(p.pos.x-q.pos.x,w.width),wrapDelta(p.pos.y-q.pos.y,w.height));
      const armed=p=>p.nodeType===N.PREDATOR && !p.thorn && !p.detached;
      const key=p=>p.policyOrigin;
      const grid=w.state.spatialGrid;
      if(grid.observeExchange)throw Error('Use a private world');
      grid.observeExchange=(a,b,paid,fang,target)=>{
        if(!(paid>0))return;
        s.total+=paid;
        const tip=projectFang(a,fang,config);
        for(const h of s.hits)if(h.a===a && h.b===b && h.fang!==fang && h.tip && tip &&
            h.tip.ux*tip.ux+h.tip.uy*tip.uy<-.5)
          s.opposed.push([w.tick,a.id,b.id,a.generation,h.paid+paid]);
        s.hits.push({a,b,fang,target,paid,tip});
      };
      s.sample=()=>{
        const links=w.state.claspPass.links;
        for(const {a,b,p,q,row} of links){
          if(row.age===1)s.bonds++;
          let e=s.live.get(row);
          if(!e && a.numPredatorNodes && a.massPoints.some(armed)){
            const fangs=a.massPoints.filter(armed);
            const edges=a.muscles?.filter(m=>m.p1===p||m.p2===p)??[];
            const event={a:a.id,b:b.id,start:w.tick,age:row.age,gen:a.generation,hand:key(p),held:key(q),
              latch:p.canBeGrabber,touch:p.touchGain,fangs:fangs.map(f=>[key(f),f.fangReach,f.fangSwing,
                f.touchTurn,dist(f,q),f.fangBend??0]),muscles:edges.length};
            e={event,fangs,edges,length:edges.map(m=>dist(m.p1,m.p2)),shorten:0,work:0};
            s.live.set(row,e);
            s.events.push(event);
          }
          if(!e || w.tick===e.event.start)continue;
          for(let i=0;i<e.edges.length;i++){
            const m=e.edges[i];
            if(!(m.muscleTension>0)||m.detached)continue;
            const length=dist(m.p1,m.p2);
            e.shorten=Math.max(e.shorten,e.length[i]-length);
            e.work+=m.muscleTension*Math.max(0,m.lengthAtActivation-length);
          }
          for(const h of s.hits)if(h.a===a && h.b===b){
            const f=h.fang;
            (h.grips??=[]).push({hand:key(p),held:key(q),start:e.event.start,age:row.age,
              distance:dist(f,q),shorten:e.shorten,work:e.work,bend:f.fangBend??0});
          }
        }
        for(const {a,b,fang,target,paid,grips} of s.hits)
          s.meals.push({t:w.tick,a:a.id,b:b.id,gen:a.generation,fang:key(fang),target:key(target),paid,grips});
        s.hits.length=0;
      };
    }
    const s=w.gripSurvey;
    for(let i=0;i<steps;i++){
      const tick=w.tick+1;
      w.step();await w.fluid.settled();
      if(!w.fluid.solver||w.tick!==tick)throw Error('Lost GPU or tick');
      s.sample();
    }
    const prey=w.population.reduce((n,b)=>n+b.energyGainedFromPredation,w.state.globalEnergyGains.predation);
    if(!(Math.abs(prey-s.total)<1e-6*Math.max(1,prey)))throw Error('Payment mismatch '+prey+' vs '+s.total);
    const result={tick:w.tick,pop:w.population.length,births:w.births,deaths:w.deaths,prey,
      bonds:s.bonds,events:s.events,meals:s.meals,opposed:s.opposed};
    s.events=[];s.meals=[];s.opposed=[];
    return result;
  }
});
try{
  const start=performance.now();
  for(let i=0;i<ticks;i+=600){
    const stats=await host.intervene(Math.min(600,ticks-i));
    const {meals,events,opposed,...rest}=stats;
    const seconds=(performance.now()-start)/1000;
    await writeFile(dir+'/'+stats.tick+'.json',JSON.stringify({...settings,...stats,seconds}),{flag:'wx'});
    if(process.env.JAW_SAVES==='1' && stats.tick%3000===0)
      await pipeline(host.stream(true),createWriteStream(dir+'/'+stats.tick+'.ngz',{flags:'wx'}));
    console.log(JSON.stringify({...rest,seconds,armed:events.length,meals:meals.length,
      held:meals.filter(m=>m.grips).length,opposed:opposed.length}));
  }
}finally{await host.dispose()}
