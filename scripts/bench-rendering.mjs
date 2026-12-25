#!/usr/bin/env node
// Use the actual browser viewer, worker scheduler and file loader. Add timing
// probes to a private loopback copy only. No edits to the running application.
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const { values: options, positionals } = parseArgs({allowPositionals:true, options:{
  fresh:{type:'boolean'}, dyes:{type:'boolean'}, 'field-organs':{type:'boolean'}, plans:{type:'string'}, 'no-floor':{type:'boolean'},
  seed:{type:'string'}, habitat:{type:'string'}, size:{type:'string'},
  'field-control':{type:'string'}, phases:{type:'boolean',default:false},
  warm:{type:'string',default:'52'}, ticks:{type:'string',default:'180'},
  dpr:{type:'string',default:'1'},
  speed:{type:'string',default:'4'}, order:{type:'string',default:'on,off,off,on,off,on,on,off'},
}});
// --fresh starts a new world through the same URL path as the new-world form.
// With a file, the checkpoint owns every ecological choice.
const [file, tick = options.fresh ? '0' : undefined] = positionals;
const params = new URLSearchParams({habitat:'archipelago',size:4,seed:1321,compute:'parallel',paused:1});
if (options.fresh) {
  assert(!positionals.length, 'Choose a fresh run or a checkpoint');
  const features = launchFeatures(options.dyes, options.plans, undefined, options['field-organs']);
  params.set('seed', options.seed ?? '1467904446');
  if (options.size) params.set('size',options.size);
  if (options.habitat) params.set('habitat',options.habitat);
  if (options.plans) params.set('plans',features.planKinds.join(','));
  if (features.dyes) params.set('dyes','1');
  if (features.fieldOrgans) params.set('fieldOrgans','1');
  if (options['no-floor']) params.set('floor','0');
} else {
  assert(file && !['dyes','field-organs','plans','no-floor','seed','size','habitat'].some(k=>k in options),
    'Use --fresh for new world settings');
}
const control=options['field-control'];
if (control!==undefined) assert(options.fresh && options['field-organs'] && ['search','skip'].includes(control),
  'Use --fresh --field-organs --field-control search or skip');
const [start, warm, ticks, speed] = [tick,options.warm,options.ticks,options.speed].map(Number);
const order = options.order.split(',');
assert((options.fresh || start>0) && Number.isSafeInteger(start) && [warm,ticks].every(n=>Number.isSafeInteger(n)&&n>0) && [1,2,4].includes(speed));
assert(order.every(mode=>['on','off','packets','hidden'].includes(mode)));
assert(['1','2'].includes(options.dpr));
const first = start + warm, end = first + ticks;
const root = new URL('../sim-server/public/', import.meta.url);
const read = name=>readFile(new URL('observatory/'+name,root),'utf8');
function replace(code, key, value) {
  assert.equal(code.split(key).length,2,key);
  return code.replace(key,()=>value);
}

// Time from just after one settled tick to the same point N ticks later.
// Include all scheduling, worker messages and packet work between them.
// Pause at the common endpoint before hashing the complete uncompressed save.
let worker = await read('simulation-worker.mjs');
worker = replace(worker, 'let world,', 'let bench, world,');
worker = replace(worker, 'const { packet, transfer } = await packLiveView(world, selected, spare);', `
    const before = bench && performance.now();
    const { packet, transfer } = await packLiveView(world, selected, spare);
    if (bench) { bench.packets++; bench.packMs += performance.now()-before; }`);
worker = replace(worker, 'world.step();', `
          const startedStep = performance.now();
          world.step();
          const startedWait = performance.now();`);
