import assert from 'node:assert/strict';
import test from 'node:test';
import { traceNutrients, traceStep } from '../../scripts/trace-nutrients.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { carryNutrients } from '../../sim-server/public/observatory/solute.mjs';
import { loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('a labelled donor mixes with an unlabelled neighbor across the seam and stays within its original stock',()=>{
  const a=new Float32Array(16), share=new Float64Array(16);
  const water={Vx:new Float32Array(16).fill(.03125),Vy:new Float32Array(16),size:4};
  a[3]=a[0]=share[3]=1;
  const b=a.slice();
  carryNutrients(b,water);
  const {peak}=traceStep(share,a,b,water,{});
  assert.ok(peak<1e-6);
  assert.ok(Math.abs(share[0]-.1)<1e-7);
  assert.equal(share[1],0);
  assert.equal(share[3],1);
  assert.ok(Math.abs(b[3]+b[0]*share[0]-1)<1e-7);
  b[0]+=.01;
  assert.throws(()=>traceStep(share,a,b,water,{}),/disagrees/);
});

test('the pulse is passive through recovery and never changes a full-world digest',async t=>{
  const w=await createBasin({seed:5417,scale:1,habitat:'archipelago',gpu:false,rules:127});
  t.after(()=>w.dispose());
  for(let i=0;i<5;i++)w.step();
  const blocks=[];await digest(w,blocks);
  const copy=await loadFrames(ReadableStream.from(blocks),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  for(let i=0;i<40;i++)w.step();
  const result=await traceNutrients(copy,{ticks:40,every:7});
  assert.equal(result.digest,await digest(w));
  assert.equal(result.passes,10);
  assert.equal(result.rows.at(-1).tick,45);
  assert.ok(result.taggedAtStart>0);
  for(const row of result.rows){
    const stock=Object.values(row.bands).reduce((sum,b)=>sum+b.tag,0);
    assert.ok(stock<=result.taggedAtStart+.0001);
    for(const b of Object.values(row.bands))assert.ok(b.tag<=b.stock);
  }
  assert.ok(!Object.hasOwn(copy.fluid,'carry'));
  assert.ok(!('observeRecycling' in copy.state.spatialGrid));
});

test('a price intervention can affect only its focal cell quotes and cannot leave hooks after failure',async t=>{
  const w=await createBasin({seed:5417,scale:1,habitat:'archipelago',gpu:false,rules:127});
  t.after(()=>w.dispose());
  const b=w.population[0], id=b.id;
  w.state.depthField.fill(.1);
  w.state.nutrientField.fill(1);
  const result=await traceNutrients(w,{ticks:2,every:1,exclude:id,snapshot:()=>w.state.depthField.fill(.9)});
  assert.equal(result.intervention.changed,b.massPoints.length*2);
  assert.equal(result.intervention.first.n,1);
  assert.equal(result.intervention.first.alternative,.1);
  assert.ok(result.intervention.first.price>result.intervention.first.normal);
  await assert.rejects(traceNutrients(w,{ticks:3,every:1,exclude:id,snapshot:v=>{
    if(v.tick>2)throw Error('observer aborted');
  }}),/observer aborted/);
  assert.ok(!Object.hasOwn(w.fluid,'carry'));
  for(const k of ['observeRecycling','quoteMaintenance'])assert.ok(!(k in w.state.spatialGrid));
});
