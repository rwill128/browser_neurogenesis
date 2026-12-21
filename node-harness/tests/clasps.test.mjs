import assert from 'node:assert/strict';
import test from 'node:test';
import { ClaspPass, exchange, pull, recognition, scrub, RECIPROCAL_CLEANING_RULES } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const config={WORLD_WIDTH:100,WORLD_HEIGHT:100};
const near=(u,v)=>assert.ok(Math.abs(u-v)<1e-10,u+' vs '+v);
function site(x,amount=8){
  return {pos:{x,y:10},prevPos:{x,y:10},radius:1,invMass:1,localReserve:amount,
    preference:.1,signature:.1,selectivity:1,adhesion:0,permeability:1};
}
function body(id,p){
  return {id,massPoints:[p],currentMaxEnergy:10,creatureEnergy:p.localReserve,energyCostFromBaseNodes:0};
}
function fixture(rules) {
  const p=site(99),q=site(1,2),a=body(0,p),b=body(1,q);
  p.adhesion=.8;
  const grid={},pass=new ClaspPass(),living=new Map([[a.id,a],[b.id,b]]);
  const settings={...config,EVOLUTION_RULES:rules};
  const step=()=>pass.finish({spatialGrid:grid},settings,1/60);
  const touch=()=>{pass.consider(a,p,b,q);step()};
  return {a,b,p,q,pass,touch,step,grid,living};
}

test('contact requires a real candidate and a receptive active tip, even across a seam',()=>{
  const {p,q,pass,step,touch}=fixture();
  step();assert.equal(pass.rows.length,0);
  q.pos.x=q.prevPos.x=1.2;
  touch();assert.equal(pass.rows.length,0);
  q.pos.x=q.prevPos.x=1;
  p.canBeGrabber=true;
  touch();assert.equal(pass.rows.length,0);
  p.isGrabbing=true;p.reefContact={gripped:true};
  touch();assert.equal(pass.rows.length,0);
  p.reefContact=null;q.signature=.6;
  touch();assert.equal(pass.rows.length,0);
  p.selectivity=0;
  touch();assert.equal(pass.rows.length,1);
  near(pass.rows[0].flow,.24);
  step();assert.equal(pass.rows[0].age,2);
  p.isGrabbing=false;step();assert.equal(pass.busy.size,0);
});

test('local gradient reverses across unequal cells, respects storage and leaves food ledgers alone',()=>{
  const {a,b,p,q}=fixture();
  a.currentMaxEnergy=80;
  near(exchange(a,p,b,q,.08),-.08*.1/(1/80+1/10));
  near(a.creatureEnergy+b.creatureEnergy,10);
  near(p.localReserve,a.creatureEnergy);near(q.localReserve,b.creatureEnergy);
  b.currentMaxEnergy=10;b.creatureEnergy=10;
  a.currentMaxEnergy=10;
  near(exchange(a,p,b,q,.08),0);
  assert.equal(a.energyGainedFromEating,undefined);
  for(const sealed of ['p','q']){
    const {p,q,touch,pass}=fixture();
    (sealed==='p'?p:q).permeability=0;
    touch();assert.equal(pass.rows.length,1);near(pass.rows[0].flow,0);
  }
});

test('a marker can be mimicked or masked by local dye, while gray has no effect',()=>{
  const {p,q}=fixture();
  const f={scaleX:1,scaleY:1,IX:()=>0,densityR:[80],densityG:[0],densityB:[0]};
  p.preference=0;q.signature=.5;
  near(recognition(p,q),0);near(recognition(p,q,f),80/88);
  q.signature=.999;near(recognition(p,q),.998);
  f.densityR[0]=0;f.densityG[0]=f.densityB[0]=80;
  near(recognition(p,q,f),.998*8/88);
  f.densityR[0]=80;near(recognition(p,q,f),.998);
  p.selectivity=0;near(recognition(p,q,f),1);
});

