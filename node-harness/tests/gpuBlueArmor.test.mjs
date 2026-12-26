import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Exercise real proposals on a small radial plant with six identical
// chloroplast sites. Refill and select parents here, never in the simulator.
async function trial(w) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuLife}=await import('./observatory/gpuLife.mjs');
  const {createGpuElastic}=await import('./observatory/gpuElastic.mjs');
  const {createGpuBodyView}=await import('./observatory/gpuBodyView.mjs');
  const {BLUE_ARMOR}=await import('./observatory/gpuMorphology.mjs');
  const {copyLinkGenes}=await import('./full-sim/js/engine/linkGenes.mjs');
  const massPoints=Array.from({length:7},(_,i)=>{
    const angle=i*Math.PI/3;
    const pos={x:400+(i?8*Math.cos(angle):0),y:300+(i?8*Math.sin(angle):0)};
    return {pos,prevPos:pos,nodeType:i?2:0,radius:1.6,localReserve:100,mass:1,invMass:1,
      predatorRadiusGene:5,linkCount:i?1:6,rigidLinkCount:0};
  });
  const springs=massPoints.slice(1).map(p2=>copyLinkGenes({
    p1:massPoints[0],p2,restLength:8,stiffness:100,dampingFactor:10}));
  const parent={id:1,massPoints,springs,blueprintPoints:massPoints.map((_,i)=>({frameSite:i?1:0})),
    currentMaxEnergy:700,reproductionEnergyThreshold:550,effectiveReproductionCooldown:300,
    motionGene:w.population[0].motionGene,surfaceGenes:w.population[0].surfaceGenes,
    getAveragePosition:()=>massPoints[0].pos,offspringSpawnRadius:140};
  const s=createScene({...w,population:[parent],rocks:[],controls:{...w.controls,mutation:100}},
    {dynamic:true,expansion:12});
  const {device}=s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  const contacts=await createGpuContacts(s),food=await createGpuFood(s);
  await createGpuLife(s);
  await createGpuElastic(s);
  const view=await createGpuBodyView(s,new OffscreenCanvas(160,160));
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  try{
    const cycle=await createLifecycle(s,contacts);
    const snapshot=()=>readScene({...s,pigments:s.tracked.get('Cell identity'),weapons:s.fangView.sites},
      ['live','records','pattern','edges','jobs','pigments','weapons','plan']);
    const put=(name,a)=>device.queue.writeBuffer(s[name],0,a);
    put('clock',new Float32Array(s.clock.size/4));
    const sea=new Float32Array(s.flow.size/4).fill(1);
    let snap=await snapshot(), owner=0;
    const price=snap.records[22], stages=[];
    const goal=[7,8,0,9,2]; // add six plates, close, inherit, reopen, shed
    for(let t=8;t<=4096;t+=8){
      const a=new Uint32Array(snap.records.buffer);
      const o=32*owner;
      a[o+9]=0;
      const funded=new Float32Array(snap.live.length);
      for(let i=a[o];i<a[o]+a[o+1];i++){
        funded.set([snap.live[4*i+1],snap.live[4*i+1],1,0],4*i);
      }
      put('live',funded);put('records',a);put('flow',sea);put('clock',new Uint32Array([t]));
      const enc=device.createCommandEncoder(),pass=enc.beginComputePass();
      cycle.encode(pass,t);pass.end();device.queue.submit([enc.finish()]);
      snap=await snapshot();
      const job=new Uint32Array(snap.jobs.buffer);
      if(!job[0])continue;
      const kind=job[4+27], child=job[5],row=32*child;
      const rec=new Uint32Array(snap.records.buffer);
      const [u,n,e,l]=rec.subarray(row,row+4);
      const plate=i=>snap.pattern[4*i+2]===BLUE_ARMOR;
      const roots=new Set();
      let blue=0,grant=0,joins=0;
      for(let i=u;i<u+n;i++){
        if(snap.pattern[4*i+2]===2)roots.add(i);
        grant+=snap.live[4*i];
        if(!plate(i))continue;
        blue++;
        check(snap.live[4*i]===0 && snap.live[4*i+1]===0 && snap.live[4*i+2]===1,'active plate storage');
        check(snap.pigments[4*i+3]%16===BLUE_ARMOR,'missing pigment');
        check(snap.weapons[4*s.fangView.first+12*i+3]===0,'active weapon on plate');
      }
      check(Math.abs(grant-snap.records[row+31])<.002,'unbalanced birth grant');
      const degrees=new Map();
      for(let k=e;k<e+l;k++){
        const [x,y,d]=snap.edges.subarray(4*k,4*k+3);
        if(!plate(x)&&!plate(y))continue;
        check(plate(y)&&roots.has(x),'armor lost its chloroplast');
        if(snap.pattern[4*(s.capacity+k)+3]<-1){
          check(plate(x)&&roots.has(y),'unsupported crosslink');
          joins++;
          for(const i of [x,y])degrees.set(i,(degrees.get(i)??0)+1);
        }else roots.add(y);
        check(Math.abs(d-Math.hypot(snap.plan[12*x]-snap.plan[12*y],snap.plan[12*x+1]-snap.plan[12*y+1]))<.005,
          'link rest length mismatch');
      }
      if(kind!==goal[stages.length])continue;
      if(kind===7 && (blue!==6 || job[4+28]!==1))continue;
      if(kind===8 && joins!==6)continue;
      if(kind===0 || kind===8)check(degrees.size===6 && [...degrees.values()].every(v=>v===2),'open ring');
      const cost=snap.records[row+22]-price;
      check(Math.abs(grant-700*w.fluid.config.OFFSPRING_INITIAL_ENERGY_SHARE)<.002,'armor subsidized a birth');
      stages.push({kind,blue,joins,cost});
      owner=child;
      if(stages.length===goal.length)return {stages,validation:(await device.popErrorScope())?.message};
    }
    throw Error('Could not complete blue sequence '+JSON.stringify(stages));
  }finally{view?.destroy?.();contacts.destroy();food.destroy();s.destroy();}
}

test('GPU plants can close, inherit and undo a blue ring without creating reserves',
  {skip:process.env.BASIN_TEST_WEBGPU!=='1'}, async t=>{
    const host=await startChrome({scale:4,habitat:'archipelago',seed:1467904446,controller:'genetic',
      spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:trial});
    t.after(()=>host.dispose());
    const {stages,validation}=await host.intervene();
    assert.equal(validation,undefined);
    assert.deepEqual(stages.map(x=>[x.blue,x.joins]),[[6,0],[6,6],[6,6],[6,0],[0,0]]);
    const [open,closed,copy,unbraced,bare]=stages.map(x=>x.cost);
    assert(open>0 && closed>open && copy===closed && Math.abs(open-unbraced)<.001 && Math.abs(bare)<.001);
  });
