import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { supervisedChrome } from '../../scripts/supervise-chrome.mjs';

// Each row of the basin is an independent encounter. Run the production
// contact grid, tooth projection, strike and settlement on a single pose.
// No metabolism or food intake can obscure the opening and closing balances.
async function encounters() {
  const { createScene,readScene }=await import('/observatory/gpuWorld.mjs');
  const { createGpuContacts }=await import('/observatory/gpuContacts.mjs');
  const { createGpuFood }=await import('/observatory/gpuFood.mjs');
  const { CAPACITY }=await import('/full-sim/js/classes/provisions.mjs');
  const device=await (await navigator.gpu.requestAdapter()).requestDevice();
  const population=[];
  const cell=(x,y,localReserve=5,options={})=>({
    pos:{x,y},prevPos:{x,y},localReserve,nodeType:2,mass:1,invMass:1,radius:2,...options,
  });
  const fang=(x,y)=>cell(x,y,10,{nodeType:0,predatorRadiusGene:7});
  function add(name,massPoints,links=[],packing=0,held=0) {
    const springs=links.map(([a,b])=>{
      const p1=massPoints[a],p2=massPoints[b];
      return {p1,p2,restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y),
        stiffness:120,dampingFactor:1};
    });
    population.push({name,id:population.length,massPoints,springs,currentMaxEnergy:10*massPoints.length,
      surfaceGenes:{packing},provisions:{held}});
  }

  // The socket is full in all three cases. The support sets the body's
  // remaining appetite. A dormant bud must not contribute capacity.
  add('hunter',[cell(44,30,2),fang(50,30)],[[0,1]],1,2);
  add('prey',[cell(56.24,30)]);
  add('sated',[cell(44,70,10),fang(50,70),cell(38,70,0,{gpuBud:[0,1]})],[[0,1],[0,2]]);
  add('spared',[cell(56.24,70)]);
  add('twin',[fang(38,110),cell(44,110),fang(50,110)],[[0,1],[1,2]],1,CAPACITY-.125);
  add('left',[cell(31.76,110)]);
  add('right',[cell(56.24,110)]);

  add('blocked',[cell(44,150),fang(50,150)],[[0,1]]);
  add('coated',[cell(56.24,150,5,{shell:1})]);
  // Same inward-facing anatomy, once motionless and once folding at the tip.
  for (const [name,y,vx] of [['rest',190,0],['fold',230,-.75]]) {
    add(name,[cell(44,y),fang(50,y),cell(44,y+12),cell(56.24,y+12),
      cell(56.24,y,5,{prevPos:{x:56.24-vx,y}})],[[0,1],[0,2],[2,3],[3,4]]);
  }
  add('onLink',[cell(44,270),fang(50,270)],[[0,1]]);
  add('strut',[cell(55,257),cell(55,283)],[[0,1]]);
  add('a',[cell(44,310,2),fang(50,310)],[[0,1]]);
  add('contested',[cell(56.24,310)]);
  add('b',[cell(68.48,310,2),fang(62.48,310)],[[0,1]]);

  const world={width:160,height:350,seed:101,tick:42,population,rules:223,
    state:{particles:[],lightField:[1],depthField:[0],nutrientField:[1]},
    fluid:{solver:{device},config:{PARTICLE_POPULATION_CEILING:1},size:1,referenceSize:1,Vx:[0],Vy:[0]}};
  async function run(disableFangFeeding,auditFangs) {
    device.pushErrorScope('validation');
    const scene=createScene(world,{disableFangFeeding,auditFangs});
    // Build the real shared mouth/provision table after compiling contacts.
    const contacts=await createGpuContacts(scene);
    const food=await createGpuFood(scene);
    try {
      const digestion=scene.tracked.get('Digestion');
      if(!digestion) throw Error('Missing shared digestion table');
      const {events,audit}=scene.fangView;
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      contacts.buildGrid(pass);
      contacts.encode(pass);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const raw=await readScene({...scene,events,audit,digestion,wounds:contacts.wounds},
        ['live','positions','events','wounds','digestion',...(auditFangs?['audit']:[])]);
      const error=await device.popErrorScope();
      if(error) throw Error(error.message);
      const pulses=new Uint32Array(raw.events.buffer), wounds=new Uint32Array(raw.wounds.buffer);
      const output={};
      for(const [b,body] of population.entries()) {
        const indices=body.massPoints.map(p=>scene.index.get(p));
        const [gross,cost,selfLoss,saved,feeds,injuries,blocks,hits]=raw.audit?.slice(8*b,8*b+8) ?? [];
        output[body.name]={
          change:indices.reduce((sum,i,j)=>sum+raw.live[4*i]-body.massPoints[j].localReserve,0),
          held:raw.digestion[14*b+11],shell:raw.live[4*indices[0]+3],
          marks:indices.map(i=>[...pulses.slice(4*i,4*i+4)]),wounds:indices.map(i=>wounds[i]),
          vx:indices.map(i=>raw.positions[4*i+2]),
          ...(auditFangs?{gross,cost,selfLoss,saved,feeds,injuries,blocks,hits}:{}),
        };
      }
      return output;
    } finally {
      food.destroy(); contacts.destroy(); scene.destroy();
    }
  }
  try {
    return {real:await run(false,true),sham:await run(true,true),plain:await run(false,false),cap:CAPACITY};
  } finally {device.destroy();}
}

