// Isolate the change in the price paid by one animal. Retain R198
// plankton and the original bills of every other animal in both forks.
import assert from 'node:assert/strict';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {startChrome} from './webgpu-world.mjs';

const [seed,id,from,ticks=3600]=process.argv.slice(2).map(Number);
assert.ok([seed,id,from,ticks].every(n=>Number.isSafeInteger(n)&&n>=0)&&ticks>0);
const settings={seed,scale:4,rules:198,controller:'adaptive',habitat:'tidelands'};
const file=process.argv[6];
assert.ok(file,'Supply a new save path after the tick count.');
const driver={
  async intervene(w,{id,from,ticks,priceRules}){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    const {maintenancePrice}=await import('./full-sim/js/classes/membrane.mjs');
    const {motionCharge,otherCharge}=await import('./observatory/energyTrail.mjs');
    const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
    const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
    async function step(){
      w.step();await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
    }
    if(!priceRules){
      while(w.tick<from)await step();
      if(!w.living.has(id))throw Error('Animal unavailable');
      return;
    }
    const b=w.living.get(id),f=w.fluid;
    if(w.tick!==from||!b?.numEaterNodes||b.massPoints.some(p=>p.nodeType===N.PHOTOSYNTHETIC))
      throw Error('Expected a mouth and no chloroplast cells at the fork');
    const origin=b.getAveragePosition(),priceStats={samples:0,total:0,peak:0};
    const grid=w.state.spatialGrid;
    if(grid.quoteMaintenance)throw Error('Use a private world');
    Object.defineProperty(grid,'quoteMaintenance',{value(body,p,z,n,price){
      if(body!==b)return;
      const next=priceRules===w.rules?price:maintenancePrice(b.surfaceGenes,b.tunedDepth,z,n,priceRules);
      priceStats.samples++;priceStats.total+=next;
      priceStats.peak=Math.max(priceStats.peak,next);
      return next;
    }});
    const series=[];
    function snapshot(){
      const c=b.getAveragePosition();
      const z=f.depthField[f.IX(Math.floor(c.x/f.scaleX),Math.floor(c.y/f.scaleY))];
      const base=b.energyCostFromBaseNodes, motion=motionCharge(b), brain=b.energyCostFromNeuronNodes;
      return {tick:w.tick,x:c.x,y:c.y,z,cells:b.massPoints.length,mouths:b.numEaterNodes,
        links:b.springs.filter(s=>s.photo>0).length,energy:b.creatureEnergy,capacity:b.currentMaxEnergy,
        base,motion,brain,upkeep:base+motion+brain+b.energyCostFromEyeNodes+otherCharge(b),
        light:b.energyGainedFromPhotosynthesis,food:b.energyGainedFromEating,
        seed:b.observation.seedIntake??0,nectar:b.nectarEaten??0,prey:b.energyGainedFromPredation,
        brood:b.energyTransferredToOffspring??0};
    }
    let reach=0,deepTicks=0,death=null,returned=null,deep=null;
    const opening=snapshot();
    series.push(opening);
    for(let i=1;i<=ticks;i++){
      await step();
      const p=snapshot();
      if(!w.living.has(id)){
        death=b.unstableReason??'unknown';
        series.push(p);break;
      }
      if(i%60===0||i===ticks)series.push(p);
      reach=Math.max(reach,Math.hypot(wrapDelta(p.x-origin.x,w.width),wrapDelta(p.y-origin.y,w.height)));
      if(p.z>=Math.fround(.82)){deepTicks++;deep??=p.tick}
      if(deep!==null && returned===null && p.z<=Math.fround(.47))returned=p.tick;
    }
    return {priceRules,opening,last:series.at(-1),death,priceStats,deep,deepTicks,returned,reach,series};
  }
};
async function run(resume,fn){
  const host=await startChrome({...settings,resume},driver);
  try{return await fn(host)}finally{await host.dispose()}
}
await run(undefined,async host=>{
  await host.intervene({id,from});
  await pipeline(host.stream(true),createWriteStream(file,{flags:'wx'}));
});
const trials=[];
for(const priceRules of [198,199]){
  const row=await run(file,host=>host.intervene({id,from,ticks,priceRules}));
  if(trials.length)assert.deepEqual(row.opening,trials[0].opening);
  trials.push(row);
  console.error(id,priceRules,row.last.tick,row.death,row.last.energy,row.last.food,row.last.light,row.reach);
}
console.log(JSON.stringify({settings,id,from,ticks,trials}));
