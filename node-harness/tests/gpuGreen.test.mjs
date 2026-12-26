import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const hardware = {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

async function exercise(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { createGpuLife } = await import('./observatory/gpuLife.mjs');
  const { createGpuWater } = await import('./observatory/gpuWater.mjs');
  const { NodeType:N } = await import('./full-sim/js/classes/constants.js');
  const { fluid,state,width,height } = world;
  const device = fluid.solver.device, n = fluid.size;
  device.pushErrorScope('validation');
  state.lightField.fill(1);
  state.nutrientField.fill(1);
  state.depthField.fill(0);
  fluid.Vx.fill(0);
  fluid.Vy.fill(0);
  const dx=width/n, dy=height/n;
  const y=dy*20.5;
  const ix=x=>20*n+Math.floor(x/dx);
  state.depthField[ix(800)]=1;
  state.depthField[ix(1080)]=1;
  function organism(x,greenEmission,nodeType=N.PHOTOSYNTHETIC) {
    const pos={x,y};
    return {massPoints:[{pos,prevPos:pos,radius:5,mass:1,localReserve:100,nodeType,greenEmission}],
      currentMaxEnergy:1000,creatureEnergy:100,springs:[],
      surfaceGenes:{...world.population[0].surfaceGenes,optimum:0,recycling:0}};
  }
  // Identical pairs on the same light tile. Only one of the four emits.
  // The deep pair receives an injected dose but no usable sunlight.
  const population=[organism(0,true),organism(0,false),organism(320,false),organism(320,false),
    organism(800,false),organism(1080,false),organism(1400,true,N.SWIMMER),organism(1680,false,N.SWIMMER)];
  const scene=createScene({...world,tick:4,population,targetNutrients:state.nutrientField});
  try {
    await createGpuWater(scene);
    const life=await createGpuLife(scene);
    const step=(start=0,count=1)=>{
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      for(let i=0;i<count;i++)life.encode(pass,start+i+1);
      pass.end();device.queue.submit([encoder.finish()]);
    };
    const reserves=async()=>Array.from((await readScene(scene,['live'])).live.filter((_,i)=>i%4===0));
    step(0,4);
    const first=await readScene(scene,['green','live']);
    const g=first.green;
    const released=g.reduce((a,b)=>a+b,0);
    const edges=[g[ix(0)],g[ix(width-dx/2)]];
    step(4);
    const after=await reserves();
    const {flow}=await readScene(scene,['flow']);
    const noLeak=flow[4*ix(width-dx/2)+3];
    const dose=new Float32Array(n*n);
    dose.fill(.25);
    device.queue.writeBuffer(scene.green,0,dose);
    step(5);
    const boosted=await reserves();
    device.queue.writeBuffer(scene.green,0,dose.fill(0));
    step(6);
    const clear=await reserves();

    // Remove the only source. With a single pulse in a uniform current
    // the center of mass crosses the right seam as the cloud dilutes.
    device.queue.writeBuffer(scene.live,8,Float32Array.of(0));
    const origin=ix(width-dx/2);
    dose[origin]=1;
    for(let i=0;i<n*n;i++)flow[4*i]=.01;
    device.queue.writeBuffer(scene.flow,0,flow);
    device.queue.writeBuffer(scene.green,0,dose);
    // Keep the clock at a transport tick for these isolated passes.
    device.queue.writeBuffer(scene.clock,0,Uint32Array.of(8));
    for(let i=0;i<45;i++)step(7);
    const {green}=await readScene(scene,['green']);
    let mass=0,shift=0,spread=0;
    for(let i=0;i<green.length;i++){
      const d=(i%n+1+n/2)%n-n/2;
      mass+=green[i];shift+=d*green[i];spread+=d*d*green[i];
    }
    const validation=(await device.popErrorScope())?.message;
    return {released,edges,noLeak,mass,shift:shift/mass,spread:spread/mass,
      first:Array.from(first.live.filter((_,i)=>i%4===0)),after,boosted,clear,validation};
  }finally{scene.destroy();}
}

test('A green plume shares the light boost, respects darkness and fades as water carries it across the seam',hardware,async t=>{
  const basin=await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:exercise});
  t.after(()=>basin.dispose());
  const r=await basin.intervene(), log=JSON.stringify(r);
  assert.equal(r.validation,undefined,log);
  assert.ok(r.released>0 && Math.abs(r.edges[0]-r.edges[1])<1e-5,log);
  assert.ok(Math.abs(r.edges[0]+r.edges[1]-r.released)<1e-5,log);
  assert.equal(r.noLeak,1,log);
  assert.equal(r.first[0],r.first[2],log);
  assert.equal(r.after[0],r.after[1],log);
  assert.ok(r.after[1]>r.after[2],log);
  assert.equal(r.boosted[4],r.boosted[5],log);
  assert.equal(r.boosted[6],r.boosted[7],log);
  const gain=i=>r.boosted[i]-r.after[i]-(r.clear[i]-r.boosted[i]);
  assert.ok(Math.abs(gain(4))<.0001 && Math.abs(gain(6))<.0001,log);
  assert.ok(gain(2)>0,log);
  assert.ok(Math.abs(r.mass-.5)<.0003 && r.shift>1 && r.spread>r.shift*r.shift,log);
});
