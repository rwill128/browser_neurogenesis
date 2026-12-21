// One real parcel, one cutter. Keep the strike and release in both replays.
// In the control, only the cutter's mouths must pass over this particular
// particle. Every other source of food and competing mouth remains active.
import {startChrome} from './webgpu-world.mjs';

async function observe(w,{tick,cutter,owner,follow,block}) {
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(w.tick>=tick || w.rules!==152 || !await enableParallelFlow(w) || !await enableParallelDrift(w,2))
    throw Error('Expected an earlier rules 152 save with parallel water');
  const grid=w.state.spatialGrid, samples=[], bites=[], contacts=[], diners={};
  let parcel,release,strike;
  grid.observeFilterRelease=(b,f,amount,mid,p)=>{
    if(w.tick!==tick || b.id!==owner)return;
    if(parcel || !p)throw Error('Could not isolate a single spill');
    parcel=p;
    release={owner,parent:b.observation.parent,generation:b.generation,amount,a:f.a,b:f.b};
  };
  grid.observeFilterTear=(b,f,attacker,fang)=>{
    if(w.tick!==tick || b.id!==owner)return;
    if(!parcel || attacker?.id!==cutter)throw Error('Unexpected cause of release');
    strike={cutter,generation:attacker.generation,fang:attacker.massPoints.indexOf(fang),fouling:fang.fouling};
  };
  grid.blockLooseUptake=(b,p,food)=>{
    if(food!==parcel)return false;
    contacts.push([w.tick,b.id,b.massPoints.indexOf(p)]);
    return block && b.id===cutter;
  };
  function receipt(b,cell,amount){
    const o=b.observation;
    diners[b.id]={parent:o.parent,donor:o.donor,born:o.tick,generation:b.generation};
    bites.push([w.tick,b.id,cell,amount]);
  }
  grid.observeFood={sight(){},bite(b,p,food,amount){
    if(food===parcel)receipt(b,b.massPoints.indexOf(p),amount);
  }};
  grid.observeFilterCatch=(b,f,food,amount)=>{
    if(food===parcel)receipt(b,'filter',amount);
  };
  const start=w.tick;
  while(w.tick<tick+follow) {
    w.step(); await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU lost');
    if(w.tick===tick && !strike)throw Error('The specified cut did not occur');
    const dt=w.tick-tick;
    if(dt>=-1 && (dt<4 || dt%60===0 || dt===follow)){
      const b=w.living.get(cutter);
      samples.push({dt,alive:!!b,n:b?.massPoints.length,energy:b?.creatureEnergy,
        packed:b?.provisions.held,food:b?.energyGainedFromEating,kids:b?.observation.offspring,
        remaining:parcel?.isEaten || parcel?.life<=0?0:parcel?.detritusEnergy});
    }
  }
  return {seed:w.seed,scale:w.scale,start,tick,block,release,strike,contacts,bites,diners,samples};
}

const [resume,...params]=process.argv.slice(2);
const [tick,cutter,owner,follow=600]=params.map(Number);
if(!resume || ![tick,cutter,owner,follow].every(Number.isSafeInteger) || follow<1)
  throw Error('Expected SAVE.ngz TICK CUTTER OWNER [FOLLOW_TICKS]');
const arms=await Promise.all([false,true].map(async block=>{
  const host=await startChrome({resume},{intervene:observe});
  try{return await host.intervene({tick,cutter,owner,follow,block})}
  finally{await host.dispose()}
}));
for(const key of ['strike','release']) {
  if(JSON.stringify(arms[0][key])!==JSON.stringify(arms[1][key]))throw Error('Unmatched '+key);
}
if(JSON.stringify(arms[0].samples.slice(0,2))!==JSON.stringify(arms[1].samples.slice(0,2)))
  throw Error('Arms already differed at release');
console.log(JSON.stringify(arms));
