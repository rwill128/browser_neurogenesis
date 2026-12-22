import assert from 'node:assert/strict';
import test from 'node:test';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {gripBalance} from '../../sim-server/public/full-sim/js/engine/gripBalance.mjs';
import {packClasp,readClasps,inspectBalances,readBalances} from '../../sim-server/public/observatory/claspState.mjs';
import {startRecoilHistory,stopRecoilHistory} from '../../sim-server/public/observatory/recoilHistory.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {balanceCard,motorPartner,workingPartner} from '../../sim-server/public/observatory/gripBalanceView.mjs';
import {claspMatch,claspIndex} from '../../sim-server/public/observatory/claspView.mjs';

function grip(){
  const point=(x,energy)=>({pos:{x,y:0},prevPos:{x,y:0},radius:1,invMass:1,localReserve:energy,adhesion:0,
    preference:.2,signature:.2,selectivity:0,permeability:1,nodeType:2,poreBias:0,washBias:0});
  const body=(id,p)=>({id,massPoints:[p],currentMaxEnergy:100,creatureEnergy:p.localReserve,energyCostFromBaseNodes:0});
  const p=point(0,80),q=point(2,40);
  p.adhesion=.5;p.cleaning=1;p.nodeType=0;p.poreBias=-.6;
  q.dyeLoad=.2;
  const a=body(0,p),b=body(1,q),pass=new ClaspPass();
  const w={tick:0,rules:168,living:new Map([[0,a],[1,b]]),clasps:pass.rows};
  const step=()=>{
    pass.consider(a,p,b,q);
    pass.finish({spatialGrid:{surfaceTick:++w.tick}},{WORLD_WIDTH:100,WORLD_HEIGHT:100,EVOLUTION_RULES:w.rules},1/60);
    return w.clasps[0];
  };
  return {a,b,p,q,pass,w,step};
}
test('The observed reserves include the correct wash debit and precede transfer',()=>{
  const {a,b,p,q,w,step}=grip();
  p.radius=1.2;q.radius=.9;
  const row=step(),s=gripBalance(row,w.tick);
  assert.equal(s.strength,.5);
  assert.equal(s.a,(80-s.paidA)/100);
  assert.equal(s.b,.4);
  assert.equal(s.restriction,.6);
  assert(s.paidA>0&&s.paidB===0);
  assert.equal(s.paidA,2*row.scrubB*(q.radius*q.radius));
  assert.equal(a.creatureEnergy,80-s.paidA-row.flow);
  assert.equal(b.creatureEnergy,40+row.flow);
  assert.equal(workingPartner(w.clasps,0,true),1);
  assert.equal(workingPartner(w.clasps,1,false),undefined);
  assert.match(balanceCard(w,row,1),/Chloroplast 1.*Energy received.*Fang 1.*Wash −.*60.0% reduction/);
  const ix=claspIndex(w);
  assert.equal(claspMatch(w,a,'claspWashOut',ix),true);
  assert.equal(claspMatch(w,b,'claspWashIn',ix),false);
  p.localReserve=a.creatureEnergy=10;
  step();
  assert.equal(claspMatch(w,a,'claspWashIn',ix),true);
  assert.equal(claspMatch(w,a,'claspWashOut',ix),false);
  assert.equal(gripBalance(row,w.tick).restriction,0);
});
test('The same tick and direction must use the same link, including when a second cell initiated',()=>{
  const r={a:7,b:4,scrubA:.02,scrubB:0,flow:0};
  const x={a:4,b:7,scrubA:0,scrubB:0,flow:.03};
  assert.equal(workingPartner([r,x],4,true),undefined);
  r.flow=-.02;
  assert.equal(workingPartner([r,x],4,true),7);
  assert.equal(workingPartner([r,x],4,false),undefined);
  assert.equal(workingPartner([r,x],7,false),undefined);
  assert.equal(workingPartner([r,x],0,true),undefined);
  r.scrubB=.01;
  assert.equal(workingPartner([r,x],7,false),4);
});
test('The observation stays out of saves, cannot leak across ticks, and freezes into a viewing packet',()=>{
  const {p,q,w,step}=grip(),row=step();
  const copy=packClasp(row,w.tick,false);
  const saved=JSON.parse(JSON.stringify(row));
  assert.equal(gripBalance(saved,w.tick),undefined);
  assert.equal(balanceCard(w,saved,0),'');
  assert.equal(gripBalance(row,0),undefined);
  const old={...w};
  assert.deepEqual(readClasps([copy],w,2),[copy]);
  const snapshot=structuredClone(copy);
  p.adhesion=.7;
  step();
  assert.deepEqual(copy,snapshot);
  assert.equal(balanceCard(w,copy,0),'');
  assert.match(balanceCard(old,copy,0),/0.5000/);
  assert.match(balanceCard(w,row,0),/0.7000/);
  q.dyeLoad=.1;
  for(const fields of [{strength:.035},{strength:2},{tick:w.tick},{a:NaN},{a:0},{b:-1},
    {paidB:1},{paidA:0},{restriction:1},{restriction:null}]){
    assert.throws(()=>readClasps([{...copy,balance:{...copy.balance,...fields}}],old,2),/grip balance/);
  }
});
test('Two nearly closed pores can still conduct when their combined restriction rounds to one',()=>{
  const {p,q,w,step}=grip();
  p.poreBias=-1+1e-9;
  q.poreBias=1-1e-9;
  const packet=packClasp(step(),w.tick,false);
  assert.equal(packet.balance.restriction,1);
  assert(packet.conductance>0);
  assert.deepEqual(readClasps([packet],w,2),[packet]);
});
test('Closed pores can coexist with washing and a previously active grip can end',()=>{
  const {p,w,step}=grip();
  p.permeability=0;
  const row=step();
  assert.equal(row.flow,0);
  assert.match(balanceCard(w,row,0),/Wash −.*No flow.*No open path/);
  assert.equal(workingPartner(w.clasps,0,false),undefined);
  const packet=packClasp(row,w.tick,false);
  assert.deepEqual(readClasps([packet],w,2),[packet]);
  p.adhesion=.035;
  assert.equal(step(),undefined);
  assert.equal(balanceCard(w,row,0),'');
});

