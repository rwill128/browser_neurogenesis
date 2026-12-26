#!/usr/bin/env node
// node scripts/bench-gpu-joints.mjs [habitat] [seed] [warmup] [ticks] [pairs]
// Run the real resident world to a crowded state. Fork that one archive
// for each control, including the same water, gut contents and live mesh.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { supervisedChrome } from './supervise-chrome.mjs';
const {chromium}=createRequire(new URL('../sim-server/package.json',import.meta.url))('playwright-core');
const [habitat='tidelands',seed=1467904446,warmup=6000,ticks=960,pairs=2]=process.argv.slice(2);
const run={habitat,seed:Number(seed),warmup:Number(warmup),ticks:Number(ticks),pairs:Number(pairs)};
if(![run.seed,run.warmup,run.ticks,run.pairs].every(x=>Number.isSafeInteger(x)&&x>=0) ||
   !run.ticks || !run.pairs)throw Error('Expected seed and tick counts, with positive duration and pair count');
const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
try {
  const page=await browser.newPage();
  const root=new URL('../sim-server/public/',import.meta.url);
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!path)return route.fulfill({contentType:'text/html',body:'<!doctype html><canvas width="1280" height="960"></canvas>'});
    if(!/^(observatory|full-sim)\/[\w./-]+\.m?js$/.test(path))return route.abort();
    return route.fulfill({contentType:'text/javascript',body:await readFile(new URL(path,root))});
  });
  await page.goto('http://localhost/');
  const report=await page.evaluate(async ({habitat,seed,warmup,ticks,pairs})=>{
    const {createResidentBasin}=await import('./observatory/gpuSpacing.mjs');
    const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
    const {browserLaunch}=await import('./observatory/browserLaunch.mjs');
    const {SWIVEL,EXTENSOR_ROWS}=await import('./observatory/gpuSwivel.mjs');
    const {DIGESTER}=await import('./observatory/gpuDigestion.mjs');
    const {RECORD_WORDS}=await import('./observatory/gpuLifecycle.mjs');
    const {bodyScale,planKinds}=browserLaunch(new URLSearchParams());
    const world=await createResidentBasin({habitat,seed,scale:4,bodyScale,planKinds,controller:'genetic',
      dyes:false,spawnEyes:false,fieldOrgans:false,planFloorEnabled:false});
    const canvas=document.querySelector('canvas');
    const camera={x:world.width/2,y:world.height/2,zoom:Math.min(canvas.width/world.width,canvas.height/world.height)};
    const device=world.fluid.solver.device;
    if(device.adapterInfo.isFallbackAdapter)throw Error('Hardware GPU required');
    device.pushErrorScope('validation');
    const create=locked=>createGpuWorld(world,canvas,{lockJoints:locked});
    async function advance(sim,n){
      const end=sim.tick+n;
      while(sim.tick<end){
        sim.submit(Math.min(24,end-sim.tick),camera);
        await sim.done();
        if(sim.growthError)throw sim.growthError;
      }
    }
    // Follow lifetime IDs, never recycled slots. Measure surviving members
    // of the opening cohort separately from total births and kills.
    async function census(sim){
      const s=sim.scene;
      const {records,live,pattern,edges,extensors,events}=await readScene({...s,events:s.fangView.events},
        ['records','live','pattern','edges','extensors','events']);
      const u=new Uint32Array(records.buffer),marks=new Uint32Array(events.buffer);
      const members=new Map();
      for(let i=0;i<u.length;i+=RECORD_WORDS){
        if(!u[i+1])continue;
        let liveBody=false,hinge=false,rod=false,fang=false,gut=false,meal=0;
        for(let p=u[i];p<u[i]+u[i+1];p++){
          if(!live[4*p+2])continue;
          liveBody=true;
          const role=pattern[p*4+2];
          hinge||=role===SWIVEL;
          gut||=role===DIGESTER;
          if(role===0){fang=true;meal=Math.max(meal,marks[4*p]);}
        }
        if(!liveBody)continue;
        for(let k=u[i+2];k<u[i+2]+u[i+3];k++){
          if(extensors[k*4*EXTENSOR_ROWS]>0 && live[4*edges[4*k]+2] && live[4*edges[4*k+1]+2])rod=true;
        }
        members.set(u[i+4],{hinge,rod,hunter:fang&&gut,children:u[i+24],meal});
      }
      const c=await sim.census();
      if(members.size!==c.population)throw Error('Lifetime ID lookup mismatch');
      return {members,c};
    }
    let sim;
    try {
      sim=await create(false);
      await advance(sim,warmup);
      const save=await sim.save();
      const {members,c}=await census(sim);
      const equipped=[...members].filter(([,m])=>m.hinge||m.rod);
      const hunters=equipped.filter(([,m])=>m.hunter);
      const outcomes=[];
      for(let pair=0;pair<pairs;pair++){
        for(const locked of pair%2?[true,false]:[false,true]){
          sim.destroy();
          sim=await create(locked);
          await sim.restore(save);
          const opening=await sim.census();
          for(const key of ['tick','cells','links','population','births','deaths','extensibleLinks'])
            if(opening[key]!==c[key])throw Error('Fork mismatch '+key);
          await advance(sim,ticks);
          const {members:after,c:end}=await census(sim);
          const survivors=equipped.filter(([id])=>after.has(id));
          const survivingHunters=hunters.filter(([id])=>after.has(id));
          outcomes.push({pair,locked,survivors:survivors.length,survivingHunters:survivingHunters.length,
            huntersFed:survivingHunters.filter(([id])=>after.get(id).meal>warmup).length,
            parents:survivors.filter(([id,m])=>after.get(id).children>m.children).length,
            kills:end.preyEaten-opening.preyEaten,births:end.births-opening.births,deaths:end.deaths-opening.deaths,
            blocked:end.capacityBlocked-opening.capacityBlocked});
        }
      }
      const error=await device.popErrorScope();
      if(error)throw Error(error.message);
      return {population:c.population,cells:c.cells,equipped:equipped.length,hunters:hunters.length,outcomes};
    }finally{sim?.destroy(); world.dispose();}
  },run);
  console.log(JSON.stringify({...run,...report},null,2));
}finally{await browser.close();}