test('stretched grip pulls along the link, conserves momentum and can peel without a kick',()=>{
  const {p,q}=fixture();
  q.invMass=.25;
  assert.ok(pull(p,q,1,2,0,2)>=0);near(p.prevPos.x,p.pos.x);
  const t=pull(p,q,1,2.5,0,2);
  assert.ok(t>0&&t<1);assert.ok(p.prevPos.x<p.pos.x);
  near((p.pos.x-p.prevPos.x)+4*(q.pos.x-q.prevPos.x),0);
  near(p.prevPos.y,p.pos.y);near(q.prevPos.y,q.pos.y);
  assert.ok(p.pressureX>0&&q.pressureX<0);
  q.prevPos.y-=1;
  const before=[p.prevPos.x,q.prevPos.x];
  assert.equal(pull(p,q,1,2.5,0,2),-1);
  assert.deepEqual([p.prevPos.x,q.prevPos.x],before);
});

test('one partner per site, renumber after growth, break on missing tissue or death',()=>{
  const {a,b,p,q,pass,step,grid}=fixture(),r=site(1);
  pass.consider(a,p,b,q);pass.consider(a,p,body(3,r),r);step();
  assert.equal(pass.rows.length,1);assert.equal(pass.busy.size,2);
  const prior=pass.rows[0];
  a.massPoints.unshift(site(95));step();
  assert.equal(pass.rows[0].i,1);assert.equal(pass.rows[0],prior);
  let ended;
  grid.observeUnclasp=row=>ended=row;
  a.massPoints.pop();step();
  assert.equal(ended,prior);assert.equal(pass.rows.length,0);assert.equal(pass.busy.size,0);
  a.massPoints.push(p);pass.consider(a,p,b,q);step();
  b.isUnstable=true;step();assert.equal(pass.links.length,0);
});

test('paid cleaning lowers partner loads in proportion without creating stock or spending another cell',()=>{
  const {a,p,q}=fixture();
  p.cleaning=1;p.localReserve=.01;
  Object.assign(q,{venomLoad:.2,dyeLoad:.4,toxinLoad:.2,fouling:.2,venomStock:.5});
  near(scrub(a,p,q,1,1/60),.005);near(a.creatureEnergy,7.99);near(a.energyCostFromBaseNodes,.01);
  near(q.dyeLoad,.398);near(q.fouling,.199);near(q.venomLoad,.199);near(q.toxinLoad,.199);
  near(q.localReserve,2);near(q.venomStock,.5);near(scrub(a,p,q,1,1/60),0);
  p.localReserve=7.99;near(scrub(a,p,q,0,1/60),0);
});

function matchedCleaners(rules,swap=false){
  const f=fixture(rules),{a,p,b,q}=f;
  q.localReserve=b.creatureEnergy=a.creatureEnergy;
  for(const cell of [p,q])Object.assign(cell,{cleaning:1,adhesion:1,dyeLoad:.4});
  if(swap)[a.id,b.id]=[b.id,a.id];
  return f;
}

test('legacy grips retain the second cleaner’s same-tick advantage and resulting transfer',()=>{
  for(const rules of [155,156,157]){
    const {touch,pass}=matchedCleaners(rules);
    touch();
    const r=pass.rows[0];
    near(r.scrubA,.01);near(r.scrubB,.01025);
    near(r.flow,-.00002);
  }
});

test('equally supplied reciprocal cleaners never manufacture a transfer when IDs break a tie',()=>{
  for(const swap of [false,true]){
    const {a,p,b,q,pass,touch,step}=matchedCleaners(RECIPROCAL_CLEANING_RULES,swap);
    touch();
    const r=pass.rows[0];
    near(r.scrubA,.01);near(r.scrubB,.01);
    for(let t=1;t<32;t++){
      assert.equal(p.dyeLoad,q.dyeLoad);
      assert.equal(r.forward,0);assert.equal(r.backward,0);
      assert.equal(p.localReserve,q.localReserve);
      near(a.creatureEnergy+a.energyCostFromBaseNodes,8);
      near(b.creatureEnergy+b.energyCostFromBaseNodes,8);
      step();
    }
    near(p.dyeLoad,0);near(r.cleanA,.4);near(r.cleanB,.4);
    near(p.localReserve,7.2);near(q.localReserve,7.2);
  }
});

