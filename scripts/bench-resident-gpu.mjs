#!/usr/bin/env node
// node scripts/bench-resident-gpu.mjs [scale] [ticks] [habitat] [seed]
// Actual live page with reproduction and growth. Count completed work and
// host transfers during playback separately from both paused censuses.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { supervisedChrome } from './supervise-chrome.mjs';

const {chromium} = createRequire(new URL('../sim-server/package.json',import.meta.url))('playwright-core');
const [scale='4', duration='600', habitat='archipelago', seed='1467904446'] = process.argv.slice(2);
const ticks=Number(duration);
assert(Number.isSafeInteger(ticks) && ticks>0);
const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
try {
  const page=await browser.newPage({viewport:{width:1721,height:963},deviceScaleFactor:2});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const root=new URL('../sim-server/public/',import.meta.url);
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    const name=path==='observatory/'?'observatory/index.html':path;
    const type={html:'text/html',css:'text/css',mjs:'text/javascript',js:'text/javascript',svg:'image/svg+xml'};
    const contentType=type[name.split('.').at(-1)];
    if(!contentType || !/^(observatory|full-sim)\//.test(name))return route.abort();
    const body=await readFile(new URL(name,root));
    return route.fulfill({contentType,body,headers:{
      'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
    }});
  });
  const query=new URLSearchParams({gpu:'resident',bench:1,paused:1,speed:4,size:scale,habitat,seed});
  await page.goto('http://localhost/observatory/?'+query);
  await page.waitForFunction(()=>window.gpuPreviewStats?.census || document.querySelector('#status').textContent.includes('stopped'));
  assert(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  const report=await page.evaluate(async ticks=>{
    const {readScene}=await import('./gpuWorld.mjs');
    const sim=window.gpuPreview,s=sim.scene,stats=window.gpuPreviewStats;
    const opening=stats.census;
    const gpu=s.device,adapter=gpu.adapterInfo;
    if(adapter.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(adapter.description))
      throw Error('Hardware WebGPU required');
    const counts={maps:0,writes:0,readbacks:0,readbackBytes:0,frames:0};
    function instrument(obj,key,field,predicate=()=>true) {
      const original=obj[key];
      obj[key]=function(...args){
        if(predicate(...args))counts[field]++;
        return original.apply(this,args);
      };
    }
    instrument(GPUBuffer.prototype,'mapAsync','maps');
    instrument(GPUQueue.prototype,'writeBuffer','writes');
    instrument(GPUCommandEncoder.prototype,'copyBufferToBuffer','readbacks',
      (_src,_offset,dest,_dstOffset,size)=>{
        if(!(dest.usage & GPUBufferUsage.MAP_READ))return false;
        counts.readbackBytes+=size;
        return true;
      });
    instrument(GPUCommandEncoder.prototype,'beginRenderPass','frames');
    const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const play=document.getElementById('play');
    const until=async tick=>{
      let progress=performance.now(), seen=stats.ticks;
      while(stats.ticks<tick){
        if(stats.ticks!==seen){seen=stats.ticks;progress=performance.now();}
        if(!document.getElementById('status').hidden || performance.now()-progress>30000)
          throw Error('Preview stalled at '+stats.ticks+' '+document.querySelector('#status').textContent);
        await raf();
      }
    };
    play.click();
    await until(250);
    const first=stats.ticks, frames=stats.frames, start=performance.now();
    await until(first+ticks);
    const ms=performance.now()-start, elapsed=stats.ticks-first, completed=stats.frames-frames;
    play.click();
    const timed={...counts};
    await sim.done();
    const pauseTime=performance.now();
    while(stats.census?.tick!==sim.tick){
      if(!document.getElementById('status').hidden || performance.now()-pauseTime>15000)
        throw Error('Paused population count did not finish at tick '+sim.tick);
      await raf();
    }
    const census=stats.census, afterCensus={...counts};
    const planes=['positions','live','food','flow','clock','edges','headers'];
    const snapshotBytes=planes.reduce((sum,x)=>sum+s[x].size,0);
    const {positions:p,live:a,food:f,flow:q,clock,edges,headers}=await readScene(s,planes);
    const deviceTick=new Uint32Array(clock.buffer)[0];
    let active=0,energy=0,stock=0,moving=0,occupied=0,planned=0,allocated=0;
    // Independently count the allocated slots. A dormant cell owns a
    // place in the body plan but supplies no live geometry or link.
    const ranges=new Uint32Array(headers.buffer,headers.byteOffset,headers.length);
    for(let j=0;j<ranges.length;j+=4){
      const n=ranges[j+1];
      if(!n)continue;
      if(n>64 || ranges[j]+n>a.length/4)throw Error('Invalid body range at '+j/4);
      allocated++; planned+=n;
      // A dead organism may wait for the next reclamation pass.
      if(a[4*ranges[j]+2])occupied++;
    }
    const diff=(d,size)=>d-size*Math.round(d/size);
    const strain=[];
    for(let j=0;j<edges.length;j+=4){
      const i=4*edges[j], k=4*edges[j+1], rest=edges[j+2];
      if(i===k)continue;
      if(i<0 || k<0 || i>=a.length || k>=a.length || !(rest>0)) throw Error('Invalid link at '+j/4);
      if(a[i+2]<=0 || a[k+2]<=0)continue;
      strain.push(Math.hypot(diff(p[i]-p[k],s.width),diff(p[i+1]-p[k+1],s.height))/rest);
    }
    strain.sort((a,b)=>a-b);
    for(let j=0;j<f.length;j+=4)stock+=+(f[j+3]>0);
    for(let j=0;j<a.length;j+=4){
      if(a[j+2]===0)continue;
      active++; energy+=a[j]; moving+=+(Math.hypot(p[j+2],p[j+3])>.001);
      if(a[j]<0 || a[j]>a[j+1]+.001 || p[j]<0 || p[j]>=s.width || p[j+1]<0 || p[j+1]>=s.height)
        throw Error('Invalid state at point '+j/4);
    }
    const canvas=document.querySelector('#water');
    return {backend:'resident WebGPU',vendor:adapter.vendor,architecture:adapter.architecture,
      seed:s.world.seed,habitat:s.world.habitat,scale:s.world.scale,canvas:[canvas.width,canvas.height],
      openingBodies:opening.population,openingCells:opening.cells,openingLinks:opening.links,
      first,elapsed,ms,tps:elapsed*1000/ms,completed,fps:completed*1000/ms,
      throughPause:timed,snapshotBytes,bufferLimit:gpu.limits.maxBufferSize,pauseMaps:afterCensus.maps-timed.maps,
      pauseBytes:afterCensus.readbackBytes-timed.readbackBytes,diagnosticMaps:counts.maps-afterCensus.maps,
      submitted:sim.tick,deviceTick,census,occupied,allocated,unusedCells:planned-active,active,links:strain.length,
      moving,energy,stock,finite:[p,a,f,q,edges].every(v=>v.every(Number.isFinite)),
      strain99:strain[Math.floor(.99*strain.length)]??null,maxStrain:strain.at(-1)??null};
  },ticks);
  console.log(JSON.stringify({chrome:browser.version(),...report}));
  assert.deepEqual(errors,[]);
  assert.equal(report.seed,Number(seed));
  assert.equal(report.scale,Number(scale));
  assert.equal(report.habitat,habitat);
  assert.equal(report.deviceTick,report.submitted);
  assert.equal(report.census.tick,report.deviceTick);
  assert.equal(report.census.population,report.occupied);
  assert.equal(report.census.population,report.openingBodies+report.census.births-report.census.deaths);
  assert.equal(report.census.cells,report.active);
  assert.equal(report.census.links,report.links);
  assert.equal(report.pauseMaps,1);
  assert(report.pauseBytes>0 && report.pauseBytes<=256);
  assert.equal(Object.values(report.census.feedingPlans).reduce((a,b)=>a+b,0),report.occupied);
  for(const [key,n] of Object.entries(report.census.reproducingPlans))assert(n<=report.census.feedingPlans[key]);
  assert.ok(report.unusedCells>=0);
  assert(report.finite && report.throughPause.frames>0 && report.completed>0);
  assert.equal(report.throughPause.maps+report.throughPause.writes+report.throughPause.readbacks,0);
  if(report.snapshotBytes<=report.bufferLimit)assert.equal(report.diagnosticMaps,1);
  else assert(report.diagnosticMaps>1);
} finally {
  await browser.close();
}
