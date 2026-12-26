import test from 'node:test';
import assert from 'node:assert/strict';
import { fangUpkeepFactor } from '../../sim-server/public/observatory/gpuFangUpkeep.mjs';
import { startChrome } from '../../scripts/webgpu-world.mjs';

test('Only a feeding fang share above two-thirds raises fang upkeep',()=>{
  assert.equal(fangUpkeepFactor(0,0),1);
  assert.equal(fangUpkeepFactor(1,9),1);
  assert.equal(fangUpkeepFactor(2,3),1);
  assert.equal(fangUpkeepFactor(3,4),1.125);
  assert.equal(fangUpkeepFactor(8,9),1+8/9);
  assert.equal(fangUpkeepFactor(12,13),1+200/169);
  assert.equal(fangUpkeepFactor(64,64),3);
});

async function exercise(w) {
  const {createScene,readScene} = await import('./observatory/gpuWorld.mjs');
  const {createGpuWater} = await import('./observatory/gpuWater.mjs');
  const {createGpuLife} = await import('./observatory/gpuLife.mjs');
  const {BLUE_ARMOR,VIOLET_POISON} = await import('./observatory/gpuMorphology.mjs');
  const {epochAt} = await import('./observatory/epochs.mjs');
  const {carryNutrients} = await import('./observatory/solute.mjs');
  const {NodeType:N} = await import('./full-sim/js/classes/constants.js');
  const {linkTransport} = await import('./full-sim/js/engine/circulation.mjs');
  const {fluid,state} = w, {device} = fluid.solver;
  device.pushErrorScope('validation');
  const cell = (x,nodeType,radius=5,localReserve=50) => ({
    pos:{x,y:80},prevPos:{x,y:80},radius,localReserve,nodeType,mass:1,invMass:1,
  });
  const body = (...massPoints) => ({
    massPoints,springs:[],surfaceGenes:w.population[0].surfaceGenes,
    creatureEnergy:massPoints.reduce((s,p)=>s+p.localReserve,0),currentMaxEnergy:100*massPoints.length,
  });
  const leaf = x=>cell(x,N.PHOTOSYNTHETIC);
  const passive = (x,r=50)=>cell(x,N.SWIMMER,5,r);
  const pair=body(passive(240,80),passive(250,20));
  const link = {p1:pair.massPoints[0],p2:pair.massPoints[1],stiffness:100,dampingFactor:10,
    restLength:10,flex:.4,conductivity:.3,girth:.4};
  pair.springs.push(link);
  // The same isolated leaf with one blue plate. Even a supplied opening
  // reserve and a conductive joint cannot make the plate a storage cell.
  const armored=body(leaf(480),cell(490,BLUE_ARMOR));
  armored.springs.push({...link,p1:armored.massPoints[0],p2:armored.massPoints[1]});
  const toxic=body(leaf(560),cell(570,VIOLET_POISON));
  toxic.springs.push({...link,p1:toxic.massPoints[0],p2:toxic.massPoints[1]});
  // Two leaves of one plant compete with one another. The isolated
  // leaf sees a full site. The shadowed leaf has deep open water.
  const population=[body(leaf(40),leaf(40)),body(leaf(120)),body(passive(160)),pair,
    body(leaf(320)),body(passive(360,.0001)),body(passive(400)),armored,toxic];
  // Measure withdrawals in the same patch with identical teeth. Neither
  // passive defenses nor a future nonfang bud may dilute the price.
  const fang=()=>cell(680,N.PREDATOR,5,4);
  const root=()=>cell(680,N.SWIMMER,5,4);
  const samples=[
    body(fang(),fang(),root()),
    body(...Array.from({length:8},fang),root()),
    body(...Array.from({length:12},fang),root()),
    body(fang(),{...root(),gpuBud:true}),
    body(fang(),fang(),{...fang(),thorn:true}),
    body(...Array.from({length:8},fang),root(),cell(680,BLUE_ARMOR),cell(680,VIOLET_POISON)),
  ];
  population.push(...samples);
  // A former coat must neither shade an isolated leaf nor reduce the
  // cost of living on land. A bare cell must never pay to rebuild it.
  const oldLeaf={...leaf(760),shell:1,coatTarget:1};
  const oldLand={...passive(840),shell:1,coatTarget:1};
  const plainLand=passive(920);
  const damaged={...passive(1000),shell:0,coatTarget:1};
  population.push(body(oldLeaf),body(oldLand),body(plainLand),body(damaged));
  state.lightField.fill(1);
  state.nutrientField.fill(1);
  state.depthField.fill(.1);
  const ix=x=>fluid.IX(Math.floor(x/fluid.scaleX),Math.floor(80/fluid.scaleY));
  state.depthField[ix(320)]=.95;
  const source={...w,fluid,population,tick:0};
  const s=createScene(source);
  const water=await createGpuWater(s);
  const life=await createGpuLife(s);
  const offset=p=>4*s.index.get(p);
  for(const p of [oldLand,plainLand]){
    device.queue.writeBuffer(s.clock,4*(3+2*ix(p.pos.x)),Float32Array.of(1));
  }
  // Even stale GPU state injected after initialization must be inert.
  for(const p of [oldLeaf,oldLand]){
    device.queue.writeBuffer(s.live,4*(offset(p)+3),Float32Array.of(1));
  }
  const cost=new Float32Array(s.capacity*4);
  cost[8*4+2]=.25;
  device.queue.writeBuffer(s.forces,0,cost);
  const advance=count=>{
    const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
    for(let i=0;i<count;i++){water.encode(pass);life.encode(pass);}
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
  try {
    advance(1);
    const {live:a,flow:f}=await readScene(s,['live','flow']);
    const income=fluid.config.PHOTOSYNTHESIS_EFFICIENCY*fluid.config.globalLightMultiplier/60;
    const exchange=state.spatialGrid.nutrientExchange.perUnit/60;
    const diff=60*linkTransport(link)/8;
    const errors=[a[0]-a[12]-income/2,a[4]-a[0],a[8]-a[12]-income,
      a[16]-a[12]-30+diff,a[20]-a[12]+30-diff,a[32]-a[12]+.25,
      a[36]-a[8]+.1*fluid.config.BASE_NODE_EXISTENCE_COST/60,
      a[40],a[41],a[42]-1,a[43],f[ix(480)*4+3]-(1-exchange),
      a[44]-a[8]+.4*fluid.config.BASE_NODE_EXISTENCE_COST/60,
      a[48],a[49],a[50]-1,a[51]+1,f[ix(560)*4+3]-(1-exchange),
      f[ix(40)*4+3]-(1-2*exchange),f[ix(120)*4+3]-(1-exchange)];
    errors.push(a[offset(oldLeaf)]-a[8],a[offset(oldLand)]-a[offset(plainLand)],
      a[offset(damaged)]-a[12],a[offset(oldLeaf)+3],a[offset(oldLand)+3],a[offset(damaged)+3]);
    if(!(a[offset(plainLand)]<a[12]))throw Error('Missing land upkeep');
    const loss=p=>4-a[4*s.index.get(p)];
    const standard=loss(samples[0].massPoints[0]);
    if(!(standard>0))throw Error('Uncharged fang');
    for(const [k,factor] of [1,1+8/9,1+200/169,3,1].entries()){
      for(const p of samples[k].massPoints){
        if(p.nodeType===N.PREDATOR && !p.thorn)errors.push(loss(p)-factor*standard);
        if(p.nodeType===N.SWIMMER && !p.gpuBud)errors.push(loss(p)-loss(samples[0].massPoints[2]));
      }
    }
    // Blue and violet draw their own upkeep proportionally from the
    // whole balance. Compare totals with the same unarmored 8/9 body.
    const bill=b=>b.massPoints.slice(0,9).reduce((total,p)=>total+loss(p),0);
    errors.push(bill(samples[5])-bill(samples[1])-.5*fluid.config.BASE_NODE_EXISTENCE_COST/60);
    advance(2);
    const before=await readScene(s,['flow']);
    advance(1);
    const after=await readScene(s,['live','flow','clock']);
    // Far from withdrawals compare the exact four-face production solver.
    const cells=fluid.size**2,stock=new Float32Array(cells);
    for(let i=0;i<cells;i++){
      stock[i]=before.flow[4*i+3];
      fluid.Vx[i]=after.flow[4*i];fluid.Vy[i]=after.flow[4*i+1];
    }
    carryNutrients(stock,fluid);
    let transportError=0,changed=0;
    for(let i=cells/2;i<cells;i++){
      transportError=Math.max(transportError,Math.abs(stock[i]-after.flow[i*4+3]));
      if(Math.abs(stock[i]-1)>.00001)changed++;
    }
    // Leap the climate clock only. The sun and pressure projection use
    // their GPU state while the reference reads the original delay table.
    device.queue.writeBuffer(s.clock,0,new Uint32Array([6999]));
    const enc=device.createCommandEncoder(), p=enc.beginComputePass();
    water.encode(p);p.end();device.queue.submit([enc.finish()]);
    const {flow:sky}=await readScene(s,['flow']);
    let weatherError=0;
    for(let i=0;i<cells;i+=7){
      const t=Math.max(0,7000-fluid.climate.delayAtIndex(i));
      weatherError=Math.max(weatherError,Math.abs(epochAt(w.seed,t).light-sky[4*i+2]));
    }
    return {errors,deep:a[24],dead:a[30],stillDead:after.live[30],transportError,changed,weatherError,
      tick:new Uint32Array(after.clock.buffer)[0],validation:(await device.popErrorScope())?.message};
  } finally {s.destroy();}
}

test('Resident tissue pays for work, shares light, circulates reserves and depletes moving nutrients', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const host=await startChrome({scale:4,habitat:'archipelago',seed:1467904446,controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:exercise});
  t.after(()=>host.dispose());
  const r=await host.intervene();
  assert.equal(r.validation,undefined);
  assert.equal(r.tick,4);
  assert(r.deep<50 && r.dead===0 && r.stillDead===0);
  assert(r.errors.every(e=>Math.abs(e)<1e-5),JSON.stringify(r));
  assert(r.changed>0 && r.transportError<2e-6,JSON.stringify(r));
  assert(r.weatherError<1e-5,JSON.stringify(r));
});
