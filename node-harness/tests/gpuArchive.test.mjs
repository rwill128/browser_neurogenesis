import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { launchFeatures } from '../../sim-server/public/observatory/worldFeatures.mjs';

async function exercise(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { gpuArchive } = await import('./observatory/gpuArchive.mjs');
  const s = createScene(world, { dynamic:true });
  const { device } = s;
  const { state, temp } = world.fluid.solver;
  device.pushErrorScope('validation');
  try {
    let tick = 39;
    const open = () => gpuArchive(s,()=>tick,t=>{tick=t;});
    // Exercise a single buffer crossing multiple staging boundaries.
    const wide = s.storage('Long array',new Float32Array((16*1024*1024+12)/4).fill(42));
    const write = value => {
      for (const buf of [s.clock,state,temp]) device.queue.writeBuffer(buf,0,new Uint32Array([value]));
      device.queue.writeBuffer(wide,wide.size-4,new Float32Array([value]));
      tick = value;
    };
    write(tick);
    const blob = await open().save();
    write(91);
    s.tracked = new Map([...s.tracked].reverse());
    const archive = open();
    const damaged = async i => {
      const byte = new Uint8Array(await blob.slice(i,i+1).arrayBuffer());
      byte[0] ^= 1;
      return new Blob([blob.slice(0,i),byte,blob.slice(i+1)]);
    };
    const wrong = { ...s,world:{...world,seed:world.seed+1} };
    const mismatch = gpuArchive(wrong,()=>tick,t=>{tick=t;});
    // Format changes have a distinct explanation from damaged files.
    const oldHeader = new TextEncoder().encode(JSON.stringify({version:1}));
    const oldFile = new Blob(['BASINGPU',new Uint32Array([oldHeader.length]),
      await crypto.subtle.digest('SHA-256',oldHeader),oldHeader]);
    const invalid = [
      [archive,await damaged(56)], [archive,await damaged(blob.size-1)],
      [archive,blob.slice(0,blob.size-1)], [mismatch,blob],
      [archive,oldFile,'527'],
    ];
    let writes = 0, rejected = 0;
    const original = GPUQueue.prototype.writeBuffer;
    GPUQueue.prototype.writeBuffer = function(...args){ writes++; return original.apply(this,args); };
    try {
      for (const [target,file,reason] of invalid) {
        try { await target.restore(file); } catch (e) {
          if (reason && !e.message.includes(reason)) throw e;
          rejected++;
        }
      }
    } finally { GPUQueue.prototype.writeBuffer = original; }
    const before = tick;
    await archive.restore(blob);
    const bytes = await readScene({device,wide,state,temp,clock:s.clock},['wide','state','temp','clock']);
    const word = x => new Uint32Array(x.buffer)[0];
    return { writes,rejected,before,tick,clock:word(bytes.clock),state:word(bytes.state),temp:word(bytes.temp),
      wide:bytes.wide.at(-1)===39 && bytes.wide.subarray(0,-1).every(x=>x===42) };
  } finally {
    s.destroy();
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
  }
}

test('GPU save restores ordered storage and both water planes only after verifying all chunks', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async () => {
  const host = await startChrome({ seed:1467904446,scale:4,habitat:'archipelago',...launchFeatures(),
    controller:'genetic' }, {intervene:exercise});
  try {
    assert.deepEqual(await host.intervene(),{
      writes:0,rejected:5,before:91,tick:39,clock:39,state:39,temp:39,wide:true,
    });
  } finally { await host.dispose(); }
});

