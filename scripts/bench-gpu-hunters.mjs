#!/usr/bin/env node
// node scripts/bench-gpu-hunters.mjs [ticks] [seed] [habitat] [paired|feeding|control|anatomy] [scale]
// BASIN_SAVE can name an optional end-of-run GPU save from the feeding arm.
// Follow natural births in fresh GPU worlds. Paired runs start with the
// same seed. In the control a victim still takes damage, but no fang can
// collect food. Later encounters can differ, even on two feeding runs.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { supervisedChrome } from './supervise-chrome.mjs';

// The observer and production state share no writable buffers. Sample every
// lifecycle visit to catch even a body living for just one such interval.
// Store an additional eight words before a deceased owner's slot can be
// reused. No per-tick or per-lifecycle synchronization with the CPU.
async function observer(scene,readScene,N,period,stride,auditRequested) {
  const {device,bodyCapacity:B,fangView}=scene;
  if(auditRequested && fangView && !fangView.audit)throw Error('Missing requested fang audit');
  const disposable=[];
  function scratch(size) {
    const b=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    disposable.push(b);return b;
  }
  const bytes=28*4*B;
  const batch=Math.min(32,Math.floor(device.limits.maxStorageBufferBindingSize/bytes));
  if(!batch)throw Error('Observer exceeds storage limit');
  const rows=scratch(bytes*batch);
  const audit=fangView?.audit??scratch(32*B);
  const sites=fangView?.sites??scratch(3*16*scene.capacity);
  const index=`
fn outputRow(slot:u32)->u32 {
  let page=(clock[0]/${period}u)%${batch}u;
  return 7u*(slot+${B}u*page);
}`;
  if(fangView?.audit)await scene.onRetire('Observe final fang accounts',[scene.clock,audit,rows],`
@group(0) @binding(1) var<storage> clock:array<u32>;
@group(0) @binding(2) var<storage> ledger:array<vec4u>;
@group(0) @binding(3) var<storage,read_write> rows:array<vec4u>;
${index}
fn retire(job:Birth){
  let out=outputRow(job.parent);
  rows[out+5]=ledger[2u*job.parent];
  rows[out+6]=ledger[2u*job.parent+1u];
}`);
  const inspect=await scene.kernel('Observe hunter births',`
@group(0) @binding(0) var<storage> clock:array<u32>;
@group(0) @binding(1) var<storage> ledger:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> rows:array<vec4u>;
@group(0) @binding(3) var<storage> records:array<vec4u>;
@group(0) @binding(4) var<storage> motors:array<vec4f>;
@group(0) @binding(5) var<storage> sites:array<vec4f>;
@group(0) @binding(6) var<storage> live:array<vec4f>;
${index}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let slot=id.x;
  if(slot>=${B}u){return;}
  let k=slot*${stride/4}u;
  let span=records[k].xy;
  let dest=outputRow(slot);
  rows[dest+2]=vec4u(0u,0u,0u,clock[0]);
  var first=span.x;
  while(first<span.x+span.y && live[first].z==0.){first++;}
  if(first==span.x+span.y){
    rows[dest]=vec4u(0xffffffffu);
    return;
  }
  var fangs=0u;var mouths=0u;var leaves=0u;var activeFangs=0u;
  var reserve=0.;
  // Scan ALL reserved cells. This includes every scheduled or dormant
  // visit, and any tissue added by an edit to the inherited body plan.
  for(var j=span.x;j<span.x+span.y;j++){
    let kind=u32(motors[${4*B}u+3u*j].w);
    let tooth=${fangView?.first??0}u+3u*j;
    let alive=live[j].z>0.;
    if(alive){reserve+=live[j].x;}
    if(kind==${N.PHOTOSYNTHETIC}u){leaves++;}
    if(kind==${N.EATER}u){mouths++;}
    if(kind==${N.PREDATOR}u && sites[tooth].y>0. && sites[tooth+1].w==0.){
      fangs++;
      if(alive){activeFangs++;}
    }
  }
  rows[dest]=vec4u(records[k+1].xyz,records[k+2].x);
  rows[dest+1]=vec4u(fangs,mouths,leaves,activeFangs);
  rows[dest+2]=vec4u(bitcast<u32>(reserve),records[k+7].w,records[k+6].x,clock[0]);
  rows[dest+3]=ledger[2u*slot]; rows[dest+4]=ledger[2u*slot+1u];
}`,[scene.clock,audit,rows,scene.records,scene.tracked.get('Body frame and motor genes'),sites,scene.live]);
  const pending=[];
  return {
    scene,
    sample(tick){
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      inspect(pass,Math.ceil(B/64));pass.end();device.queue.submit([encoder.finish()]);
      pending.push(tick);
      return pending.length===batch;
    },
    async flush(census){
      const {rows:f}=await readScene({device,rows},['rows']);
      for(const tick of pending){
        const i=(tick/period%batch)*bytes/4;
        census.visit(f.subarray(i,i+bytes/4),tick);
      }
      pending.length=0;
    },
    destroy(){for(const buffer of disposable)buffer.destroy();},
  };
}