test('GPU fang settlement shares appetite and provisions with the whole body', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const {chromium}=createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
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
  const {real:r,sham,plain,cap}=await page.evaluate(encounters);
  const none=[0,0,0,0],fed=[42,0,0,0],injured=[0,42,0,0];
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b);
  await t.test('A full fang takes a meal, pays for the strike and packs its inherited share',()=>{
    const h=r.hunter;
    assert.ok(h.gross>2.5 && h.gross<5 && h.cost>0 && h.change>0);
    assert.equal(h.feeds,1);
    assert.equal(r.prey.hits,1);
    close(h.gross,-r.prey.change);
    close(h.saved,h.gross*.25);
    close(h.held,2+h.saved);
    close(h.change+h.saved+h.cost,h.gross);
    assert.deepEqual(h.marks,[none,fed]);
    assert.deepEqual(h.wounds,[0,0]);
    assert.deepEqual(r.prey.marks,[injured]);
    assert.deepEqual(r.prey.wounds,[43]);
    assert.equal(r.sated.gross,0);
    assert.equal(r.spared.change,0);
    assert.deepEqual(r.spared.marks,[none]);
    for(const name of ['hunter','prey','rest','fold','blocked','coated']) {
      for(const [key,value] of Object.entries(plain[name])) assert.deepEqual(r[name][key],value);
    }
  });
  await t.test('Concurrent teeth share five units of room and one nearly full store',()=>{
    const h=r.twin;
    assert.equal(h.feeds,2);
    assert.ok(r.left.change<0 && r.right.change<0);
    close(h.gross,5);
    close(h.gross,-r.left.change-r.right.change);
    close(h.held,cap);
    close(h.saved,.125);
    close(h.change+h.saved+h.cost,h.gross);
    assert.deepEqual(h.marks,[fed,none,fed]);
  });
  await t.test('Two attackers cannot double-spend the same prey',()=>{
    const intake=r.a.gross+r.b.gross;
    assert.ok(intake>4.99 && intake<=5);
    close(intake,-r.contested.change);
    close(intake,r.a.change+r.b.change+r.a.cost+r.b.cost);
    assert.equal(r.contested.hits,r.a.feeds+r.b.feeds);
  });
  await t.test('Removing credit preserves the hit, withdrawal and recoil',()=>{
    const h=sham.hunter;
    assert.deepEqual(sham.prey,r.prey);
    assert.deepEqual(h.vx,r.hunter.vx);
    close(h.cost,r.hunter.cost);
    close(h.change,-h.cost);
    assert.deepEqual([h.gross,h.feeds,h.saved,h.held],[0,0,0,2]);
    assert.deepEqual(h.marks,[none,none]);
  });
  await t.test('Armor and pierced spans mark the tissue that actually lost coating or reserves',()=>{
    assert.ok(r.coated.shell<1 && r.blocked.cost>0);
    assert.equal(r.blocked.blocks,1);
    assert.equal(r.blocked.gross,0);
    assert.equal(r.coated.change,0);
    assert.deepEqual(r.coated.wounds,[0]);
    assert.deepEqual(r.coated.marks,[[0,0,42,0]]);
    assert.deepEqual(r.blocked.marks,[none,none]);
    assert.ok(r.onLink.gross>0);
    close(r.onLink.gross,-r.strut.change);
    assert.deepEqual(r.onLink.marks,[none,fed]);
    assert.deepEqual(r.strut.marks,[injured,injured]);
    assert.equal(r.strut.hits,1);
  });
  await t.test('Own tissue never powers a strike, but folding onto a tooth can wound it',()=>{
    for(const h of [r.rest,r.fold]) {
      assert.deepEqual([h.cost,h.gross,h.feeds,h.saved,h.hits],[0,0,0,0,0]);
      close(h.change,-h.selfLoss);
    }
    assert.equal(r.rest.injuries,0);
    assert.equal(r.rest.change,0);
    assert.deepEqual(r.rest.marks,Array(5).fill(none));
    assert.ok(r.fold.selfLoss>0 && r.fold.selfLoss<=.75**2/4);
    assert.equal(r.fold.injuries,1);
    assert.deepEqual(r.fold.wounds,[0,0,0,0,43]);
    assert.deepEqual(r.fold.marks,[none,none,none,none,[0,0,0,42]]);
  });
});