test('A paused selection sends just that pair and requires both physical endpoints in that frame',()=>{
  const {w,step}=grip(),row=step();
  const sparse=packClasp(row,w.tick,false,false);
  assert.equal(sparse.balance,undefined);
  const display={...w,clasps:[sparse]};
  const detail={id:0,gripBalances:inspectBalances(w,0)};
  assert.equal(inspectBalances(w,7),undefined);
  assert.equal(balanceCard(display,sparse,0),'');
  display.gripBalances=readBalances(display,detail);
  assert.equal(balanceCard(display,sparse,0),balanceCard(w,row,0));
  assert.throws(()=>readBalances(display,{...detail,id:3}),/subject/);
  for(const changes of [{b:9},{j:2},{age:100},{scrubB:0},{flow:-1}]){
    assert.throws(()=>readBalances({...display,clasps:[{...sparse,...changes}]},detail),/detail/);
  }
  step();
  assert.equal(detail.gripBalances[0][5].tick,w.tick-1);
  assert.throws(()=>readBalances({...display,tick:w.tick},detail),/detail/);
});

test('the receiving jet can be on either end, and a nearby transfer does not count',()=>{
  const body={id:4,massPoints:[{nodeType:N.JET},{nodeType:N.EATER},{nodeType:N.SWIMMER}]};
  const atA={a:4,i:0,b:7,j:1,flow:-.2};
  const atB={a:0,i:1,b:4,j:2,flow:.3};
  const mouth={...atA,i:1,flow:-70};
  const w={rules:168,clasps:[atA,atB,mouth]};
  const ix=claspIndex(w);
  assert.equal(motorPartner(w.clasps,body),0);
  assert(claspMatch(w,body,'claspMotorIn',ix));
  assert.equal(motorPartner([atB,atA,mouth],body),0);
  atB.flow=.2;
  assert.equal(motorPartner(w.clasps,body),0);
  atB.flow=-.3;
  assert.equal(motorPartner(w.clasps,body),7);
  atA.flow=0;
  assert.equal(motorPartner(w.clasps,body),undefined);
  assert(!claspMatch(w,body,'claspMotorIn',ix));
  assert.equal(motorPartner([atB],{id:7}),undefined);
});