// Interpret the same packed observation frames in Node fixtures or Chrome.
// A strict plan contains a feeding fang and neither alternative source,
// even among cells that might never grow. Thorns do not count as fangs.
export function hunterCensus(audited=true) {
  const current=[], lives=new Map(), history=[];
  let latest=-1,opening=0;
  // Gross is digested income before packing. Tooth payments and paidFangTicks count collection.
  const keys=['gross','strikeExpense','selfInjury','packed','paidFangTicks','selfHits','armorBlocks','wounds'];
  function audit(body,f,index) {
    for(let j=0;j<keys.length;j++){
      const v=f[index+j],key=keys[j];
      if(!Number.isFinite(v)||v<0 || v<(body[key]??0))throw Error('Invalid '+key+' on '+body.id);
      body[key]=v;
    }
  }
  function visit(f,tick) {
    if(tick<=latest)throw Error('Out-of-order observation');
    latest=tick;
    const u=new Uint32Array(f.buffer,f.byteOffset,f.length), born=[];
    let population=0,strict=0,activeStrict=0,feeders=0;
    for(let i=0;i<f.length;i+=28) {
      const slot=i/28,id=u[i];
      if(u[i+11]!==tick)throw Error('Stale GPU observation');
      let body=current[slot];
      if(body&&body.id!==id){
        audit(body,f,i+20);
        body.reserve=0;body.retired=tick;
        current[slot]=body=null;
      }
      if(id===0xffffffff)continue;
      const reserve=f[i+8];
      if(!Number.isFinite(reserve)||reserve<0)throw Error('Invalid liquid reserve on '+id);
      if(!body) {
        const fangs=u[i+4],mouths=u[i+5],leaves=u[i+6];
        if(lives.has(id)||u[i+3]!==tick)throw Error('Missed or duplicated birth '+id);
        const initial=tick===0?reserve:f[i+9];
        if(Math.abs(initial-reserve)>.001*Math.max(1,initial))throw Error('Hatch grant mismatch on '+id);
        body={id,parent:tick?u[i+1]:null,generation:u[i+2],born:tick,fangs,mouths,leaves,
          strict:fangs>0&&!mouths&&!leaves,initial,grants:0,children:0,creditedBirths:0,confirmedBirths:0,
          chain:0,retired:null};
        current[slot]=body;
        lives.set(id,body);
        if(tick)born.push(body);else opening++;
      }
      body.reserve=reserve;
      body.recordedBirths=u[i+10];
      body.expressed=!!u[i+7]||!!body.expressed;
      audit(body,f,i+12);
      population++;
      if(body.gross>0)feeders++;
      if(body.strict){strict++;if(u[i+7])activeStrict++;}
    }
    // The previous owner of any slot can disappear. Look up both generations
    // by immutable lifetime ID and settle parenthood after reading all rows.
    for(const child of born) {
      const p=lives.get(child.parent);
      if(!p || p.retired!==null || p.generation+1!==child.generation)throw Error('Missing parent of '+child.id);
      p.children++;
      p.grants+=child.initial;
      if(p.gross<=0)continue;
      p.creditedBirths++;
      // Conservative sufficient test. Ignore all upkeep and construction
      // costs. If liquid remaining plus grants already exceeds the entire
      // original endowment, the parent needed an outside source of food.
      const excess=p.reserve+p.grants-p.initial;
      if(!p.strict || excess<=.001*Math.max(1,p.initial))continue;
      if(excess>p.gross-p.packed+.001*Math.max(1,p.gross))throw Error('Unexplained income on '+p.id);
      p.confirmedBirths++;
      child.chain=p.chain+1;
      child.evidence={tick,id:p.id,grant:child.initial,totalGrants:p.grants,
        initial:p.initial,remaining:p.reserve,requiredIncome:excess,gross:p.gross,packed:p.packed,
        strikeExpense:p.strikeExpense,selfInjury:p.selfInjury,paidFangTicks:p.paidFangTicks};
    }
    // Check even nonbreeders and zero-credit controls. All omitted costs
    // (maintenance, locomotion, repairs, losses to others) reduce reserves.
    if(audited)for(const b of current)if(b?.strict){
      const available=b.initial+b.gross;
      const spent=b.reserve+b.grants+b.strikeExpense+b.selfInjury+b.packed;
      if(spent>available+.001*Math.max(1,available))throw Error('Unexplained income on '+b.id+' at '+tick);
    }
    if(!tick||tick%1024===0)history.push({tick,population,strict,activeStrict,feeders});
  }
  function report() {
    const all=[...lives.values()],strict=all.filter(b=>b.strict);
    const living=b=>b.retired===null;
    const count=(rows,test)=>rows.filter(test).length;
    const sum=(rows,key)=>rows.reduce((v,b)=>v+b[key],0);
    for(const body of all)if(body.children!==body.recordedBirths)throw Error('Lost offspring of '+body.id);
    function group(rows){
      return {individuals:rows.length,expressed:count(rows,b=>b.expressed),living:count(rows,living),
        feeders:count(rows,b=>b.gross>0),breeders:count(rows,b=>b.children>0),births:sum(rows,'children'),
        birthsAfterFeeding:sum(rows,'creditedBirths'),confirmedParents:count(rows,b=>b.confirmedBirths>0),
        confirmedBirths:sum(rows,'confirmedBirths'),grossAboveEndowment:count(rows,b=>b.gross>b.initial),
        ...Object.fromEntries(keys.map(key=>[key,sum(rows,key)]))};
    }
    const children=all.filter(b=>b.chain);
    const longest=children.sort((a,b)=>b.chain-a.chain||Number(living(b))-Number(living(a)))[0];
    const lineage=[];
    for(let b=longest;b?.chain;b=lives.get(b.parent))lineage.unshift({...b.evidence,child:b.id});
    const survival={};
    for(const age of [600,1200,2400]){
      const eligible=children.filter(b=>latest-b.born>=age);
      survival[age]={eligible:eligible.length,survived:count(eligible,b=>living(b)||b.retired>b.born+age)};
    }
    const earns=b=>b.gross-b.packed-b.strikeExpense-b.selfInjury;
    const examples=strict.sort((a,b)=>b.confirmedBirths-a.confirmedBirths||earns(b)-earns(a)).slice(0,10);
    return {opening,observed:all.length,births:all.length-opening,living:count(all,living),history,
      strictFounders:group(strict.filter(b=>!b.born)),strictDescendants:group(strict.filter(b=>b.born)),
      becameStrict:count(strict,b=>b.born&&!lives.get(b.parent).strict),
      mixed:group(all.filter(b=>b.fangs&&!b.strict)),
      confirmedOffspring:{count:children.length,strict:count(children,b=>b.strict),living:count(children,living),
        reproduced:count(children,b=>b.children>0),confirmedParents:count(children,b=>b.confirmedBirths>0),survival},
      consecutiveConfirmedParents:lineage.length,lineage,examples};
  }
  return {visit,report};
}

