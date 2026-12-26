import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

async function meals(world){
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createSeedFeeding}=await import('./observatory/gpuSeedFeeding.mjs');
  const {setupLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {Particle}=await import('./full-sim/js/classes/Particle.js');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {width,fluid}=world;
  const y=80;
  const mouth=(x,energy,diet=.25,sense=true)=>({
    massPoints:[{pos:{x,y},prevPos:{x,y},radius:2,mass:1,nodeType:N.EATER,localReserve:energy}],
    currentMaxEnergy:100,springs:[],dispersalGenes:{digestion:diet},
    surfaceGenes:{fringe:0,affinity:0,breadth:0},
    motionGene:{foodSense:sense,foodApproach:1,foodCross:.5,foodLead:.6},
  });
  const grain=x=>Object.assign(Particle.forRestore(),{
    pos:{x,y},vel:{x:0,y:0},walkKey:157,walkAge:1,life:1,radius:1,detritusEnergy:10,fluidField:fluid,
  });
  const population=[
    mouth(1,50),mouth(width-2,96),   // contest across the horizontal seam
    mouth(200,50,.75),              // mismatched consumer
    mouth(400,100),mouth(600,1),    // full and depowered
    mouth(800,50,.98,false),        // contact without sensing, coat wraps through zero
    mouth(1000,50),mouth(1200,50), // particle versus seed
    mouth(1400,50),mouth(1600,50), // spare provisions and body killed after claim
    mouth(1800,48),                // 2 room in the mouth, 13 in the neighboring cell
  ];
  population[10].massPoints.push({...mouth(1809,37).massPoints[0],nodeType:N.PHOTOSYNTHETIC});
  population[8].provisions={held:0};
  population[8].surfaceGenes.packing=1;
  const scene=createScene({...world,population,controls:{food:0},state:{...world.state,
    particles:[grain(980),grain(1190)]}},{dynamic:true,expansion:3,seedDispersal:true});
  const {device}=scene;
  device.pushErrorScope('validation');
  setupLifecycle(scene);
  const start=population.length;
  const cases=[[width-1],[199],[400],[600],[801,.02],[1010,.25,.5],[1220],[1400],[1601],[1801]];
  for(const [i,[x,coat=.25,vy=0]] of cases.entries()){
    const row=new Float32Array(16);
    row.set([coat,x,y,0,vy],3);
    new Uint32Array(row.buffer)[11]=1;
    row[12]=10;
    device.queue.writeBuffer(scene.seeds,64*(start+i),row);
  }
  const food=await createGpuFood(scene);
  const resolve=await createSeedFeeding(scene);
  async function step(kill){
    const encoder=device.createCommandEncoder();
    let pass=encoder.beginComputePass();
    food.encode(pass);
    if(kill){
      pass.end();
      encoder.clearBuffer(scene.live,16*9+8,4);
      pass=encoder.beginComputePass();
    }
    resolve(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
    const data=await readScene({...scene,stomach:scene.tracked.get('Digestion')},['live','cues','seeds','stomach']);
    const words=new Uint32Array(data.seeds.buffer);
    return {
      reserves:scene.points.map((_,i)=>data.live[4*i]),
      food:cases.map((_,i)=>data.seeds[16*(start+i)+12]),
      state:cases.map((_,i)=>words[16*(start+i)+11]),
      cues:population.map((_,i)=>Array.from(data.cues.slice(4*i,4*i+4))),
      saved:data.stomach[14*8+11],
    };
  }
  try{
    const first=await step(true),second=await step(false);
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
    return {first,second};
  }finally{food.destroy();scene.destroy();}
}

test('GPU mouths compare compatible seeds with moving food and only debit the winning meal', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with WebGPU',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:meals});
  t.after(()=>basin.dispose());
  const {first,second}=await basin.intervene();
  assert.deepEqual(first.reserves,[50,100,50,100,1,60,50,50,57.5,50,50,45]);
  assert.deepEqual(first.food,[6,10,10,10,0,10,10,0,10,0]);
  assert.deepEqual(first.state,[1,1,1,1,2,1,1,2,1,2]);
  assert.equal(first.saved,2.5);
  assert.equal(second.reserves[0],56);
  assert.equal(second.food[0],0);
  assert.equal(second.state[0],2);
  assert.equal(second.reserves[5],60);
  for(const i of [2,4,5])assert.deepEqual(first.cues[i],[0,0,1,0]);
  assert.ok(first.cues[6][0]>0 && first.cues[6][1]>0,'lead toward the nearer moving seed');
  assert.ok(first.cues[7][0]<0 && first.cues[7][3]===10,'closer grain wins');
});