test('the previous transfer stays on the physical motor as slots shift and the flow reverses',()=>{
  const {a,b,p,q,w,step}=grip();
  q.nodeType=N.JET;
  const spatialGrid={};
  w.state={simulationStep:0,spatialGrid};
  a.spatialGrid=b.spatialGrid=spatialGrid;
  assert(startRecoilHistory(w));
  const row=step(), first=row.flow;
  assert(first>0);
  const packet=()=>packClasp(row,w.tick,false,true,w);
  assert.equal(packet().balance.motor,undefined);
  w.state.simulationStep=2;
  spatialGrid.observeRecoil(b,q,3,4,1,0,0,.1,.1);
  b.massPoints.unshift({nodeType:N.JET});
  p.localReserve=a.creatureEnergy=20;
  b.creatureEnergy=q.localReserve=70;
  step();
  assert.equal(row.j,1);
  assert(row.flow<0);
  const packed=packet(),expected={flow:first,impulse:5};
  assert.deepEqual(packed.balance.motor,expected);
  assert.deepEqual(inspectBalances(w,b.id)[0][5].motor,expected);
  assert.equal(packClasp(row,w.tick,false,false,w).balance,undefined);
  assert.deepEqual(readClasps([packed],w,3),[packed]);
  for(const change of [{impulse:-1},{impulse:NaN},{flow:0},{flow:Infinity},{flow:10+first}]){
    const bad=structuredClone(packed);
    Object.assign(bad.balance.motor,change);
    assert.throws(()=>readClasps([bad],w,3),/grip balance/);
  }
  for(const selected of [a,b]){
    assert.match(balanceCard(w,packed,selected.id),/#1 · Jet 2.*Received last tick.*5.000 impulse/);
    assert.equal(balanceCard(w,packed,selected.id),balanceCard(w,row,selected.id));
  }
  stopRecoilHistory(w);
  assert.equal(packet().balance.motor,undefined);
  assert(!JSON.stringify(row).includes('impulse'));
});

test('distinguish zero push from missing observations and ignore pushes of other cells',()=>{
  const {b,q,w,step}=grip();
  q.nodeType=N.SWIMMER;
  w.state={simulationStep:0,spatialGrid:{}};
  b.spatialGrid=w.state.spatialGrid;
  const row=step();
  w.state.simulationStep=1;
  assert(startRecoilHistory(w));
  assert(!balanceCard(w,row,1).includes('Received last tick'));
  w.state.simulationStep=2;
  b.spatialGrid.observeRecoil(b,{},2,1,0,0,0,1,1);
  step();
  assert.match(balanceCard(w,row,1),/Swimmer 1.*Push this tick.*None/);
  const copy=packClasp(row,w.tick,false,true,w);
  assert.equal(copy.balance.motor.impulse,0);
  w.state.simulationStep++;
  step();
  assert.equal(balanceCard(w,copy,1),'');
  stopRecoilHistory(w);
});

test('a paused wash and a recording keep both surfaces when the next solver tick reuses the same grip',()=>{
  const {w,step,p,q}=grip();
  q.cleaning=.75;p.venomLoad=.12;p.toxinLoad=.2;p.fouling=.1;
  const row=step(),copy=packClasp(row,w.tick,false);
  const detail={id:1,gripBalances:inspectBalances(w,1)};
  const frozen={...w,clasps:[copy]};
  const expected=structuredClone([copy,detail]);
  const read=readBalances(frozen,detail).get(copy);
  assert.deepEqual(read,copy.balance);
  assert.notEqual(read.washA.before,copy.balance.washA.before);
  assert.notEqual(read.washB.after,copy.balance.washB.after);
  assert.ok(read.washA.before[2]>read.washA.after[2]);
  assert.ok(read.washB.before[0]>read.washB.after[0]);
  const html=balanceCard(frozen,copy,1);
  assert.match(html,/Cleaning this tick/);
  for(const k of ['Venom','Dye','Toxin','Mucus'])assert.match(html,new RegExp(k+' on '));
  step();
  assert.deepEqual([copy,detail],expected);
  assert.equal(balanceCard(frozen,copy,1),html);
  assert.equal(balanceCard(w,copy,1),'');
});

test('a damaged wash reading cannot assign a load, debit or activity to the other side',()=>{
  const {w,step,q}=grip();
  q.fouling=.1;
  const row=packClasp(step(),w.tick,false);
  const patch=row.balance.washA;
  assert.ok(readClasps([row],w,2));
  // A genuine earlier recording lacks these optional fields.
  const old=structuredClone(row);
  delete old.balance.washA;
  assert.ok(readClasps([old],w,2));
  assert.doesNotMatch(balanceCard(w,old,1),/Cleaning this tick/);
  for(const fields of [{local:0},{match:0},{activity:0},{activity:NaN},{local:-1},{match:1.1},
    {before:[0,0,.2]},{after:[0,0,.25,.05]},{before:Array(4)}, {after:[0,0,.18,.1]},
    {before:[0,0,0,0],after:[0,0,0,0]}]){
    const bad={...row,balance:{...row.balance,washA:{...patch,...fields}}};
    assert.throws(()=>readClasps([bad],w,2),/grip balance/);
    assert.throws(()=>readBalances(w,{id:1,gripBalances:[[0,0,1,0,1,bad.balance]]}),/balance detail/);
  }
});

test('the passive partner can have the cleaning patch, and incoming energy cannot run it retroactively',()=>{
  const {w,step,p,q}=grip();
  p.cleaning=0;p.dyeLoad=.2;q.dyeLoad=0;q.cleaning=1;
  q.localReserve=0;
  const row=step();
  assert.ok(q.localReserve>0);
  const first=balanceCard(w,row,0);
  assert.match(first,/Cleaning this tick.*#1 · .*→ #0 .*No local energy.*Dye on .*20.00%/);
  assert.doesNotMatch(first,/Washed/);
  assert.match(balanceCard(w,step(),1),/Washed/);
  p.dyeLoad=0;
  assert.match(balanceCard(w,step(),1),/Surface clean/);
  p.dyeLoad=.2;q.dyeLoad=.9;
  assert.match(balanceCard(w,step(),0),/0% active.*Cleaner inactive/);
});

test('a small but nonzero reserve does not display as empty',()=>{
  const {p,w,step}=grip();
  p.localReserve=.0136;p.cleaning=0;
  assert.match(balanceCard(w,step(),0),/&lt;0.1%/);
});
