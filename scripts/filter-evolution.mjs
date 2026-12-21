// Run an uninterrupted full-physics Archipelago in a separate hardware WebGPU world.
// node scripts/filter-evolution.mjs OUTPUT SCALE SEED END_TICK RULES [normal|sealed|absent] [SAVE_EVERY] [RESUME]
import { mkdir, rename, link } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { census, writeCensus } from './body-census.mjs';
import { startChrome } from './webgpu-world.mjs';

async function observe(w,{ticks,mode}) {
  if (!w.cargoOrigins) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
    if(mode !== 'normal') w.state.spatialGrid.filterTrial=()=>mode;
    w.cargoOrigins=new WeakMap();
    w.measured=new Set();
  }
  const begin=performance.now();
  const grid=w.state.spatialGrid, cargo=w.cargoOrigins;
  const events={cuts:0,tears:0,severed:0,loadedCuts:0,lost:0,released:0,
    recovered:0,other:0,cutter:0,retrapped:0,examples:[]};
  const last=new WeakMap();
  grid.observeFilterCut=()=>events.cuts++;
  grid.observeFilterRelease=(b,f,amount,mid,p)=>{
    if(!p){events.lost+=amount;return}
    const spill={from:b.id,tick:w.tick,amount};
    cargo.set(p,spill);
    last.set(f,spill);
    events.released+=amount;
  };
  grid.observeFilterTear=(b,f,cutter)=>{
    events.tears++;
    if (!cutter) return;
    events.severed++;
    const spill=last.get(f);
    if (spill?.tick===w.tick) {
      events.loadedCuts++;
      spill.cutter=cutter.id;
      if(events.examples.length<4)events.examples.push(spill);
    }
  };
  grid.observeFilterCatch=(b,f,p,amount)=>{if(cargo.has(p))events.retrapped+=amount};
  grid.observeFood={sight(){},bite(b,point,p,amount){
    const spill=cargo.get(p);
    if(!spill)return;
    if(b.id===spill.from)events.recovered+=amount;
    else {
      events.other+=amount;
      if(b.id===spill.cutter)events.cutter+=amount;
      if(events.examples.length<8 || b.id===spill.cutter && events.examples.length<16)
        events.examples.push({...spill,to:b.id,bite:w.tick,meal:amount});
    }
  }};
  for(let i=0;i<ticks;i++){
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver) throw Error('WebGPU lost');
  }
  const size={}, frame={}, mixes=new Map(), regions={}, examples=[], families=[];
  let active=0, loaded=0, netParents=0, fed=0, sticky=0, tears=0, caught=0, meals=0, cost=0, pair=0, both=0, maxError=0;
  for(const b of w.population){
    const n=b.massPoints.length, m=b.blueprintPoints.length, o=b.observation;
    size[n]=(size[n]??0)+1;
    frame[m]=(frame[m]??0)+1;
    mixes.set(o.cellMix,(mixes.get(o.cellMix)??0)+1);
    const r=regions[o.regionId]??={n:0,small:0,large:0,webs:0};
    r.n++; if(n===3||n===4)r.small++; if(n>=8)r.large++;
    if(b.massPoints.filter(p=>p.nodeType===1).length>=2)pair++;
    if(b.blueprintPoints.some(p=>p.nodeType===0)&&b.blueprintPoints.some(p=>p.nodeType===2))both++;
    if(b.massPoints.some(p=>p.fouling>0))sticky++;
    if(w.rules>=151 && b.massPoints[0]?.localReserve!==undefined){
      const total=b.massPoints.reduce((s,p)=>s+(p.localReserve??0),0);
      maxError=Math.max(maxError,Math.abs(total-b.creatureEnergy));
    }
    const f=b.filterWeb;
    if(!f)continue;
    if(f.integrity>=.25){active++; r.webs++}
    if(f.load>0)loaded++;
    if(f.meals>0){fed++;if(o.offspring)netParents++}
    tears+=f.tears; caught+=f.caught; meals+=f.meals; cost+=f.cost;
    const example={id:b.id,n,m,g:b.generation,age:w.tick-o.tick,kids:o.offspring,
      region:o.regionId,food:b.energyGainedFromEating,light:b.energyGainedFromPhotosynthesis,
      mucus:b.surfaceGenes.mucus,parent:o.parent,donor:o.donor,...f};
    examples.push(example);
    // Require both a substantial receipt and a child at a sampling boundary.
    // A skipped parent breaks the chain. Keep numbers only, never dead bodies.
    if(f.meals>=50 && o.offspring) {
      w.measured.add(b.id);
      families.push(example);
    }
  }
  for(const a of families) {
    a.chain=[a.id];
    for(const p of [...w.living.get(a.id).observation.ancestors].reverse()) {
      if(!w.measured.has(p.id))break;
      a.chain.unshift(p.id);
    }
  }
  const counts=[...mixes.values()];
  const effective=counts.length?w.population.length**2/counts.reduce((s,n)=>s+n*n,0):0;
  if (!(maxError < 1e-6)) throw Error('Reserve mismatch '+maxError);
  return {tick:w.tick,seed:w.seed,scale:w.scale,rules:w.rules,mode,n:w.population.length,births:w.births,
    deaths:w.deaths,generation:w.maxGeneration,regions,size,frame,mixes:mixes.size,both,pair,active,loaded,fed,
    netParents,sticky,tears,caught,meals,cost,events,maxError,effective,qualified:families.length,
    family:families.sort((a,b)=>b.chain.length-a.chain.length || b.meals-a.meals)[0],
    elapsed:(performance.now()-begin)/1000,
    examples:examples.sort((a,b)=>b.meals-a.meals).slice(0,4)};
}
const [dir,s,z,t,v,mode='normal',interval='6000',resume]=process.argv.slice(2);
const [scale,seed,ticks,rules,every]=[s,z,t,v,interval].map(Number);
if(!dir||![scale,seed,ticks,rules,every].every(Number.isSafeInteger)||ticks<1||every<1||
  !['normal','sealed','absent'].includes(mode)) throw Error('Expected OUTPUT SCALE SEED END_TICK RULES [MODE] [SAVE_EVERY] [RESUME]');
