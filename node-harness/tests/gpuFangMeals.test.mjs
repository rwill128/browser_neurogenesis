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
  const { DIGESTER,DIGEST_RATE,GUT_STORAGE }=await import('/observatory/gpuDigestion.mjs');
  const { BLUE_ARMOR,VIOLET_POISON }=await import('/observatory/gpuMorphology.mjs');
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

  // These isolated contact tests exercise hard capacity without the
  // higher-level prey preferences. Leave room for part of a meal.
  const backlog=GUT_STORAGE-4;
  add('hunter',[gut(44,30,2),fang(50,30)],[[0,1]],1,2);
  add('prey',[cell(56.24,30)]);
  add('sated',[gut(44,70),fang(50,70)],[[0,1]],0,0,270000);
  add('another',[cell(56.24,70)]);
  add('twin',[fang(38,110),gut(44,110),fang(50,110)],[[0,1],[1,2]],1,CAPACITY-.125,backlog);
  add('left',[cell(31.76,110,3)]);
  add('right',[cell(56.24,110,3)]);

  add('blocked',[gut(44,150),fang(50,150)],[[0,1]]);
  add('plate',[cell(56.24,150,0,{nodeType:BLUE_ARMOR}),cell(56.24,138)],[[0,1]]);
  // Same inward-facing anatomy, once motionless and once folding at the tip.
  for (const [name,y,vx] of [['rest',190,0],['fold',230,-.75]]) {
    add(name,[cell(44,y),fang(50,y),cell(44,y+12),cell(56.24,y+12),
      cell(56.24,y,5,{prevPos:{x:56.24-vx,y}})],[[0,1],[0,2],[2,3],[3,4]]);
  }
  // Full liquid reserves need not prevent raw collection from a strut.
  add('onLink',[gut(44,270,10),fang(50,270)],[[0,1]]);
  add('strut',[cell(55,257),cell(55,283),cell(63,283,7)],[[0,1],[1,2]]);
  add('a',[gut(44,310,2),fang(50,310)],[[0,1]]);
  add('contested',[cell(56.24,310),gut(56.24,320,0)],[[0,1]],0,1,32);
  add('b',[gut(68.48,310,2),fang(62.48,310)],[[0,1]]);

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
  // Exposing one mouth risks the whole body, including distant cells,
  // a thorn, a plate, held provisions and material about to be digested.
  add('clusterHunter',[gut(44,430),fang(50,430)],[[0,1]]);
  add('cluster',[
    cell(56.24,430,5,{nodeType:1}),cell(62,423,4,{nodeType:5}),gut(62,437,3),
    cell(56.24,418,6,{nodeType:0,thorn:true}),cell(56.24,442,0,{nodeType:BLUE_ARMOR}),
    cell(70,430,7),cell(76,430,5),
  ],[[0,1],[0,2],[0,3],[0,4],[1,5],[2,5],[3,5],[4,5],[5,6]],1,1.25,4.75);
  // Restore the same approach to check a swallowed body cannot pay twice.
  add('secondHunter',[gut(44,480),fang(50,480)],[[0,1]]);
  add('second',[cell(56.24,480,10,{nodeType:5}),cell(63,480),cell(70,480)],[[0,1],[1,2]]);
  add('splitHunter',[gut(44,530),fang(50,530)],[[0,1]]);
  add('split',[cell(56.24,530),cell(56.24,523),cell(56.24,537),
    cell(56.24,516),cell(56.24,544),cell(56.24,551)],[[0,1],[0,2],[1,3],[2,4],[4,5]]);
  add('spineHunter',[gut(44,590),fang(50,590)],[[0,1]]);
  add('spine',[cell(56.24,590,5,{nodeType:0,thorn:true}),cell(65,590)],[[0,1]]);
  add('duelistA',[gut(44,630),fang(50,630)],[[0,1]],0,2,8);
  add('duelistB',[gut(62.24,630),fang(56.24,630)],[[0,1]],0,2,8);
  add('overflow',[gut(44,670),fang(50,670)],[[0,1]],0,0,backlog);
  add('extra',[cell(56.24,670),gut(63,670)],[[0,1]],0,8.5,72.5);
  // One prey alone exceeds the old cap. The struck cell is empty.
  add('longHunter',[gut(44,710),fang(50,710)],[[0,1]]);
  add('long',Array.from({length:64},(_,i)=>cell(56.24,710+6*i,i?5:0)),
    Array.from({length:63},(_,i)=>[i,i+1]));
  add('graze',[gut(44,1130),{...fang(50,1130),fouling:.7}],[[0,1]]);
  add('grazed',[cell(56.24,1130),cell(63,1130)],[[0,1]]);
  add('poisoned',[fang(38,1170),gut(44,1170),fang(50,1170)],[[0,1],[1,2]]);
  add('poison',[cell(31.76,1170,0,{nodeType:VIOLET_POISON}),cell(25,1170)],[[0,1]]);
  add('spared',[cell(56.24,1170)]);
  // The first predator strikes a second while it is striking a third.
  // Swap penetration strength to exercise both possible outcomes.
  for(const [y,first,second] of [[1210,14,7],[1250,7,14]]){
    add('outer'+y,[gut(44,y),{...fang(50,y),predatorRadiusGene:first}],[[0,1]]);
    add('middle'+y,[gut(56.24,y),{...fang(62.24,y),predatorRadiusGene:second}],[[0,1]]);
    add('last'+y,[cell(68.48,y)]);
  }
  const world={width:160,height:1290,seed:101,tick:42,population,rules:223,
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
      const {events,audit,poison,payments}=scene.fangView;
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
          ...(auditFangs?{gross,cost,selfLoss,saved,feeds,injuries,blocks,hits,
            recorded:indices.reduce((sum,i)=>sum+raw.events[payments+4*i+1],0)}:{}),
        };
      }
      output.later={
        change:next.live[0]+next.live[4]-raw.live[0]-raw.live[4],
        raw:next.digestion[bank(0)],processed:next.digestion[bank(0)+1],held:next.digestion[11],
      };
      output.counters=[...pulses.slice(poison+3,poison+6)];
      return output;
    } finally {
      food.destroy(); contacts.destroy(); scene.destroy();
    }
  }
  try {
    return {real:await run(false,true),sham:await run(true,true),plain:await run(false,false),
      cap:CAPACITY,rate:DIGEST_RATE,limit:GUT_STORAGE,backlog,stock};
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
  const {real:r,sham,plain,cap,rate,limit,backlog,stock}=await page.evaluate(encounters);
  const none=[0,0,0,0],fed=[42,0,0,0];
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b);
  const swallowed=body=>{
    assert.deepEqual(body.alive,body.alive.map(()=>0));
    assert.deepEqual([body.raw,body.held,body.processed,body.laterStock],[0,0,0,0]);
  };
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
    for(const name of ['hunter','later','prey','rest','fold','blocked','plate','legacyHunter','legacyLeaf','packed','two']) {
      for(const [key,value] of Object.entries(plain[name])) assert.deepEqual(r[name][key],value);
    }
  });
  await t.test('Conversion depends on living digestive cells, remaining food and reserve space',()=>{
    for(const [body,converted] of [[r.dormant,0],[r.one,rate],[r.two,2*rate],[r.full,0],[r.limited,rate/4]]) {
      close(body.change,converted);
      close(body.processed,converted);
      close(body.gross,converted);
      close(body.raw,body===r.dormant ? 0 : stock-converted);
    }
    close(r.crumb.processed,rate/4);
    close(r.crumb.change,rate/4);
    close(r.crumb.raw,0);
    close(r.packed.held,cap);
    close(r.packed.saved,rate/8);
    close(r.packed.processed,rate);
    close(r.packed.raw+r.packed.change+r.packed.saved,stock);
  });
  await t.test('Two simultaneous captures share the room freed by digestion',()=>{
    const h=r.twin;
    assert.equal(h.feeds,2);
    swallowed(r.left);
    swallowed(r.right);
    close(-r.left.change-r.right.change,6);
    close(h.captured,limit-backlog+rate);
    close(h.recorded,h.captured);
    close(h.raw,limit);
    close(h.held,cap-.125+.25*rate);
    close(h.saved,.25*rate);
    close(h.processed,rate);
    close(h.change,.75*rate-h.cost);
    assert.deepEqual(h.marks,[fed,none,fed]);
  });
  await t.test('A clean strike takes all live reserves, provisions and prior raw prey exactly once',()=>{
    swallowed(r.cluster);
    assert.equal(r.cluster.change,-30);
    assert.equal(r.clusterHunter.captured,30+1.25+4.75);
    assert.equal(r.clusterHunter.raw,r.clusterHunter.captured);
    assert.equal(r.cluster.gross,0);
    assert.equal(sham.clusterHunter.raw,0);
    assert.deepEqual(sham.cluster.alive,r.cluster.alive);
    assert.deepEqual(plain.cluster.alive,r.cluster.alive);
    assert.deepEqual(r.spine.alive,[1,1]);
    assert.equal(r.spine.change,0);
    assert.equal(r.spineHunter.raw,0);
  });
  await t.test('A second strike on the same coordinates yields no second payout',()=>{
    swallowed(r.second);
    assert.equal(r.secondHunter.raw,20);
    assert.deepEqual(r.second.after,[0,0,0]);
    close(r.secondHunter.laterStock,20-rate);
  });
  await t.test('No orphaned branches remain after a bite at a fork',()=>{
    swallowed(r.split);
    assert.equal(r.splitHunter.captured,30);
    assert.equal(r.split.change,-30);
  });
  await t.test('A predator with a large backlog digests only a single tick of its existing food',()=>{
    swallowed(r.extra);
    close(r.overflow.captured,limit-backlog+rate);
    close(r.overflow.processed,rate);
    close(r.overflow.raw,backlog-rate+r.overflow.captured);
    close(r.overflow.change,rate-r.overflow.cost);
    assert.equal(r.extra.change,-10);
  });
  await t.test('Piercing one depleted cell swallows the whole 64-cell body',()=>{
    swallowed(r.long);
    assert.equal(-r.long.change,315);
    assert.equal(r.longHunter.raw,limit);
    assert.equal(r.longHunter.recorded,limit);
  });
  await t.test('A glancing strike pays its work cost without penetrating or feeding',()=>{
    assert.deepEqual(r.grazed.alive,[1,1]);
    assert.ok(r.graze.cost>0);
    assert.equal(r.graze.raw,0);
    assert.equal(r.grazed.change,0);
    assert.deepEqual(r.grazed.wounds,[0,0]);
  });
  await t.test('Two attackers cannot double-spend the same prey',()=>{
    swallowed(r.contested);
    const intake=r.a.captured+r.b.captured;
    assert.equal(intake,38);
    assert.equal(Math.min(r.a.captured,r.b.captured),0);
    assert.equal(r.contested.hits,1);
    close(intake,r.a.raw+r.b.raw);
    close(r.a.change+r.b.change,-r.a.cost-r.b.cost);
    assert.equal(r.contested.hits,r.a.feeds+r.b.feeds);
  });
  await t.test('An overfilled gut loses its surplus and sits out the current strike',()=>{
    assert.deepEqual(r.another.alive,[1]);
    assert.equal(r.sated.captured,0);
    assert.equal(r.sated.recorded,0);
    assert.equal(r.sated.cost,0);
    close(r.sated.raw,limit-rate);
    assert.equal(plain.sated.raw,r.sated.raw);
  });
  await t.test('A predator cannot simultaneously eat and be eaten in a chain of strikes',()=>{
    swallowed(r.middle1210);
    close(r.outer1210.raw,15-1-r.middle1210.cost);
    assert.deepEqual(r.last1210.alive,[1]);
    assert.equal(r.outer1250.raw,0);
    assert.deepEqual(r.middle1250.alive,[1,1]);
    assert.equal(r.middle1250.raw,5);
    swallowed(r.last1250);
  });
  await t.test('Reciprocal penetrating strikes have one survivor and the loser pays for its lunge',()=>{
    const [winner,loser]=[r.duelistA,r.duelistB].sort((a,b)=>b.captured-a.captured);
    assert.deepEqual(winner.alive,[1,1]);
    swallowed(loser);
    assert.ok(winner.cost>0 && loser.cost>0);
    close(winner.captured,15+2+8-loser.cost);
    close(winner.raw,8-rate+winner.captured);
    close(winner.change,rate-winner.cost);
    assert.equal(loser.captured,0);
  });
  await t.test('A simultaneous poison contact prevents another tooth from claiming prey',()=>{
    assert.deepEqual(r.poisoned.alive,[0,0,0]);
    assert.equal(r.poisoned.captured,0);
    assert.deepEqual(r.spared.alive,[1]);
    assert.equal(r.spared.change,0);
    assert.equal(r.spared.hits,0);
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
  await t.test('Piercing an ordinary link captures the entire creature beyond its endpoints',()=>{
    swallowed(r.strut);
    assert.equal(r.onLink.captured,17);
    close(r.onLink.captured,-r.strut.change);
    close(r.onLink.raw,r.onLink.captured);
    close(r.onLink.change,-r.onLink.cost);
    assert.deepEqual(r.onLink.marks,[none,fed]);
    assert.equal(r.strut.hits,1);
    const victims=Object.values(r).filter(body=>body.hits===1);
    assert.deepEqual(r.counters,[victims.length,victims.reduce((n,b)=>n+b.alive.length,0),1]);
    assert.deepEqual(plain.counters,r.counters);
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
