import assert from 'node:assert/strict';
import test from 'node:test';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {gripBalance} from '../../sim-server/public/full-sim/js/engine/gripBalance.mjs';
import {packClasp,readClasps,inspectBalances,readBalances} from '../../sim-server/public/observatory/claspState.mjs';
import {balanceCard,workingPartner} from '../../sim-server/public/observatory/gripBalanceView.mjs';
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
