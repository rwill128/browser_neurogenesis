import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Use actual fang contacts, GPU archive and nursery transactions. Advance
// only the clock between visits so the energy debits are directly measurable.
async function recovery(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {DIGESTER,DIGEST_RATE}=await import('./observatory/gpuDigestion.mjs');
  const {VIOLET_POISON,VIOLET_BUILD_SHARE}=await import('./observatory/gpuMorphology.mjs');
  const {VIOLET_REGROW_TICKS}=await import('./observatory/gpuNursery.mjs');
  const {gpuArchive}=await import('./observatory/gpuArchive.mjs');
  const {copyLinkGenes}=await import('./full-sim/js/engine/linkGenes.mjs');
  const population=[];
  const cell=(x,y,nodeType=2)=>({pos:{x,y},prevPos:{x,y},localReserve:50,
    nodeType,mass:1,invMass:1,radius:2,predatorRadiusGene:7});
  function body(...massPoints){
    const springs=massPoints.slice(1).map((p2,i)=>{
      const p1=massPoints[i];
      const restLength=Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y);
      return copyLinkGenes({p1,p2,restLength,stiffness:120,dampingFactor:1},{girth:1});
    });
    population.push({id:population.length,massPoints,springs,surfaceGenes:world.population[0].surfaceGenes,
      getAveragePosition:()=>massPoints[0].pos,currentMaxEnergy:100*massPoints.length,
      reproductionEnergyThreshold:200,offspringSpawnRadius:100,effectiveReproductionCooldown:6000});
  }
  body(cell(74.24,90),cell(66.24,90),cell(56.24,90,VIOLET_POISON));
  body(cell(54,130),cell(54,138),cell(54,162,VIOLET_POISON));
  body(cell(44,90),cell(50,90,0));
  body(cell(44,150),cell(50,150,0));
  // The third predator must be able to collect prey once poison is spent.
  body(cell(164,90,DIGESTER),cell(170,90,0));
  const s=createScene({...world,tick:0,population,rocks:[]},{dynamic:true,expansion:2});
  const {device}=s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  const contacts=await createGpuContacts(s),food=await createGpuFood(s);
  try{
    const cycle=await createLifecycle(s,contacts);
    let tick=0;
    const archive=gpuArchive(s,()=>tick,t=>{tick=t;s.fangView.clearHistory();});
    const write=(key,index,data)=>device.queue.writeBuffer(s[key],16*index,new Float32Array(data));
    const move=(i,x,y)=>{
      for(const k of ['positions','previousPositions'])write(k,i,[x,y,0,0]);
    };
    const visit=async(t,hit=false)=>{
      tick=t;
      device.queue.writeBuffer(s.clock,0,new Uint32Array([tick]));
      const enc=device.createCommandEncoder(),pass=enc.beginComputePass();
      if(hit){contacts.buildGrid(pass);contacts.encode(pass);}
      cycle.encode(pass,tick);
      pass.end();device.queue.submit([enc.finish()]);
      const {live,positions,previousPositions,digestion}=await readScene({...s,digestion:s.tracked.get('Digestion')},
        ['live','positions','previousPositions','digestion']);
      return {state:[live[11],live[23]],energy:[live[0]+live[4],live[12]+live[16]],
        raw:digestion[14*s.bodyCapacity+4*4],captured:digestion[14*s.bodyCapacity+4*4+3],
        pos:[...positions.slice(20,22)],prior:[...previousPositions.slice(20,22)],
        census:await cycle.census(readScene)};
    };
    const first=await visit(8,true);
    const file=await archive.save();
    // A second attacker can reach the now exposed chloroplast.
    move(10,54,90);move(11,60,90);
    const follow=await visit(16,true);
    // The victim was retired on the same tick it was eaten. Its slot
    // stays empty and must not keep awarding the last winning tooth.
    const after=await visit(17,true);
    // Restore through the production save path with both wounds pending.
    await archive.restore(file);
    const due=8+VIOLET_REGROW_TICKS;
    const early=await visit(due-8);
    // Occupy the first gap. Rotate the second plant by a quarter turn
    // and leave too little energy to regrow the exposed stem.
    move(10,50.24,90);move(11,56.24,90);
    move(3,300,100);move(4,308,100);
    for(const i of [3,4])write('live',i,[.01]);
    const blocked=await visit(due);
    move(10,164,90);move(11,170,90);
    for(const i of [3,4])write('live',i,[50]);
    const repaired=await visit(due+8);
    move(10,44,90);move(11,50,90);
    const renewed=await visit(due+16,true);
    const cfg=world.fluid.config;
    const scalar=VIOLET_BUILD_SHARE*cfg.GROWTH_ENERGY_COST_SCALAR;
    return {first,follow,after,early,blocked,repaired,renewed,rate:DIGEST_RATE,
      validation:(await device.popErrorScope())?.message,
      prices:[scalar*cfg.GROWTH_COST_PER_NODE,scalar*(cfg.GROWTH_COST_PER_EDGE+24*cfg.GROWTH_COST_PER_EDGE_LENGTH)]};
  }finally{food.destroy();contacts.destroy();s.destroy();}
}

test('Poison leaves a real opening until regrowth has time, energy and space, including across saves',
  {skip:process.env.BASIN_TEST_WEBGPU!=='1'},async t=>{
    const host=await startChrome({seed:1467904446,scale:4,habitat:'archipelago',controller:'genetic',
      spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:recovery});
    t.after(()=>host.dispose());
    const r=await host.intervene();
    const {first,follow,after,early,blocked,repaired,renewed,prices}=r;
    assert.equal(r.validation,undefined);
    assert.equal(first.census.poisonDeaths,2);
    assert.equal(first.census.deaths,2);
    assert.equal(first.census.preyEaten,0);
    assert.equal(follow.census.poisonDeaths,2);
    assert.ok(follow.energy[0]<first.energy[0],'second attacker failed to feed');
    assert.equal(follow.energy[0],0);
    assert.equal(follow.census.deaths,3);
    assert.deepEqual(follow.state,[0,-3]); // The last pair of exposed cells was consumed.
    assert.deepEqual([follow.census.preyEaten,follow.census.cellsEaten,follow.census.linkKills],[1,2,0]);
    assert.equal(follow.raw,first.energy[0]);
    assert.equal(follow.captured,follow.raw);
    assert.equal(after.census.preyEaten,follow.census.preyEaten);
    assert.equal(after.captured,0);
    assert.equal(after.raw,Math.fround(follow.raw-r.rate));
    for(const stage of [first,early,blocked])assert.deepEqual(stage.state,[-2,-3]);
    assert.equal(early.census.poisonDeaths,0);
    assert.equal(early.census.preyEaten,0);
    assert.equal(early.raw,0);
    assert.deepEqual(early.energy,[100,100]);
    assert.equal(blocked.energy[0],100);
    assert.ok(Math.abs(blocked.energy[1]-.02)<1e-6);
    assert.deepEqual(repaired.state,[-1,-1]);
    assert.equal(repaired.census.regrown,2);
    assert.deepEqual(repaired.pos,[332,100]);
    assert.deepEqual(repaired.prior,repaired.pos);
    for(const [i,cost] of prices.entries())assert.ok(Math.abs(repaired.energy[i]+cost-100)<.001);
    assert.deepEqual(renewed.state,[-2,-1]);
    assert.equal(renewed.census.poisonDeaths,1);
    assert.equal(renewed.census.deaths,3);
  });
