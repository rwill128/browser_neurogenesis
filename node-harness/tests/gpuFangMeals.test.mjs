import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { supervisedChrome } from '../../scripts/supervise-chrome.mjs';

// Each row of the basin is an independent encounter. Run the production
// contact grid, tooth projection, strike and settlement. No metabolism
// or particle intake can obscure the opening and closing balances.
async function encounters() {
  const { createScene,readScene }=await import('/observatory/gpuWorld.mjs');
  const { createGpuContacts }=await import('/observatory/gpuContacts.mjs');
  const { createGpuFood }=await import('/observatory/gpuFood.mjs');
  const { DIGESTER,DIGEST_RATE,GUT_CAPACITY }=await import('/observatory/gpuDigestion.mjs');
  const { BLUE_ARMOR }=await import('/observatory/gpuMorphology.mjs');
  const { CAPACITY }=await import('/full-sim/js/classes/provisions.mjs');
  const device=await (await navigator.gpu.requestAdapter()).requestDevice();
  const population=[];
  const cell=(x,y,localReserve=5,options={})=>({
    pos:{x,y},prevPos:{x,y},localReserve,nodeType:2,mass:1,invMass:1,radius:2,...options,
  });
  const fang=(x,y)=>cell(x,y,10,{nodeType:0,predatorRadiusGene:7});
  const gut=(x,y,reserve=5)=>cell(x,y,reserve,{nodeType:DIGESTER});
  function add(name,massPoints,links=[],packing=0,held=0,raw=0) {
    const springs=links.map(([a,b])=>{
      const p1=massPoints[a],p2=massPoints[b];
      return {p1,p2,restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y),
        stiffness:120,dampingFactor:1};
    });
    population.push({name,id:population.length,massPoints,springs,currentMaxEnergy:10*massPoints.length,
      surfaceGenes:{packing},provisions:{held},raw});
  }

  // An empty bank accepts prey even when the tooth itself is full.
  // A full bank stops withdrawal despite space in the body's reserves.
  add('hunter',[gut(44,30,2),fang(50,30)],[[0,1]],1,2);
  add('prey',[cell(56.24,30)]);
  add('sated',[cell(44,70),fang(50,70)],[[0,1]],0,0,GUT_CAPACITY);
  add('spared',[cell(56.24,70)]);
  add('twin',[fang(38,110),cell(44,110),fang(50,110)],[[0,1],[1,2]],1,CAPACITY-.125,GUT_CAPACITY-5);
  add('left',[cell(31.76,110,3)]);
  add('right',[cell(56.24,110,3)]);

  add('blocked',[cell(44,150),fang(50,150)],[[0,1]]);
  add('plate',[cell(56.24,150,0,{nodeType:BLUE_ARMOR}),cell(56.24,138)],[[0,1]]);
  // Same inward-facing anatomy, once motionless and once folding at the tip.
  for (const [name,y,vx] of [['rest',190,0],['fold',230,-.75]]) {
    add(name,[cell(44,y),fang(50,y),cell(44,y+12),cell(56.24,y+12),
      cell(56.24,y,5,{prevPos:{x:56.24-vx,y}})],[[0,1],[0,2],[2,3],[3,4]]);
  }
  // Full liquid reserves need not prevent raw collection from a strut.
  add('onLink',[cell(44,270,10),fang(50,270)],[[0,1]]);
  add('strut',[cell(55,257),cell(55,283)],[[0,1]]);
  add('a',[cell(44,310,2),fang(50,310)],[[0,1]]);
  add('contested',[cell(56.24,310)]);
  add('b',[cell(68.48,310,2),fang(62.48,310)],[[0,1]]);

  // These bodies have already captured a meal. Isolate conversion from
  // further contacts, including a stage without a live digestive organ.
  const stock=3*DIGEST_RATE;
  add('dormant',[cell(10,350),{...gut(16,350,0),gpuBud:[0,1]}],[[0,1]],0,0,stock);
  add('one',[gut(30,350),cell(36,350)],[[0,1]],0,0,stock);
  add('two',[gut(50,350),gut(56,350)],[[0,1]],0,0,stock);
  add('crumb',[gut(70,350)],[],0,0,DIGEST_RATE/4);
  add('full',[gut(90,350,10)],[],0,0,stock);
  add('limited',[gut(110,350,10-DIGEST_RATE/4)],[],0,0,stock);
  add('packed',[gut(130,350)],[],1,CAPACITY-DIGEST_RATE/8,stock);
  add('legacyHunter',[gut(44,390,2),fang(50,390)],[[0,1]],1,2);
  add('legacyLeaf',[cell(56.24,390,5,{shell:1,coatTarget:1,reactionArmor:1})]);
  // An exposed mouth has a swimmer, a gut, a thorn and a plate as
  // neighbors. The second ring gives the defenses a surviving support.
  add('clusterHunter',[cell(44,430),fang(50,430)],[[0,1]]);
  add('cluster',[
    cell(56.24,430,5,{nodeType:1}),cell(62,423,4,{nodeType:5}),gut(62,437,3),
    cell(56.24,418,6,{nodeType:0,thorn:true}),cell(56.24,442,0,{nodeType:BLUE_ARMOR}),
    cell(70,430,7),cell(76,430,5),
  ],[[0,1],[0,2],[0,3],[0,4],[1,5],[2,5],[3,5],[4,5],[5,6]]);
  // Restore the same approach for a second strike at a full cell.
  add('secondHunter',[cell(44,480),fang(50,480)],[[0,1]]);
  add('second',[cell(56.24,480,10,{nodeType:5}),cell(63,480),cell(70,480)],[[0,1],[1,2]]);
  add('splitHunter',[cell(44,530),fang(50,530)],[[0,1]]);
  add('split',[cell(56.24,530),cell(56.24,523),cell(56.24,537),
    cell(56.24,516),cell(56.24,544),cell(56.24,551)],[[0,1],[0,2],[1,3],[2,4],[4,5]]);
  add('spineHunter',[cell(44,590),fang(50,590)],[[0,1]]);
  add('spine',[cell(56.24,590,5,{nodeType:0,thorn:true}),cell(65,590)],[[0,1]]);
  add('nearFull',[cell(44,630),fang(50,630)],[[0,1]],0,0,GUT_CAPACITY-2);
  add('unpaid',[cell(56.24,630),cell(63,630)],[[0,1]]);
  add('overflow',[cell(44,670),fang(50,670)],[[0,1]],0,0,GUT_CAPACITY-7);
  add('extra',[cell(56.24,670),cell(63,670)],[[0,1]]);
  // All 64 lanes in one body, including a live span crossing lanes 31/32.
  add('longHunter',[cell(44,710),fang(50,710)],[[0,1]]);
  add('long',Array.from({length:64},(_,i)=>cell(56.24,710+6*i,i?5:0)),
    Array.from({length:63},(_,i)=>[i,i+1]));
  add('graze',[cell(44,1130),{...fang(50,1130),fouling:.7}],[[0,1]]);
  add('grazed',[cell(56.24,1130),cell(63,1130)],[[0,1]]);
  const world={width:160,height:1170,seed:101,tick:42,population,rules:223,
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
      const bank=b=>14*scene.bodyCapacity+4*b;
      for(const [b,body] of population.entries()) {
        if(body.raw)device.queue.writeBuffer(digestion,4*bank(b),Float32Array.of(body.raw));
      }
      const {events,audit}=scene.fangView;
      function step(){
        const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
        contacts.buildGrid(pass);
        contacts.encode(pass);
        pass.end();
        device.queue.submit([encoder.finish()]);
      }
      step();
      const raw=await readScene({...scene,events,audit,digestion,wounds:contacts.wounds},
        ['live','positions','events','wounds','digestion',...(auditFangs?['audit']:[])]);
      // Move the first prey clear. Any energy gain must now come from
      // the food the preceding bite put in the hunter's bank.
      const prey=scene.index.get(population[1].massPoints[0]);
      for(const pose of [scene.positions,scene.previousPositions]){
        device.queue.writeBuffer(pose,16*prey,Float32Array.of(90,30,0,0));
      }
      for(const body of population.filter(b=>b.name.startsWith('second'))){
        for(const p of body.massPoints)for(const pose of [scene.positions,scene.previousPositions]){
          device.queue.writeBuffer(pose,16*scene.index.get(p),Float32Array.of(p.pos.x,p.pos.y,0,0));
        }
      }
      device.queue.writeBuffer(scene.clock,0,Uint32Array.of(43));
      step();
      const next=await readScene({...scene,digestion},['live','digestion']);
      const error=await device.popErrorScope();
      if(error) throw Error(error.message);
      const pulses=new Uint32Array(raw.events.buffer), wounds=new Uint32Array(raw.wounds.buffer);
      const output={};
      for(const [b,body] of population.entries()) {
        const indices=body.massPoints.map(p=>scene.index.get(p));
        const [gross,cost,selfLoss,saved,feeds,injuries,blocks,hits]=raw.audit?.slice(8*b,8*b+8) ?? [];
        output[body.name]={
          alive:indices.map(i=>raw.live[4*i+2]),
          after:indices.map(i=>next.live[4*i+2]),
          laterStock:next.digestion[bank(b)],
          change:indices.reduce((sum,i,j)=>sum+raw.live[4*i]-body.massPoints[j].localReserve,0),
          captured:raw.digestion[bank(b)+3],raw:raw.digestion[bank(b)],processed:raw.digestion[bank(b)+1],
          held:raw.digestion[14*b+11],shell:raw.live[4*indices[0]+3],
          marks:indices.map(i=>[...pulses.slice(4*i,4*i+4)]),wounds:indices.map(i=>wounds[i]),
          vx:indices.map(i=>raw.positions[4*i+2]),
          ...(auditFangs?{gross,cost,selfLoss,saved,feeds,injuries,blocks,hits}:{}),
        };
      }
      output.later={
        change:next.live[0]+next.live[4]-raw.live[0]-raw.live[4],
        raw:next.digestion[bank(0)],processed:next.digestion[bank(0)+1],held:next.digestion[11],
      };
      return output;
    } finally {
      food.destroy(); contacts.destroy(); scene.destroy();
    }
  }
  try {
    return {real:await run(false,true),sham:await run(true,true),plain:await run(false,false),
      cap:CAPACITY,rate:DIGEST_RATE,bankCap:GUT_CAPACITY,stock};
  } finally {device.destroy();}
}

