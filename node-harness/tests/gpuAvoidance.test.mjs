import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

async function encounters(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuMotion}=await import('./observatory/gpuMotion.mjs');
  const {createGpuPursuit,AVOIDANCE_OFFSET,PURSUIT_WORDS}=await import('./observatory/gpuPursuit.mjs');
  const {setupLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const population=[], particles=[], cases={};
  function animal(x,y,first,second,extra={},genes={}) {
    const point=(x,nodeType)=>({pos:{x,y},prevPos:{x,y},mass:1,radius:2,nodeType,localReserve:50});
    const p1=Object.assign(point(x,first),extra), p2=point(x+10,second);
    const b={id:population.length,massPoints:[p1,p2],currentMaxEnergy:200,
      springs:[{p1,p2,restLength:10,stiffness:100,dampingFactor:1}],
      motionGene:{...world.population[0].motionGene,foodSense:false,preySense:false,spacingSense:false,
        sunSense:false,landSense:false,waterSense:false,drive:.5,pulse:0,depthDrive:.5,
        jetOffset:.5, ...genes},
      fluidEntrainment:0,fluidCurrentStrength:0,getAveragePosition:()=>({x:x+5,y}),
      _computeEffectiveActuationInterval:()=>1};
    population.push(b);
    return b;
  }
  let y=100, column=0;
  function pair(name,x,offset,opts={}) {
    if(y>world.height-110){y=100; column+=350;}
    x+=column;
    const b=animal(x,y,opts.role??N.EATER,opts.motor??N.FOOT,opts.mouth,
      opts.grain ? {foodSense:1,foodApproach:1,foodCross:.5,foodLead:.5} : {});
    const tooth=animal(x+offset,y,N.PREDATOR,N.PHOTOSYNTHETIC,opts.tooth);
    if(opts.kin)tooth.parentBodyId=b.id;
    if(opts.folded)tooth.springs.length=0;
    if(opts.grain)particles.push({pos:{x:x+(opts.touch?1:32),y},vel:{x:0,y:0},radius:1,life:1,walkKey:8,walkAge:0,detritusEnergy:12});
    cases[name]=[b,tooth,opts.genes??[1,80,1]];
    y+=190;
  }
  pair('near',100,12);
  pair('off',100,12,{genes:[-1,80,1]});
  pair('weak',100,12,{genes:[1,80,.25]});
  pair('far',100,70);
  pair('beyond',100,40,{genes:[1,32,1]});
  pair('seam',6,world.width-24);
  pair('thorn',100,12,{tooth:{thorn:true}});
  pair('kin',100,12,{kin:true,tooth:{spareKin:true}});
  pair('hostileKin',100,12,{kin:true});
  pair('folded',100,12,{folded:true});
  pair('withdrawn',100,12,{tooth:{fangExtension:0}});
  pair('drained',100,12,{tooth:{localReserve:1}});
  pair('inactive',100,12,{mouth:{venomLoad:1}});
  pair('noMouth',100,12,{role:N.PHOTOSYNTHETIC});
  pair('own',100,140,{motor:N.PREDATOR});
  pair('food',100,12,{grain:true});
  pair('risk',100,12,{grain:true,genes:[1,80,.25]});
  pair('eat',100,12,{grain:true,touch:true});
  pair('swim',100,12,{motor:N.SWIMMER});
  pair('jet',100,12,{motor:N.JET});
  pair('both',100,16);
  animal(70+column,y-190,N.PREDATOR,N.PHOTOSYNTHETIC);
  world.fluid.land.fill(1);
  const scene=createScene({...world,rocks:[],population,controls:{food:0},state:{...world.state,particles}},
    {dynamic:true,expansion:2});
  setupLifecycle(scene);
  const {device}=scene;
  device.pushErrorScope('validation');
  const contacts=await createGpuContacts(scene), food=await createGpuFood(scene);
  const pursuit=await createGpuPursuit(scene,contacts),motion=await createGpuMotion(scene);
  const genes=scene.tracked.get('Pursuit inclinations and memory');
  const offset=i=>PURSUIT_WORDS*i+AVOIDANCE_OFFSET;
  for(const [b,,g] of Object.values(cases))device.queue.writeBuffer(genes,4*offset(b.id),Float32Array.from(g));
  function run(fn) {
    const e=device.createCommandEncoder(),pass=e.beginComputePass();
    fn(pass);pass.end();device.queue.submit([e.finish()]);
  }
  async function step(){
    run(pass=>{food.encode(pass);pursuit.encode(pass);motion.encode(pass);});
    const {cues,forces,live}=await readScene(scene,['cues','forces','live']);
    const r={};
    for(const [name,[b]] of Object.entries(cases)){
      const j=4*scene.index.get(b.massPoints[1]);
      r[name]=[...cues.slice(j,j+4),forces[j],forces[j+2],live[j-4]];
    }
    return r;
  }
  const land=await step();
  // A dormant mouth, a consumed fang and the loss of a socket support
  // all invalidate the old threat. Only the second fang remains in 'both'.
  for(const [name,side,cell] of [['weak',0,0],['near',1,0],['far',1,1],['both',1,0]]){
    const p=cases[name][side].massPoints[cell];
    device.queue.writeBuffer(scene.live,16*scene.index.get(p)+8,Float32Array.of(0));
  }
  const water=await readScene(scene,['clock']);
  for(let j=3;j<water.clock.length;j+=2)water.clock[j]=0;
  device.queue.writeBuffer(scene.clock,0,water.clock);
  const wet=await step();

  // The first parent has only a mouth and a foot. No hunting span
  // or remembered prey ID should be necessary to pass on a response.
  const slot=population.length;
  async function birth(src,dst,seed){
    const job=new Uint32Array(36);
    job[0]=1;
    job.set([src,dst,src*2,dst*2,2,0,dst,1,0,dst+1,src,seed],4);
    device.queue.writeBuffer(scene.jobs,0,job);
    run(pass=>{for(const fn of scene.spawnHooks)fn(pass,1);});
    const state=(await readScene({device,genes},['genes'])).genes;
    return [...state.slice(offset(dst),offset(dst)+3)];
  }
  device.queue.writeBuffer(genes,4*offset(0),Float32Array.of(-1,60,.75));
  const clone=await birth(0,slot,0);
  // These mutation seeds independently hit loci 1411, 1412 and 1413.
  const flip=await birth(0,slot,74);
  const inherited=await birth(slot,slot+1,0);
  const longer=await birth(0,slot,104);
  const weaker=await birth(0,slot,132);
  const error=await device.popErrorScope();
  food.destroy(); contacts.destroy(); scene.destroy();
  if(error)throw Error(error.message);
  return {land,wet,clone,flip,inherited,longer,weaker};
}

