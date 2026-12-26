import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Freeze the rest of the basin to vary one opening condition at a time.
// All proposals, resource debits, motion, retirement and openings run on
// the actual resident kernels. Time jumps test viability without aging.
async function journey(w){
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {setupLifecycle,createLifecycle,RECORD_WORDS:R}=await import('./observatory/gpuLifecycle.mjs');
  const {copyLinkGenes}=await import('./full-sim/js/engine/linkGenes.mjs');
  const massPoints=[200,210].map(x=>{
    const pos={x,y:100};
    return {nodeType:2,pos,prevPos:pos,radius:2,mass:1,invMass:1,localReserve:50};
  });
  const springs=[copyLinkGenes({p1:massPoints[0],p2:massPoints[1],restLength:10,stiffness:100,dampingFactor:10})];
  const parent={id:70,massPoints,springs,currentMaxEnergy:100,reproductionEnergyThreshold:95,
    effectiveReproductionCooldown:8,offspringSpawnRadius:45,
    dispersalGenes:{coat:.37,digestion:.83,dormancy:0,buoyancy:0,inertia:0}};
  const world={...w,population:[parent],rocks:[],controls:{...w.controls,mutation:0},
    state:{...w.state,depthField:new Float32Array(w.state.depthField.length)}};
  const s=createScene(world,{dynamic:true,seedDispersal:true,expansion:2});
  const {device}=s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  const contact=await createGpuContacts(s);
  s.storage('Digestion',72*s.bodyCapacity);
  try{
    const cycle=await createLifecycle(s,contact);
    const write=(name,at,arr)=>device.queue.writeBuffer(s[name],at*4,arr);
    const water=new Float32Array(s.flow.size/4);
    function field(light,nutrients,speed=0){
      for(let k=0;k<water.length;k+=4){
        water[k]=speed*100/(s.world.fluid.referenceSize*s.width/s.fieldSize);
        water[k+2]=light;water[k+3]=nutrients;
      }
      write('flow',0,water);
    }
    async function step(t){
      write('clock',0,Uint32Array.of(t));
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      cycle.encode(pass,t);pass.end();device.queue.submit([encoder.finish()]);
      const {records,seeds,live,positions,previousPositions}=await readScene(s,
        ['records','seeds','live','positions','previousPositions']);
      const child=new Uint32Array(records.buffer,R*4,R), k=4*child[0];
      const c=await cycle.census(readScene);
      return {counts:[c.population,c.seeds,c.deaths,c.births,c.seedsDispersed,c.peakPopulation],
        child:[child[4],child[5],child[6]],born:child[8],genes:[...seeds.slice(16,20),seeds[29],seeds[31]],
        state:new Uint32Array(seeds.buffer)[27],wait:(new Uint32Array(seeds.buffer)[30]>>>16)&3,
        x:seeds[20],stored:seeds[28],parent:live[0]+live[4],
        active:live[k+2]+live[k+6],energy:live[k]+live[k+4],
        atRest:positions.every((v,i)=>i<k || i>=k+8 || v===previousPositions[i])};
    }
    field(1,1);
    write('seeds',0,Float32Array.of(1));
    const release=await step(8);
    // Retire the original body. Water alone should push the folded seed
    // over the seam before it can open even in perfect conditions.
    write('live',0,new Float32Array(8));
    write('seeds',20,Float32Array.of(s.width-.1,100,0,0));
    field(1,1,1);
    const crossed=await step(16);
    field(0,1);
    const dark=await step(1_000_000);
    field(1,0);
    const poor=await step(1_000_008);
    field(1,1);
    const reef=new Float32Array(s.fieldSize**2);
    write('plan',s.capacity*12,reef);
    const blocked=await step(1_000_016);
    write('plan',s.capacity*12,reef.fill(1e6));
    const opened=await step(1_000_024);
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
    return {release,crossed,dark,poor,blocked,opened};
  }finally{contact.destroy();s.destroy();}
}

test('A paid seed survives its parent, wraps with the current and waits for light, minerals and clearance', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with WebGPU',
},async t=>{
  const host=await startChrome({scale:4,habitat:'archipelago',seed:1321,controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:journey});
  t.after(()=>host.dispose());
  const {release,crossed,dark,poor,blocked,opened}=await host.intervene();
  assert.deepEqual(release.counts,[1,1,0,0,0,1]);
  assert.ok(release.stored>0 && release.stored+release.parent<=100);
  assert.deepEqual(release.genes,[1,0,0,Math.fround(.37),Math.fround(.83),0]);
  assert.ok(crossed.x>=0 && crossed.x<1);
  assert.deepEqual([dark.wait,poor.wait,blocked.wait],[1,2,3]);
  for(const sample of [crossed,dark,poor,blocked]){
    assert.deepEqual(sample.counts,[0,1,1,0,0,1]);
    assert.equal(sample.state,1);
    assert.equal(sample.stored,release.stored);
    assert.equal(sample.energy,0);
    assert.equal(sample.active,0);
    assert.deepEqual(sample.child,release.child);
  }
  assert.deepEqual(opened.counts,[1,0,1,1,1,1]);
  assert.deepEqual(opened.child,[71,70,1]);
  assert.equal(opened.born,1_000_024);
  assert.equal(opened.active,2);
  assert.equal(opened.stored,0);
  assert.equal(opened.energy,release.stored);
  assert.equal(opened.atRest,true);
});
