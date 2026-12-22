import assert from 'node:assert/strict';
import test from 'node:test';
import { ClaspPass, scrub } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { RESPONSE_FIELDS, copyResponse, mutateResponse, seedResponse, validResponse,
  washGate, poreGate } from '../../sim-server/public/full-sim/js/classes/membraneResponse.mjs';

function join(A={},B={},rules=162,reverse=false){
  const cell=(x,localReserve)=>({pos:{x,y:5},prevPos:{x,y:5},radius:1,invMass:1,nodeType:2,localReserve,
    adhesion:1,signature:.25,preference:.25,selectivity:1,permeability:1,cleaning:0,poreBias:0,washBias:0});
  const body=(id,p)=>({id,massPoints:[p],currentMaxEnergy:10,creatureEnergy:p.localReserve,energyCostFromBaseNodes:0});
  const p=Object.assign(cell(1,8),A),q=Object.assign(cell(3,2),B),a=body(0,p),b=body(1,q);
  const grid={},pass=new ClaspPass();
  if(reverse)pass.consider(b,q,a,p);else pass.consider(a,p,b,q);
  pass.finish({spatialGrid:grid},{EVOLUTION_RULES:rules,WORLD_WIDTH:10,WORLD_HEIGHT:10},1/60);
  const row=pass.rows[0];
  for(const [body,site] of [[a,p],[b,q]])assert.equal(site.localReserve,body.creatureEnergy);
  return {a,p,b,q,row};
}

test('pore rectification limits a passive transfer at either endpoint without creating energy',()=>{
  const basis=join();
  assert.equal(basis.row.flow,.08*(8/10-2/10)/.2);
  assert.deepEqual(basis,join({},{},161));
  for(const [left,right,f] of [[1,-1,1],[-1,0,0],[0,1,0],[-.5,.25,.375]]){
    const {a,p,b,q,row}=join({poreBias:left},{poreBias:right});
    assert.equal(poreGate(a,p,b,q),f);
    assert.equal(poreGate(b,q,a,p),f);
    assert.equal(row.conductance,.08*f);
    assert.ok(Math.abs(row.flow-f*basis.row.flow)<1e-14);
    assert.equal(a.creatureEnergy+b.creatureEnergy,10);
    assert.ok(a.creatureEnergy>=b.creatureEnergy);
    assert.equal(join({poreBias:left,permeability:0},{poreBias:right}).row.flow,0);
  }
  assert.equal(join({poreBias:-1},{poreBias:1},161).row.flow,basis.row.flow);
});

test('a wash can reverse the gradient before transfer and change which pore is limiting',()=>{
  const p={localReserve:5.01,cleaning:1},q={localReserve:5,dyeLoad:.3};
  const ordinary=join(p,q);
  assert.ok(ordinary.row.flow<0);
  const closed=join({...p,poreBias:1},q);
  assert.equal(closed.row.flow,0);
  assert.equal(closed.row.conductance,0);
  assert.equal(closed.row.scrubB,ordinary.row.scrubB);
  assert.equal(closed.a.energyCostFromBaseNodes,2*closed.row.scrubB);
  const open=join({...p,poreBias:-1},q);
  assert.equal(open.row.flow,ordinary.row.flow);
});

test('two secretions respond to separate local supply, preserve reciprocal pricing and stay bounded',()=>{
  const p={localReserve:7.5,cleaning:1,dyeLoad:.5,washBias:1};
  const q={localReserve:7.5,cleaning:1,dyeLoad:.5,washBias:-1};
  const r=join(p,q);
  assert.deepEqual(r,join(p,q,162,true));
  const ref=join(p,q,161);
  assert.equal(r.row.scrubB/ref.row.scrubB,.75);
  assert.equal(r.row.scrubA/ref.row.scrubA,.25);
  assert.equal(washGate(r.a,{...p,localReserve:11}),1);
  assert.equal(washGate(r.b,{...q,localReserve:11}),0);
  assert.equal(scrub(r.b,{...q,localReserve:0},p,1,1/60),0);
  for(const {row,a,b} of [r,ref])
    assert.ok(Math.abs(a.creatureEnergy+b.creatureEnergy+2*(row.scrubA+row.scrubB)-15)<1e-12);
});

test('mirrors can inherit an explicit neutral response and mutation preserves other streams',()=>{
  const bp=[{frameSite:1},{frameSite:-1},{frameSite:2,poreBias:0,washBias:0}];
  const body={id:27,blueprintPoints:bp,massPoints:[{},{},{}]};
  seedResponse(body,1401);
  assert.ok(bp.every(validResponse));
  for(const k of RESPONSE_FIELDS)assert.equal(bp[0][k],bp[1][k]);
  assert.equal(bp[2].poreBias,0);assert.equal(bp[2].washBias,0);
  for(let i=0;i<3;i++)copyResponse(body.massPoints[i],bp[i]);
  const before=structuredClone(body),stream=organismDraws(456);
  const r=stream.fertilize(65,3080),other=organismDraws(456).fertilize(65,3080);
  mutateResponse(body,3,r.response);
  assert.equal(r(),other());assert.equal(r.clasp(),other.clasp());
  assert.ok(bp.every(validResponse));
  assert.notDeepEqual(body,before);
  for(let i=0;i<3;i++)for(const k of RESPONSE_FIELDS)assert.equal(body.massPoints[i][k],bp[i][k]);
  mutateResponse(before,3,stream.fertilize(65,3080).response);
  assert.deepEqual(body,before);
});

test('both directions of pollen crossover move signed biases with the surface at a homologous site',()=>{
  const frame=value=>({blueprintPoints:[{policyLocus:'locus/2/0',nodeType:1,permeability:.6,
    poreBias:value,washBias:-value}],blueprintSprings:[]});
  for(const value of [.7,-.3]){
    const a=frame(value),b=frame(-value);
    const received=copyTract(a,b,()=>0).blueprintPoints[0];
    assert.equal(received.poreBias,-value);
    assert.equal(received.washBias,value);
    assert.equal(a.blueprintPoints[0].poreBias,value);
  }
});

test('admitting founders preserves all older traits and the main draw stream',async t=>{
  const basin=async rules=>{
    const w=await createBasin({seed:1337,scale:2,rules,gpu:false,controller:'adaptive'});
    t.after(()=>w.dispose());
    return w;
  };
  const old=await basin(161),fresh=await basin(162);
  assert.equal(fresh.checkpoint.rng.getState(),old.checkpoint.rng.getState());
  const signs=new Set();
  for(const b of fresh.population){
    const prior=old.living.get(b.id);
    const plan=structuredClone(b.blueprintPoints);
    for(const [i,p] of plan.entries()){
      assert.ok(validResponse(p));
      for(const key of RESPONSE_FIELDS){
        assert.equal(b.massPoints[i][key],p[key]);
        signs.add(Math.sign(p[key]));
        delete p[key];
      }
    }
    assert.deepEqual(plan,prior.blueprintPoints);
  }
  assert.equal(signs.size,3);
});
