import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Carry an existing strike through migration, then bring an untouched
// second pair into contact. Both the old and new weapons need valid ranges.
async function grow(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {growContacts}=await import('./observatory/gpuGrowContacts.mjs');
  const {DIGESTER}=await import('./observatory/gpuDigestion.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const population=[];
  for(const y of [40,120]){
    const point=(x,nodeType)=>({pos:{x,y},prevPos:{x,y},nodeType,mass:1,invMass:1,radius:2,
      localReserve:5,predatorRadiusGene:7});
    const p1=point(44,DIGESTER),p2=point(50,N.PREDATOR);
    const springs=[{p1,p2,restLength:6,stiffness:120,dampingFactor:1,girth:.4}];
    population.push({id:population.length,massPoints:[p1,p2],springs,currentMaxEnergy:20});
    population.push({id:population.length,massPoints:[point(y===40 ? 56.24 : 140,N.EATER)],
      springs:[],currentMaxEnergy:10});
  }
  const source={...world,population,rocks:[{x:170,y:310,radius:7}],tick:42};
  const {device}=world.fluid.solver;
  device.pushErrorScope('validation');
  const open=async expansion=>{
    const s=createScene(source,{dynamic:true,expansion,auditFangs:true});
    setupLifecycle(s);
    s.contacts=await createGpuContacts(s);
    return s;
  };
  const from=await open(1),to=await open(3);
  const strike=s=>{
    const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
    s.contacts.encode(pass);
    pass.end();device.queue.submit([encoder.finish()]);
  };
  const inspect=async s=>{
    const {events,audit,payments,sites,targets,poison}=s.fangView;
    const data=await readScene({device,events,audit,sites,live:s.live,wounds:s.contacts.wounds,
      ledger:s.tracked.get('contacts wounds')},['events','audit','sites','live','wounds','ledger']);
    const pulse=new Uint32Array(data.events.buffer);
    const weapons=data.sites, n=s.capacity;
    return {marks:[pulse[4],pulse[16]],audit:[data.audit[4],data.audit[20]],
      firstPaid:[...pulse.slice(payments+4,payments+8)],
      roles:[...pulse.slice(targets,targets+6)],swallowed:pulse[poison+3],
      alive:[data.live[4*2+2],data.live[4*5+2]],
      wounds:[...new Uint32Array(data.wounds.buffer).slice(0,6)],
      edges:[...new Int32Array(data.ledger.buffer).slice(5*n,5*n+2)],
      secondSupport:[weapons[16]-n,weapons[17]-n,weapons[4*weapons[16]]]};
  };
  try {
    strike(from);
    // A partially worn connection cannot reset to its original strength.
    device.queue.writeBuffer(from.tracked.get('contacts wounds'),20*from.capacity,Int32Array.of(-33));
    const before=await inspect(from);
    const encoder=device.createCommandEncoder();
    const copied=new Set();
    const copy=(name,src,dst,words)=>{
      copied.add(name);
      encoder.copyBufferToBuffer(from.tracked.get(name),4*src,to.tracked.get(name),4*dst,4*words);
    };
    await growContacts({from,to,encoder,copy});
    for(const [name,buffer] of from.tracked){
      if(!copied.has(name))copy(name,0,0,buffer.size/4);
    }
    device.queue.submit([encoder.finish()]);
    const migrated=await inspect(to);
    device.queue.writeBuffer(to.clock,0,Uint32Array.of(43));
    for(const plane of [to.positions,to.previousPositions]){
      device.queue.writeBuffer(plane,16*5,Float32Array.of(56.24));
    }
    strike(to);
    const after=await inspect(to);
    return {before,migrated,after,error:(await device.popErrorScope())?.message};
  } finally {
    for(const s of [from,to]){s.contacts.destroy();s.destroy();}
  }
}

test('Growing GPU contact storage preserves bite histories, material damage and functional fangs', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with hardware WebGPU',
},async t=>{
  const basin=await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:grow});
  t.after(()=>basin.dispose());
  const {before,migrated,after,error}=await basin.intervene();
  assert.equal(error,undefined);
  assert.deepEqual(before.marks,[42,0]);
  assert.ok(before.audit[0]>0 && before.firstPaid[1]>0);
  assert.deepEqual(before.edges,[-33,0]);
  assert.deepEqual(migrated,before);
  assert.equal(after.marks[1],43);
  assert.deepEqual(before.alive,[0,1]);
  assert.equal(before.swallowed,1);
  assert.deepEqual(after.alive,[0,0]);
  assert.ok(after.audit[1]>0);
  assert.equal(after.swallowed,2);
});
