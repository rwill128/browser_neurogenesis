import assert from 'node:assert/strict';
import test from 'node:test';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { closingSpan } from '../../sim-server/public/full-sim/js/engine/closingSpan.mjs';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { finishSupport, linkPrice } from '../../sim-server/public/full-sim/js/engine/tipSupport.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { testSupport } from '../../scripts/test-tip-support.mjs';

const config = {
  EVOLUTION_RULES:160, GROWTH_DISTANCE_MIN:4, GROWTH_DISTANCE_MAX:9,
  WORLD_WIDTH:600, WORLD_HEIGHT:440, GRID_CELL_SIZE:24, BODY_REPULSION_RADIUS_FACTOR:1.65,
  NEW_EDGE_STIFFNESS_MIN:60, NEW_EDGE_STIFFNESS_MAX:180,
  GROWTH_SIZE_COST_REFERENCE:6, GROWTH_MAX_POINTS_PER_CREATURE:24,
  GROWTH_SIZE_COST_EXPONENT:1, GROWTH_SIZE_COST_MAX_MULTIPLIER:3,
  GROWTH_COST_PER_EDGE:4, GROWTH_COST_PER_EDGE_LENGTH:.5, GROWTH_ENERGY_COST_SCALAR:.5,
};
function cell(x,y,localReserve=0,tissueEnergy=0){
  return {pos:{x,y},radius:1,localReserve,tissueEnergy};
}
function rod(a,b,k=160,d=6,interval=3){
  const link = new Spring(a,b,k,d,Math.hypot(a.pos.x-b.pos.x,a.pos.y-b.pos.y));
  link.activationIntervalGene=interval;
  link.actuationCooldownByChannel={edge:0};
  return link;
}
function mesh(id,massPoints,springs=[]){
  return {id,massPoints,springs,getAveragePosition(){
    const mean = key=>massPoints.reduce((n,p)=>n+p.pos[key],0)/massPoints.length;
    return {x:mean('x'),y:mean('y')};
  }};
}

// Record a completed tip across x=0, then discard the growth pass's spatial
// queries. The final decision must be made against the current population.
function fork({foreign=[],defer=false}={}){
  const root=cell(600,104,16,3), side=cell(596,100,24,2), tip=cell(604,100,40,1);
  const spoke=rod(side,root), stem=rod(root,tip,240,10,4);
  const body=mesh(11,[root,side,tip],[spoke,stem]);
  const population=[body,...foreign], queue=[];
  const w={population,living:new Map(population.map(b=>[b.id,b])),fluid:{config},rules:160,controller:'adaptive'};
  const space=createBirthSpace(config);
  const index=buildReproductionIndex(population,population,config);
  space.clearLiveLinks=(...args)=>index.isBudClear(...args);
  Object.assign(body,{
    creatureEnergy:80,currentMaxEnergy:180,totalGrowthEnergySpent:5,autonomousInvestment:12,
    blueprintSprings:[{p1Index:1,p2Index:0}],_updateBlueprintRadiusFromCurrentPhenotype(){},
    maturation:{pending:[],active:{point:tip,rods:[{s:stem,start:3,end:stem.restLength}],
      elapsed:.5,seconds:1,startMass:.5,grownMass:1,radius:.4,grownRadius:1}},
    spatialGrid:{growthSpace:space,observeMature(body,active,cfg){
      const span=closingSpan(body,active,9,cfg);
      assert.equal(span.length,8);
      queue.push({body,active,span,reach:9});
    }},
  });
  if(defer){
    delete body.spatialGrid.observeMature;
    return {w,body,tip};
  }
  advanceMaturation(body,.5,config);
  assert.equal(body.maturation,null);
  assert.equal(queue.length,1);
  body.spatialGrid.growthSpace=null;
  function finish(mode='support'){
    const events=[];
    finishSupport(w,queue,mode,(proposal,code,span,price,edge)=>events.push({proposal,code,span,price,edge}));
    assert.equal(queue.length,0);
    return events;
  }
  return {w,body,root,side,tip,spoke,stem,queue,finish};
}

