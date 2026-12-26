#!/usr/bin/env node
// node scripts/bench-gpu-crossings.mjs [ticks] [seed] [habitat] [interval] [optional .basin-gpu]
// Set BASIN_PUBLIC to a separate checkout's sim-server/public for comparisons.
// This is an observer. The only CPU work between submissions is a read-only
// census of completed GPU poses. Do not use its wall time to estimate TPS.
// An interval above 1 misses short episodes and may merge interrupted ones.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { supervisedChrome } from './supervise-chrome.mjs';

// Self contained so the same code can be tested in Node and run directly
// against snapshots inside Chrome without serializing them over Playwright.
export function crossingCensus() {
  const image=(x,w)=>x-w*Math.round(x/w);
  const mod=(x,n)=>(x%n+n)%n;
  // Both end points of each segment must lie on opposite sides of the
  // other's line. Collinear overlaps and endpoint touches are excluded.
  function crosses(a,b,w,h) {
    const x=image(b.x-a.x,w), y=image(b.y-a.y,h);
    if(Math.abs(x)>=Math.abs(a.dx)+Math.abs(b.dx) ||
       Math.abs(y)>=Math.abs(a.dy)+Math.abs(b.dy))return false;
    const area=Math.abs(a.dx*b.dy-a.dy*b.dx);
    return Math.abs(x*a.dy-y*a.dx)<area && Math.abs(x*b.dy-y*b.dx)<area;
  }
  function snapshot({records,positions:p,edges,live},w,h,prior) {
    const ids=new Uint32Array(records.buffer,records.byteOffset,records.length);
    const nx=Math.max(1,Math.floor(w/24)),ny=Math.max(1,Math.floor(h/24));
    const bins=new Array(nx*ny), touched=new Set(), pairs=new Map(), links=new Map();
    const active=new Map(), organisms=new Set();
    let population=0,count=0;
    for(let base=0;base<ids.length;base+=32) {
      const first=ids[base],n=ids[base+1],edge=ids[base+2],size=ids[base+3],id=ids[base+4];
      let survivor=first;
      while(survivor<first+n && !live[4*survivor+2])survivor++;
      if(survivor===first+n)continue;
      if(n>64 || first+n>live.length/4 || edge+size>edges.length/4)throw Error('Bad live range');
      if(organisms.has(id))throw Error('Reused living ID '+id);
      organisms.add(id);
      const newborn=prior && !prior.organisms.has(id);
      population++;
      for(let k=0;k<size;k++) {
        const a=4*edges[4*(edge+k)],b=4*edges[4*(edge+k)+1];
        if(a===b || !live[a+2] || !live[b+2])continue;
        if(Math.min(a,b)<4*first || Math.max(a,b)>=4*(first+n))throw Error('Foreign endpoint');
        const dx=image(p[b]-p[a],w)/2,dy=image(p[b+1]-p[a+1],h)/2;
        // Midpoint and half vector. A strict crossing must use the nearest
        // image of the other midpoint because both links are shortest arcs.
        const x=p[a]+dx,y=p[a+1]+dy;
        if(!Number.isFinite(x+y))throw Error('Non-finite link');
        const stage=newborn?2:prior && prior.active.get(edge+k)!==id?1:0;
        const r={id,k,x,y,dx,dy,stage,visited:0};
        const ix=Math.floor((x-Math.abs(dx))*nx/w),ex=Math.floor((x+Math.abs(dx))*nx/w);
        const iy=Math.floor((y-Math.abs(dy))*ny/h),ey=Math.floor((y+Math.abs(dy))*ny/h);
        active.set(edge+k,id);
        count++;
        for(let v=iy;v<=ey;v++)for(let u=ix;u<=ex;u++) {
          const bin=bins[mod(u,nx)+nx*mod(v,ny)]??=[];
          for(const q of bin) {
            if(q.id===id || q.visited===count)continue;
            q.visited=count;
            if(!crosses(r,q,w,h))continue;
            const lo=id<q.id?r:q,hi=id<q.id?q:r;
            const pair=lo.id+'/'+hi.id;
            // A pair can cross at many sites. If even one of those
            // sites uses two existing links, count the pair there.
            const kind=Math.max(lo.stage,hi.stage);
            pairs.set(pair,Math.min(pairs.get(pair)??2,kind));
            links.set(pair+':'+lo.k+'/'+hi.k,kind);
            touched.add(lo.id);touched.add(hi.id);
          }
          bin.push(r);
        }
      }
    }
    return {population,links:count,affected:touched.size,pairs,crossings:links,active,organisms};
  }
  const history=[], seen=new Set(), ages=[], longest=[];
  const openingExits={bothAlive:0,missingOrganism:0};
  const kinds=['existingLinks','newlyActiveLink','newOrganism'];
  const linkStarts={existingLinks:0,newlyActiveLink:0,newOrganism:0},pairStarts={...linkStarts};
  let previous,ongoing=new Map(),fresh=0,entries=0,freshBeyondOpening=0,linkSamples=0,pairSamples=0;
  function close(key,entry,last,censored) {
    const span={pair:key,start:entry.start,last,observations:entry.samples,preexisting:entry.old,censored};
    if(!entry.old)ages.push(entry.samples);
    longest.push(span);longest.sort((a,b)=>b.observations-a.observations);
    if(longest.length>10)longest.pop();
  }
  function sample(snap,w,h,tick) {
    const frame=snapshot(snap,w,h,previous);
    const now=new Map();
    let added=0,starts=0,preexisting=0;
    for(const [key,kind] of frame.pairs){
      let episode=ongoing.get(key);
      if(!episode){
        episode={start:tick,samples:0,old:!previous};
        if(previous){starts++;pairStarts[kinds[kind]]++;if(!seen.has(key))freshBeyondOpening++;}
        seen.add(key);
      }
      episode.samples++;
      if(episode.old)preexisting++;
      now.set(key,episode);
    }
    if(previous){
      for(const [key,kind] of frame.crossings)if(!previous.crossings.has(key)){
        added++;linkStarts[kinds[kind]]++;
      }
      for(const [key,entry] of ongoing)if(!now.has(key)){
        // A death can clear a crossing without either body escaping.
        if(entry.old){
          const both=key.split('/').every(id=>frame.organisms.has(Number(id)));
          openingExits[both?'bothAlive':'missingOrganism']++;
        }
        close(key,entry,history.at(-1).tick,false);
      }
      fresh+=added;entries+=starts;linkSamples+=frame.links;pairSamples+=frame.pairs.size;
    }
    ongoing=now;previous=frame;
    const row={tick,population:frame.population,links:frame.links,affected:frame.affected,
      crossings:frame.crossings.size,pairs:now.size,preexisting,newCrossings:added,newPairs:starts};
    history.push(row);
    return row;
  }
  function report(){
    const opening=history[0],last=history.at(-1),elapsed=last.tick-opening.tick;
    for(const [key,entry] of ongoing)close(key,entry,last.tick,true);
    const persistence={};
    for(const n of [2,8,32,128])persistence[n]=ages.filter(age=>age>=n).length;
    return {opening,last,openingExits,samples:history.length,freshCrossings:fresh,newPairEpisodes:entries,linkStarts,pairStarts,
      firstSeenPairs:freshBeyondOpening,freshCrossingsPerTick:fresh/elapsed,
      freshPer1000LinksPerSample:1000*fresh/Math.max(linkSamples,1),
      meanCrossingPairs:pairSamples/(history.length-1),newEpisodesLastingAtLeastSamples:persistence,
      censoredNewEpisodes:last.pairs-last.preexisting,longest,history};
  }
  return {sample,report,snapshot};
}

