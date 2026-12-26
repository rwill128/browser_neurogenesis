import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Exercise real proposals on a radial body with six equivalent sites.
// Refill and select parents here, never in the simulator.
async function trial(w,mode='plant') {
  const poison=mode==='poison', predator=mode==='predator', switchDiet=mode==='switch', stem=mode==='stem';
  const {DIGESTER}=await import('./observatory/gpuDigestion.mjs');
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuLife}=await import('./observatory/gpuLife.mjs');
  const {createGpuElastic}=await import('./observatory/gpuElastic.mjs');
  const {createGpuBodyView}=await import('./observatory/gpuBodyView.mjs');
  const {BLUE_ARMOR,VIOLET_POISON,VIOLET_BUILD_SHARE}=await import('./observatory/gpuMorphology.mjs');
  const {copyLinkGenes}=await import('./full-sim/js/engine/linkGenes.mjs');
  const massPoints=Array.from({length:7},(_,i)=>{
    const angle=i*Math.PI/3;
    const pos={x:400+(i?8*Math.cos(angle):0),y:300+(i?8*Math.sin(angle):0)};
    const nodeType=predator ? (i?0:DIGESTER) : (i?2:0);
    return {pos,prevPos:pos,nodeType,radius:1.6,localReserve:100,mass:1,invMass:1,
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
    // A second family adds six violet tips, inherits and moves one of
    // them, sheds the group, then expresses poison on a blue support.
    const goal=stem ? [10,11,0,5,2] : poison ? [10,0,3,2,7,10,0,2] : switchDiet ? [7,6,0] : [7,8,0,9,2];
    for(let t=8;t<=4096;t+=8){
      const a=new Uint32Array(snap.records.buffer);
      const o=32*owner;
      a[o+9]=0;
      const funded=new Float32Array(snap.live.length);
      for(let i=a[o];i<a[o]+a[o+1];i++){
        funded.set([snap.live[4*i+1],snap.live[4*i+1],1,snap.live[4*i+3]],4*i);
      }
      // An absent tip still belongs to the parent’s hatch plan. The
      // newborn must rebuild a full dose without gaining extra reserves.
      if((poison && stages.length===1) || (stem && stages.length===2)){
        const spent=a[o]+7;
        funded.set([0,0,0,-2],4*spent);
        device.queue.writeBuffer(contacts.wounds,4*spent,new Uint32Array([t+1]));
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
      const tip=i=>snap.pattern[4*i+2]===VIOLET_POISON;
      const roots=new Set();
      let armoredFangs=0,blueCost=0;
      let blue=0,grant=0,joins=0,violet=0,onPlate=0,stems=0,poisonCost=0;
      for(let i=u;i<u+n;i++){
        if(!plate(i)&&!tip(i))roots.add(i);
        grant+=snap.live[4*i];
        if(!plate(i)&&!tip(i))continue;
        if(plate(i))blue++;
        else {
          check(snap.live[4*i+3]===-1,'unarmed newborn poison tip');
          violet++;
        }
        check(snap.live[4*i]===0 && snap.live[4*i+1]===0 && snap.live[4*i+2]===1,'active defense storage');
        check(snap.pigments[4*i+3]%16===snap.pattern[4*i+2],'missing pigment');
        check(snap.weapons[4*s.fangView.first+12*i+3]===0,'active weapon on passive tissue');
      }
      check(Math.abs(grant-snap.records[row+31])<.002,'unbalanced birth grant');
      const degrees=new Map();
      for(let k=e;k<e+l;k++){
        const [x,y,d]=snap.edges.subarray(4*k,4*k+3);
        check(!tip(x),'poison tip used as a support');
        if(tip(y)){
          check(plate(x)||snap.pattern[4*x+2]===2,'poison lost its chloroplast or plate');
          check(snap.plan[12*y+2]===x-u && snap.plan[12*y+3]===k-e,'poison repair map');
          const cfg=w.fluid.config;
          const price=VIOLET_BUILD_SHARE*cfg.GROWTH_ENERGY_COST_SCALAR*
            (cfg.GROWTH_COST_PER_NODE+cfg.GROWTH_COST_PER_EDGE+cfg.GROWTH_COST_PER_EDGE_LENGTH*d);
          // Insertion records the stem length discount on the new plate
          // so pruning can undo both charges in a single operation.
          if(!plate(x))check(Math.abs(snap.pattern[4*(s.capacity+k)+1]-price)<.001,'incorrect poison price');
          poisonCost+=price;
          stems++;
          if(plate(x))onPlate++;
          continue;
        }
        if(!plate(x)&&!plate(y))continue;
        check(plate(y)&&roots.has(x),'armor lost its support');
        if(snap.pattern[4*x+2]===0){
          check(snap.weapons[4*s.fangView.first+12*x+3]>0,'a plate replaced the supporting fang');
          armoredFangs++;
        }
        if(snap.pattern[4*(s.capacity+k)+3]<-1){
          check(plate(x)&&roots.has(y),'unsupported crosslink');
          joins++;
          for(const i of [x,y])degrees.set(i,(degrees.get(i)??0)+1);
        }else {
          roots.add(y);
          const cfg=w.fluid.config;
          blueCost+=.4*cfg.GROWTH_ENERGY_COST_SCALAR*
            (cfg.GROWTH_COST_PER_NODE+cfg.GROWTH_COST_PER_EDGE+cfg.GROWTH_COST_PER_EDGE_LENGTH*d);
        }
        check(Math.abs(d-Math.hypot(snap.plan[12*x]-snap.plan[12*y],snap.plan[12*x+1]-snap.plan[12*y+1]))<.005,
          'link rest length mismatch');
      }
      check(stems===violet,'each poison tip needs its own stem');
      if(kind!==goal[stages.length])continue;
      if(kind===7 && (blue!==6 || job[4+28]!==1))continue;
      if(kind===8 && joins!==6)continue;
      if(switchDiet && kind===6 && armoredFangs!==6)continue;
      if(!poison && !switchDiet && !stem && (kind===0 || kind===8))check(degrees.size===6 && [...degrees.values()].every(v=>v===2),'open ring');
      if(kind===10 && !(stages.length ? onPlate>0 : violet===6))continue;
      const cost=snap.records[row+22]-price;
      if(stem)check(Math.abs(cost-blueCost-poisonCost)<.002,'incorrect total after stem edit');
      if(poison){
        const base=stages[4]?.cost ?? 0;
        if(kind!==7)check(Math.abs(cost-base-poisonCost)<.002,'poison charge or refund mismatch');
      }
      check(Math.abs(grant-700*w.fluid.config.OFFSPRING_INITIAL_ENERGY_SHARE)<.002,
        'defense altered birth grant at stage '+stages.length+' ('+grant+')');
      stages.push({kind,blue,joins,cost,violet,onPlate,armoredFangs});
      owner=child;
      if(stages.length===goal.length)return {stages,validation:(await device.popErrorScope())?.message};
    }
    throw Error('Could not complete defense sequence '+JSON.stringify(stages));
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

test('Fangs can sprout a blue ring directly or keep plates through a change of diet',
  {skip:process.env.BASIN_TEST_WEBGPU!=='1'}, async t=>{
    const host=await startChrome({scale:4,habitat:'archipelago',seed:1467904446,controller:'genetic',
      spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:trial});
    t.after(()=>host.dispose());
    const direct=await host.intervene('predator');
    assert.equal(direct.validation,undefined);
    assert.deepEqual(direct.stages.map(s=>[s.armoredFangs,s.joins]),[[6,0],[6,6],[6,6],[6,0],[0,0]]);
    const changed=await host.intervene('switch');
    assert.equal(changed.validation,undefined);
    assert.deepEqual(changed.stages.map(s=>s.armoredFangs),[0,6,6]);
    assert.equal(changed.stages[0].cost,changed.stages[2].cost);
  });

test('Violet tips grow in symmetry, inherit local repair addresses, move, prune and attach to armor',
  {skip:process.env.BASIN_TEST_WEBGPU!=='1'}, async t=>{
    const host=await startChrome({scale:4,habitat:'archipelago',seed:1467904446,controller:'genetic',
      spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:trial});
    t.after(()=>host.dispose());
    const {stages,validation}=await host.intervene('poison');
    assert.equal(validation,undefined);
    assert.deepEqual(stages.slice(0,5).map(x=>x.violet),[6,6,6,0,0]);
    assert(stages[5].onPlate>0);
    assert.equal(stages[6].onPlate,stages[5].onPlate);
    assert.equal(stages[7].violet,0);
    assert.equal(stages[7].blue,6);
    const stem=await host.intervene('stem');
    assert.equal(stem.validation,undefined);
    const [initial,inserted,copy,rejoined,bare]=stem.stages;
    assert(inserted.onPlate>0 && inserted.onPlate===inserted.blue);
    assert.equal(copy.onPlate,inserted.onPlate);
    assert.equal(copy.cost,inserted.cost);
    assert.equal(rejoined.blue,0);
    assert(Math.abs(initial.cost-rejoined.cost)<.002 && Math.abs(bare.cost)<.002);
  });