async function run(page,opts){
  await page.goto('http://localhost/study');
  return page.evaluate(async opts=>{
    const {observer,hunterCensus}=await import('./observer.mjs');
    const {createBasin}=await import('./observatory/world.mjs');
    const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
    const {launchFeatures}=await import('./observatory/worldFeatures.mjs');
    const {NodeType}=await import('./full-sim/js/classes/constants.js');
    const {RECORD_WORDS,PERIOD}=await import('./observatory/gpuLifecycle.mjs');
    if(opts.ticks%PERIOD!==0)throw Error('Use a tick count divisible by '+PERIOD);
    const world=await createBasin({seed:opts.seed,habitat:opts.habitat,scale:opts.scale,...launchFeatures(),
      controller:'genetic',spawnEyes:false,planFloorEnabled:false,gpu:true});
    const canvas=document.body.appendChild(document.createElement('canvas'));
    canvas.width=960;canvas.height=540;
    const camera={x:world.width/2,y:world.height/2,zoom:Math.min(960/world.width,540/world.height)};
    const auditFangs=opts.mode!=='anatomy',disableFangFeeding=opts.mode==='control';
    const sim=await createGpuWorld(world,canvas,{auditFangs,disableFangFeeding});
    let probe;
    try {
      const {device}=sim.scene;
      if(device.adapterInfo.isFallbackAdapter)throw Error('Hardware adapter required');
      device.pushErrorScope('validation');
      const census=hunterCensus(auditFangs);
      probe=await observer(sim.scene,readScene,NodeType,PERIOD,RECORD_WORDS,auditFangs);
      for(;;){
        const full=probe.sample(sim.tick);
        if(full||sim.tick===opts.ticks){
          // Retire hooks and audit views bind to one scene. Finish this
          // batch before replacing the observer for the next nursery.
          await probe.flush(census);
          await sim.done();
          if(sim.growthError)throw sim.growthError;
          if(probe.scene!==sim.scene && sim.tick<opts.ticks){
            probe.destroy();
            probe=await observer(sim.scene,readScene,NodeType,PERIOD,RECORD_WORDS,auditFangs);
          }
        }
        if(sim.tick===opts.ticks)break;
        sim.submit(PERIOD,camera);
      }
      const result=census.report(), final=await sim.census();
      const failure=await device.popErrorScope();
      if(failure)throw Error(failure.message);
      if(result.living!==final.population||result.births!==final.births||final.tick!==opts.ticks)
        throw Error('Observer disagrees with final population census');
      if(disableFangFeeding && (result.strictFounders.gross||result.strictDescendants.gross||result.mixed.gross))
        throw Error('Fang credit in control');
      if(opts.save)window.snapshot=URL.createObjectURL(await sim.save());
      return {...opts,vendor:device.adapterInfo.vendor,mutation:world.controls.mutation,final,...result};
    }finally{probe?.destroy();sim.destroy();world.dispose();}
  },opts);
}

