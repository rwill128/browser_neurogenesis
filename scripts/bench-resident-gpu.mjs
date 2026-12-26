#!/usr/bin/env node
// node scripts/bench-resident-gpu.mjs [scale] [ticks] [habitat] [seed]
// Actual live page, fixed opening cohort. No birth, growth, or save logic.
// Account completed work, instrument host transfers, inspect only after timing.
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
  await page.waitForFunction(()=>window.gpuPreviewStats?.frames || document.querySelector('#status').textContent.includes('stopped'));
  assert(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  const report=await page.evaluate(async ticks=>{
    const {readScene}=await import('./gpuWorld.mjs');
    const sim=window.gpuPreview,s=sim.scene,stats=window.gpuPreviewStats;
    const gpu=s.device,adapter=gpu.adapterInfo;
    if(adapter.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(adapter.description))
      throw Error('Hardware WebGPU required');
    const counts={maps:0,writes:0,readbacks:0,frames:0};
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
      (_src,_offset,dest)=>Boolean(dest.usage & GPUBufferUsage.MAP_READ));
    instrument(GPUCommandEncoder.prototype,'beginRenderPass','frames');
    const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const play=document.getElementById('play');
    const until=async tick=>{
      const start=performance.now();
      while(stats.ticks<tick){
        if(!document.getElementById('status').hidden || performance.now()-start>120000)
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
    await sim.done();
    const timed={...counts};
    const {positions:p,live:a,food:f,flow:q,clock}=await readScene(s,['positions','live','food','flow','clock']);
    const deviceTick=new Uint32Array(clock.buffer)[0];
    let active=0,energy=0,stock=0,moving=0;
    const diff=(d,size)=>d-size*Math.round(d/size);
    const strain=s.links.map(({a,b,spring:e})=>Math.hypot(diff(p[4*a]-p[4*b],s.width),
      diff(p[4*a+1]-p[4*b+1],s.height))/e.restLength).sort((a,b)=>a-b);
    const survivors=s.bodies.filter(b=>a[4*s.index.get(b.massPoints[0])+2]>0).length;
    for(let j=0;j<f.length;j+=4)stock+=+(f[j+3]>0);
    for(let j=0;j<a.length;j+=4){
      if(a[j+2]===0)continue;
      active++; energy+=a[j]; moving+=+(Math.hypot(p[j+2],p[j+3])>.001);
      if(a[j]<0 || a[j]>a[j+1]+.001 || p[j]<0 || p[j]>=s.width || p[j+1]<0 || p[j+1]>=s.height)
        throw Error('Invalid state at point '+j/4);
    }
    const canvas=document.querySelector('#water');
    return {backend:'resident fixed cohort',vendor:adapter.vendor,architecture:adapter.architecture,
      seed:s.world.seed,habitat:s.world.habitat,scale:s.world.scale,canvas:[canvas.width,canvas.height],
      openingBodies:s.bodies.length,openingCells:s.points.length,links:s.links.length,
      first,elapsed,ms,tps:elapsed*1000/ms,completed,fps:completed*1000/ms,
      throughPause:timed,diagnosticMaps:counts.maps-timed.maps,submitted:sim.tick,deviceTick,
      survivors,active,moving,energy,stock,finite:[p,a,f,q].every(v=>v.every(Number.isFinite)),
      strain99:strain[Math.floor(.99*strain.length)],maxStrain:strain.at(-1)};
  },ticks);
  console.log(JSON.stringify({chrome:browser.version(),...report}));
  assert.deepEqual(errors,[]);
  assert.equal(report.seed,Number(seed));
  assert.equal(report.scale,Number(scale));
  assert.equal(report.habitat,habitat);
  assert.equal(report.deviceTick,report.submitted);
  assert(report.finite && report.throughPause.frames>0 && report.completed>0);
  assert.equal(report.throughPause.maps+report.throughPause.writes+report.throughPause.readbacks,0);
  assert.equal(report.diagnosticMaps,1);
} finally {
  await browser.close();
}
