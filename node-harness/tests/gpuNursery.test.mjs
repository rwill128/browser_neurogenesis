import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Isolate one paid action at the wrap seam. Freeze everything except the
// real contact indices, proposals, settlement and inheritance dispatches.
async function experiment(w,offshore=false) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {CAPACITY}=await import('./full-sim/js/classes/provisions.mjs');
  const {device}=w.fluid.solver;
  device.pushErrorScope('validation');
  const width=800,height=600,size=16,tick=8,seed=2;
  const center=[width-.5,height/2];
  const plus=([x,y],[u,v],d)=>[x+u*d,y+v*d];
  function scramble(n){
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return (n^(n>>>16))>>>0;
  }
  // Locate the first offer to position obstacles deliberately. The
  // unobstructed control verifies the actual GPU placement afterwards.
  const rnd=scramble(1^scramble(tick)^seed);
  const draw=i=>(scramble(rnd+i)>>>8)/16777216;
  const unit=i=>[Math.cos(2*Math.PI*draw(i)),Math.sin(2*Math.PI*draw(i))];
  const parentCenter=plus(center,unit(0),-150*(.5+.5*draw(1)));
  function body(id,xy,growth=false){
    const massPoints=xy.map(([x,y],i)=>({nodeType:1,mass:1,invMass:1,radius:2,localReserve:10,
      pos:{x,y},prevPos:{x,y},gpuBud:growth&&i===2?[1,0]:undefined}));
    const springs=massPoints.slice(1).map((p2,i)=>{
      const p1=massPoints[i];
      return {p1,p2,restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y),dampingFactor:2,
        stiffness:100,girth:1,conductivity:.8,flex:0,armor:0,barb:0,venom:0,photo:0};
    });
    return {id,massPoints,springs,currentMaxEnergy:20,reproductionEnergyThreshold:12,
      effectiveReproductionCooldown:id===1&&!growth?1:9999,offspringSpawnRadius:150,
      getAveragePosition:()=>({x:(xy[0][0]+xy.at(-1)[0])/2,y:(xy[0][1]+xy.at(-1)[1])/2})};
  }
  async function trial(grow,kind,attempts=1,{energy=10,held=0,nutrients=1}={}){
    const axis=grow?[1,0]:unit(2), normal=[-axis[1],axis[0]];
    const hatch=grow?[-26,-20,20].map(d=>plus(center,axis,d)):
      [-20,20].map(d=>plus(parentCenter,[1,0],d));
    const parent=body(1,hatch,grow);
    for(const p of parent.massPoints)p.localReserve=energy;
    // All endpoint disks clear one another. The long strut's center is
    // 70 units from the meeting point, several full grid bins away.
    const intercept=plus(center,axis,kind==='disk'?22.5:kind==='clear'?36:0);
    const barrier=body(2,kind==='point'?[intercept]:[-40,180].map(d=>plus(intercept,normal,d)));
    const config={...w.fluid.config,PARTICLE_POPULATION_CEILING:0,OFFSPRING_PLACEMENT_ATTEMPTS:attempts,
      OFFSPRING_PLACEMENT_CLEARANCE_RADIUS:0};
    const field=new Float32Array(size*size);
    const world={width,height,seed,tick:0,rocks:[],population:[parent,barrier],controls:{mutation:0},
      fluid:{size,config,solver:{device},Vx:field,Vy:field},
      state:{particles:[],depthField:field.slice().fill(offshore ? .95 : 0),lightField:field,
        nutrientField:field.slice().fill(nutrients)}};
    const s=createScene(world,{dynamic:true,expansion:3});
    setupLifecycle(s);
    const digestion=s.storage('Digestion',72*s.bodyCapacity);
    device.queue.writeBuffer(digestion,11*4,Float32Array.of(held));
    if(grow){
      s.bodies[0].core=2;
      s.bodies[0].stages=[{first:2,end:3,age:1,cost:1,threshold:.5,interval:8}];
    }
    if(kind==='dormant'){
      const index=hatch.length+1;
      device.queue.writeBuffer(s.live,index*16,new Float32Array([0,10,0,0]));
    }
    const contact=await createGpuContacts(s);
    try{
      const cycle=await createLifecycle(s,contact);
      device.queue.writeBuffer(s.clock,0,new Uint32Array([tick]));
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      cycle.encode(pass,tick);pass.end();device.queue.submit([encoder.finish()]);
      const snap=await readScene({...s,digestion},['records','live','positions','stats','flow','digestion']);
      const stats=new Uint32Array(snap.stats.buffer);
      const child=new Uint32Array(snap.records.buffer,64*4,32);
      const index=grow?2:child[0];
      return {accepted:grow?stats[5]:stats[3], reserves:snap.live[0]+snap.live[4],
        held:snap.digestion[11],parentId:child[5],generation:child[6],cells:child[1],
        grant:snap.live[4*index]+snap.live[4*index+4],
        nutrient:snap.flow.filter((_,i)=>i%4===3).reduce((sum,v)=>sum+v,0),
        x:snap.positions[4*index],y:snap.positions[4*index+1]};
    }finally{contact.destroy();s.destroy();}
  }
  if(offshore){
    // Every possible hatch site and both parent cells are in dark water
    // at depth .95. Only the source of the material payment changes.
    const hatch=options=>trial(false,'clear',1,options);
    const funded={held:CAPACITY,nutrients:0};
    const result={capacity:Math.fround(CAPACITY),debit:w.fluid.config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING,
      supplied:await hatch({}),packed:await hatch(funded),
      hungry:await hatch({...funded,energy:2}),empty:await hatch({nutrients:0})};
    result.error=(await device.popErrorScope())?.message;
    return result;
  }
  const result={};
  for(const mode of ['hatch','grow']){
    const cases=result[mode]={};
    for(const kind of ['clear','point','cross','disk','dormant'])cases[kind]=await trial(mode==='grow',kind);
  }
  result.retry=await trial(false,'cross',2);
  result.expected=plus(center,unit(2),-20);
  result.expected[0]%=width;
  result.error=(await device.popErrorScope())?.message;
  return result;
}