async function main(){
  const [ticks='16384',seed='1467904446',habitat='archipelago',mode='paired',scale='4']=process.argv.slice(2);
  const opts={ticks:+ticks,seed:+seed,habitat,scale:+scale};
  assert(Number.isSafeInteger(opts.seed)&&Number.isSafeInteger(opts.ticks)&&opts.ticks>0);
  assert(['paired','feeding','control','anatomy'].includes(mode));
  const {chromium}=createRequire(new URL('../sim-server/package.json',import.meta.url))('playwright-core');
  const root=process.env.BASIN_PUBLIC?pathToFileURL(process.env.BASIN_PUBLIC+'/'):new URL('../sim-server/public/',import.meta.url);
  const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
  try {
    const page=await browser.newPage();
    await page.route('http://localhost/**',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1);
      if(path==='study')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
      if(path==='observer.mjs')return route.fulfill({contentType:'text/javascript',
        body:'export '+observer.toString()+'\nexport '+hunterCensus.toString()});
      if(!/^(observatory|full-sim)\/.+\.m?js$/.test(path))return route.abort();
      return route.fulfill({contentType:'text/javascript',body:await readFile(new URL(path,root))});
    });
    const report={chrome:browser.version()};
    for(const label of mode==='paired'?['feeding','control']:[mode])
    {
      const save=label==='feeding'&&!!process.env.BASIN_SAVE;
      report[label]=await run(page,{...opts,mode:label,save});
      if(save){
        const pending=page.waitForEvent('download');
        await page.evaluate(()=>{
          const link=document.createElement('a');
          link.href=window.snapshot;link.download='hunters.basin-gpu';link.click();
        });
        await (await pending).saveAs(process.env.BASIN_SAVE);
      }
    }
    console.log(JSON.stringify(report,null,2));
  }finally{await browser.close();}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