worker = replace(worker, 'await world.fluid.settled();', `
          await world.fluid.settled();
          if (bench) {
            bench.stepMs += startedWait-startedStep;
            bench.settleMs += performance.now()-startedWait;
          }
          if (world.tick === ${first})
            bench = { dyes:world.dyes, fieldOrgans:world.fieldOrgans, plans:world.planKinds, openingIntake:totalIntake(world),
              controller:world.controller, eyes:world.spawnEyes, rules:world.rules, habitat:world.habitat,
              openingCells:world.population.reduce((s,b)=>s+b.massPoints.length,0),
              openingSprings:world.population.reduce((s,b)=>s+b.springs.length,0),
              openingPredicted:world.state.drift.cells.stats.predicted,
              openingMeshPoints:world.state.drift.cells.stats.meshPoints ?? 0,
              openingCommands:world.state.drift.cells.stats.commandBodies ?? 0,
              openingCommandPoints:world.state.drift.cells.stats.commandPoints ?? 0,
              openingMisses:world.state.drift.cells.stats.commandMisses ?? 0,
              openingFoodSearches:world.state.drift.cells.stats.foodSearches ?? 0,
              openingSeedSearches:world.state.drift.cells.stats.seedSearches ?? 0,
              opening:world.population.length, packets:0, packMs:0, stepMs:0, settleMs:0, start:performance.now(),
              births:world.births, deaths:world.deaths, physics:world.state.instabilityTelemetry?.totalPhysicsRemoved ?? 0 };
          if (world.tick === ${end}) {
            const ms = performance.now()-bench.start;
            playing = false;
            const bytes = await new Response(checkpointFrames(world)).arrayBuffer();
            const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).toHex();
            port.postMessage({ result:{...bench, ms, hash,
              intake:totalIntake(world), floor:planFloorView(world), maxGen:world.maxGeneration,
              tiny:world.population.filter(b=>b.massPoints.length<=3).length, final:world.population.length,
              finalCells:world.population.reduce((s,b)=>s+b.massPoints.length,0),
              finalSprings:world.population.reduce((s,b)=>s+b.springs.length,0),
              births:world.births-bench.births, deaths:world.deaths-bench.deaths,
              physics:(world.state.instabilityTelemetry?.totalPhysicsRemoved ?? 0)-bench.physics,
              workers:1+world.state.drift.stats.workers, cells:world.state.drift.cells.stats,
              sight:world.state.drift.sight?.stats, drift:world.state.drift.stats, sharedPoses:world.state.drift.stats.sharedPoses,
              bytes:bytes.byteLength, speed, visible, tick:world.tick, scale:world.scale, seed:world.seed} });
            bench = undefined;
          }`);
worker = `function totalIntake(w) {
  const {photosynthesis,eating,predation}=w.state.globalEnergyGains;
  const total=[photosynthesis,eating,predation];
  for (const b of w.population) {
    total[0]+=b.energyGainedFromPhotosynthesis;
    total[1]+=b.energyGainedFromEating;
    total[2]+=b.energyGainedFromPredation;
  }
  return total;
}\n` + worker;
worker = "import { planFloorView } from './planFloor.mjs';\nimport { checkpointFrames } from './checkpoints.mjs';\n" + worker;
const session = replace(await read('session.mjs'), 'if (data.recovery)',
  'if (data.result) { window.result = data.result; return; } if (data.recovery)');
// The packets-only control still receives and unpacks every snapshot.
const viewer = replace(await read('viewer.mjs'), 'function drawFrame(timestamp) {',
  'function drawFrame(timestamp) { if (window.packetsOnly) return;');
const patched = new Map([['/observatory/simulation-worker.mjs',worker],
  ['/observatory/session.mjs',session], ['/observatory/viewer.mjs',viewer]]);