test('duplicate offers reject the entire tick before the first debit in every arm',()=>{
  for(const mode of ['original','cost','support']){
    const {body,queue,finish}=fork();
    queue.push({...queue[0]});
    assert.throws(()=>finish(mode),/Duplicate/);
    assert.equal(queue.length,0);
    assert.equal(body.creatureEnergy,80);
    assert.equal(body.springs.length,2);
  }
});

test('cost and support pay identical size-scaled charges and store identical tissue',()=>{
  for(const mode of ['original','cost','support']){
    const {body,root,side,tip,spoke,stem,queue,finish}=fork();
    const proposal=queue[0];
    const [event]=finish(mode);
    const paid=mode==='original'?0:8; // .5 × (1 + 3/6 × 2) × (4 + 8 × .5)
    assert.equal(event.proposal,proposal);
    assert.equal(event.code,'ready');
    assert.equal(event.price,8);
    assert.deepEqual([body.creatureEnergy,body.totalGrowthEnergySpent,body.autonomousInvestment],
      [80-paid,5+paid,12+paid]);
    assert.deepEqual(body.massPoints.map(p=>p.localReserve),[16,24,40].map(v=>v*((80-paid)/80)));
    assert.deepEqual(body.massPoints.map(p=>p.tissueEnergy),[3,2+paid/4,1+paid/4]);
    assert.deepEqual(body.massPoints,[root,side,tip]);
    assert.deepEqual(body.blueprintSprings,[{p1Index:1,p2Index:0}]);
    assert.equal(body.springs[0],spoke);
    assert.equal(body.springs[1],stem);
    assert.equal(body.springs.length,mode==='support'?3:2);
    assert.equal(event.edge,body.springs[2]??null);
    assert.deepEqual(finish(mode),[]);
  }
});

test('the final pose sets both the charge and the passive spring rest length',()=>{
  const {w,body,tip,side,finish}=fork();
  w.controller='genetic';
  tip.pos.x=603;
  const [{edge,price}]=finish();
  assert.equal(price,7.5);
  assert.equal(body.creatureEnergy,72.5);
  assert.ok(edge instanceof Spring);
  assert.equal(edge.p1,side);
  assert.equal(edge.p2,tip);
  assert.deepEqual([edge.restLength,edge.stiffness,edge.dampingFactor,edge.activationIntervalGene],[7,180,8,4]);
  assert.equal(edge.isRigid,false);
  assert.equal(edge.contractility,undefined);
  assert.deepEqual(edge.actuationCooldownByChannel,{edge:0});
  // Stretch it by one unit with no initial velocity. Read the solver's
  // force synchronously because the same scratch vector serves both ends.
  tip.pos.x++;
  for(const p of [side,tip]){
    p.prevPos={...p.pos};
    p.applyForce=f=>{p.forceX=f.x};
  }
  edge.applyForce();
  assert.deepEqual([side.forceX,tip.forceX],[180,-180]);
});

function unchanged(f,code,mode='support'){
  const before=JSON.stringify(f.body);
  const events=f.finish(mode);
  assert.deepEqual(events.map(e=>e.code),[code]);
  assert.equal(JSON.stringify(f.body),before);
}

test('a newborn strut and a moved rock can independently block a once-clear span across the seam',()=>{
  for(const mode of ['original','cost','support']){
    const f=fork();
    const a=cell(0,20),b=cell(0,180),child=mesh(12,[a,b],[rod(a,b)]);
    f.w.population.push(child);
    f.w.living.set(child.id,child);
    unchanged(f,'live',mode);
    const r=fork();
    r.w.reefs=createReefs({config,state:{softBodyPopulation:r.w.population},
      snapshot:[{id:1,x:0,y:100.75,radius:.5,fixed:true}]});
    unchanged(r,'rock',mode);
  }
});

test('refresh existing neighbors after the placement index was built',()=>{
  const moved=cell(235,100);
  const f=fork({foreign:[mesh(12,[moved])]});
  moved.pos.x=0;
  unchanged(f,'live');
});