test('changing the initiating cell reverses the signed flow while preserving physical work on mixed loads',()=>{
  function run(reverse){
    const {a,b,p,q,pass,touch,step,grid}=fixture(RECIPROCAL_CLEANING_RULES);
    Object.assign(p,{adhesion:reverse?0:1,cleaning:.8,dyeLoad:.4,venomLoad:.1,localPower:.9});
    Object.assign(q,{adhesion:reverse?1:0,cleaning:.5,fouling:.2,toxinLoad:.3});
    touch();
    const r=pass.rows[0];
    const pWork=.02*.8*.5*.9, qWork=.02*.5*.8*.7;
    near(a.energyCostFromBaseNodes,2*pWork);
    near(b.energyCostFromBaseNodes,2*qWork);
    near(p.dyeLoad+p.venomLoad,.5-qWork);
    near(q.toxinLoad+q.fouling,.5-pWork);
    near(p.localReserve+q.localReserve,10-2*(pWork+qWork));
    assert.equal(r.a,reverse?b.id:a.id);
    const flow=r.flow;
    grid.omitCleaning=()=>true;
    step();
    assert.equal(r.scrubA,0);assert.equal(r.scrubB,0);
    near(a.energyCostFromBaseNodes,2*pWork);near(b.energyCostFromBaseNodes,2*qWork);
    return {flow,p,q};
  }
  const first=run(false),second=run(true);
  assert.ok(first.flow>0);assert.equal(first.flow,-second.flow);
  for(const k of ['p','q'])assert.equal(first[k].localReserve,second[k].localReserve);
});

test('invalid endpoint, impossible flow, double attachment, age or nonfinite values fail closed',()=>{
  const {pass,touch,living}=fixture();touch();
  const row=pass.rows[0];
  const restore=(...rows)=>new ClaspPass().restore(rows,living,1,x=>assert.ok(x),100,100);
  restore(row);
  for(const patch of [{a:1},{b:7},{i:2},{j:-1},{age:2},{forward:0},{flow:NaN},{tension:1.1},{match:-.1}])
    assert.throws(()=>restore({...row,...patch}));
  assert.throws(()=>restore(row,row));
  assert.throws(()=>restore({...row,conductance:.09}));
  living.get(row.b).massPoints[0].pos.x=15;
  assert.throws(()=>restore(row));
});

test('fresh Archipelago saves a physical grip and continues with identical state and ledger',async()=>{
  const w=await createBasin({seed:1321,habitat:'archipelago',scale:2,rules:155,gpu:false,controller:'adaptive'});
  let restored;
  try {
    while(!w.clasps.length && w.tick<600)w.step();
    assert.ok(w.clasps.length);
    restored=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
    assert.deepEqual(w.clasps,restored.clasps);
    assert.equal(await digest(w),await digest(restored));
    for(let i=0;i<24;i++){w.step();restored.step();assert.deepEqual(w.clasps,restored.clasps)}
    assert.equal(await digest(w),await digest(restored));
  } finally {w.dispose();restored?.dispose()}
});

test('film follows the same two animals across a seam and separates both directions even on one tick',async()=>{
  const {gripMeter}=await import('../../sim-server/public/observatory/claspFilm.mjs');
  const world={width:100,height:100,rules:155,tick:7,living:new Map([[1,{getAveragePosition:()=>({x:99,y:40})}],
    [2,{getAveragePosition:()=>({x:3,y:52})}]]),clasps:[{a:1,b:2,flow:.2},{a:2,b:1,flow:.1},{a:2,b:3,flow:4}]};
  const meter=gripMeter(world,1,2);
  assert.deepEqual(meter.center(),{x:101,y:46});
  const first=meter.observe();near(first.out,.2);near(first.back,.1);
  world.tick++;world.clasps[0].flow=-.3;
  const second=meter.observe();near(second.sent,.2);near(second.received,.5);
  near(first.links[0].flow,.2);
  world.tick++;world.clasps=[];world.living.delete(1);
  const last=meter.observe();near(last.sent,.2);near(last.received,.5);
  assert.equal(last.links.length,0);
  world.tick+=2;assert.throws(()=>meter.observe());
});
