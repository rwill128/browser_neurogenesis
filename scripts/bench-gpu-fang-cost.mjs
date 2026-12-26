#!/usr/bin/env node
// BASIN_PREVIOUS=/path/to/529/sim-server/public node scripts/bench-gpu-fang-cost.mjs [scale] [warmup] [block] [rounds]
// Reset the same resident GPU snapshot before every sample. Costs include
// movement, growth, physiology and one full render for each four ticks.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {supervisedChrome} from './supervise-chrome.mjs';
const {chromium}=createRequire(new URL('../sim-server/package.json',import.meta.url))('playwright-core');
const [scale=32,warmup=1152,block=48,rounds=12]=process.argv.slice(2).map(Number);
if(!process.env.BASIN_PREVIOUS)throw Error('Set BASIN_PREVIOUS to the checkpoint 529 public directory');
const roots={old:pathToFileURL(process.env.BASIN_PREVIOUS+'/'),current:new URL('../sim-server/public/',import.meta.url)};
const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
try{
  const page=await browser.newPage({viewport:{width:1721,height:897},deviceScaleFactor:2});
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,250));});
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!path)return route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0">'});
    const [arm,...rest]=path.split('/'),rel=rest.join('/');
    if(!roots[arm]||!/^(observatory|full-sim)\/.+\.m?js$/.test(rel))return route.abort();
    let src=await readFile(new URL(rel,roots[arm]),'utf8');
    if(rel==='observatory/gpuWorld.mjs'){
      const hook='get tick() { return tick; }';
      if(!src.includes(hook))throw Error('Missing simulation clock');
      src=src.replace(hook,hook+', rewind(t){tick=t;pursuit.restored(t);scene.fangView?.clearHistory?.();}');
      // The world facade owns the active scene after checkpoint 546.
      src=src.replace('get scene(){return current.scene;}', 'get scene(){return current.scene;},rewind(t){current.rewind(t);}');
      // Compiling dormant stages can consume additional random draws.
      // Both allocators need the same capacities as well as live poses.
      if(arm==='current')src=src.replace('world.population.map(b=>compileBody(b,fluid.config))','globalThis.compiledPlans');
    }
    if(rel==='observatory/gpuBodyView.mjs'&&arm==='current'){
      // Replay the direct vertex path used at checkpoint 530 over the
      // entire arena, or suppress the draw and its compaction dispatch.
      const hook="name==='focusBite' ||";
      if(!src.includes(hook)||!src.includes('if (showBites) encoder.clearBuffer'))throw Error('Missing visual layer');
      src=src.replace(hook,"(name==='focusBite' && globalThis.mode!=='dense') || (name==='bite' && globalThis.mode!=='current') ||")
        .replace('if (showBites) encoder.clearBuffer','if (showBites && globalThis.mode===\'current\') encoder.clearBuffer')
        .replace('if (showBites) {\n        compute','if (showBites && globalThis.mode===\'current\') {\n        compute');
    }
    return route.fulfill({contentType:'text/javascript',body:src});
  });
  await page.goto('http://localhost/');
  console.log(JSON.stringify(await page.evaluate(async ({scale,warmup,block,rounds})=>{
    const {createBasin}=await import('./old/observatory/world.mjs');
    const {launchFeatures}=await import('./old/observatory/worldFeatures.mjs');
    const seed=1467904446,habitat='archipelago';
    const world=await createBasin({seed,habitat,scale,...launchFeatures(),controller:'genetic',
      spawnEyes:false,planFloorEnabled:false,gpu:true});
    const device=world.fluid.solver.device;
    device.pushErrorScope('validation');
    if(device.adapterInfo.isFallbackAdapter)throw Error('Hardware GPU required');
    const sims={},snapshot=new Map();
    const planes=sim=>new Map([...sim.scene.tracked,...[world.fluid.solver.state,world.fluid.solver.temp].map(b=>[b.label,b])]);
    const camera={x:world.width/2,y:world.height/2,zoom:Math.min(1721/world.width,897/world.height)};
    const run=(sim,n)=>{for(let i=0;i<n;i+=4)sim.submit(Math.min(4,n-i),camera);};
    try{
      for(const arm of ['old','current']){
        const {createGpuWorld}=await import('./'+arm+'/observatory/gpuWorld.mjs');
        const canvas=document.body.appendChild(document.createElement('canvas'));
        canvas.width=3442;canvas.height=1794;
        canvas.style.cssText='position:absolute;inset:0;width:1721px;height:897px';
        sims[arm]=await createGpuWorld(world,canvas,{autoGrow:false});
        if(arm==='old')globalThis.compiledPlans=sims.old.scene.bodies;
      }
      for(const [key,dst] of planes(sims.current)){
        const src=planes(sims.old).get(key);
        if(!src||dst.size!==src.size)throw Error('Mismatched opening layout '+key);
      }
      for(let i=0;i<warmup;i+=48){
        run(sims.old,Math.min(48,warmup-i));
        await sims.old.done();
      }
      const start=await sims.old.census();
      const copy=device.createCommandEncoder();
      for(const [label,src] of planes(sims.old)){
        const buf=device.createBuffer({size:src.size,usage:GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
        copy.copyBufferToBuffer(src,0,buf,0,src.size);snapshot.set(label,buf);
      }
      device.queue.submit([copy.finish()]);
      const order=[['old','current','hidden','dense'],['current','dense','old','hidden'],
        ['dense','hidden','current','old'],['hidden','old','dense','current']];
      const samples=[];
      for(let r=-1;r<rounds;r++){
        const row={};
        for(const label of order[(r+4)%4]){
          const sim=label==='old'?sims.old:sims.current;
          globalThis.mode=label;
          const reset=device.createCommandEncoder();
          for(const [key,dst] of planes(sim)){
            const src=snapshot.get(key);
            if(!src||dst.size!==src.size)throw Error('Unmatched plane '+key);
            reset.copyBufferToBuffer(src,0,dst,0,src.size);
          }
          device.queue.submit([reset.finish()]);
          sim.rewind(start.tick);await sim.done();
          if(r<0){
            const c=await sim.census();
            if(['population','cells','links','births','tick'].some(k=>c[k]!==start[k]))throw Error('Mismatched replay');
          }
          const begin=performance.now();
          run(sim,block);
          await sim.done();
          row[label]=(performance.now()-begin)/block;
          if((await sim.census()).tick!==start.tick+block)throw Error('Clock mismatch');
        }
        if(r>=0)samples.push(row);
      }
      const error=await device.popErrorScope();
      if(error)throw Error(error.message);
      const median=arr=>{const a=arr.sort((a,b)=>a-b);return (a[(a.length-1)>>1]+a[a.length>>1])/2;};
      const ms=Object.fromEntries(order[0].map(key=>[key,median(samples.map(r=>r[key]))]));
      const difference=(a,b)=>median(samples.map(r=>r[a]-r[b]));
      return {scale,seed,start,rounds,block,ms,total:difference('current','old'),
        denseFlash:difference('dense','hidden'),flash:difference('current','hidden'),
        saved:difference('dense','current'),rest:difference('hidden','old'),samples};
    }finally{
      for(const buf of snapshot.values())buf.destroy();
      for(const s of Object.values(sims))s.destroy();
      world.dispose();
    }
  },{scale,warmup,block,rounds}),null,2));
}finally{await browser.close();}