test('a hatch or bud cannot straddle a live foreign strut or cell at the world seam', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const host=await startChrome({seed:2,scale:4,habitat:'archipelago',controller:'genetic',dyes:false,
    fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:experiment});
  t.after(()=>host.dispose());
  const r=await host.intervene(),log=JSON.stringify(r);
  assert.equal(r.error,undefined);
  for(const cases of [r.hatch,r.grow]){
    for(const kind of ['point','cross','disk']){
      assert.equal(cases[kind].accepted,0,log);
      assert.equal(cases[kind].reserves,20,log);
      assert.equal(cases[kind].nutrient,256,log);
    }
    for(const kind of ['clear','dormant']){
      assert.equal(cases[kind].accepted,1,log);
      assert.ok(cases[kind].reserves<20,log);
    }
  }
  assert.ok(Math.hypot(r.hatch.clear.x-r.expected[0],r.hatch.clear.y-r.expected[1])<.01,log);
  assert.ok(Math.abs(r.grow.clear.x-19.5)<.01,log);
  assert.equal(r.retry.accepted,1,log);
  assert.ok(Math.abs(r.retry.y-r.hatch.clear.y)>40,log);
});

test('GPU parents can hatch offspring entirely offshore if energy and material cover birth', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const host=await startChrome({seed:2,scale:4,habitat:'archipelago',controller:'genetic',dyes:false,
    fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:experiment});
  t.after(()=>host.dispose());
  const r=await host.intervene(true),log=JSON.stringify(r);
  assert.equal(r.error,undefined);
  for(const birth of [r.supplied,r.packed]){
    assert.deepEqual([birth.accepted,birth.parentId,birth.generation,birth.cells],[1,1,1,2],log);
    assert.ok(birth.grant>0 && birth.reserves>0 && birth.reserves+birth.grant<20,log);
    assert.equal(birth.held,0,log);
  }
  assert.ok(Math.abs(r.supplied.nutrient-(256-r.debit))<1e-6,log);
  assert.equal(r.packed.nutrient,0,log);
  assert.deepEqual([r.hungry.accepted,r.hungry.reserves,r.hungry.held],[0,4,r.capacity],log);
  assert.deepEqual([r.empty.accepted,r.empty.reserves,r.empty.nutrient],[0,20,0],log);
});
