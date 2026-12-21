// Each arm runs in a fresh, disposable WebGPU replay. Do not export a save.
// Pre-filter archives use a lab implant on a single adult. Modern archives
// should start before the focal animal develops its strand (even before birth).
import { startChrome } from './webgpu-world.mjs';

async function probe(w,{id,ticks,mode}) {
  const {default: config}=await import('./full-sim/js/config.js');
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(w.rules<150 || w.rules>152 || !await enableParallelFlow(w) || !await enableParallelDrift(w,2))
    throw Error('Expected a rules 150–152 archive with three workers');
  let b=w.living.get(id);
  const implant=w.rules<152;
  if(implant) {
    if (!b || b.numEaterNodes<2) throw Error('Need two living mouths for the implant');
    b.surfaceGenes={...b.surfaceGenes,mucus:.85};
    // The loaded world retains its old founding and reproduction bindings.
    // Each arm uses the same changes to local costs and contact physics.
    config.EVOLUTION_RULES=152;
  } else if(b?.filterWeb) throw Error('Start before the first attachment');
  const start=w.tick, rows=[], catches=[], children=[], grid=w.state.spatialGrid;
  grid.filterTrial=animal=>animal.id===id ? mode : implant ? 'absent' : 'normal';
  grid.observeFilterCatch=(animal,f,p,amount)=>{
    if(animal.id===id) catches.push({tick:w.tick,amount});
  };
  function sample() {
    rows.push({t:w.tick-start,alive:w.living.has(id),n:b.massPoints.length,kids:b.observation.offspring,
      food:b.energyGainedFromEating,light:b.energyGainedFromPhotosynthesis,energy:b.creatureEnergy,
      x:b.massPoints[0]?.pos.x,y:b.massPoints[0]?.pos.y,...b.filterWeb});
  }
  if(b)sample();
  while(w.tick<start+ticks){
    const births=w.births;
    w.step();
    await w.fluid.settled();
    if(config.EVOLUTION_RULES!==152 || !w.fluid.solver) throw Error('Unexpected change of engine');
    b??=w.living.get(id);
    if(!b)continue;
    if(births!==w.births)for(const child of w.population) {
      const o=child.observation;
      if(o.tick===w.tick && (o.parent===id || o.donor===id)) children.push(child.id);
    }
    if(!rows.length || (w.tick-start)%30===0 || w.tick===start+ticks || !w.living.has(id)) sample();
    if(!w.living.has(id))break;
  }
  if(!b)throw Error('No admission for the chosen ID');
  return {id,seed:w.seed,rules:w.rules,start,mode,implant,mucus:b.surfaceGenes.mucus,
    born:b.observation.tick,parent:b.observation.parent,donor:b.observation.donor,children,rows,catches};
}

const [resume,target,duration='480',mode='normal']=process.argv.slice(2);
const id=Number(target), ticks=Number(duration);
if(!resume || !Number.isSafeInteger(id) || !Number.isSafeInteger(ticks) || ticks<1 ||
  !['normal','sealed','absent'].includes(mode)) throw Error('Expected SAVE.ngz ID [ticks] [normal|sealed|absent]');
const host=await startChrome({resume},{intervene:probe});
try {console.log(JSON.stringify(await host.intervene({id,ticks,mode})))}
finally {await host.dispose()}