test('GPU mouths inherit an independent response to dangerous fangs and mix it into powered strokes', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with hardware WebGPU',
},async t=>{
  const host=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',
    controller:'genetic',dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:encounters});
  t.after(()=>host.dispose());
  const {land:a,wet:b,clone,flip,inherited,longer,weaker}=await host.intervene();
  for(const key of ['off','beyond','thorn','kin','folded','withdrawn','drained','inactive','noMouth','own']){
    assert.deepEqual(a[key].slice(0,4),[0,0,1,0],key);
  }
  assert.ok(a.near[0]<-.99 && a.near[4]<0 && a.near[5]>0,'paid foot stroke');
  assert.ok(a.hostileKin[0]<-.99 && a.seam[0]>.9);
  assert.deepEqual(a.weak.slice(0,3),[-.25,0,.75]);
  assert.ok(a.far[0]<0 && a.far[0]>-.1);
  assert.ok(a.eat[0]<-.99 && a.eat[6]>50,'an escaping mouth still feeds on contact');
  assert.ok(a.food[0]<-.99 && a.risk[0]>.45 && a.food[3]===12 && a.risk[3]===12);
  for(const key of ['weak','near','far'])assert.deepEqual(b[key].slice(0,4),[0,0,1,0],key);
  assert.ok(a.both[0]<0 && b.both[0]>0);
  for(const key of ['jet','swim'])assert.ok(b[key][4]<0 && b[key][5]>0,key);
  assert.deepEqual(clone,[-1,60,.75]);
  assert.deepEqual(flip,[1,60,.75]);
  assert.deepEqual(inherited,flip);
  assert.ok(longer[0]===-1 && longer[1]>60 && longer[2]===.75);
  assert.ok(weaker[0]===-1 && weaker[1]===60 && weaker[2]<.75);
});
