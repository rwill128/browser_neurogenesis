#!/usr/bin/env node
// Full-world event recorder. Never intervene in an animal's decisions.
// One compressed chunk per interval, including the opening geography.
import {mkdir,writeFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {gzipSync} from 'node:zlib';
import {startChrome} from './webgpu-world.mjs';
import {CURRENT_RULES,browserScales} from '../sim-server/public/observatory/dimensions.mjs';

const [dir,...args]=process.argv.slice(2);
const [seed,scale=4,ticks=36000,rules=CURRENT_RULES,interval=1500]=args.map(Number);
const settings={seed,scale,rules,habitat:'tidelands',controller:'adaptive'};
if(!dir||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||
    !browserScales(settings.habitat).includes(scale)||rules<198||rules>CURRENT_RULES||
    ![ticks,rules,interval].every(n=>Number.isSafeInteger(n)&&n>0))
  throw Error('Usage: node scripts/survey-island-hunts.mjs NEW_DIR SEED [SCALE TICKS RULES INTERVAL]');
await mkdir(dir);
const host=await startChrome(settings,{
  async intervene(w,steps){
    if(!w.huntLog){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {referenceBanks}=await import('./observatory/referenceBanks.mjs');
      const {groundAt}=await import('./full-sim/js/engine/land.mjs');
      const {DEEP_WATER}=await import('./full-sim/js/engine/deepPassage.mjs');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      const f=w.fluid,n=f.size,banks=w.referenceBanks;
      const dry=f.land.map(x=>+(x>=.5)),islands=referenceBanks(f,dry,dry);
      const sites=Array.from({length:n*n},(_,i)=>{
        const x=(i%n+.5)*f.scaleX,y=(Math.floor(i/n)+.5)*f.scaleY;
        return [banks.patchAt(x,y),islands.patchAt(x,y),+f.depthField[i].toFixed(3),+f.land[i].toFixed(3)];
      });
      const map={n,sx:f.scaleX,sy:f.scaleY,banks:banks.count,islands:islands.count,sites};
      const edge=Math.fround(DEEP_WATER), shelf=Math.fround(.47);
      const state={map,events:[],admitted:0,total:0};
      const alive=new Map();
      function site(x,y){
        return f.IX(Math.floor(x/f.scaleX),Math.floor(y/f.scaleY));
      }
      const grid=w.state.spatialGrid;
      if(grid.observeExchange)throw Error('Use a private world.');
      let tick=0;
      grid.observeExchange=(a,b,paid,fang)=>{
        const {x,y}=a.getAveragePosition();
        state.events.push(['bite',tick,a.id,b.id,paid,site(x,y),site(fang.pos.x,fang.pos.y)]);
        state.total+=paid;
      };
      function read(b,x,y,z,i){
        state.events.push(['at',tick,b.id,i,z,x,y,b.creatureEnergy,b.energyGainedFromPredation,
          b.energyGainedFromEating,b.energyGainedFromPhotosynthesis,b.numPredatorNodes,b.massPoints.length,
          b.energyCostFromSwimmerNodes+b.energyCostFromJetNodes+(b.energyCostFromMuscleWork??0)+(b.energyCostFromMuscleTension??0),
          b.numJetNodes,b.numSwimmerNodes,groundAt(f,x,y)]);
      }
      function sample(){
        for(const [id,last] of alive)if(!w.living.has(id)){
          const b=last.body;
          state.events.push(['death',tick,id,b.unstableReason,b.creatureEnergy,b.energyGainedFromPredation]);
          alive.delete(id);
        }
        for(const b of w.population){
          const {x,y}=b.getAveragePosition(),i=site(x,y),z=f.depthField[i];
          if(!(z>=0&&z<=1)||!Number.isFinite(x+y+b.creatureEnergy))throw Error('Bad sample');
          const level=z>=edge?2:z<=shelf?0:1;
          let last=alive.get(b.id);
          if(!last){
            if(b.observation.tick!==tick)throw Error('Missed admission');
            state.events.push(['born',tick,b.id,b.parentBodyId,b.pollenParentId??null,b.generation,
              b.observation.journey??null,i,b.observation.cellMix]);
            last={body:b};alive.set(b.id,last);state.admitted++;
          }
          if(i!==last.i||level!==last.level||tick%60===0||last.prey!==b.energyGainedFromPredation)
            read(b,x,y,z,i);
          last.i=i;last.level=level;last.prey=b.energyGainedFromPredation;
        }
      }
      state.step=async()=>{
        tick=w.tick+1;
        w.step();await f.settled();
        if(!f.solver||w.tick!==tick)throw Error('Lost WebGPU or tick');
        sample();
      };
      w.huntLog=state;
      sample();
    }
    const s=w.huntLog;
    for(let j=0;j<steps;j++)await s.step();
    if(s.admitted!==w.population.length+w.deaths)throw Error('Census mismatch');
    const prey=w.population.reduce((n,b)=>n+b.energyGainedFromPredation,w.state.globalEnergyGains.predation);
    if(Math.abs(prey-s.total)>1e-6*Math.max(1,prey))throw Error('Unaccounted prey income '+prey+' vs '+s.total);
    const result={tick:w.tick,pop:w.population.length,births:w.births,deaths:w.deaths,prey,
      banks:w.referenceBanks.count,events:s.events,map:s.map};
    s.events=[];s.map=null;
    return result;
  }
});
try{
  const start=performance.now();
  for(let t=0;t<ticks;t+=interval){
    const {events,map,...stats}=await host.intervene(Math.min(interval,ticks-t));
    const seconds=(performance.now()-start)/1000;
    const data={...settings,...stats,seconds,events,map};
    await writeFile(dir+'/'+stats.tick+'.json.gz',gzipSync(JSON.stringify(data),{level:2}),{flag:'wx'});
    console.log(JSON.stringify({...stats,seconds,events:events.length}));
    if(stats.tick===ticks||stats.tick%12000===0)
      await pipeline(host.stream(true),createWriteStream(dir+'/'+stats.tick+'.ngz',{flags:'wx'}));
  }
}finally{await host.dispose()}
