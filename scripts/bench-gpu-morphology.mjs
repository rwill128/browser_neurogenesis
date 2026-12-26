#!/usr/bin/env node
// node scripts/bench-gpu-morphology.mjs [ticks] [seed] [habitat] [mutation %] [optional .basin-gpu file]
// Use the production GPU world in a separate browser. Sample between batches
// for longitudinal evidence. For timings use bench-resident-gpu instead.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { supervisedChrome } from './supervise-chrome.mjs';
import { meshCensus } from '../sim-server/public/observatory/gpuMeshCensus.mjs';

const {chromium}=createRequire(new URL('../sim-server/package.json',import.meta.url))('playwright-core');
const [ticks=16000,seed=1467904446,habitat='archipelago',mutation,save]=process.argv.slice(2);
const run={ticks:Number(ticks),seed:Number(seed),habitat,mutation:mutation==null?null:Number(mutation)};
assert(Number.isSafeInteger(run.ticks) && run.ticks>0 && Number.isSafeInteger(run.seed));
assert(run.mutation===null || run.mutation>=0 && run.mutation<=100);
const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
try {
  const page=await browser.newPage();
  const root=new URL('../sim-server/public/',import.meta.url);
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(path==='census')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
    if(!/^(observatory|full-sim)\/.+\.m?js$/.test(path))return route.abort();
    return route.fulfill({contentType:'text/javascript',body:await readFile(new URL(path,root))});
  });
  await page.goto('http://localhost/census');
  const census=await page.evaluateHandle(meshCensus);
  const report=await page.evaluate(async ({run,census})=>{
    const {createBasin}=await import('./observatory/world.mjs');
    const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
    const {launchFeatures}=await import('./observatory/worldFeatures.mjs');
    const world=await createBasin({seed:run.seed,habitat:run.habitat,scale:4,...launchFeatures(),
      controller:'genetic',spawnEyes:false,planFloorEnabled:false,gpu:true});
    if(run.mutation!==null)world.controls.mutation=run.mutation;
    // Run the normal display hooks, too. A save needs the inherited
    // tissue pigments and link styles to reopen in the live preview.
    const canvas=document.body.appendChild(document.createElement('canvas'));
    canvas.width=960;canvas.height=540;
    const camera={x:world.width/2,y:world.height/2,zoom:Math.min(960/world.width,540/world.height)};
    const sim=await createGpuWorld(world,canvas);
    try {
      const {device}=sim.scene;
      if(device.adapterInfo.isFallbackAdapter)throw Error('Hardware adapter required');
      device.pushErrorScope('validation');
      const history=[];
      for(;;){
        const names=['records','live','edges','pattern'];
        if(!sim.tick)names.push('plan');
        const snap=await readScene(sim.scene,names);
        const {novelIds,...summary}=census.sample(snap,sim.tick);
        if(sim.tick%4096===0 || sim.tick===run.ticks){
          const stats=await sim.census();
          if(stats.tick!==sim.tick || summary.population!==stats.population)throw Error('Census mismatch');
          history.push({...summary,...stats});
        }
        if(sim.tick===run.ticks)break;
        const end=Math.min(run.ticks,sim.tick+128);
        while(sim.tick<end)sim.submit(Math.min(end-sim.tick,64),camera);
        await sim.done();
      }
      const report=census.report();
      const failure=await device.popErrorScope();
      if(failure)throw Error(failure.message);
      if(!world.controls.mutation && (report.novelShapes || history.at(-1).structuralBirths))
        throw Error('Novel plan without mutation');
      if(run.save)window.checkpoint=URL.createObjectURL(await sim.save());
      return {...run,mutation:world.controls.mutation,history,...report};
    }finally{sim.destroy();world.dispose();}
  },{run:{...run,save:!!save},census});
  if(save){
    const pending=page.waitForEvent('download');
    await page.evaluate(()=>{
      const el=document.createElement('a');
      el.href=window.checkpoint;el.download='morphology.basin-gpu';el.click();
    });
    await (await pending).saveAs(save);
  }
  console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
