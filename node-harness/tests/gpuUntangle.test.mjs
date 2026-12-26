import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { supervisedChrome } from '../../scripts/supervise-chrome.mjs';

// No elasticity, locomotion, growth or births. These isolated arrangements
// ask what the real contact stage does to the same post-movement pose.
async function project() {
  const { createGpuContacts } = await import('/observatory/gpuContacts.mjs');
  const device = await (await navigator.gpu.requestAdapter()).requestDevice();
  device.pushErrorScope('validation');
  // Neither map dimension is an integral number of broad-phase bins.
  const width=593, height=367;
  const points=[], bodies=[], links=[], pose=[], traits=[], live=[], edges=[];
  function shaft(ax,ay,bx,by,{ fixed=false,vx=0,vy=0,dormant=false }={}) {
    const first=points.length, massPoints=[];
    for (const [x,y] of [[ax,ay],[bx,by]]) {
      const p={radius:2,nodeType:1};
      traits.push(2,1,bodies.length,+fixed);
      live.push(5,8,+(!dormant || massPoints.length===0),0);
      pose.push(x,y,vx,vy);
      points.push(p); massPoints.push(p);
    }
    const shortest=(x,w)=>x-w*Math.round(x/w);
    const length=Math.hypot(shortest(bx-ax,width),shortest(by-ay,height));
    edges.push(first,first+1,length,.5);
    links.push({a:first,b:first+1,spring:{girth:1}});
    bodies.push({massPoints});
    return first;
  }
  const cases = {
    centered:[shaft(44,60,76,60),shaft(60,44,60,76)],
    oblique:[shaft(147,50,191,72),shaft(159,76,175,40)],
    corner:[shaft(574,366,16,366),shaft(0,353,0,18)],
    // Both disks of the moving link started on the near side. The leading
    // end has crossed by four units, well beyond the contact radius.
    sweep:[shaft(338,65,388,65,{fixed:true}),shaft(365,43,365,69,{vy:17})],
    // Moving past the finite end must not collide with the infinite line.
    miss:[shaft(438,65,488,65),shaft(493,43,493,69,{vy:17})],
    parallel:[shaft(245,55,275,55,{vx:3}),shaft(245,59.25,275,59.25,{vx:-3})],
    inactive:[shaft(450,200,480,200,{dormant:true}),shaft(465,185,465,215)],
    // Four shafts cross a single beam, with every endpoint outside every
    // other capsule. The multi-hit lane must not drop the second or later hit.
    comb:[shaft(25,200,120,200),...[48,64,80,96].map(x=>shaft(x,180,x,204))],
    // Direct node-to-strut overlaps exercise the other multi-hit path.
    brush:[shaft(180,200,265,200,{fixed:true}),...[198,214,230,246].map(x=>shaft(x,202,x,224,{vy:-1}))],
  };
  const storage = a => {
    const b = device.createBuffer({size:4*a.length,usage:GPUBufferUsage.STORAGE|
      GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,mappedAtCreation:true});
    new Float32Array(b.getMappedRange()).set(a);
    b.unmap();
    return b;
  };
  const positions=storage(pose);
  const previousPositions=storage(pose.map((v,i)=>i%4<2 ? v-pose[i+2] : v));
  const scene = {device,world:{rocks:[]},points,bodies,links,width,height,positions,previousPositions,
    capacity:points.length,traits:storage(traits),live:storage(live),edges:storage(edges)};
  const contacts=await createGpuContacts(scene);
  try {
    const readback=device.createBuffer({size:positions.size*16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const encoder=device.createCommandEncoder();
    for(let i=0;i<16;i++) {
      const pass=encoder.beginComputePass();
      contacts.encode(pass);
      pass.end();
      encoder.copyBufferToBuffer(positions,0,readback,i*positions.size,positions.size);
      // From the second projection onward the previous and current positions
      // coincide. Do not replay the original sweep, or integrate any impulses.
      encoder.copyBufferToBuffer(positions,0,previousPositions,0,positions.size);
    }
    device.queue.submit([encoder.finish()]);
    const error=await device.popErrorScope();
    if (error) throw new Error(error.message);
    await readback.mapAsync(GPUMapMode.READ);
    const frames=[pose];
    for(let i=0;i<16;i++) {
      const data=new Float32Array(readback.getMappedRange(i*positions.size,positions.size));
      frames.push(Array.from(data));
    }
    readback.unmap();
    return {width,height,cases,frames};
  } finally { contacts.destroy(); device.destroy(); }
}

// Independent geometric oracle. A noncrossing result still fails if a
// disk is buried inside a foreign link or another disk.
function measure(frame,i,j,width,height) {
  const offset=(x,w)=>x-w*Math.round(x/w);
  const point=k=>[offset(frame[4*k]-frame[4*i],width),offset(frame[4*k+1]-frame[4*i+1],height)];
  const [a,b,c,d]=[i,i+1,j,j+1].map(point);
  const side=([x,y],[u,v],[p,q])=>(u-x)*(q-y)-(v-y)*(p-x);
  const cross=side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0;
  const nearest=([x,y],[u,v],[p,q])=>{
    const dx=u-x,dy=v-y;
    const t=Math.max(0,Math.min(1,((p-x)*dx+(q-y)*dy)/(dx*dx+dy*dy)));
    return Math.hypot(x+t*dx-p,y+t*dy-q);
  };
  const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
  const disks=Math.min(distance(a,c),distance(a,d),distance(b,c),distance(b,d));
  const spans=Math.min(nearest(a,b,c),nearest(a,b,d),nearest(c,d,a),nearest(c,d,b));
  return {cross,clearance:Math.min(disks-4,spans-2.64),lengths:[distance(a,b),distance(c,d)]};
}

test('GPU resolves crossed foreign links, swept tips and simultaneous shaft contacts on a torus', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t=>{
  const { chromium }=createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
  const browser=await chromium.launch({channel:'chrome',headless:true,...supervisedChrome(),args:['--enable-gpu']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const root=process.env.BASIN_PUBLIC ?? fileURLToPath(new URL('../../sim-server/public/',import.meta.url));
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if(!/^\/[\w/-]+\.m?js$/.test(path))return route.abort();
    return route.fulfill({contentType:'text/javascript',body:await readFile(resolve(root,path.slice(1)))});
  });
  await page.goto('http://localhost/');
  const {width,height,cases,frames}=await page.evaluate(project);
  const [initial,first]=frames, final=frames.at(-1);
  assert.ok(frames.every(f=>f.every(Number.isFinite)));
  for(const [name,[base,...neighbours]] of Object.entries(cases)) {
    await t.test(name,()=>{
      for(const other of neighbours) {
        const states=frames.map(f=>measure(f,base,other,width,height));
        const before=states[0], after=states.at(-1);
        const label=name+' '+other+' '+JSON.stringify(after);
        if(name==='miss' || name==='parallel' || name==='inactive') {
          for(const k of [base,other])assert.deepEqual(final.slice(4*k,4*k+8),initial.slice(4*k,4*k+8));
          continue;
        }
        if(name==='sweep') {
          assert.ok(first[4*(other+1)+1]<65, 'The moving tip tunneled through the beam');
          assert.ok(first[4*(other+1)+3]<0,'The approaching velocity did not reverse');
          assert.deepEqual(first.slice(4*base,4*base+8),initial.slice(4*base,4*base+8));
        } else if(name==='brush') {
          assert.ok(first[4*other+1]>initial[4*other+1]);
          assert.ok(first[4*other+3]>initial[4*other+3]);
        } else {
          assert.ok(before.cross && before.clearance>0,'Fixture needs a strict interior intersection');
        }
        assert.ok(!after.cross,label);
        assert.ok(after.clearance>=-.02,label);
        for(let k=0;k<2;k++)assert.ok(Math.abs(after.lengths[k]-before.lengths[k])<.01,label);
      }
    });
  }
});
