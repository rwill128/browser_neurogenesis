import assert from 'node:assert/strict';
import test from 'node:test';
import { ClaspPass, recognition } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { gripBalance } from '../../sim-server/public/full-sim/js/engine/gripBalance.mjs';
import { tissueActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';

const dt=1/60;
const loads=p=>[p.venomLoad,p.toxinLoad,p.dyeLoad,p.fouling];
function fixture(rules=168) {
  const cell=(x,localReserve)=>({pos:{x,y:1},prevPos:{x,y:1},invMass:1,radius:1,adhesion:0,
    localReserve,selectivity:1,cleaning:1,permeability:1,poreBias:0});
  const body=(id,p)=>({id,massPoints:[p],currentMaxEnergy:10,creatureEnergy:p.localReserve,energyCostFromBaseNodes:0});
  const p={...cell(1,8),adhesion:.9,preference:.125,signature:.5,washBias:1,
    venomLoad:.3,toxinLoad:.1,dyeLoad:.08,fouling:.125};
  const q={...cell(3,4),preference:.25,signature:.25,washBias:-1,
    venomLoad:.11,toxinLoad:.2,dyeLoad:.04,fouling:.08};
  const a=body(0,p),b=body(1,q),pass=new ClaspPass(),grid={surfaceTick:0};
  function step(){
    grid.surfaceTick++;
    pass.consider(a,p,b,q);
    pass.finish({spatialGrid:grid},{WORLD_WIDTH:10,WORLD_HEIGHT:10,EVOLUTION_RULES:rules},dt);
    const [row]=pass.rows;
    assert(row);
    return {row,s:gripBalance(row,grid.surfaceTick)};
  }
  return {p,q,a,b,grid,step};
}

test('both payers use their own directional signal, regulation and opening activity',()=>{
  for(const swap of [false,true]){
    const {p,q,step}=fixture(162);
    if(swap){p.adhesion=0;q.adhesion=.9}
    const u=tissueActivity(p),v=tissueActivity(q),beforeP=loads(p),beforeQ=loads(q);
    const {row,s}=step();
    assert.equal(row.a,swap?1:0);
    const [x,y]=swap?[s.washB,s.washA]:[s.washA,s.washB];
    assert.deepEqual(x,{activity:u,local:8,match:.75*.8,before:beforeQ,after:loads(q)});
    assert.deepEqual(y,{activity:v,local:4,match:.5*.6,before:beforeP,after:loads(p)});
    assert(tissueActivity(p)>u&&tissueActivity(q)>v);
    assert.equal(swap?s.paidB:s.paidA,2*(1.2*dt*x.match*u));
    assert.equal(swap?s.paidA:s.paidB,2*(1.2*dt*y.match*v));
  }
});

test('distinguish a clean target, no energy, inactive tissue and a closed gate',()=>{
  for(const why of ['clean','empty','inactive','gate','marker']){
    const {p,q,b,step}=fixture();
    p.cleaning=0;
    if(why==='clean')p.venomLoad=p.toxinLoad=p.dyeLoad=p.fouling=0;
    if(why==='empty'){q.localReserve=0;b.massPoints.push({localReserve:4})}
    if(why==='inactive')q.dyeLoad=.8;
    if(why==='gate'){q.localReserve=b.creatureEnergy=10;assert(recognition(q,p)>0)}
    if(why==='marker')q.preference=0;
    const {s}=step();
    assert(!Object.hasOwn(s,'washA'));
    assert.equal(s.paidB,0);
    assert.deepEqual(s.washB.before,s.washB.after);
    assert.equal(s.washB.before.every(x=>!x),why==='clean');
    assert.equal(s.washB.local===0,why==='empty');
    assert.equal(s.washB.activity===0,why==='inactive');
    assert.equal(s.washB.match===0,why==='gate'||why==='marker');
  }
});

test('snapshot each stroke before any later changes, reuse storage, clear omitted directions',()=>{
  const {step,p,grid}=fixture();
  let immediate;
  grid.recordWash=(body,cell,other,target)=>{
    if(target===p){immediate=loads(p);p.toxinLoad=0}
  };
  const {s,row}=step(),first=s.washA,buffer=first.before;
  assert.deepEqual(s.washB.after,immediate);
  assert.notDeepEqual(s.washB.after,loads(p));
  step();
  assert.equal(s.washA,first);
  assert.equal(first.before,buffer);
  grid.omitCleaning=()=>true;
  step();
  assert(!Object.hasOwn(s,'washA')&&!Object.hasOwn(s,'washB'));
  assert.equal(s.paidA+s.paidB,0);
  delete grid.omitCleaning;
  p.cleaning=0;
  step();
  assert(!Object.hasOwn(s,'washA')&&s.washB);
  assert.equal(gripBalance(row,1),undefined);
  assert.equal(gripBalance(JSON.parse(JSON.stringify(row)),4),undefined);
});

test('neutral regulated and legacy reciprocal cleaning agree on every saved field',()=>{
  const run=rules=>{
    const {p,q,a,b,step}=fixture(rules);
    p.washBias=q.washBias=0;
    const {s,row}=step();
    assert.equal(!!s,rules>=162);
    assert(!Object.hasOwn(row,'balance')&&!Object.hasOwn(row,'washA'));
    return JSON.stringify([row,a,b]);
  };
  assert.equal(run(161),run(162));
  assert.notEqual(run(157),run(161));
});
