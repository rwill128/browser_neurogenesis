// Unassisted Tidelands. Capture a bounded, chronological sample of newly
// admitted bodies for independent mechanical assays without advancing them.
import {parseArgs} from 'node:util';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {startChrome} from './webgpu-world.mjs';

async function census(w,{until,limit}) {
  const {activeFlexion}=await import('./full-sim/js/engine/flexion.mjs');
  const {encodeBody}=await import('./observatory/specimens.mjs');
  const photos=[];
  function admit(b) {
    const k=b.bends?.filter(j=>j.flexor).length??0;
    if(k<3) return;
    const child=b.generation>0;
    const records=child?w.flexStudy.children:w.flexStudy.founders;
    if(b.massPoints.length>24 && w.flexStudy.large.length<24)w.flexStudy.large.push([w.tick,b.id,b.massPoints.length]);
    if(records.length>=limit) return;
    const bytes=encodeBody(b);
    const entry={id:b.id,parent:b.parentBodyId,gen:b.generation,tick:w.tick,hinges:k,cells:b.massPoints.length,
      motors:b.numJetNodes+b.numSwimmerNodes};
    records.push(entry);
    let data='';
    for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));
    photos.push({id:b.id,bytes:btoa(data)});
  }
  if (!w.flexStudy) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Worker setup failed');
    w.flexStudy={founders:[],children:[],large:[]};
    for(const b of w.population)admit(b);
  }
  while(w.tick<until){
    const first=w.state.nextSoftBodyId;
    w.step();await w.fluid.settled();
    for(let id=first;id<w.state.nextSoftBodyId;id++){
      const b=w.living.get(id);
      if(b)admit(b);
    }
  }
  const active=w.population.filter(activeFlexion);
  return {photos,records:w.flexStudy,sample:{tick:w.tick,population:w.population.length,
    active:active.length,descendants:active.filter(b=>b.generation>0).length,
    large:w.population.filter(b=>b.massPoints.length>24).length,
    max:Math.max(0,...w.population.map(b=>b.massPoints.length)),births:w.births,
    physics:w.state.instabilityTelemetry.totalPhysicsRemoved}};
}
const {values:v}=parseArgs({options:{out:{type:'string'},seed:{type:'string',default:'1321'},scale:{type:'string',default:'4'},
  ticks:{type:'string',default:'0,600,2400,6000,12000'},limit:{type:'string',default:'80'},save:{type:'boolean'}}});
const ticks=v.ticks.split(',').map(Number),limit=Number(v.limit);
if(!v.out||ticks.some((t,i)=>!Number.isSafeInteger(t)||t<0||i&&t<=ticks[i-1])||
  !Number.isSafeInteger(limit)||limit<0||limit>256)throw Error('Use --out DIR with increasing --ticks and --limit 0 to 256');
await mkdir(v.out,{recursive:true});
const opts={seed:Number(v.seed),scale:Number(v.scale),rules:187,habitat:'tidelands',controller:'adaptive'};
const w=await startChrome(opts,{intervene:census});
try{
  const samples=[];
  for(const until of ticks){
    const {photos,records,sample}=await w.intervene({until,limit});
    for(const {id,bytes} of photos)await writeFile(join(v.out,id+'.body'),Buffer.from(bytes,'base64'));
    samples.push(sample);
    await writeFile(join(v.out,'census.json'),JSON.stringify({opts,samples,...records},null,2)+'\n');
    console.log(sample.tick,sample.population,sample.active,sample.descendants,sample.large,sample.max,sample.births,sample.physics);
    if(v.save)await pipeline(w.stream(true),createWriteStream(join(v.out,'world-'+until+'.ngz'),{flags:'wx'}));
  }
}finally{await w.dispose()}
