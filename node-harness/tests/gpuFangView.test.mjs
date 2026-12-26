import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { supervisedChrome } from '../../scripts/supervise-chrome.mjs';

// Isolate the real render path. The combat tests check the event producers.
// Here four immobile cells receive separate stamps in a single tick.
async function render() {
  const { createGpuBodyView } = await import('/observatory/gpuBodyView.mjs');
  const { DIGESTER, DIGEST_RATE } = await import('/observatory/gpuDigestion.mjs');
  const { BLUE_ARMOR } = await import('/observatory/gpuMorphology.mjs');
  const device = await (await navigator.gpu.requestAdapter()).requestDevice();
  device.pushErrorScope('validation');
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const read = new OffscreenCanvas(canvas.width,canvas.height).getContext('2d',{willReadFrequently:true});
  function storage(data) {
    const b = device.createBuffer({ size:data.byteLength, usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b,0,data);
    return b;
  }
  const xs = [-192,-64,64,192,-300];
  const rows = fn => storage(new Float32Array(xs.flatMap(fn)));
  const points = [0,DIGESTER,BLUE_ARMOR,2,2].map(nodeType=>({nodeType,radius:20}));
  const sites = new Float32Array(9*4);
  sites.set([5,6,0,0]);
  sites.set([4,0,0,0],5*4);
  // Tip centre is inside the organ. Its outer limit is 1.1 * radius.
  sites.set([0,1.1,1,0, 1,0,0,0],6*4);
  const scene = {
    // Close enough to Fit for the renderer to emit four periodic copies.
    device, width:720, height:320, fieldSize:1, points, links:[],
    bodies:[{massPoints:points,id:1}], world:{rocks:[],state:{},fluid:{}},
    positions:rows(x=>[x,0,0,0]), traits:rows(()=>[20,1,0,0]),
    live:rows((x,i)=>points[i].nodeType===BLUE_ARMOR ? [0,0,1,0] : [1,1,1,0]),
    edges:rows(()=>[0,0,0,0]), food:rows(()=>[0,0,0,0]), flow:rows(()=>[0,0,0,0]),
  };
  let view = await createGpuBodyView(scene,canvas);
  async function frame(focus) {
    const encoder = device.createCommandEncoder();
    view.encode(encoder,{x:0,y:0,zoom:1,focus});
    device.queue.submit([encoder.finish()]);
    read.drawImage(canvas,0,0);
    const pixels = read.getImageData(0,0,canvas.width,canvas.height).data;
    const at = (i,dx) => {
      const start = (56*canvas.width+256+xs[i]+dx)*4;
      return [...pixels.slice(start,start+3)];
    };
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
    device.pushErrorScope('validation');
    return { tip:at(0,21), beyond:at(0,24), gut:at(1,0), plate:at(2,0),
      leaf:[at(3,0),at(3,21),at(3,24),at(3,27)], gel:[at(0,31),at(1,22),at(2,27),at(3,22)] };
  }
  const without = await frame();
  view.destroy();
  const events = new Uint32Array(5*4);
  const digestion = storage(new Float32Array(18));
  scene.tracked = new Map([['Digestion',digestion]]);
  for (let i=0;i<4;i++) events[5*i]=100;
  scene.clock = storage(Uint32Array.of(100));
  scene.fangView = {first:6,count:1,sites:storage(sites),events:storage(new Uint32Array(events.length))};
  view = await createGpuBodyView(scene,canvas);
  sites[6*4+3]=1;
  device.queue.writeBuffer(scene.fangView.sites,0,sites);
  const normal = await frame();
  // Inject an old save's full shell directly into the chloroplast's state.
  // Compare its center and gel before any simulation step can clear it.
  const leafState = 4*(4*3+3);
  device.queue.writeBuffer(scene.live,leafState,Float32Array.of(1));
  const legacy = await frame();
  device.queue.writeBuffer(scene.live,leafState,Float32Array.of(0));
  // A meal above the old 160-unit ceiling is a long backlog for a
  // single gut. With many guts the same meal should look much smaller.
  const raw = 600*DIGEST_RATE;
  device.queue.writeBuffer(digestion,14*4,Float32Array.of(raw,0,1));
  const backlog = await frame();
  device.queue.writeBuffer(digestion,14*4,Float32Array.of(raw,0,24));
  const shared = await frame();
  device.queue.writeBuffer(digestion,14*4,Float32Array.of(0,0,0));
  device.queue.writeBuffer(scene.fangView.events,0,events);
  const flash = await frame();
  device.queue.writeBuffer(scene.clock,0,Uint32Array.of(108));
  const batched = await frame();
  device.queue.writeBuffer(scene.clock,0,Uint32Array.of(136));
  const expired = await frame();
  // Only slot 3 remains marked. Its compact index is now zero, whereas
  // focused drawing must still use the original index of its live body.
  events[15]=136;
  device.queue.writeBuffer(scene.fangView.events,0,events);
  const sparse = await frame();
  const selected = await frame([3,1,0,0]);
  device.queue.writeBuffer(scene.live,4*14,Float32Array.of(0));
  const inactive = await frame();
  events[15]=0;
  events[13]=136;
  device.queue.writeBuffer(scene.fangView.events,0,events);
  const eaten = await frame();
  device.queue.writeBuffer(scene.fangView.events,0,new Uint32Array(events.length));
  const unmarked = await frame();
  view.destroy();
  device.destroy();
  return {without,normal,legacy,backlog,shared,flash,batched,expired,sparse,selected,inactive,eaten,unmarked};
}

test('Resident fang reach and tissue feedback for feeding, injury, armor and self-wounds', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t=>{
  const { chromium }=createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
  const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const root=new URL('../../sim-server/public/',import.meta.url);
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/') return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if(!/^\/[\w/-]+\.m?js$/.test(path)) return route.abort();
    return route.fulfill({contentType:'text/javascript',body:await readFile(new URL(path.slice(1),root))});
  });
  await page.goto('http://localhost/');
  const {without,normal,legacy,backlog,shared,flash,batched,expired,sparse,selected,inactive,eaten,unmarked}=await page.evaluate(render);
  assert.deepEqual(legacy.leaf,normal.leaf,'an old shell cannot tint ordinary tissue');
  const [core,rim]=normal.leaf;
  assert.ok(core[1]>core[0] && core[1]>core[2],'the chloroplast is green');
  assert.ok(rim[0]>rim[1] && rim[0]>rim[2],'the membrane retains this family’s coral color');
  const [red,green,blue]=normal.plate;
  assert.ok(blue>green && green>red,'the dedicated armor plate stays blue between hits');
  assert.deepEqual(without.gut,normal.gut);
  assert.ok(backlog.gut[0]>normal.gut[0]+100 && backlog.gut[1]>normal.gut[1]+40);
  assert.deepEqual(shared.gut,normal.gut,'a short backlog leaves the center of the sac clear');
  assert.notDeepEqual(normal.tip,without.tip);
  assert.deepEqual(normal.beyond,without.beyond);
  assert.deepEqual(normal.gel,without.gel);
  const [fed,injury,block,self]=flash.gel;
  assert.ok(fed[1]>fed[2] && fed[2]>fed[0],String(fed));
  assert.ok(injury[0]>injury[1] && injury[1]>injury[2],String(injury));
  assert.ok(block[2]>block[1] && block[1]>block[0],String(block));
  assert.ok(self[0]>self[1] && self[2]>self[1],String(self));
  for(const [i,pixel] of batched.gel.entries()) assert.notDeepEqual(pixel,normal.gel[i]);
  assert.deepEqual(expired,normal);
  assert.deepEqual(sparse.gel.slice(0,3),normal.gel.slice(0,3));
  assert.deepEqual(sparse.gel[3],self);
  assert.ok(selected.gel[3][0]>selected.gel[3][1] && selected.gel[3][2]>selected.gel[3][1]);
  assert.deepEqual(inactive,unmarked);
  assert.ok(eaten.leaf[3][0]>unmarked.leaf[3][0]+80,'lost tissue leaves a visible ring');
});