test('only later contacts and activity count toward a newly supported tip',async()=>{
  const peer=mesh(12,[cell(7.31,100)]);
  const {w,body,tip}=fork({foreign:[peer],defer:true});
  const grid=body.spatialGrid;
  w.tick=9000;
  w.state={spatialGrid:grid,nextSoftBodyId:13,claspPass:{links:[]}};
  w.dispersal={motes:[]};
  tip.ageTicks=20;
  w.step=()=>{
    tip.ageTicks++;
    if(++w.tick===9001){
      advanceMaturation(body,.5,config);
      grid.growthSpace=null;
      assert.equal(body.springs.length,2);
    }else{
      assert.equal(body.springs.length,3);
      peer.massPoints[0].pos.x=6;
    }
    // Stand in for the clasp pass. The first receipt predates the final
    // geometry check and must not be credited to the new support.
    w.state.claspPass.links=[{a:body,p:tip,b:peer,q:peer.massPoints[0],
      row:{flow:w.tick===9001?100:2,scrubA:.25,scrubB:.5}}];
  };
  const r=await testSupport(w,{offer:1,ticks:2,mode:'support',parallel:false});
  const {ready}=r.opening[0];
  assert.deepEqual([ready.tick,ready.activity.start,ready.activity.cellTicks],[9001,9001,1]);
  assert.deepEqual([ready.held,ready.sent,ready.received,ready.washed,ready.washedBy],[1,2,0,.5,.25]);
  assert.equal(Object.hasOwn(grid,'observeMature'),false);
  assert.equal(Object.hasOwn(grid,'observeBranchLoss'),false);
});

test('do not switch spokes, retry a shed tip or debit an absent body or a replacement with the same ID',()=>{
  for(const [code,change] of [
    ['gone',f=>f.w.living.delete(f.body.id)],
    ['gone',f=>f.w.living.set(f.body.id,{...f.body})],
    ['gone',f=>f.body.isUnstable=true],
    ['detached',f=>f.tip.detached=true],
    ['attached',f=>f.body.springs.push(rod(f.tip,f.side))],
    ['range',f=>f.tip.pos.x=606],
    ['changed',f=>{
      const p=cell(604,106);
      f.body.massPoints.push(p);
      f.body.springs.push(rod(f.root,p));
    }],
  ]){
    const f=fork();
    change(f);
    unchanged(f,code);
  }
});

test('all arms require the full final price, and the exact available balance suffices',()=>{
  for(const mode of ['original','cost','support']){
    const f=fork();
    f.body.creatureEnergy=8;
    f.tip.pos.x=605;
    unchanged(f,'unfunded',mode);
  }
  const f=fork();
  f.body.creatureEnergy=8;
  assert.equal(f.finish()[0].code,'ready');
  assert.equal(f.body.creatureEnergy,0);
  assert.deepEqual(f.body.massPoints.map(p=>p.localReserve),[0,0,0]);
});

test('a repeated attempt in a later batch sees the new edge and cannot spend twice',()=>{
  const f=fork();
  const item=f.queue[0];
  assert.equal(f.finish()[0].code,'ready');
  f.queue.push(item);
  assert.equal(f.finish()[0].code,'attached');
  assert.equal(f.body.creatureEnergy,72);
  assert.equal(f.body.springs.length,3);
});

test('unsupported trials and invalid material fail before a charge or structural edit',()=>{
  const f=fork();
  const before=JSON.stringify(f.body);
  assert.throws(()=>f.finish('free'),/private/);
  f.w.controller='neural';
  assert.throws(()=>f.finish(),/private/);
  f.w.controller='adaptive';
  f.w.rules=157;
  assert.throws(()=>f.finish(),/private/);
  assert.throws(()=>linkPrice(f.body,8,{...config,GROWTH_ENERGY_COST_SCALAR:0}),/price/);
  assert.equal(JSON.stringify(f.body),before);
  f.w.rules=160;
  f.stem.dampingFactor=NaN;
  const invalid=JSON.stringify(f.body);
  assert.throws(()=>f.finish(),/material/);
  assert.equal(JSON.stringify(f.body),invalid);
});
