import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { carryNutrients, faceFlux, SOLUTE_RULES } from '../../sim-server/public/observatory/solute.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { advance, digest } from '../../scripts/replay-world.mjs';
import { nativeFlowProvider } from '../../scripts/native-flow.mjs';
import { loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const array = n => new Float32Array(n*n);
const water = n => ({size:n,Vx:array(n),Vy:array(n)});
const sum = a => a.reduce((total,x)=>total+x,0);
const near = (v,e,d=1e-6) => assert.ok(Math.abs(v-e)<=d, v+' vs '+e);

test('a pulse crosses either ocean seam at the face velocity and leaves its donor', ()=>{
  const n=11, f=water(n), field=array(n), scratch={};
  for(const axis of ['Vx','Vy']) for(const sign of [-1,1]) {
    f.Vx.fill(0); f.Vy.fill(0);
    field.fill(0);
    const offset=axis==='Vx'?1:n;
    const start=sign>0 ? offset*(n-1):0;
    const end=sign<0 ? offset*(n-1):0;
    field[start]=1;
    f[axis][start]=.025*sign;
    f[axis][end]=.075*sign;
    carryNutrients(field,f,scratch);
    near(field[start],.84);
    near(field[end],.16);
    near(sum(field),1);
  }
});

test('opposing currents cancel at a face and simultaneous inflow leaves no overflow', ()=>{
  const f=water(3), a=array(3);
  assert.equal(faceFlux(1,.2,0),0);
  f.Vx[3]=f.Vy[1]=1.5;
  f.Vx[5]=f.Vy[7]=-1.5;
  a.fill(2);
  a[4]=1.5;
  carryNutrients(a,f);
  assert.equal(a[4],2);
  near(sum(a),17.5);
  for(const i of [1,3,5,7]) assert.equal(a[i],1.875);
  a.fill(0);a[4]=.125;
  f.Vx.reverse();f.Vy.reverse();
  carryNutrients(a,f);
  assert.equal(a[4],0);
  near(sum(a),.125);
});

test('still water and constant stock in uniform flow stay bit-identical', ()=>{
  const n=63, f=water(n), scratch={}, draw=mulberry32(193);
  const a=array(n).map(()=>2*draw()), initial=a.slice();
  carryNutrients(a,f,scratch); assert.deepEqual(a,initial);
  a.fill(.837); f.Vx.fill(-.03); f.Vy.fill(.28);
  initial.set(a);
  carryNutrients(a,f,scratch); assert.deepEqual(a,initial);
});

test('turbulent transport is conservative and bounded over repeated cycles', ()=>{
  const n=67, f=water(n), draw=mulberry32(4421), scratch={};
  const a=array(n).map(()=>draw()>.4?0:2),initial=sum(a);
  for(let tick=0;tick<120;tick++){
    for(let i=0;i<a.length;i++){
      f.Vx[i]=3*draw()-1.5; f.Vy[i]=3*draw()-1.5;
    }
    carryNutrients(a,f,scratch);
    assert.ok(a.every(v=>v>=0&&v<=2));
    near(sum(a),initial,.00015);
  }
});

test('only new rules carry after settlement and the terrain target stays anchored', async t=>{
  for(const rules of [126,SOLUTE_RULES]) {
    const w=await createBasin({seed:9533,scale:1,rules,habitat:'archipelago',gpu:false});
    t.after(()=>w.dispose());
    const f=w.fluid, original=f.carry, expected=[], initial=w.checkpoint.baseNutrients.slice();
    f.carry=function(field){
      assert.equal(field,w.state.nutrientField);
      assert.equal(w.state.spatialGrid.nutrientExchange.active,false);
      const before=field.slice(); expected.push(w.tick);
      original.call(f,field);
      assert.notDeepEqual(field,before);
      near(sum(before),sum(field),.0001);
    };
    while(w.tick<15)w.step();
    assert.deepEqual(expected,rules===126 ? [] : [4,8,12]);
    assert.deepEqual(w.checkpoint.baseNutrients,initial);
  }
});

const hardware={skip:process.env.BASIN_TEST_NATIVE_GPU!=='1' && 'Requires native WebGPU'};
test('the native transport pass agrees with a CPU reconstruction after live withdrawals and resumes exactly',hardware,async t=>{
  const gpu=await nativeFlowProvider();
  const w=await createBasin({seed:5417,rules:SOLUTE_RULES,scale:1,habitat:'archipelago',gpu});
  t.after(()=>w.dispose());
  const f=w.fluid, carry=f.carry, scratch={};
  let before;
  f.carry=function(stock){before=stock.slice(); carry.call(f,stock)};
  const blocks=[];
  for(let tick=1;tick<=24;tick++){
    w.step();
    if(tick%4===0) {
      assert.throws(()=>w.step(),/settled/);
      assert.equal(w.tick,tick);
    }
    if(tick===12) await digest(w,blocks);
    else await f.settled();
    if(before){
      carryNutrients(before,f,scratch);
      const after=w.state.nutrientField;
      let max=0;
      for(let i=0;i<before.length;i++)max=Math.max(max,Math.abs(before[i]-after[i]));
      near(max,0,3e-7);
      before=null;
    }
  }
  const restored=await loadFrames(ReadableStream.from(blocks),undefined,{gpu});
  t.after(()=>restored.dispose());
  assert.equal(restored.tick,12);
  while(restored.tick<24) await advance(restored,true);
  assert.equal(await digest(restored),await digest(w));
});

test('a failed solute readback stops strict runs and leaves the browser with one complete CPU transfer',hardware,async t=>{
  const gpu=await nativeFlowProvider();
  for(const strict of [true,false]){
    const w=await createBasin({seed:5417,rules:SOLUTE_RULES,scale:1,habitat:'archipelago',gpu:{...gpu,strict}});
    t.after(()=>w.dispose());
    const f=w.fluid, solver=f.solver;
    while(w.tick<3)await advance(w,true);
    const before=w.state.nutrientField.slice(),carry=f.carry;
    f.carry=function(stock){before.set(stock); carry.call(f,stock)};
    solver.soluteReadback.mapAsync=async()=>{throw new Error('test nutrient readback')};
    w.step();
    if(strict){
      await assert.rejects(f.settled(),/test nutrient readback/);
      assert.deepEqual(w.state.nutrientField,before);
    }else{
      await f.settled();
      carryNutrients(before,f);
      assert.deepEqual(w.state.nutrientField,before);
      await advance(w,false);
    }
    assert.equal(f.solver,null);
  }
});

test('a dissolved field above the transport capacity cannot enter a restored world',async t=>{
  const w=await createBasin({seed:5417,rules:SOLUTE_RULES,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  w.state.nutrientField[9]=2.5;
  const blocks=[];
  await digest(w,blocks);
  await assert.rejects(loadFrames(ReadableStream.from(blocks),undefined,{gpu:false}),/Invalid/);
});
