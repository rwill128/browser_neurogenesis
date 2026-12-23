// Observe first departures in a normal full world, including failures.
// A mouth and absent chloroplast cells qualify. Inspect link pigment and
// actual intake separately. Keep the animal reference for its final bill.
import { startChrome } from './webgpu-world.mjs';
import assert from 'node:assert/strict';
const [seed=1321,rules=199,ticks=6000,scale=4]=process.argv.slice(2).map(Number);
assert.ok([seed,rules,ticks,scale].every(x=>Number.isSafeInteger(x)&&x>=0)&&ticks>0);
const settings={seed,rules,scale,habitat:'tidelands',controller:'adaptive'};
const host=await startChrome(settings,{
  async intervene(w,steps){
    if(!w.exits){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
      const {motionCharge,otherCharge}=await import('./observatory/energyTrail.mjs');
      const {maintenancePrice}=await import('./full-sim/js/classes/membrane.mjs');
      const {groundAt}=await import('./full-sim/js/engine/land.mjs');
      const {looseStock}=await import('./full-sim/js/classes/plankton.mjs');
      const {philox4x32}=await import('./full-sim/js/engine/counterRandom.mjs');
      const {DT}=await import('./observatory/world.mjs');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      const last=new WeakMap(),watching=new Map(),records=[],f=w.fluid,seen=new Set();
      const z=i=>f.depthField[i],tile=p=>f.IX(Math.floor(p.x/f.scaleX),Math.floor(p.y/f.scaleY));
      const mouth=b=>b.numEaterNodes>0 && !b.massPoints.some(p=>p.nodeType===N.PHOTOSYNTHETIC);
      const threshold=Math.fround(.47), edge=Math.fround(.82);
      const shelf={tiles:0,stock:0},deep={tiles:0,stock:0};
      function zone(x,y){
        const depth=z(f.IX(Math.floor(x/f.scaleX),Math.floor(y/f.scaleY)));
        if(depth>=edge)return deep;
        if(depth<=threshold && groundAt(f,x,y)<.5)return shelf;
      }
      function sampleStock(){
        for(let j=0;j<f.size;j++)for(let i=0;i<f.size;i++){
          const region=zone((i+.5)*f.scaleX,(j+.5)*f.scaleY);
          if(region)region.tiles++;
        }
        for(const p of w.state.particles){
          if(p.planktonEnergy===undefined)continue;
          const region=zone(p.pos.x,p.pos.y);
          if(region)region.stock+=looseStock(p);
        }
      }
      // Replay the grain's original decay draws at full rate, without
      // consuming randomness or changing the world. Age counts completed
      // steps, even when the current bite takes the last of the stock.
      const previous=new WeakMap(),words=new Uint32Array(4),word=2**32;
      function pastOldExpiry(p){
        const c=f.config;
        if(c.IS_PARTICLE_LIFE_INFINITE)return false;
        const clock=previous.get(p)??{life:1,age:0};
        while(clock.age<p.walkAge && clock.life>0){
          const k=clock.age++;
          philox4x32(k|0,(k/word)|0,0,0x57414c4b,p.walkKey|0,(p.walkKey/word)|0,words);
          clock.life-=(c.PARTICLE_BASE_LIFE_DECAY+words[2]/word*c.PARTICLE_LIFE_DECAY_RANDOM_FACTOR)*DT*60;
        }
        previous.set(p,clock);
        return clock.life<=0;
      }
      // Gross bites after departure. Filter catches can be digested later,
      // so record those meals separately from direct bites.
      function bite(b,site,p,amount){
        const r=watching.get(b);
        if(!r)return;
        const food=p.detritusEnergy===undefined?'plankton':'remains';
        r.meals[food]+=amount;
        if(food==='plankton' && pastOldExpiry(p))r.meals.pastOldExpiry+=amount;
      }
      if(w.state.spatialGrid.observeFood)throw Error('Use a private world');
      w.state.spatialGrid.observeFood={sight(){},bite,linkBite:bite};
      function measure(b,i){
        const n=w.state.nutrientField[i];
        const base=b.energyCostFromBaseNodes, motor=motionCharge(b),brain=b.energyCostFromNeuronNodes;
        return {tick:w.tick,z:z(i),n,p:maintenancePrice(b.surfaceGenes,b.tunedDepth,z(i),Math.max(n*f.config.globalNutrientMultiplier,f.config.MIN_NUTRIENT_VALUE),w.rules),
          cells:b.massPoints.length,e:b.creatureEnergy,max:b.currentMaxEnergy,
          base,motor,brain,upkeep:base+motor+brain+otherCharge(b)+b.energyCostFromEyeNodes,
          nectar:b.nectarEaten??0,food:b.energyGainedFromEating,filtered:b.filterWeb?.meals??0,
          seed:b.observation.seedIntake??0,light:b.energyGainedFromPhotosynthesis,
          prey:b.energyGainedFromPredation,brood:b.energyTransferredToOffspring??0};
      }
      function sample(){
        if(w.tick>0 && w.tick%30===0)sampleStock();
        for(const [b,r] of watching){
          if(w.living.has(b.id))continue;
          r.end=measure(b,r.i);r.death=b.unstableReason??'unknown';watching.delete(b);
        }
        for(const b of w.population){
          const i=tile(b.getAveragePosition()),depth=z(i),before=last.get(b);
          last.set(b,depth);
          if(mouth(b))seen.add(b.id);
          let r=watching.get(b);
          if(!r){
            if(!(before<=threshold && depth>threshold && mouth(b))||seenDepartures.has(b.id))continue;
            seenDepartures.add(b.id);
            r={id:b.id,born:b.observation.tick,gen:b.generation,links:b.springs.filter(s=>s.photo>0).length,
               meals:{plankton:0,remains:0,pastOldExpiry:0},
               solarPlan:b.blueprintPoints.some(p=>p.nodeType===N.PHOTOSYNTHETIC)||b.blueprintSprings.some(s=>s.photo>0),
               mouths:b.numEaterNodes,fangs:b.numPredatorNodes,entry:measure(b,i),peak:depth,series:[]};
            records.push(r);watching.set(b,r);
          }
          r.i=i;r.peak=Math.max(depth,r.peak);
          if(depth>=edge)r.deep??=measure(b,i);
          if(depth<=threshold)r.returned??=measure(b,i);
          if(!mouth(b))r.changed??=w.tick;
          if((w.tick-r.entry.tick)%120===0)r.series.push(measure(b,i));
        }
      }
      const seenDepartures=new Set();
      sample();
      w.exits={sample,report(){return {tick:w.tick,population:w.population.length,seen:seen.size,records,shelf,deep,
        alive:Array.from(watching,([b,r])=>({id:b.id,now:measure(b,r.i)}))}}};
    }
    for(let t=0;t<steps;t++){
      w.step();await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
      w.exits.sample();
    }
    return w.exits.report();
  }
});
try{
  let result;
  for(let i=0;i<ticks;i+=1500){
    result=await host.intervene(Math.min(ticks-i,1500));
    console.error(seed,rules,result.tick,result.seen,result.records.length,result.records.filter(r=>r.deep).length);
  }
  console.log(JSON.stringify({settings,...result}));
}finally{await host.dispose()}