// Optional coordinator timings in a separate diagnostic run. Measure only
// phase boundaries, never inside the per-animal or per-particle loops.
// Include dispatch and fallback work. Other workers can run concurrently.
if (options.phases) {
  const path = 'full-sim/js/engine/stepWorld.mjs';
  let step = await readFile(new URL(path,root),'utf8');
  const boundaries = [
    ['cellPool?.launch(population', 'opening'],
    ['const sightPool = sharedSight', 'cellDispatch'],
    ['const shareCenters = trackContacts', 'sightAndParticlePacking'],
    ['const contacts = updateSpatialGrid', 'birthAndLightSetup'],
    ['stepTiming.spatialGridMs +=', 'contactGrid'],
    ['state.drift?.launch(state.particles', 'emissionAndWater'],
    ['const creatureLoopStart =', 'driftAndDispersal'],
    ['if (sharedSight) {', 'chemistry'],
    ['samples ??= cellPool?.collect()', 'vision'],
    ['stepTiming.creatureUpdateMs += now() - creatureLoopStart', 'motionSetup'],
    ['if (billing) billing.pendingBodies = undefined', 'bodyTurnsAndBirths'],
    ['const creatureLoopMs =', 'contactsAndFilters'],
    ['stepTiming.totalMs =', 'cleanup'],
  ];
  for (const [key,name] of boundaries) {
    step = replace(step, '\n  '+key, `\n  globalThis.measurePhase('${name}');\n  ${key}`);
  }
  patched.set('/'+path,step);
  worker = replace(worker, 'const startedStep = performance.now();',
    'const startedStep = phaseStart = performance.now();');
  worker = replace(worker, 'let bench, world,', `let phaseStart;
    globalThis.measurePhase = name => {
      if (!bench) return;
      const now = performance.now(), sums = bench.phasesMs ??= {};
      sums[name] = (sums[name] ?? 0) + now - phaseStart;
      phaseStart = now;
    };\n  let bench, world,`);
  patched.set('/observatory/simulation-worker.mjs',worker);
}
// Matched cost control. Keep the same organs, metabolism, controller,
// grid and turn order. Neither arm applies an impulse. Only the search
// arm stages the organs and computes the candidate pairs. Compare hashes.
if (control) {
  const base='full-sim/js/engine/';
  if (control==='search') {
    const path=base+'pairedFields.mjs';
    const source=await readFile(new URL(path,root),'utf8');
    patched.set('/'+path, replace(source,'grid.omitFieldForce?.(',
      '((a,p,b,q,x,y) => { if (!Number.isFinite(x+y)) throw Error("Invalid force"); return true; })('));
  } else {
    const path=base+'stepWorld.mjs';
    const source=patched.get('/'+path) ?? await readFile(new URL(path,root),'utf8');
    const skip=replace(source,'const simultaneous=beforeIntegration','const simultaneous=false && beforeIntegration');
    patched.set('/'+path, replace(skip,'settleFields(contacts,runtimeConfig);',''));
  }
}
let origin;
const server = createServer(async (req,res)=>{
  const path=req.url.split('?')[0];
  if (req.method!=='GET' || 'http://'+req.headers.host!==origin ||
      !/^\/(?:observatory\/(?:[\w-]+\.(?:m?js|svg|html|css))?|full-sim\/js\/[\w/-]+\.m?js)$/.test(path))
    return res.writeHead(404).end();
  const name=path.endsWith('/')?path+'index.html':path;
  const mime={html:'text/html',css:'text/css',svg:'image/svg+xml',mjs:'text/javascript',js:'text/javascript'};
  try {
    const data=patched.get(name) ?? await readFile(new URL('.'+name,root));
    res.writeHead(200,{'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
      'Content-Type':mime[name.split('.').at(-1)],'Cache-Control':'no-store'}).end(data);
  }catch {res.writeHead(404).end()}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
origin='http://127.0.0.1:'+server.address().port;
// Headless tabs in Playwright's usual contexts may remain visible together.
// Keep Chrome's scheduling defaults and verify visibility in the page.
const profile=await mkdtemp(join(tmpdir(),'neurogenesis-render-'));
const exe=process.env.CHROME_PATH || (process.platform==='darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const chrome=spawn(exe,['--headless=new','--enable-gpu','--no-first-run','--no-default-browser-check',
  '--disable-background-networking','--force-device-scale-factor=2','--user-data-dir='+profile,
  '--remote-debugging-port=0','about:blank'],{stdio:['ignore','ignore','pipe']});
// A Chrome helper can keep the stderr pipe open after the browser exits.
const exited=once(chrome,'exit').catch(()=>{});
let browser;
try {
  const url=await new Promise((resolve,reject)=>{
    chrome.once('error',reject);
    chrome.once('exit',()=>reject(Error('Chrome stopped before startup')));
    chrome.stderr.on('data',line=>{
      const match=line.toString().match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/);
      if (match) resolve(match[1]);
    });
  });
  browser=await chromium.connectOverCDP(url,{noDefaults:true});
  const context=browser.contexts()[0], page=context.pages()[0];
  const blank=await context.newPage();
  await page.bringToFront();
  await page.setViewportSize({width:1721,height:963});
  const metrics = await context.newCDPSession(page);
  await metrics.send('Emulation.setDeviceMetricsOverride',{
    width:1721,height:963,deviceScaleFactor:Number(options.dpr),mobile:false,
  });
  page.setDefaultTimeout(90000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404')) console.error(m.text().slice(0,160))});
  await page.goto(origin+'/observatory/?'+params);
  const paused = t=>page.waitForFunction(n=>document.querySelector('#engine').dataset.state==='paused' &&
    +document.querySelector('#clock').dataset.tick===n,t);
  await paused(0);
  const dpr=await page.evaluate(()=>devicePixelRatio);
  assert.equal(dpr,Number(options.dpr));
  let reference;
  for (const mode of order) {
    if (options.fresh) {
      if (reference) {
        await page.reload();
        await paused(0);
      }
    } else {
      // This Chrome process is local. Let its file input open the save
      // directly, including overnight saves larger than the 50 MiB bridge.
      const { root: documentNode } = await metrics.send('DOM.getDocument');
      const { nodeId } = await metrics.send('DOM.querySelector', { nodeId:documentNode.nodeId, selector:'#loadFile' });
      await metrics.send('DOM.setFileInputFiles', { nodeId, files:[resolve(file)] });
      await paused(start);
    }
    const engine=await page.locator('#engine').textContent();
    assert.match(engine,/WebGPU.*\+[2357] workers/);
    await page.locator('#speed').getByRole('button',{name:speed+'×',exact:true}).click();
    const hidden=mode==='hidden';
    if(hidden) await blank.bringToFront();
    await page.evaluate(mode=>{
      if(document.hidden!==(mode==='hidden') || document.querySelector('dialog[open]')) throw Error('Unexpected viewer state');
      window.result = undefined;
      window.packetsOnly = mode==='packets';
      document.getElementById('play').click();
      if (mode==='off') {
        document.getElementById('renderOff').click();
        if(!document.getElementById('runningWorld').open) throw Error('Rendering control did not open');
      }
    },mode);
    await page.waitForFunction(()=>window.result!==undefined,null,{polling:100,timeout:Math.max(180000, (warm+ticks)*100)});
    assert.equal(await page.evaluate(()=>document.hidden),hidden);
    if(hidden) await page.bringToFront();
    const r=await page.evaluate(()=>{
      window.packetsOnly = false;
      if (document.getElementById('runningWorld').open) document.getElementById('pauseReturn').click();
      else document.getElementById('play').click();
      return window.result;
    });
    await paused(end);
    assert.deepEqual(errors,[]);
    assert.equal(r.visible,!hidden && mode!=='off');
    assert.equal(r.packets===0,hidden || mode==='off');
    assert.ok(engine.includes(`+${r.workers} workers`));
    if (options.fresh && r.rules>=222) {
      assert.equal(r.fieldOrgans, !!options['field-organs']);
      if (!r.fieldOrgans || control==='skip') assert.equal(r.cells.fieldSearches ?? 0,0);
    }
    assert.equal(r.speed,speed);
    assert.equal(r.tick,end);
    reference ??= r.hash;
    assert.equal(r.hash,reference);
    console.log(JSON.stringify({chrome:browser.version(),mode,control,dpr,first,ticks,...r,tps:1000*ticks/r.ms}));
  }
} finally {
  await browser?.close();
  if (chrome.exitCode===null) chrome.kill();
  await exited;
  chrome.stderr.destroy();
  await rm(profile,{recursive:true,force:true,maxRetries:5});
  server.close();
  server.closeAllConnections();
}
