import { startChrome } from '../../scripts/webgpu-world.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { setAffinity } from '../../sim-server/public/full-sim/js/classes/dyeAffinity.mjs';
import { dyeFlowAges } from '../../sim-server/public/full-sim/js/classes/dyeFlow.mjs';
import { FlowInputs } from '../../sim-server/public/observatory/flow.mjs';
import { DyeBatch, applyTissueDye } from '../../sim-server/public/observatory/parallelDye.mjs';
import { transportDye } from '../../sim-server/public/observatory/dyeTransport.mjs';

const dt=1/60;
const cell=(x,y)=>({pos:{x:x+.5,y:y+.5},dyeAffinity:setAffinity(setAffinity(0,3,1),5,-.6)});
const body=(...massPoints)=>({massPoints,currentMaxEnergy:10,creatureEnergy:8});
function water(size) {
  return {size,scaleX:1,scaleY:1,periodic:true,IX:FluidField.prototype.IX,
    solver:{inputs:new FlowInputs(size*size)},densityR:new Float32Array(size*size),
    densityG:new Float32Array(size*size),densityB:new Float32Array(size*size)};
}

test('only powered opening tissues move dye and keep their own activity marks across a split',()=>{
  const batch=new DyeBatch(), f=water(8), p=cell(0,0), quiet=cell(3,3);
  const b=body(p,quiet,{...cell(1,1),detached:true},{...cell(2,2),localReserve:0},
    {...cell(2,2),venomLoad:1},{...cell(2,2),dyeAffinity:0});
  const dye=structuredClone(batch.pack([b,{...b,isUnstable:true}],47));
  assert.equal(dye.count,2);
  f.densityG[7]=f.densityB[7]=80;
  b.massPoints.shift();
  p.pos.x=5;
  p.dyeAffinity=0;
  const q=applyTissueDye(f,[null,null,f.densityR,f.densityG,f.densityB],
    new Float32Array(),{count:0,dt,dye});
  assert.ok(q.slots[0] && q.data[q.slots[0]-1+5]>0);
  assert.equal(dyeFlowAges(p,47),0);
  batch.publish();
  assert.equal(dyeFlowAges(p,47),1<<15);
  assert.equal(dyeFlowAges(quiet,47),0);
  assert.equal(batch.points.length,0);
  assert.equal(batch.pack([body(p)],48),undefined);
  assert.deepEqual(batch.stats,{batches:1,tissues:2,moved:1});
});

test('growth and reuse preserve pending velocity, mixed dye deposits, and seam flux',()=>{
  const n=48, batch=new DyeBatch(), f=water(n), worker=water(n), q=f.solver.inputs;
  const front=[null,null,f.densityR,f.densityG,f.densityB];
  f.densityG.fill(80);
  f.densityB.fill(65);
  let inputs;
  for (const count of [1,2240,3,0]) {
    const pop=Array.from({length:count+2},(_,i)=>body({...cell(i%n,Math.floor(i/n)),
      venomLoad:(i%3)*.1}));
    for (let i=0;i<count;i++) {
      q.push(i,-.25,.3);
      q.dye(i,120,0,90,.5);
      q.dye(i,100,10,70,.125);
    }
    const copy=structuredClone(pop);
    const dye=structuredClone(batch.pack(copy,12));
    const deposits=q.data.slice(0,8*q.count);
    inputs=applyTissueDye(worker,front,deposits,{count:q.count,dt,dye},inputs);
    transportDye(f,pop,dt,12);
    batch.publish();
    assert.deepEqual(inputs.slots,q.slots);
    assert.deepEqual(inputs.data.subarray(0,8*inputs.count),q.data.subarray(0,8*q.count));
    const ages=b=>dyeFlowAges(b.massPoints[0],12);
    assert.deepEqual(copy.map(ages),pop.map(ages));
    inputs.reset();
    q.reset();
  }
});

// The mass observer must run synchronously, even between two worker jobs.
async function alternate(w) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { setAffinity } = await import('./full-sim/js/classes/dyeAffinity.mjs');
  if (!await enableParallelFlow(w)) throw Error('Missing water worker');
  const f=w.fluid, grid=w.state.spatialGrid, p=w.population[0].massPoints[0];
  p.dyeAffinity=setAffinity(0,3,-1);
  const steps=[];
  for (const probe of [false,true,false]) {
    let observed=0;
    grid.observeDyeTransport=probe ? (_b,point,k,mass)=>{
      if (p===point && k===3) observed+=mass;
    } : undefined;
    const x=Math.floor(p.pos.x/f.scaleX), y=Math.floor(p.pos.y/f.scaleY);
    f.solver.inputs.dye(f.IX(x,y),0,175,175,1);
    w.step();
    const reported=observed>0;
    await f.settled();
    const { batches,moved }=f.solver.dye.stats;
    steps.push({batches,reported,moved});
  }
  return steps;
}

test('water worker yields to a live mass observer for exactly the instrumented step', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t=>{
  const w=await startChrome({seed:17,scale:1,habitat:'archipelago',rules:192},{intervene:alternate});
  t.after(()=>w.dispose());
  const steps=await w.intervene();
  assert.deepEqual(steps.map(s=>[s.batches,s.reported]),[[1,false],[1,true],[2,false]]);
  assert.ok(steps[0].moved>0 && steps[2].moved>steps[0].moved);
});
