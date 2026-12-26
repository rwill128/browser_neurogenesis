#!/usr/bin/env node
// node scripts/bench-gpu-growth.mjs [ticks] [seed] [habitat] [scale] [growing|fixed]
// Stream a whole-world census every 600 ticks, including storage reservations.
// The fixed arm retains the opening allocations to reproduce capacity pressure.
import assert from 'node:assert/strict';
import {startChrome} from './webgpu-world.mjs';
import {launchFeatures} from '../sim-server/public/observatory/worldFeatures.mjs';

const [ticks='24000',seed='1467904446',habitat='tidelands',scale='4',mode='growing']=process.argv.slice(2);
assert(['growing','fixed'].includes(mode));
for(const n of [ticks,scale])assert(Number.isSafeInteger(+n) && +n>0);
assert(Number.isSafeInteger(+seed));

async function sample(world,{goal,growing}) {
  if(!goal){
    const {createGpuWorld}=await import('./observatory/gpuWorld.mjs');
    const canvas=document.body.appendChild(document.createElement('canvas'));
    canvas.width=1536;canvas.height=1130;
    const camera={x:world.width/2,y:world.height/2,zoom:Math.min(canvas.width/world.width,canvas.height/world.height)};
    const sim=await createGpuWorld(world,canvas,{autoGrow:growing});
    sim.scene.device.pushErrorScope('validation');
    window.study={sim,camera};
  }
  const {sim,camera}=window.study;
  while(sim.tick<goal){
    sim.submit(Math.min(48,goal-sim.tick),camera);
    await sim.done();
    if(sim.growthError)throw sim.growthError;
  }
  const row=await sim.census();
  if(row.tick!==goal || row.population!==sim.scene.bodies.length+row.births-row.deaths ||
     row.cells!==row.cellCounts.reduce((a,b)=>a+b))throw Error('Census mismatch at '+goal);
  const error=await sim.scene.device.popErrorScope();
  if(error)throw Error(error.message);
  sim.scene.device.pushErrorScope('validation');
  return {...row,expansions:sim.expansions};
}
const config={scale:+scale,seed:+seed,habitat,...launchFeatures(),controller:'genetic',spawnEyes:false,planFloorEnabled:false};
const host=await startChrome(config,{intervene:sample});
try {
  const columns=['tick','population','cells','links','births','deaths','maxGeneration','peakPopulation',
    'capacityBlocked','mineralBlocked','reservedBodies','reservedCells','reservedLinks',
    'bodyCapacity','cellCapacity','edgeCapacity','expansions'];
  console.log(columns.join(','));
  for(let goal=0;;goal=Math.min(+ticks,goal+600)){
    const data=await host.intervene({goal,growing:mode==='growing'});
    console.log(columns.map(k=>data[k]).join(','));
    if(goal===+ticks)break;
  }
}finally{await host.dispose();}
