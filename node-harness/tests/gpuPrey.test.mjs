import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

async function encounters(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuPursuit}=await import('./observatory/gpuPursuit.mjs');
  const {PREY_WORDS,PREY_STORAGE}=await import('./observatory/gpuPrey.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {GUT_CAPACITY}=await import('./observatory/gpuDigestion.mjs');
  const {markers}=await import('./full-sim/js/engine/kinRecognition.mjs');
  const population=[], hunters={};
  const cell=(x,y,nodeType)=>({pos:{x,y},prevPos:{x,y},nodeType,radius:2,mass:1,invMass:1,
    localReserve:nodeType===N.PREDATOR?10:5,predatorRadiusGene:7});
  function add(massPoints,marker=0) {
    const springs=massPoints.slice(1).map((p2,i)=>{
      const p1=massPoints[i];
      return {p1,p2,girth:1,conductivity:1,armor:0,barb:0,venom:0,photo:0,flex:.5,stiffness:120,dampingFactor:1,restLength:Math.hypot(p2.pos.x-p1.pos.x,p2.pos.y-p1.pos.y)};
    });
    const body={id:population.length,massPoints,springs,offspringSpawnRadius:10,
      reproductionEnergyThreshold:18,effectiveReproductionCooldown:200,currentMaxEnergy:10*massPoints.length,
      surfaceGenes:Object.fromEntries(markers.map(m=>[m,marker]))};
    population.push(body);
    return body;
  }
  function hunter(name,x,y,taste,cutoff=-.1,learn=1,active=true) {
    const b=add([cell(x-6,y,N.JET),cell(x,y,N.PREDATOR)]);
    b.motionGene={preySense:active,preyApproach:1,preyCross:.5,preyLead:.5,targetFidelity:1};
    hunters[name]={b,taste,cutoff,learn};
    return b;
  }
  // Identical choices, opposite preferences. A gene match alone can distinguish
  // two unarmed leaves that offer the same amount of food.
  for(const [i,[name,taste]] of [['leaf',[1,0,0,0]],['mouth',[0,1,0,0]],
    ['match',[0,0,0,1]],['mismatch',[0,0,0,-1]]].entries()){
    const y=120+i*200;
    hunter(name,150,y,taste);
    add([cell(124,y,N.PHOTOSYNTHETIC)]);
    add([cell(188,y,i<2?N.EATER:N.PHOTOSYNTHETIC)],1);
  }
  // The nearest cell is a leaf. The fang on the far side still matters,
  // including when this very individual was the last target.
  const cautious=hunter('cautious',150,920,[0,0,-1,0]);
  const threat=add([cell(136,920,N.PHOTOSYNTHETIC),cell(130,920,N.PREDATOR)]);
  cautious.preyTargetId=threat.id;
  add([cell(215,920,N.EATER)]);
  hunter('alone',150,1120,[0,0,-1,0]);
  add([cell(182,1120,N.PREDATOR)]);
  hunter('bold',150,1320,[0,0,1,0]);
  add([cell(182,1320,N.PREDATOR)]);
  hunter('disarmed',150,1520,[0,0,-1,0]);
  const missing=cell(188,1520,N.PREDATOR);
  add([cell(182,1520,N.EATER),missing]);

  // No pursuit. Contact alone must respect a refusal, even on a strut.
  for(const [i,name] of ['bite','spare','strut','spareStrut'].entries()){
    const y=120+i*200;
    hunter(name,550,y,[i%2?-1:1,0,0,0],-.1,1,false);
    add(i<2?[cell(556.24,y,N.PHOTOSYNTHETIC)]:
      [cell(554.75,y-10,N.PHOTOSYNTHETIC),cell(554.75,y+10,N.PHOTOSYNTHETIC)]);
  }
  for(const [i,name] of ['learn','frozen'].entries()){
    const y=920+i*200;
    hunter('attacker'+i,537.76,y,[0,0,0,0]);
    hunter(name,550,y,[0,0,0,0],-.03,1-i);
  }
  const scene=createScene({...world,population,rocks:[],controls:{...world.controls,food:0},
    state:{...world.state,particles:[]}},{dynamic:true,expansion:2,auditFangs:true});
  const {device}=scene;
  device.pushErrorScope('validation');
  setupLifecycle(scene);
  const contacts=await createGpuContacts(scene);
  const food=await createGpuFood(scene);
  const pursuit=await createGpuPursuit(scene,contacts);
  const cycle=await createLifecycle(scene,contacts);
  cycle.restored();
  const diets=scene.tracked.get(PREY_STORAGE);
  for(const {b,taste,cutoff,learn} of Object.values(hunters)){
    const d=new Float32Array(PREY_WORDS);
    d.set(taste); d.set([cutoff,learn,1,1],20);
    device.queue.writeBuffer(diets,4*PREY_WORDS*b.id,d);
  }
  // Leave three units of gut room so both bitten hunters survive.
  for(const {b} of [hunters.attacker0,hunters.attacker1]){
    device.queue.writeBuffer(scene.tracked.get('Digestion'),4*(14*scene.bodyCapacity+4*b.id),
      Float32Array.of(GUT_CAPACITY-3));
  }
  device.queue.writeBuffer(scene.live,16*scene.index.get(missing)+8,Float32Array.of(0));
  const original=await readScene(scene);
  async function decide(fight){
    const e=device.createCommandEncoder(),pass=e.beginComputePass();
    contacts.buildGrid(pass);
    food.encode(pass);
    cycle.prey.open(pass);
    pursuit.encode(pass);
    if(fight)contacts.encode(pass);
    cycle.prey.settle(pass);
    pass.end();
    device.queue.submit([e.finish()]);
    const {cues,memory,events}=await readScene({device,cues:scene.cues,memory:diets,
      events:scene.fangView.events},['cues','memory','events']);
    const ledger=new Uint32Array(events.buffer);
    return Object.fromEntries(Object.entries(hunters).map(([name,{b}])=>{
      const p=scene.index.get(b.massPoints[1]), i=PREY_WORDS*b.id;
      return [name,{x:cues[4*p],paid:ledger[scene.fangView.payments+4*p+1]/65536,
        armed:memory[i+16],leaf:memory[i+13]}];
    }));
  }
  const before=await decide(true);
  // Repeat the identical opening encounter. Rebuild the grid, restore all
  // injuries and positions, and leave target memory and learning intact.
  for(const [name,values] of Object.entries(original))device.queue.writeBuffer(scene[name],0,values);
  const after=await decide(false);
  const error=await device.popErrorScope();
  if(error)throw Error(error.message);
  food.destroy(); contacts.destroy(); scene.destroy();
  return {before,after};
}

test('GPU prey preferences steer, veto a cell or link bite, and change with actual transfers', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with WebGPU',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:encounters});
  t.after(()=>basin.dispose());
  const {before:r,after:s}=await basin.intervene();

  for(const name of ['leaf','match','alone','learn','frozen'])assert.ok(r[name].x<-.5,name+' '+JSON.stringify(r[name]));
  for(const name of ['mouth','mismatch','cautious','bold','disarmed'])assert.ok(r[name].x>.5,name+' '+JSON.stringify(r[name]));
  for(const name of ['bite','strut'])assert.ok(r[name].paid>0 && r[name].leaf>0,name+' '+JSON.stringify(r[name]));
  for(const name of ['spare','spareStrut'])assert.deepEqual([r[name].paid,r[name].leaf],[0,0]);
  assert.deepEqual([r.attacker0.paid,r.attacker1.paid],[3,3]);
  assert.ok(r.attacker0.armed>0 && r.learn.armed<-.03);
  assert.equal(r.frozen.armed,0);
  assert.ok(s.learn.x>.5 && s.frozen.x<-.5,JSON.stringify([s.learn,s.frozen]));
  assert.equal(s.learn.armed,r.learn.armed);
});
