import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const chrome = {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

async function fixture(t) {
  const { chromium } = createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('http://localhost/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType:'text/html',body:'<!doctype html>' });
    if (!/^\/[\w/-]+\.m?js$/.test(path)) return route.abort();
    const body = await readFile(new URL('../../sim-server/public'+path,import.meta.url));
    return route.fulfill({ contentType:'text/javascript', body });
  });
  await page.goto('http://localhost/');
  return page;
}

test('GPU swept contacts move real disks and spring spans, including across the seam', chrome, async t => {
  const page = await fixture(t);
  const rows = await page.evaluate(async () => {
    const { createGpuContacts } = await import('/observatory/gpuContacts.mjs');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    device.pushErrorScope('validation');
    const make = values => {
      const a = new Float32Array(values.flat());
      const b = device.createBuffer({size:a.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC,
        mappedAtCreation:true});
      new Float32Array(b.getMappedRange()).set(a);
      b.unmap();
      return b;
    };
    // x,y,vx,vy,owner,fixed,dead
    const cells = [
      [21,20,1,0,0], [24,20,-1,0,1], // simple head-on
      [99,20,0,0,2], [101,20,0,0,3], // overlap
      [159,20,0,0,4], [160,20,0,0,4], // self
      [210,20,0,0,5], [211,20,0,0,6,0,1], // dead
      [21,60,0,0,7], // reef
      [101,60,52,0,8], [84,60,0,0,9,1], // tunneling through a fixed cell
      [150,50,0,0,10], [150,70,0,0,10], [151,60,-1,0,11], // middle of a strut
      [0.5,120,-1,0,12], [254.5,120,1,0,13], // wrap over a non-integral bin
      [50,120,0,0,14], [52,120,0,0,15], [48,120,0,0,16], // multiple hits in one lane
      [110,120,0,0,17], [112,120,0,0,18], [112,136,0,0,18], // torque
    ];
    const points = cells.map(()=>({radius:2,nodeType:1}));
    const bodies = Array.from({length:19}, (_,i)=>({massPoints:points.filter((_,j)=>cells[j][4]===i)}));
    const positions = make(cells.map(c=>c.slice(0,4)));
    const scene = {device,world:{rocks:[{x:15,y:60,radius:5}]},points,bodies,links:[{a:11,b:12,spring:{}}],
      width:256,height:204,capacity:cells.length,positions,
      previousPositions:make(cells.map(([x,y,vx,vy])=>[x-vx,y-vy,vx,vy])),
      traits:make(cells.map(c=>[2,1,c[4],c[5]??0])),
      live:make(cells.map(c=>[1,2,c[6]?0:1,0])), edges:make([[11,12,20,.5]])};
    const contacts = await createGpuContacts(scene);
    const readback = device.createBuffer({size:positions.size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    contacts.encode(pass);
    pass.end();
    encoder.copyBufferToBuffer(positions,0,readback,0,positions.size);
    device.queue.submit([encoder.finish()]);
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
    await readback.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(readback.getMappedRange());
    const result = cells.map((_,i)=>Array.from(data.subarray(4*i,4*i+4)));
    readback.unmap(); contacts.destroy(); device.destroy();
    return result;
  });
  assert.ok(rows.flat().every(Number.isFinite));
  assert.ok(Math.abs(rows[0][2]+.43)<1e-4 && Math.abs(rows[1][2]-.43)<1e-4);
  assert.ok(rows[3][0]-rows[2][0]>3.99);
  assert.equal(rows[4][0],159);
  assert.equal(rows[6][0],210);
  assert.ok(rows[8][0]>21.99);
  assert.ok(rows[9][0]<80 && rows[9][2]<0);
  assert.equal(rows[10][0],84);
  assert.ok(rows[13][0]-rows[11][0]>2.63);
  assert.ok(Math.abs(rows[12][0]-rows[11][0])<1e-4);
  assert.ok(rows[14][0]>1.49 && rows[15][0]<253.51);
  assert.ok(rows[17][0]>53 && rows[18][0]<47);
  assert.ok(rows[20][0]>rows[21][0]);
  assert.ok(Math.abs(Math.hypot(rows[20][0]-rows[21][0],rows[20][1]-rows[21][1])-16)<1e-4);
});

test('GPU fang contacts respect aperture, armor and kin while conserving contested meals', chrome, async t => {
  const page = await fixture(t);
  const rows = await page.evaluate(async () => {
    const { createGpuContacts } = await import('/observatory/gpuContacts.mjs');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    device.pushErrorScope('validation');
    const points = [], bodies = [], links = [], pose = [], traits = [], energy = [];
    function body(cells, parentBodyId) {
      const id = bodies.length, first = points.length, massPoints = [];
      for (const [x,y,options={}] of cells) {
        const p = {nodeType:1,radius:2,predatorRadiusGene:7,...options};
        pose.push(x,y,0,0);
        energy.push(p.nodeType===0 ? 4 : 5,10,1,p.shell??0);
        traits.push(2,1,id,0);
        massPoints.push(p); points.push(p);
      }
      bodies.push({massPoints,id,parentBodyId});
      if (cells.length === 2) links.push({a:first,b:first+1,spring:{}});
      return id;
    }
    for (let i=0; i<7; i++) {
      const y = 30+50*i;
      const id = body([[44,y],[50,y,{nodeType:0,spareKin:i===2,fangExtension:i===3?0:1,
        fangAngle:i===4?Math.PI/2:0}]]);
      body(i===5 ? [[55,y-13],[55,y+13]] : [[56.24,y,{shell:i===1?1:0}]],i===2?id:undefined);
      if (i===6) body([[68.48,y],[62.48,y,{nodeType:0}]]);
    }
    const make = values => {
      const bytes = new Float32Array(values);
      const b = device.createBuffer({size:bytes.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC,
        mappedAtCreation:true});
      new Float32Array(b.getMappedRange()).set(bytes);
      b.unmap(); return b;
    };
    const live = make(energy), positions = make(pose);
    const contacts = await createGpuContacts({device,world:{},points,bodies,links,width:160,height:400,
      capacity:points.length,positions,previousPositions:make(pose),traits:make(traits),live,
      edges:make(links.flatMap(({a,b})=>[a,b,6,.5]))});
    const readback = device.createBuffer({size:live.size*2,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    contacts.buildGrid(pass);
    contacts.encode(pass);
    pass.end();
    encoder.copyBufferToBuffer(live,0,readback,0,live.size);
    encoder.copyBufferToBuffer(positions,0,readback,live.size,positions.size);
    device.queue.submit([encoder.finish()]);
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
    await readback.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(readback.getMappedRange());
    const result = points.map((_,i)=>({energy:data[4*i],armor:data[4*i+3],vx:data[energy.length+4*i+2]}));
    readback.unmap(); contacts.destroy(); device.destroy();
    return result;
  });
  assert.ok(rows[1].energy>4 && rows[2].energy<5, 'bare prey feeds a supported fang');
  assert.ok(rows[1].vx<0 && rows[2].vx>0, 'opposite recoil');
  assert.ok(rows[4].energy<4 && rows[5].energy===5 && rows[5].armor<1, 'armor absorbs paid work');
  for (const fang of [7,10,13]) {
    assert.equal(rows[fang].energy,4);
    assert.equal(rows[fang+1].energy,5);
  }
  assert.ok(rows[16].energy>4 && rows[17].energy<5 && rows[18].energy<5, 'both ends supply a strut bite');
  assert.ok(rows[21].energy>=0 && rows[21].energy<.01, 'two simultaneous fangs cannot overdraw');
  assert.ok(rows[20].energy+rows[21].energy+rows[23].energy<=13);
  assert.ok(rows[20].energy+rows[21].energy+rows[23].energy>12.5, 'net loss is bounded by socket work');
});
