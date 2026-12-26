import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { DIGEST_RATE, gutCapacity, huntingLimit } from '../../sim-server/public/observatory/gpuDigestion.mjs';

async function hunt(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuPursuit,PURSUIT_WORDS}=await import('./observatory/gpuPursuit.mjs');
  const {PREY_WORDS,PREY_STORAGE}=await import('./observatory/gpuPrey.mjs');
  const {DIGESTER}=await import('./observatory/gpuDigestion.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const population=[], rows=[];
  function add(massPoints,springs=[],genes={}){
    population.push({id:population.length,massPoints,springs,currentMaxEnergy:10*massPoints.length,
      offspringSpawnRadius:10,reproductionEnergyThreshold:18,effectiveReproductionCooldown:200,...genes});
  }
  // Identical tooth, opening pose, prey, pursuit genes and reserves. A
  // second animal stays within sensing range even if the first is eaten.
  function pair(name,raw,perGut=60,guts=1,preyEnergy=5) {
    const y=120+170*rows.length;
    const cell=(x,nodeType)=>({pos:{x,y},prevPos:{x,y},nodeType,radius:2,mass:1,invMass:1,
      localReserve:nodeType===N.PREDATOR?10:5,predatorRadiusGene:7});
    const tail=cell(388,guts===2?DIGESTER:N.JET);
    const base=cell(394,guts?DIGESTER:N.JET), fang=cell(400,N.PREDATOR);
    const prey=cell(406.24,N.PHOTOSYNTHETIC), id=population.length;
    const springs=[base,fang].map((p2,i)=>({p1:i?base:tail,p2,restLength:6,stiffness:120,dampingFactor:1,
      girth:1,conductivity:1,armor:0,barb:0,venom:0,photo:0,flex:.5}));
    add([tail,base,fang],springs,{preyTargetId:id+1,
      motionGene:{preySense:true,preyApproach:1,preyCross:.5,preyLead:.5,targetFidelity:1}});
    prey.localReserve=preyEnergy;
    add([prey],[],{currentMaxEnergy:Math.max(10,preyEnergy)});
    add([cell(430,N.PHOTOSYNTHETIC)]);
    rows.push({name,id,raw,perGut,fang,prey,tail});
  }
  pair('sated',60);
  pair('almost',59.75);
  pair('higher',60,90);
  pair('two',60,60,2);
  pair('lostGut',60,60,2);
  pair('none',0,60,0);
  pair('full',120);
  rows.at(-1).fang.prevPos.x--; // a passive impact must not turn into a kill
  pair('large',119,120,1,500);
  pair('largeTwo',119,60,2,500);
  pair('empty',0,60,1,650);
  const scene=createScene({...world,population,rocks:[],controls:{...world.controls,food:0},
    state:{...world.state,particles:[]}},{dynamic:true,expansion:2,auditFangs:true});
  const {device,index,tracked}=scene;
  device.pushErrorScope('validation');
  setupLifecycle(scene);
  const contacts=await createGpuContacts(scene);
  const food=await createGpuFood(scene);
  const pursuit=await createGpuPursuit(scene,contacts);
  const cycle=await createLifecycle(scene,contacts);
  cycle.restored();
  const digestion=tracked.get('Digestion'), hunters=tracked.get('Pursuit inclinations and memory');
  const bank=id=>14*scene.bodyCapacity+4*id;
  for(const {name,id,raw,perGut,tail} of rows){
    const diet=new Float32Array(PREY_WORDS);
    diet.set([-1,0,0,perGut],20);
    device.queue.writeBuffer(tracked.get(PREY_STORAGE),4*PREY_WORDS*id,diet);
    device.queue.writeBuffer(digestion,4*bank(id),Float32Array.of(raw));
    if(name==='lostGut')device.queue.writeBuffer(scene.live,16*index.get(tail)+8,Float32Array.of(0));
  }
  async function step(){
    const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
    contacts.buildGrid(pass);
    food.encode(pass);
    cycle.prey.open(pass);
    pursuit.encode(pass);
    contacts.encode(pass);
    cycle.prey.settle(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
    const state=await readScene({...scene,digestion,hunters,audit:scene.fangView.audit},
      ['live','positions','digestion','hunters','cues','audit']);
    return Object.fromEntries(rows.map(({name,id,fang,prey})=>{
      const k=bank(id);
      return [name,{cue:state.cues[4*index.get(fang)],target:state.hunters[id*PURSUIT_WORDS+16],
        prey:state.live[4*index.get(prey)+2],vx:state.positions[4*index.get(prey)+2],
        raw:state.digestion[k],converted:state.digestion[k+1],
        meal:state.digestion[k+3],cost:state.audit[8*id+1]}];
    }));
  }
  try{
    const first=await step(),second=await step();
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
    return {first,second};
  }finally{food.destroy();contacts.destroy();scene.destroy();}
}

test('GPU hunters stop at an inherited threshold, store at most 120 per gut and resume below threshold', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with WebGPU',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:hunt});
  t.after(()=>basin.dispose());
  const {first,second}=await basin.intervene();
  for(const r of [first.sated,first.full,second.full,first.lostGut,first.none,second.none]){
    assert.deepEqual([r.cue,r.target,r.prey,r.meal,r.cost],[0,-1,1,0,0],JSON.stringify(r));
  }
  for(const r of [first.almost,first.higher,first.two,second.sated,second.lostGut]){
    assert.ok(r.cue>.5 && r.target>=0 && r.cost>0,JSON.stringify(r));
    assert.deepEqual([r.prey,r.meal],[0,5]);
  }
  const close=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' vs '+b);
  assert.equal(DIGEST_RATE,.3);
  assert.deepEqual([0,1,2].map(gutCapacity),[0,120,240]);
  assert.deepEqual([0,1,2].map(n=>huntingLimit(60,n)),[0,60,120]);
  close(first.sated.raw,59.7);
  assert.deepEqual([first.empty.prey,first.empty.raw,first.empty.meal,first.empty.converted],[0,120,120,0]);
  close(second.empty.raw,119.7);
  assert.equal(second.empty.target,-1);
  close(second.full.raw,119.4);
  assert.ok(first.full.vx>0,'a satiated fang still transfers momentum on contact');
  close(first.two.converted,.6);
  close(first.almost.raw,59.75-.3+5); // storage permits exceeding the inherited threshold
  assert.deepEqual([second.almost.target,second.almost.cue,second.almost.meal],[-1,0,0]);
  for(const [name,guts] of [['large',1],['largeTwo',2]]){
    const r=first[name];
    assert.equal(r.prey,0,'the entire animal is swallowed');
    close(r.converted,guts*.3);
    close(r.meal,120*guts-119+r.converted);
    close(r.raw,120*guts);
    close(second[name].raw,120*guts-guts*.3);
    assert.deepEqual([second[name].cue,second[name].target,second[name].meal],[0,-1,0]);
  }
});