test('GPU fangs share a raw prey bank and living digestive cells process earlier meals', {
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
  const {real:r,sham,plain,cap,rate,bankCap,stock}=await page.evaluate(encounters);
  const none=[0,0,0,0],fed=[42,0,0,0],injured=[0,42,0,0];
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b);
  await t.test('A fang pays for a strike immediately and the gut processes it on the next tick',()=>{
    const h=r.hunter;
    assert.equal(h.captured,5);
    assert.ok(h.cost>0);
    assert.deepEqual(r.prey.alive,[0]);
    assert.equal(h.feeds,1);
    assert.equal(h.gross,0);
    assert.equal(r.prey.hits,1);
    close(h.captured,-r.prey.change);
    close(h.raw,h.captured);
    close(h.change,-h.cost);
    assert.deepEqual([h.processed,h.saved,h.held],[0,0,2]);
    const converted=Math.min(rate,h.raw);
    close(r.later.processed,converted);
    close(r.later.raw,h.raw-converted);
    close(r.later.held,2+converted*.25);
    close(r.later.change,converted*.75);
    assert.deepEqual(h.marks,[none,fed]);
    assert.deepEqual(h.wounds,[0,0]);
    assert.deepEqual(r.prey.marks,[injured]);
    assert.deepEqual(r.prey.wounds,[43]);
    assert.equal(r.sated.captured,0);
    close(r.sated.raw,bankCap);
    assert.equal(r.spared.change,0);
    assert.deepEqual(r.spared.marks,[none]);
    for(const name of ['hunter','later','prey','rest','fold','blocked','plate','legacyHunter','legacyLeaf','packed','two']) {
      for(const [key,value] of Object.entries(plain[name])) assert.deepEqual(r[name][key],value);
    }
  });
  await t.test('Conversion depends on living digestive cells, remaining food and reserve space',()=>{
    for(const [body,converted] of [[r.dormant,0],[r.one,rate],[r.two,2*rate],[r.full,0],[r.limited,rate/4]]) {
      close(body.change,converted);
      close(body.processed,converted);
      close(body.gross,converted);
      close(body.raw,stock-converted);
    }
    close(r.crumb.processed,rate/4);
    close(r.crumb.change,rate/4);
    close(r.crumb.raw,0);
    close(r.packed.held,cap);
    close(r.packed.saved,rate/8);
    close(r.packed.processed,rate);
    close(r.packed.raw+r.packed.change+r.packed.saved,stock);
  });
  await t.test('Concurrent teeth share five units of space and no gut means no usable income',()=>{
    const h=r.twin;
    assert.equal(h.feeds,2);
    assert.ok(r.left.change<0 && r.right.change<0);
    close(h.captured,5);
    close(h.captured,-r.left.change-r.right.change);
    close(h.raw,bankCap);
    close(h.held,cap-.125);
    close(h.saved,0);
    close(h.processed,0);
    close(h.change,-h.cost);
    assert.deepEqual(h.marks,[fed,none,fed]);
  });
  await t.test('A clean bite consumes the exposed mouth and only edible immediate neighbors',()=>{
    assert.deepEqual(r.cluster.alive,[0,0,0,1,1,1,1]);
    assert.deepEqual(r.cluster.wounds,[43,43,43,0,0,0,0]);
    assert.equal(r.clusterHunter.raw,12);
    assert.equal(r.cluster.change,-12);
    assert.equal(sham.clusterHunter.raw,0);
    assert.deepEqual(sham.cluster.alive,r.cluster.alive);
    assert.deepEqual(plain.cluster.alive,r.cluster.alive);
    assert.deepEqual(r.spine.alive,[1,1]);
    assert.equal(r.spine.change,0);
    assert.equal(r.spineHunter.raw,0);
  });
  await t.test('A full swimmer survives one moderate strike and loses its neighbor on the second',()=>{
    assert.deepEqual(r.second.alive,[1,1,1]);
    assert.ok(r.secondHunter.raw>=5.5 && r.secondHunter.raw<10);
    assert.deepEqual(r.second.after,[0,0,1]);
    close(r.secondHunter.laterStock,15);
  });
  await t.test('Severed fragments cannot pay the attacker or share a stomach across open water',()=>{
    assert.deepEqual(r.split.alive,[0,0,0,0,1,1]);
    assert.equal(r.splitHunter.captured,15);
    assert.equal(r.split.change,-20);
  });
  await t.test('A partial withdrawal cannot trigger a tear and excess tissue cannot overfill the gut',()=>{
    assert.deepEqual(r.unpaid.alive,[1,1]);
    assert.equal(r.nearFull.captured,2);
    assert.equal(r.unpaid.change,-2);
    assert.deepEqual(r.extra.alive,[0,0]);
    assert.equal(r.overflow.captured,7);
    assert.equal(r.overflow.raw,bankCap);
    assert.equal(r.extra.change,-10);
  });
  await t.test('An empty cell is edible, with a continuous survivor across both 32-bit masks',()=>{
    assert.deepEqual(r.long.alive,[0,0,...Array(62).fill(1)]);
    assert.equal(r.longHunter.raw,5);
  });
  await t.test('A glancing wound drains the struck cell without taking neighbors',()=>{
    assert.deepEqual(r.grazed.alive,[1,1]);
    assert.ok(r.graze.raw>0 && r.graze.raw<1,JSON.stringify(r.graze));
    assert.deepEqual(r.grazed.wounds,[43,0]);
    close(r.graze.raw,-r.grazed.change);
  });
  await t.test('Two attackers cannot double-spend the same prey',()=>{
    const intake=r.a.captured+r.b.captured;
    assert.ok(intake>4.99 && intake<=5);
    close(intake,-r.contested.change);
    close(intake,r.a.raw+r.b.raw);
    close(r.a.change+r.b.change,-r.a.cost-r.b.cost);
    assert.equal(r.contested.hits,r.a.feeds+r.b.feeds);
  });
  await t.test('Removing credit preserves the hit, withdrawal and recoil',()=>{
    const h=sham.hunter;
    assert.deepEqual(sham.prey,r.prey);
    assert.deepEqual(h.vx,r.hunter.vx);
    close(h.cost,r.hunter.cost);
    close(h.change,-h.cost);
    close(h.raw,0);
    assert.deepEqual([h.captured,h.feeds,h.saved,h.held],[0,0,0,2]);
    assert.deepEqual(h.marks,[none,none]);
  });
  await t.test('A legacy chloroplast loses reserves like bare tissue while a blue plate stops a bite',()=>{
    assert.deepEqual(r.legacyHunter,r.hunter);
    assert.deepEqual(r.legacyLeaf,r.prey);
    assert.equal(r.legacyLeaf.shell,0);
    assert.ok(r.blocked.cost>0);
    assert.equal(r.blocked.blocks,1);
    assert.equal(r.blocked.captured,0);
    assert.equal(r.plate.change,0);
    assert.deepEqual(r.plate.wounds,[0,0]);
    assert.deepEqual(r.plate.marks,[[0,0,42,0],none]);
    assert.deepEqual(r.blocked.marks,[none,none]);
  });
  await t.test('A pierced span marks the endpoints that lost reserves',()=>{
    assert.ok(r.onLink.captured>0);
    close(r.onLink.captured,-r.strut.change);
    close(r.onLink.raw,r.onLink.captured);
    close(r.onLink.change,-r.onLink.cost);
    assert.deepEqual(r.onLink.marks,[none,fed]);
    assert.deepEqual(r.strut.marks,[injured,injured]);
    assert.equal(r.strut.hits,1);
  });
  await t.test('Own tissue never powers a strike, but folding onto a tooth can wound it',()=>{
    for(const h of [r.rest,r.fold]) {
      assert.deepEqual([h.cost,h.captured,h.feeds,h.saved,h.hits],[0,0,0,0,0]);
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
