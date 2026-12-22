import assert from 'node:assert/strict';
import test from 'node:test';
import { gripBirth, birthReport } from '../gripBirth.mjs';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { circulate } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';

// Two real grips with opposite initiators, one third-party link and a
// dormant seed's admission on the same step as a two-child direct brood.
function fixture(){
  const cell=(x,adhesion,localReserve)=>({pos:{x,y:1},prevPos:{x,y:1},radius:1,invMass:1,
    adhesion,localReserve,permeability:1,cleaning:0,signature:0,preference:0,selectivity:0});
  const animal=(id,...cells)=>({id,massPoints:cells,currentMaxEnergy:cells.length*10,springs:[],
    creatureEnergy:cells.reduce((s,p)=>s+p.localReserve,0),getAveragePosition:()=>cells[0].pos});
  const a=animal(0,cell(10,1,9),cell(20,0,9));
  const b=animal(3,cell(22,1,7),cell(12,0,5),cell(30,1,8));
  const c=animal(4,cell(32,0,6));
  const pass=new ClaspPass(),grid={},living=new Map([[0,a],[3,b],[4,c]]);
  const baby=id=>({...animal(id,cell(55+id,0,4)),parentBodyId:0,observation:{tick:2}});
  a.reproduce=function(){this.creatureEnergy-=9;return [baby(5),baby(6)]};
  const w={tick:1,seed:1,scale:1,rules:158,births:0,deaths:0,living,population:[a,b,c],
    state:{spatialGrid:grid,claspPass:pass},clasps:pass.rows,step(){
      this.tick++;
      const direct=a.reproduce();
      for(const body of living.values())circulate(body,{},true);
      solve();
      for(const child of [...direct,baby(7)]){
        this.births++;
        this.population.push(child);
        living.set(child.id,child);
      }
    }};
  function solve(){pass.finish(w.state,{EVOLUTION_RULES:w.rules,WORLD_WIDTH:100,WORLD_HEIGHT:100},1/60)}
  pass.consider(a,a.massPoints[0],b,b.massPoints[1]);
  pass.consider(a,a.massPoints[1],b,b.massPoints[0]);
  pass.consider(b,b.massPoints[2],c,c.massPoints[0]);
  solve();
  return {w,a,b,grid,pass};
}

const run=(f,mode,opts={})=>gripBirth(f.w,{parent:0,partner:3,mode,parallel:false,...opts});
async function trials(){
  const results={};
  for(const mode of ['actual','repeat','late','half','lateGrant','lateOverhead','skip'])
    results[mode]=await run(fixture(),mode==='repeat'?'actual':mode);
  return results;
}

test('same brood and liquid debt, isolated from other admissions and third-party transfers',async()=>{
  const result=await trials();
  const r=birthReport(result);
  assert.deepEqual(r.children,[5,6]);
  assert.deepEqual(r.sites,[{parent:1,partner:2},{parent:2,partner:1}]);
  assert.equal(result.actual.external.length,1);
  assert.deepEqual(r.flows.actual.map(Math.sign),[-1,-1]);
  assert.deepEqual(r.flows.late.map(Math.sign),[1,1]);
  assert.equal(r.delayedMatchesSkip,true);
  assert.deepEqual(['actual','late','half','lateGrant','lateOverhead'].map(k=>result[k].draw.deferred),[0,9,4.5,8,1]);
  assert.equal(result.skip.totals[0],1);
  const bare=fixture(),instrumented=fixture();
  bare.w.step();
  await run(instrumented,'actual');
  assert.deepEqual(instrumented.w.clasps,bare.w.clasps);
  assert.deepEqual(instrumented.w.population.map(b=>b.creatureEnergy),bare.w.population.map(b=>b.creatureEnergy));
});

test('reject changes in repeat, site, payment or child, but allow a real difference from skipping the birth',async()=>{
  const rows=await trials();
  for(const alter of [
    x=>x.repeat.tick++,
    x=>x.actual.child.pop(),
    x=>x.late.rows[1].i++,
    x=>x.half.rows[0].flow+=.1,
    x=>x.lateGrant.paid[0].energy++,
    x=>x.lateOverhead.child[0].x++,
  ]){
    const x=structuredClone(rows);
    alter(x);
    assert.throws(()=>birthReport(x));
  }
  rows.skip.external[0].flow+=.001;
  assert.equal(birthReport(rows).delayedMatchesSkip,false);
});

test('requires a real admission and keeps hooks scoped even on failure',async()=>{
  for(const mode of ['actual','late']){
    const f=fixture(), original=f.a.reproduce;
    await run(f,mode);
    assert.equal(f.a.reproduce,original);
    assert.equal(Object.hasOwn(f.pass,'finish'),false);
    assert.equal('omitExchange' in f.grid,false);
  }
  for(const fail of [()=>[],()=>{throw Error('placement')}]) {
    const f=fixture();
    f.a.reproduce=fail;
    await assert.rejects(run(f,'actual'),/direct birth|placement/);
    assert.equal(f.a.reproduce,fail);
    assert.equal(Object.hasOwn(f.pass,'finish'),false);
    assert.equal('omitExchange' in f.grid,false);
  }
  const f=fixture();
  await assert.rejects(run(f,'late',{partner:0}),/living pair/);
  await assert.rejects(run(f,'late',{partner:4}),/grip/);
  f.grid.omitExchange=()=>true;
  await assert.rejects(run(f,'late'),/Existing/);
});

test('a birth can reverse the pore restriction on unchanged anatomy, even completely closing one direction',async()=>{
  const runs={};
  for(const mode of ['actual','repeat','late','half','lateGrant','lateOverhead','skip']){
    const f=fixture();
    f.w.rules=168;
    for(const b of f.w.population)for(const p of b.massPoints)p.poreBias=p.washBias=0;
    f.b.massPoints[1].poreBias=-.75;
    f.b.massPoints[0].poreBias=-1;
    runs[mode]=await run(f,mode==='repeat'?'actual':mode);
  }
  const r=birthReport(runs);
  assert.deepEqual(r.gates.actual.map(x=>x.factor),[.25,0]);
  assert.deepEqual(r.gates.late.map(x=>x.factor),[1,1]);
  assert.equal(Math.abs(r.flows.actual[1]),0);
  for(const alter of [
    x=>x.late.preExchange[0].gate=.25,x=>x.late.preExchange[1].base=2,
    x=>x.half.preExchange[0].bias[0]=.1,x=>x.half.preExchange[1].fill[0]=1,
    x=>x.lateGrant.rows[0].conductance+=.1,
  ]){
    const bad=structuredClone(runs);alter(bad);assert.throws(()=>birthReport(bad));
  }
});
