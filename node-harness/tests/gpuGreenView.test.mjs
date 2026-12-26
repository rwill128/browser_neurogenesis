import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Keep two leaves and a mouth stationary while the flag and the surrounding
// water change independently. Read only the finished colors in this fixture.
async function render(world) {
  const { createScene } = await import('./observatory/gpuWorld.mjs');
  const { createGpuBodyView } = await import('./observatory/gpuBodyView.mjs');
  const { device } = world.fluid.solver;
  device.pushErrorScope('validation');
  const width=480, height=192, size=8;
  const points = [2,2,1].map((nodeType,i)=>{
    const pos = {x:80+160*i,y:96};
    return {nodeType,pos,prevPos:pos,mass:1,radius:28,localReserve:100};
  });
  const springs=[0,1].map(i=>({p1:points[i],p2:points[i+1],girth:.7,flex:0,
    stiffness:100,restLength:160,armor:.4}));
  const zero = new Float32Array(size*size);
  const scene = createScene({width,height,tick:0,rocks:[],
    population:[{massPoints:points,id:2,currentMaxEnergy:300,springs}],
    state:{depthField:zero.slice().fill(.8),lightField:zero,nutrientField:zero,particles:[]},
    fluid:{size,solver:{device},Vx:zero,Vy:zero,config:{PARTICLE_POPULATION_CEILING:1}}});
  scene.metabolism=scene.storage('Rates',16*(scene.bodyCapacity+3*points.length));
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const read=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true});
  const view=await createGpuBodyView(scene,canvas);
  function frame() {
    const encoder=device.createCommandEncoder();
    view.encode(encoder,{x:width/2,y:height/2,zoom:1});
    device.queue.submit([encoder.finish()]);
    read.drawImage(canvas,0,0);
    const at=(x,y)=>[...read.getImageData(x,y,1,1).data].slice(0,3);
    return {beads:points.map(p=>at(p.pos.x+10,84)),rim:at(271,96),
      water:at(30,36),edge:at(479,36),far:at(240,36),
      link:at(160,96),outer:at(160,101),other:at(320,96)};
  }
  try {
    const clear=frame();
    const dye=zero.slice();
    dye[8]=.25;
    device.queue.writeBuffer(scene.green,0,dye);
    const half=frame();
    dye[8]=3;
    device.queue.writeBuffer(scene.green,0,dye);
    const full=frame();
    // The same word on other tissues must never show the marker.
    for (const i of [1,2]) device.queue.writeBuffer(scene.metabolism,
      16*(scene.bodyCapacity+3*i+1),Float32Array.of(-1));
    const marked=frame();
    // Keep the original link pigment and change only the two endpoints'
    // ability to convert light. The second link ends in a mouth.
    for(const i of [0,1])device.queue.writeBuffer(scene.metabolism,
      16*(scene.bodyCapacity+3*i)+4,Float32Array.of(1));
    const linked=frame();
    device.queue.writeBuffer(scene.live,16+8,Float32Array.of(0));
    const lost=frame();
    const error=await device.popErrorScope();
    if(error) throw Error(error.message);
    return {clear,half,full,marked,linked,lost};
  } finally {
    view.destroy();
    scene.destroy();
  }
}

test('GPU plumes wrap, mint beads mark emitters and a green midrib joins living leaves', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t=>{
  const host=await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',
    dyes:false,spawnEyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:render});
  t.after(()=>host.dispose());
  const {clear,half,full,marked,linked,lost}=await host.intervene();
  assert.ok(half.water[1]>clear.water[1]+20 && full.water[1]>half.water[1]+15);
  assert.ok(full.water[1]<180,'strong dye preserves background contrast');
  assert.ok(half.edge[1]>clear.edge[1]+10,'plume crosses the world seam');
  assert.deepEqual(full.far,clear.far);
  assert.deepEqual(full.beads,clear.beads);
  assert.ok(marked.beads[1][2]>full.beads[1][2]+70 && marked.beads[1][1]>190);
  assert.deepEqual(marked.beads[0],full.beads[0]);
  assert.deepEqual(marked.beads[2],full.beads[2]);
  assert.deepEqual(marked.rim,full.rim);
  assert.deepEqual(marked.far,clear.far);
  assert.ok(linked.link[1]>marked.link[1]+50 && linked.link[2]<marked.link[2]-60);
  assert.deepEqual(linked.other,marked.other);
  assert.deepEqual(linked.outer,marked.outer);
  assert.ok(lost.link[1]<linked.link[1]-80);
});