async function main() {
  const [ticks='1024',seed='1467904446',habitat='archipelago',interval='1',file]=process.argv.slice(2);
  const opts={ticks:+ticks,seed:+seed,habitat,interval:+interval,restore:!!file};
  assert(Number.isSafeInteger(opts.seed)&&Number.isSafeInteger(opts.ticks)&&opts.ticks>0);
  assert(Number.isSafeInteger(opts.interval)&&opts.interval>0&&opts.ticks%opts.interval===0);
  const {chromium}=createRequire(new URL('../sim-server/package.json',import.meta.url))('playwright-core');
  const root=process.env.BASIN_PUBLIC?pathToFileURL(process.env.BASIN_PUBLIC+'/'):new URL('../sim-server/public/',import.meta.url);
  const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
  try {
    const page=await browser.newPage();
    await page.route('http://localhost/**',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1);
      if(path==='observer')return route.fulfill({contentType:'text/html',body:'<!doctype html><body><input type=file>'});
      if(!/^(observatory|full-sim)\/.+\.m?js$/.test(path))return route.abort();
      return route.fulfill({contentType:'text/javascript',body:await readFile(new URL(path,root))});
    });
    await page.goto('http://localhost/observer');
    if(file)await page.locator('input').setInputFiles(file);
    const census=await page.evaluateHandle(crossingCensus);
    const result=await page.evaluate(async ({opts,census})=>{
      const {createBasin}=await import('./observatory/world.mjs');
      const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
      const {launchFeatures}=await import('./observatory/worldFeatures.mjs');
      const world=await createBasin({seed:opts.seed,habitat:opts.habitat,scale:4,...launchFeatures(),
        controller:'genetic',spawnEyes:false,planFloorEnabled:false,gpu:true});
      const {width,height}=world;
      const canvas=document.body.appendChild(document.createElement('canvas'));
      canvas.width=960;canvas.height=540;
      const camera={x:width/2,y:height/2,zoom:Math.min(960/width,540/height)};
      const sim=await createGpuWorld(world,canvas);
      try {
        const {device}=sim.scene;
        if(device.adapterInfo.isFallbackAdapter)throw Error('Hardware adapter required');
        device.pushErrorScope('validation');
        if(opts.restore)await sim.restore(document.querySelector('input').files[0]);
        const end=sim.tick+opts.ticks;
        for(;;) {
          const snap=await readScene(sim.scene,['records','positions','edges','live','clock']);
          if(new Uint32Array(snap.clock.buffer)[0]!==sim.tick)throw Error('Incomplete tick');
          const row=census.sample(snap,width,height,sim.tick);
          if(sim.tick===end||sim.tick===end-opts.ticks){
            const stats=await sim.census();
            if(row.population!==stats.population||row.links!==stats.links)throw Error('Census mismatch');
          }
          if(sim.tick===end)break;
          for(let left=opts.interval;left>0;left-=64)sim.submit(Math.min(64,left),camera);
          await sim.done();
        }
        const failure=await device.popErrorScope();
        if(failure)throw Error(failure.message);
        return {vendor:device.adapterInfo.vendor,width,height,mutation:world.controls.mutation,...census.report()};
      }finally{sim.destroy();world.dispose();}
    },{opts,census});
    console.log(JSON.stringify({chrome:browser.version(),...opts,file,...result},null,2));
  }finally{await browser.close();}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