async function inspect(world) {
  const { createScene } = await import('./observatory/gpuWorld.mjs');
  const { gpuArchive, inspectGpuArchive, archiveLayout } = await import('./observatory/gpuArchive.mjs');
  const small=createScene(world,{dynamic:true,expansion:2});
  const large=createScene(world,{dynamic:true,expansion:4});
  for(const scene of [small,large]){
    scene.seeds=scene.storage('Seed dispersal',64*scene.bodyCapacity);
    scene.seedStats=scene.storage('Seed totals',64);
  }
  const save=scene=>gpuArchive(scene,()=>world.tick).save();
  try {
    const file=await save(large);
    const keys=['bodyCapacity','capacity','edgeCapacity'];
    const matches=async (from,blob,to)=>{
      const sizes=await inspectGpuArchive(from,blob);
      return keys.every(k=>sizes[k]===to[k]);
    };
    const grow=await matches(small,file,large), shrink=await matches(large,await save(small),small);
    // Even a correctly checksummed header must not request a new arena
    // for incompatible settings, impossible sizes or a missing table.
    const length=new DataView(await file.slice(8,12).arrayBuffer()).getUint32(0,true);
    const original=await file.slice(44,44+length).text();
    const altered=async change=>{
      const h=JSON.parse(original);
      change(h);
      const header=new TextEncoder().encode(JSON.stringify(h));
      return new Blob([file.slice(0,8),new Uint32Array([header.length]),
        await crypto.subtle.digest('SHA-256',header),header,file.slice(44+length)]);
    };
    const map={width:2700,height:1980,fieldSize:432};
    if((await archiveLayout(small,file,map)).alternate)throw Error('Incorrect routing for the same map');
    // A correctly checksummed header may switch maps only as a complete
    // tuple. It cannot change the underlying seed or other world options.
    for(const change of [
      h=>h.settings.width=map.width,
      h=>Object.assign(h.settings,{width:map.width,height:map.height}),
      h=>Object.assign(h.settings,map,{seed:h.settings.seed+1}),
      h=>Object.assign(h.settings,map,{bodyScale:.75}),
    ]){
      const modified=await altered(change);
      try{await archiveLayout(small,modified,map);}catch{continue;}
      throw Error('Routed an incompatible GPU archive');
    }
    const changes=[
      h=>h.settings.seed++,
      h=>h.settings.bodyScale=h.settings.bodyScale===1 ? .5 : 1,
      h=>Object.assign(h.settings,map),
      h=>h.settings.capacity++,
      h=>h.settings.bodyCapacity=1,
      h=>h.settings.edgeCapacity=-1,
      h=>h.settings.bodyCapacity*=1e12,
      h=>h.shape[0][0]='Unknown table',
      h=>h.shape[0][1]+=16,
      h=>{
        // Keep the total unchanged but lie about the size of each table.
        h.shape.find(([name])=>name===large.seeds.label)[1]-=16;
        h.shape.find(([name])=>name===large.seedStats.label)[1]+=16;
      },
      h=>h.hashes.pop(),
    ];
    let rejected=0;
    for(const change of changes){
      const modified=await altered(change);
      try{await inspectGpuArchive(small,modified);}catch{rejected++;}
    }
    return {grow,shrink,rejected};
  }finally{
    large.destroy();
    small.destroy();
  }
}

test('A GPU archive can request larger or smaller storage only for a matching world and valid layout', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async () => {
  const host=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',...launchFeatures(),
    controller:'genetic'},{intervene:inspect});
  try {
    assert.deepEqual(await host.intervene(),{grow:true,shrink:true,rejected:11});
  }finally{await host.dispose();}
});

async function reopen(world) {
  const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
  const {device,state,temp}=world.fluid.solver;
  device.pushErrorScope('validation');
  let sim;
  async function snapshot(){
    const s=sim.scene;
    const arrays=await readScene({...s,state,temp},
      ['positions','live','edges','records','arena','clock','green','greenResponse','state','temp','seeds','seedStats']);
    return {tick:sim.tick,slots:[s.bodyCapacity,s.capacity,s.edgeCapacity],arrays};
  }
  async function compare(saved) {
    const next=await snapshot();
    if(next.tick!==saved.tick || next.slots.some((n,i)=>n!==saved.slots[i]))
      throw Error('Unexpected restored tick or arena size');
    for(const key of Object.keys(saved.arrays)){
      const a=new Uint32Array(saved.arrays[key].buffer);
      const b=new Uint32Array(next.arrays[key].buffer);
      if(a.length!==b.length || a.some((v,i)=>v!==b[i])) throw Error('Unexpected change to '+key);
    }
  }
  try{
    sim=await createGpuWorld(world,null,{expansion:2});
    sim.submit(9);
    await sim.done();
    const small=await snapshot(), first=await sim.save();
    sim.destroy();
    sim=await createGpuWorld(world,null,{expansion:4});
    sim.submit(43);
    await sim.done();
    const large=await snapshot(), second=await sim.save();
    if(large.slots.some((n,i)=>n<=small.slots[i])) throw Error('Test needs two distinct arenas');

    // A valid header requests a replacement scene, but the last chunk
    // fails verification. The previous fluid solver must still be usable.
    const tail=new Uint8Array(await first.slice(-1).arrayBuffer());
    tail[0]^=1;
    let rejected=false;
    try { await sim.restore(new Blob([first.slice(0,-1),tail])); }
    catch(e){ if(!e.message.includes('damaged'))throw e; rejected=true; }
    if(!rejected)throw Error('Accepted a corrupted save');
    await compare(large);
    const ticks=[];
    for(const [file,saved] of [[first,small],[second,large]]){
      await sim.restore(file);
      await compare(saved);
      sim.submit(8);
      await sim.done();
      const census=await sim.census();
      if(!census.population || census.bodyCapacity!==saved.slots[0])throw Error('Stale census');
      ticks.push(census.tick);
    }
    return ticks;
  }finally{
    sim?.destroy();
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
  }
}

test('GPU worlds resume across arena sizes and a failed resize leaves the running world intact', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const host=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',...launchFeatures(),
    controller:'genetic'},{intervene:reopen});
  t.after(()=>host.dispose());
  assert.deepEqual(await host.intervene(),[17,51]);
});
