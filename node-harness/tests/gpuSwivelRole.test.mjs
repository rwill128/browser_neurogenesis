import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { launchFeatures } from '../../sim-server/public/observatory/worldFeatures.mjs';
import { compileBody } from '../../sim-server/public/observatory/gpuBlueprint.mjs';
import { SWIVEL, seedSwivels } from '../../sim-server/public/observatory/gpuSwivel.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const options={seed:1321,scale:4,habitat:'tidelands',controller:'genetic',...launchFeatures()};

test('Swivels differentiate on supported arms without changing the source or geometry',async t=>{
  const world=await createBasin({...options,gpu:false});
  t.after(()=>world.dispose());
  const compile=()=>world.population.map(b=>compileBody(b,world.fluid.config));
  const baseline=compile(), bodies=compile(), reversed=compile().reverse();
  seedSwivels(bodies,world.seed);
  seedSwivels(reversed,world.seed);
  reversed.reverse();
  const roles=b=>b.massPoints.map(p=>p.nodeType);
  const canFeed=b=>b.massPoints.slice(0,b.core).some(p=>p.nodeType===N.EATER ||
    p.nodeType===N.PHOTOSYNTHETIC);
  const topology=b=>{
    const index=p=>b.massPoints.indexOf(p);
    return [b.massPoints.map(p=>[p.radius,p.mass,p.pos.x,p.pos.y,p.gpuBud]),
      b.springs.map(e=>[index(e.p1),index(e.p2),e.restLength]),
      b.bends.map(r=>[index(r.a),index(r.b),index(r.c)]),b.stages];
  };
  let equipped=0,grouped=0;
  for(const [i,b] of bodies.entries()){
    assert.deepEqual(roles(b),roles(reversed[i]));
    assert.deepEqual(topology(b),topology(baseline[i]));
    assert.equal(canFeed(b),canFeed(baseline[i]));
    assert.ok(!roles(baseline[i]).includes(SWIVEL));
    const sites=b.massPoints.filter(p=>p.nodeType===SWIVEL);
    if(!sites.length)continue;
    equipped++;
    if(sites.length>1)grouped++;
    for(const p of sites){
      assert.ok(!p.gpuBud && !p.thorn);
      assert.ok(b.springs.filter(e=>(e.p1===p || e.p2===p) && !e.p1.gpuBud && !e.p2.gpuBud).length>=2);
    }
    const source=world.population[i];
    const fixture={...baseline[i]};
    seedSwivels([fixture],world.seed);
    assert.deepEqual(roles(fixture),roles(baseline[i]));
    assert.deepEqual(roles(source),roles(baseline[i]).slice(0,b.core));
  }
  assert.ok(grouped>0 && equipped>grouped && equipped<bodies.length/2);
});

// Observe the actual proposal kernel, without admitting births or changing
// the parent graphs. The role hook and its descendants are exercised in
// gpuTissueRole.test.mjs.
async function proposals(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle,RECORD_WORDS,PERIOD}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {DRAFT_BYTES}=await import('./observatory/gpuMorphology.mjs');
  const {SWIVEL}=await import('./observatory/gpuSwivel.mjs');
  const s=createScene({...world,controls:{...world.controls,mutation:100}},{dynamic:true,expansion:1});
  const {device,bodyCapacity:B}=s;
  setupLifecycle(s);
  const contacts=await createGpuContacts(s), food=await createGpuFood(s);
  try{
    const cycle=await createLifecycle(s,contacts);
    const {records,live,pattern}=await readScene(s,['records','live','pattern']);
    const rows=new Uint32Array(records.buffer);
    for(let i=0;i<B;i++){
      rows[RECORD_WORDS*i+9]=0;
      rows[RECORD_WORDS*i+10]=0xffffffff;
    }
    for(let j=0;j<live.length;j+=4)live[j]=1;
    device.queue.writeBuffer(s.records,0,records);
    device.queue.writeBuffer(s.live,0,live);
    const requests=s.tracked.get('Development and brood requests');
    let firstGain=0,sharedGain=0,singleGain=0,loss=0;
    for(let t=PERIOD;t<=64*PERIOD;t+=PERIOD){
      device.queue.writeBuffer(s.clock,0,Uint32Array.of(t));
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      cycle.encode(pass,t);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const snap=await readScene({device,requests,jobs:s.jobs},['requests','jobs']);
      if(new Uint32Array(snap.jobs.buffer)[0])throw Error('Unexpected offspring in proposal trial');
      const drafts=new Uint32Array(snap.requests.buffer,16+B*128);
      for(let i=0;i<B;i++){
        const at=i*DRAFT_BYTES/4;
        if(drafts[at+7]!==6)continue;
        const donor=drafts[at+10];
        const first=rows[i*RECORD_WORDS],body=s.bodies[i];
        const changed=body.massPoints.filter((_,j)=>drafts[at+8+(j>>>5)]&(1<<(j&31)));
        if(changed.length!==drafts[at+11])throw Error('Invalid tissue mask count');
        if(donor===65){
          const loci=new Set();
          for(const p of changed){
            const j=body.massPoints.indexOf(p);
            loci.add(pattern[4*(first+j)]);
            if(p.nodeType===SWIVEL || body.springs.filter(e=>e.p1===p||e.p2===p).length<2)
              throw Error('Invalid swivel proposal');
          }
          if(!body.massPoints.some(p=>p.nodeType===SWIVEL))firstGain++;
          if(changed.length===1)singleGain++;
          else if(loci.size===1 && !loci.has(0))sharedGain++;
          else throw Error('Unrelated sites grouped as a repeated pivot');
        }else if(changed.some(p=>p.nodeType===SWIVEL)){
          if(donor>=body.massPoints.length || body.massPoints[donor].nodeType===SWIVEL)
            throw Error('Invalid replacement organ');
          loss++;
        }
      }
      if(firstGain && sharedGain && singleGain && loss)break;
    }
    return {firstGain,sharedGain,singleGain,loss};
  }finally{food.destroy();contacts.destroy();s.destroy();}
}

test('The GPU proposes the first swivel, homologous gains and losses without changing mesh size',{
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const host=await startChrome(options,{intervene:proposals});
  t.after(()=>host.dispose());
  const result=await host.intervene();
  assert.ok(Object.values(result).every(n=>n>0),JSON.stringify(result));
});