// Only move the two seeds into and out of contact. Payment, inheritance,
// lost mesh reclamation and settlement use the real lifecycle kernels.
async function settle(world){
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {setupLifecycle,createLifecycle,RECORD_WORDS:R}=await import('./observatory/gpuLifecycle.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {copyLinkGenes}=await import('./full-sim/js/engine/linkGenes.mjs');
  function body(id){
    const parent=id<2;
    const points=parent ? [N.PHOTOSYNTHETIC,N.PHOTOSYNTHETIC] : [N.EATER];
    const massPoints=points.map((nodeType,j)=>{
      const pos={x:200+id*350+j*9,y:100};
      return {nodeType,pos,prevPos:pos,radius:parent?2:4,mass:1,invMass:1,
        localReserve:id===2 ? 96 : 50};
    });
    const springs=parent ? [copyLinkGenes({p1:massPoints[0],p2:massPoints[1],
      restLength:9,stiffness:100,dampingFactor:10})] : [];
    return {id,massPoints,springs,currentMaxEnergy:100,reproductionEnergyThreshold:95,
      effectiveReproductionCooldown:parent?800:10000,offspringSpawnRadius:50,
      dispersalGenes:{coat:.3,digestion:.3,dormancy:0,buoyancy:0,inertia:0}};
  }
  const source={...world,population:[0,1,2,3].map(body),rocks:[],
    controls:{...world.controls,food:0,mutation:0},
    state:{...world.state,particles:[],depthField:new Float32Array(world.state.depthField.length)}};
  const s=createScene(source,{dynamic:true,expansion:2,seedDispersal:true});
  const {device}=s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  const contacts=await createGpuContacts(s),food=await createGpuFood(s);
  try {
    const cycle=await createLifecycle(s,contacts);
    const write=(key,offset,data)=>device.queue.writeBuffer(s[key],4*offset,data);
    for(const i of [0,1])write('seeds',16*i,Float32Array.of(1));
    const flow=new Float32Array(s.flow.size/4);
    for(let i=0;i<flow.length;i+=4)flow[i+2]=flow[i+3]=1;
    write('flow',0,flow);
    async function step(tick){
      write('clock',0,Uint32Array.of(tick));
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      food.encode(pass);
      cycle.encode(pass,tick);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const data=await readScene(s,['seeds','live','records','headers']);
      const c=await cycle.census(readScene);
      return {...data,history:new Uint32Array(data.records.buffer), totals:[
        c.population,c.births,c.deaths,c.seeds,c.seedsEaten,c.seedsSprouted,c.reservedBodies,c.reservedCells,c.reservedLinks,
      ]};
    }
    const release=await step(800);
    const partial=4,whole=5;
    const move=(slot,x)=>write('seeds',16*slot+4,Float32Array.of(x,100,0,0));
    move(partial,900);
    move(whole,1250);
    const bitten=await step(808);
    move(partial,1600);
    const grown=await step(936);
    const base=4*grown.history[R*partial];
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
    return {counts:[release.totals,bitten.totals,grown.totals],
      initial:release.seeds[16*partial+12],left:bitten.seeds[16*partial+12],
      meals:[bitten.live[16]-96,bitten.live[20]-50],retired:bitten.history[R*whole+1],
      sprouted:grown.live[base]+grown.live[base+4],liveCells:grown.live[base+2]+grown.live[base+6]};
  } finally {contacts.destroy();food.destroy();s.destroy();}
}

test('A spent seed releases its mesh while a partially eaten embryo hatches with only its balance', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with WebGPU',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'archipelago',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:settle});
  t.after(()=>basin.dispose());
  const result=await basin.intervene();
  assert.deepEqual(result.counts,[[4,0,0,2,0,0,6,10,4],[4,0,0,1,1,0,5,8,3],[5,1,0,0,1,1,5,8,3]]);
  assert.equal(result.retired,0);
  assert.equal(result.liveCells,2);
  assert.deepEqual(result.meals,[4,result.initial]);
  assert.equal(result.left,result.initial-4);
  assert.equal(result.sprouted,result.left);
});