await mkdir(dir);
const host=await startChrome({scale,seed,habitat:'archipelago',controller:'adaptive',rules,resume},{census,intervene:observe});
try {
  if(host.tick>=ticks || host.scale!==scale || host.seed!==seed || host.rules!==rules ||
     host.habitat!=='archipelago' || host.controller!=='adaptive') throw Error('Wrong experiment or end tick');
  let tick=host.tick;
  const series=[], snapshots=[];
  async function gallery(){
    const data=await host.census();
    snapshots.push(tick);
    const base=dir+'/tick-'+tick+'.html';
    await writeCensus({...data,mode,series,snapshots},base);
    // Both paths show a complete page even during a long unattended run.
    await link(base,dir+'/latest.partial');
    await rename(dir+'/latest.partial',dir+'/latest.html');
  }
  if(resume)await gallery();
  while(tick<ticks){
    const row=await host.intervene({ticks:Math.min(600,ticks-tick,every-tick%every),mode});
    console.log(JSON.stringify(row));
    tick=row.tick;
    const large=Object.values(row.regions).reduce((s,r)=>s+r.large,0);
    series.push({tick,n:row.n,large,active:row.active,fed:row.fed,parents:row.netParents,
      generation:row.generation,other:row.events.other,tears:row.events.tears});
    if(!(tick%every)||tick===ticks||!row.n) {
      const path=dir+'/tick-'+tick+'.ngz';
      await pipeline(host.stream(true),createWriteStream(path+'.partial',{flags:'wx'}));
      await rename(path+'.partial',path);
      await gallery();
    }
    if(!row.n)break;
  }
} finally {await host.dispose()}
