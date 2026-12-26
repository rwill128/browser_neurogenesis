#!/usr/bin/env node
// node scripts/bench-gpu-pursuit-replay.mjs file.basin-gpu [ticks]
// Fork one real GPU save. Silence only the initial fang specialists' prey
// signal in the second arm. Keep their existing motion, contacts and fangs.
// This diagnostic downloads observations, never computes the simulation.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {supervisedChrome} from './supervise-chrome.mjs';
const {chromium}=createRequire(new URL('../sim-server/package.json',import.meta.url))('playwright-core');
const [file,steps='1200']=process.argv.slice(2);
const root=new URL('../sim-server/public/',import.meta.url);
const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
try{
  const page=await browser.newPage();
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!path)return route.fulfill({contentType:'text/html',body:'<!doctype html><input type=file>'});
    if(!/^(observatory|full-sim)\/.+\.m?js$/.test(path))return route.abort();
    return route.fulfill({contentType:'text/javascript',body:await readFile(new URL(path,root))});
  });
  await page.goto('http://localhost/');
  await page.locator('input').setInputFiles(file);
  const report=await page.evaluate(async ticks=>{
    const {createBasin}=await import('./observatory/world.mjs');
    const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
    const {launchFeatures}=await import('./observatory/worldFeatures.mjs');
    const {fangFeeders}=await import('./observatory/gpuAnatomy.mjs');
    const {RECORD_WORDS}=await import('./observatory/gpuLifecycle.mjs');
    const file=document.querySelector('input').files[0];
    const bytes=new DataView(await file.slice(0,44).arrayBuffer());
    const {settings:{seed,habitat,scale},tick}=JSON.parse(await file.slice(44,44+bytes.getUint32(8,true)).text());
    const period=30;
    if(!Number.isSafeInteger(ticks)||ticks<=0||ticks%period)throw Error('Use whole 30-tick windows');
    const world=await createBasin({seed,habitat,scale,...launchFeatures(),controller:'genetic',
      spawnEyes:false,planFloorEnabled:false,gpu:true});
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=32;
    const camera={x:world.width/2,y:world.height/2,zoom:1};
    const sim=await createGpuWorld(world,canvas,{auditFangs:true});
    const {device}=sim.scene;
    device.pushErrorScope('validation');
    let s,capacity,events,hunters,pigments,log,collect;
    async function bind(){
      await sim.done();
      if(sim.growthError)throw sim.growthError;
      if(sim.scene===s)return;
      log?.destroy();
      s=sim.scene;
      capacity=s.capacity;
      events=s.fangView.events;
      const {payments}=s.fangView;
      hunters=s.tracked.get('Pursuit inclinations and memory');
      pigments=s.tracked.get('Cell identity');
      // At most one withdrawal per socket per tick. Keep the payer ID even
      // if it dies or its storage is reallocated on this tick.
      const size=16*(1+period*capacity);
      if(size>device.limits.maxStorageBufferBindingSize)throw Error('Reduce replay window');
      log=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
      collect=await s.kernel('Record successful withdrawals',`
@group(0) @binding(0) var<storage> events:array<u32>;
@group(0) @binding(1) var<storage> clock:array<u32>;
@group(0) @binding(2) var<storage,read_write> log:array<atomic<u32>>;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=${capacity}u || events[${payments+3}u+4u*i]!=clock[0]){return;}
  let out=4u+4u*atomicAdd(&log[0],1u);
  atomicStore(&log[out],clock[0]);
  atomicStore(&log[out+1u],events[${payments+2}u+4u*i]);
  atomicStore(&log[out+2u],events[${payments}u+4u*i]);
  atomicStore(&log[out+3u],events[${payments+1}u+4u*i]);
}`,[events,s.clock,log]);
    }
    const snap=()=>readScene({...s,hunters},['positions','records','live','hunters']);
    const wrap=(d,span)=>d-Math.round(d/span)*span;
    function lookup(frame,origins){
      const a=new Uint32Array(frame.records.buffer),map=new Map();
      for(let k=0;k<a.length;k+=RECORD_WORDS){
        let i=a[k];
        while(i<a[k]+a[k+1] && !frame.live[4*i+2])i++;
        if(i===a[k]+a[k+1])continue;
        map.set(a[k+4],k);
        origins.set(a[k+4],a[k+7]);
      }
      return map;
    }
    // Minimum live cell center separation across the periodic seam. This
    // overestimates distance to long links and is not an occlusion test.
    function gap(frame,a,b){
      const u=new Uint32Array(frame.records.buffer),p=frame.positions;
      let best=Infinity;
      for(let i=u[a];i<u[a]+u[a+1];i++)if(frame.live[4*i+2])
        for(let j=u[b];j<u[b]+u[b+1];j++)if(frame.live[4*j+2]){
          const x=wrap(p[4*i]-p[4*j],s.width),y=wrap(p[4*i+1]-p[4*j+1],s.height);
          best=Math.min(best,x*x+y*y);
        }
      return Math.sqrt(best);
    }
    async function trial(mute){
      await sim.restore(file);
      await bind();
      const start=await readScene({...s,pigments,events,hunters},['records','positions','live','pigments','events','hunters']);
      const strict=fangFeeders(start,tick).filter(b=>b.strict);
      const origins=new Map(),opening=lookup(start,origins),cohort=new Map();
      for(const b of strict){
        const j=20*opening.get(b.id)/RECORD_WORDS;
        const sense=start.hunters[j+7]>0 && Math.hypot(start.hunters[j+4],start.hunters[j+5])>0;
        if(mute&&sense)device.queue.writeBuffer(hunters,4*(j+7),new Float32Array([0]));
        cohort.set(b.id,{id:b.id,sense,gross:0,lost:0});
      }
      let before=start,slots=opening;
      const pairs=new Map();
      for(let k=0;k<ticks;k+=period){
        for(let i=0;i<period;i++){
          sim.submit(1,camera);
          const encoder=device.createCommandEncoder();
          if(!i)encoder.clearBuffer(log,0,4);
          const pass=encoder.beginComputePass();
          collect(pass,Math.ceil(capacity/128));pass.end();
          device.queue.submit([encoder.finish()]);
        }
        const {log:out}=await readScene({device,log},['log']);
        const a=new Uint32Array(out.buffer);
        for(let r=4;r<=4*a[0];r+=4){
          const attacker=a[r+1],prey=a[r+2],paid=a[r+3]/65536;
          if(cohort.has(prey))cohort.get(prey).lost+=paid;
          const actor=cohort.get(attacker);
          if(actor)actor.gross+=paid;
          const key=attacker+'/'+prey;
          if(!pairs.has(key)){
            const p=slots.get(attacker),q=slots.get(prey);
            const distance=actor&&p!=null&&q!=null?gap(before,p,q):null;
            const aimed=!mute&&actor?.sense&&p!=null&&before.hunters[20*p/RECORD_WORDS+16]===prey && k>0;
            pairs.set(key,{attacker,prey,paid:0,first:a[r],distance,aimed});
          }
          pairs.get(key).paid+=paid;
        }
        await bind();
        before=await snap();slots=lookup(before,origins);
      }
      const rows=[...cohort.values()],out=[...pairs.values()].filter(p=>cohort.has(p.attacker));
      const reciprocal=out.filter(p=>pairs.has(p.prey+'/'+p.attacker));
      const sum=(rows,key='paid')=>rows.reduce((v,r)=>v+r[key],0);
      const sensed=rows.filter(b=>b.sense);
      const separated=out.filter(p=>p.distance>=20);
      // A broad ancestry check, independent of the evolvable kin reflex.
      // Include mixed relatives for the whole group's boundary balance.
      // Some transients may die between two adjacent 30-tick snapshots.
      const families=new Map();
      for(const b of rows){
        const origin=origins.get(b.id);
        if(!families.has(origin))families.set(origin,{origin,ids:[],internal:0,incoming:0,outgoing:0,
          strictIncoming:0,strictOutgoing:0,uncertain:0});
        families.get(origin).ids.push(b.id);
      }
      let unknown=0;
      for(const {attacker,prey,paid} of pairs.values()){
        const a=origins.get(attacker),b=origins.get(prey);
        const receiver=families.get(a),source=families.get(b);
        if(a==null||b==null){
          if(receiver)receiver.uncertain+=paid;
          if(source)source.uncertain+=paid;
          unknown+=paid;
        }else if(a===b){
          if(receiver)receiver.internal+=paid;
        }else{
          if(receiver)receiver.incoming+=paid;
          if(source)source.outgoing+=paid;
          if(cohort.has(attacker))receiver.strictIncoming+=paid;
          if(cohort.has(prey))source.strictOutgoing+=paid;
        }
      }
      return {cohort:rows.length,sensing:sensed.length,living:rows.filter(b=>slots.has(b.id)).length,
        families:[...families.values()],unknown,
        gross:sum(out),lost:sum(rows,'lost'),sensingGross:sum(sensed,'gross'),sensingLost:sum(sensed,'lost'),
        pairs:out.length,reciprocalPairs:reciprocal.length,reciprocalGross:sum(reciprocal),
        separated:separated.length,aimed:separated.filter(p=>p.aimed).length,
        widest:separated.sort((a,b)=>b.distance-a.distance).slice(0,6),
        individuals:rows.sort((a,b)=>b.gross-a.gross).slice(0,5)};
    }
    try{
      const normal=await trial(false),silenced=await trial(true);
      const error=await device.popErrorScope();
      if(error)throw Error(error.message);
      return {habitat,seed,scale,tick,ticks,normal,silenced};
    }finally{log?.destroy();sim.destroy();world.dispose();}
  },Number(steps));
  console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
