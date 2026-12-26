import test from 'node:test';
import assert from 'node:assert/strict';
import {startChrome} from '../../scripts/webgpu-world.mjs';
import {nextArena} from '../../sim-server/public/observatory/gpuGrowth.mjs';

test('Reservations trigger growth independently, with smaller increments near the binding limit',()=>{
  const slots={bodyCapacity:1000,capacity:10000,edgeCapacity:5000};
  const limits={maxStorageBufferBindingSize:2**27,maxBufferSize:2**28};
  const scene={...slots,tracked:new Map(),device:{limits}};
  assert.equal(nextArena(scene,[719,7199,3599,0]),null);
  assert.deepEqual(nextArena(scene,[720,1000,550,0]),{...slots,bodyCapacity:1500});
  assert.deepEqual(nextArena(scene,[12,7200,10,0]),{...slots,capacity:15000});
  assert.deepEqual(nextArena(scene,[12,3300,3600,0]),{...slots,edgeCapacity:7500});
  assert.deepEqual(nextArena(scene,[12,3300,1500,6]),{...slots,capacity:15000,edgeCapacity:7500});
  const bytes=limits.maxStorageBufferBindingSize;
  scene.tracked.set('contacts weapons',{size:bytes-16*3*250});
  assert.deepEqual(nextArena(scene,[720,5650,3100,0]),{...slots,bodyCapacity:1250});
  scene.tracked.set('contacts weapons',{size:bytes});
  assert.equal(nextArena(scene,[730,5650,3100,0]),null);
  assert.throws(()=>nextArena(scene,[1000,5650,3100,1]),/buffer limit/);
});

async function independent(world){
  const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
  const {bodyKernel}=await import('./observatory/gpuBodyDispatch.mjs');
  const canvas=document.createElement('canvas');
  const view={x:world.width/2,y:world.height/2,zoom:.1};
  const sim=await createGpuWorld(world,canvas);
  const {device}=sim.scene;
  device.pushErrorScope('validation');
  const original=GPUBuffer.prototype.mapAsync, allocate=device.createBuffer;
  try {
    const maps=[], changed=[];
    // Inject only the allocator's fragmentation signals. Each pool must
    // grow on its own even with very low occupancy. Two batches in flight
    // exercise the browser's normal command backlog while reading pressure.
    for(const bit of [2,4,1]){
      const before=sim.scene;
      device.queue.writeBuffer(before.jobs,4,Uint32Array.of(bit));
      GPUBuffer.prototype.mapAsync=function(...args){
        maps.push(this.size);
        return original.apply(this,args);
      };
      sim.submit(64,view);sim.submit(4,view);
      await sim.done();
      GPUBuffer.prototype.mapAsync=original;
      if(sim.growthError)throw sim.growthError;
      const s=sim.scene;
      changed.push(['bodyCapacity','capacity','edgeCapacity'].filter(k=>s[k]>before[k]));
      const c=await sim.census();
      if(c.tick!==sim.tick || c.population!==s.bodies.length+c.births-c.deaths)throw Error('Lost ticks or bodies');
    }
    const s=sim.scene;
    // Verify workgroups beyond the single-axis limit, including padding.
    const count=65537;
    const visits=s.storage('Test body visits',4*(count+1),0,{save:false});
    const run=await bodyKernel(s,count,'Test coverage',`
@group(0) @binding(0) var<storage,read_write> hits:array<atomic<u32>>;
fn updateBody(slot:u32,lane:u32) {
  workgroupBarrier();
  atomicAdd(&hits[slot],1u);
}`,[visits]);
    const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
    run(pass);pass.end();device.queue.submit([encoder.finish()]);
    const result=(await readScene({device,visits},['visits'])).visits;
    const covered=new Uint32Array(result.buffer).every((x,i)=>x===(i<count?64:0));

    // Simulate an allocation failure after an otherwise completed tick.
    device.queue.writeBuffer(s.jobs,4,Uint32Array.of(2));
    device.createBuffer=function(spec){
      if(spec.label==='Body ranges')throw new Error('Test allocation failure');
      return allocate.call(this,spec);
    };
    sim.submit(64,view);
    await sim.done();
    device.createBuffer=allocate;
    if(!sim.growthError?.message.includes('Test allocation failure') || sim.scene!==s)throw Error('Failed swap');
    const tick=sim.tick, archive=await sim.save();
    await sim.restore(archive);
    if(sim.growthError || sim.tick!==tick)throw Error('Failed recovery');
    sim.submit(1,view);await sim.done();
    return {maps,changed,covered,tick:(await sim.census()).tick,error:(await device.popErrorScope())?.message};
  } finally {
    GPUBuffer.prototype.mapAsync=original;
    device.createBuffer=allocate;
    sim.destroy();
  }
}

test('GPU pools can grow separately, queued frames survive, and a failed resize can be saved', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const host=await startChrome({scale:4,habitat:'tidelands',seed:1467904446,controller:'genetic',
    dyes:false,spawnEyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:independent});
  t.after(()=>host.dispose());
  const r=await host.intervene();
  assert.equal(r.error,undefined);
  assert.deepEqual(r.maps,[16,16,16]);
  assert.deepEqual(r.changed,[['capacity'],['edgeCapacity'],['bodyCapacity']]);
  assert.ok(r.covered);
  assert.equal(r.tick,269);
});

async function migrateSeeds(world) {
  const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
  const {migrate}=await import('./observatory/gpuGrowth.mjs');
  const source={...world,population:world.population.slice(0,8)};
  const first=await createGpuWorld(source,null,{expansion:2,autoGrow:false});
  let next;
  try {
    const s=first.scene;
    const words=new Uint32Array(s.seeds.size/4), data=new Float32Array(words.buffer);
    // A dormant embryo in the last slot exercises the full old range.
    // Only migration runs, so no part of this fixture enters the nursery.
    const base=words.length-16;
    data.set([.75,.375,.25,.5,102,211,-.3,.7,94,140],base);
    words.set([938,1],base+10);
    const totals=Uint32Array.of(19,15,3,7);
    s.device.queue.writeBuffer(s.seeds,0,words);
    s.device.queue.writeBuffer(s.seedStats,0,totals);
    next=await createGpuWorld(source,null,{expansion:4,autoGrow:false});
    await migrate(s,next.scene);
    const saved=await readScene(next.scene,['seeds','seedStats']);
    const expanded=new Uint32Array(saved.seeds.buffer);
    return {
      exact:words.every((v,i)=>expanded[i]===v),
      empty:expanded.length>words.length && expanded.subarray(words.length).every(v=>v===0),
      totals:Array.from(new Uint32Array(saved.seedStats.buffer,0,4)),
    };
  } finally {
    next?.destroy();
    first.destroy();
  }
}

test('Expanding GPU storage preserves drifting seed slots and leaves new slots empty', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const host=await startChrome({scale:4,habitat:'tidelands',seed:1467904446,controller:'genetic',
    dyes:false,spawnEyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:migrateSeeds});
  t.after(()=>host.dispose());
  assert.deepEqual(await host.intervene(),{exact:true,empty:true,totals:[19,15,3,7]});
});
