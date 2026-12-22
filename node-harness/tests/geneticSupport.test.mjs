import test from 'node:test';
import assert from 'node:assert/strict';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { expression } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { closingSiteForTip } from '../../sim-server/public/full-sim/js/engine/closingReach.mjs';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { finishGrowthSupports } from '../../sim-server/public/full-sim/js/engine/tipSupport.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

function cell(x,y,origin,radius=1){
  return {pos:{x,y},prevPos:{x,y},radius,mass:1,invMass:1,nodeType:3,
    policyOrigin:origin,localReserve:24,tissueEnergy:1};
}
function spring(a,b){
  const s=new Spring(a,b,120,6,Math.hypot(a.pos.x-b.pos.x,a.pos.y-b.pos.y));
  s.activationIntervalGene=3;
  s.actuationCooldownByChannel={edge:0};
  return s;
}
function mesh(id,massPoints,springs=[]){
  return {id,massPoints,springs,getAveragePosition(){
    const mean=k=>massPoints.reduce((sum,p)=>sum+p.pos[k],0)/massPoints.length;
    return {x:mean('x'),y:mean('y')};
  }};
}

function fork({reach=8,rules=161,neural=false,foreign=[]}={}){
  const config={EVOLUTION_RULES:rules,WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,
    BODY_REPULSION_RADIUS_FACTOR:1.65,GROWTH_DISTANCE_MIN:4,GROWTH_DISTANCE_MAX:9,
    NEW_EDGE_STIFFNESS_MIN:60,NEW_EDGE_STIFFNESS_MAX:180,
    GROWTH_SIZE_COST_REFERENCE:6,GROWTH_SIZE_COST_EXPONENT:1,GROWTH_SIZE_COST_MAX_MULTIPLIER:3,
    GROWTH_COST_PER_EDGE:4,GROWTH_COST_PER_EDGE_LENGTH:.5,GROWTH_ENERGY_COST_SCALAR:.5};
  const side=cell(596,100,'locus/11/0'),root=cell(600,104,'locus/11/1'),tip=cell(604,100);
  const stem=spring(root,tip),body=mesh(11,[side,root],[spring(side,root)]);
  const site={id:'site-11-0',seed:31,fidelity:0,closingReach:reach};
  const growthProgram=[{op:'GROW',site},{op:'GROW',site:{...site,id:'site-11-1',closingReach:9}}];
  const grid={growthSpace:createBirthSpace(config)}, remaps=[];
  Object.assign(body,{spatialGrid:grid,growthGenome:{growthProgram},growthProgramState:{ip:1},
    motionGene:neural?undefined:{},creatureEnergy:72,currentMaxEnergy:90,
    totalGrowthEnergySpent:5,autonomousInvestment:12,blueprintSprings:[{p1Index:0,p2Index:1}],
    _updateBlueprintRadiusFromCurrentPhenotype(){},
    initializeBrain(){remaps.push([this.springs.length,this.springs.at(-1).closingSite,Math.random()])}});
  const visit=expression(body,site);
  visit.mark(tip,root,side,0,'tip');
  visit.commit();
  body.massPoints.push(tip);
  body.springs.push(stem);
  assert.equal(closingSiteForTip(body,tip),site);
  body.maturation={pending:[],active:{point:tip,rods:[{s:stem,start:3,end:stem.restLength}],
    elapsed:.5,seconds:1,startMass:.5,grownMass:1,radius:.4,grownRadius:1}};
  const population=[body,...foreign],index=buildReproductionIndex(population,population,config);
  grid.growthSpace.clearLiveLinks=(...args)=>index.isBudClear(...args);
  const w={population,living:new Map(population.map(b=>[b.id,b])),fluid:{config},state:{spatialGrid:grid},
    tick:9000,seed:1322,rules,controller:neural?'neural':'adaptive'};
  function mature(){
    advanceMaturation(body,.5,config);
    assert.equal(body.maturation,null);
    assert.equal(body.springs.length,2);
    assert.equal(body.creatureEnergy,72);
    assert.equal(remaps.length,0);
    grid.growthSpace=null;
  }
  return {body,w,side,root,tip,site,mature,remaps,finish:()=>finishGrowthSupports(w)};
}

// Feed real swept disk bounds and opening positions to the contact solver.
function collide(w){
  const pass=new CollisionPass(),scratch={points:[],starts:[0]};
  pass.begin(w.population,scratch);
  for(const [i,b] of w.population.entries()){
    const bounds=[Infinity,-Infinity,Infinity,-Infinity];
    for(const [originalIndex,p] of b.massPoints.entries()){
      scratch.points.push({pointRef:p,x0:p.prevPos.x,y0:p.prevPos.y,originalIndex});
      for(const {x,y} of [p.prevPos,p.pos]){
        bounds[0]=Math.min(bounds[0],x-p.radius);
        bounds[1]=Math.max(bounds[1],x+p.radius);
        bounds[2]=Math.min(bounds[2],y-p.radius);
        bounds[3]=Math.max(bounds[3],y+p.radius);
      }
    }
    pass.boxes.set(bounds,i*4);
    scratch.starts.push(scratch.points.length);
  }
  pass.finish(w.population,w.fluid.config);
  return pass.hits;
}

test('a disk can cross the open gap on the maturation tick and hits the new support on its return',()=>{
  const disk=cell(0,98.5,'locus/12/0',.5);
  disk.pos.y=101.5;
  const f=fork({foreign:[mesh(12,[disk])]});
  f.mature();
  assert.equal(collide(f.w),0);
  f.finish();
  assert.equal(f.body.springs.length,3);
  assert.equal(disk.pos.y,101.5);
  disk.prevPos.y=disk.pos.y;
  disk.pos.y=98.5;
  assert.equal(collide(f.w),1);
  assert.ok(disk.pos.y>100);
});

test('one settlement pays for the final length, preserves the birth plan and never recharges',()=>{
  const {body,tip,side,site,mature,remaps,finish}=fork();
  mature();
  tip.pos.x=602; // shorten the proposed span from eight to six
  finish();
  finish();
  assert.equal(body.springs.length,3);
  const s=body.springs[2];
  assert.ok(s instanceof Spring);
  assert.equal(s.closingSite,site.id);
  assert.equal(s.p1,side);
  assert.equal(s.p2,tip);
  assert.equal(s.restLength,6);
  assert.equal(s.contractility,undefined);
  assert.deepEqual(body.blueprintSprings,[{p1Index:0,p2Index:1}]);
  assert.equal(remaps.length,0);
  // .5 x (1 + 3/6 x 2) x (4 + 6 x .5) = 7
  assert.deepEqual([body.creatureEnergy,body.totalGrowthEnergySpent,body.autonomousInvestment],[65,12,19]);
  assert.deepEqual(body.massPoints.map(p=>p.tissueEnergy),[2.75,1,2.75]);
  assert.equal(body.massPoints.reduce((n,p)=>n+p.localReserve,0),65);
});

test('a neural strain remap sees the installed link and uses its own reproducible draw',()=>{
  function sample(){
    const f=fork({neural:true});
    f.mature();
    withRandomSource(()=>assert.fail('borrowed another random stream'),()=>{
      f.finish();
      f.finish();
    });
    assert.equal(f.remaps.length,1);
    assert.deepEqual(f.remaps[0].slice(0,2),[3,f.site.id]);
    return f.remaps[0][2];
  }
  assert.equal(sample(),sample());
});

test('interleaved basins with identical site and body IDs settle only their own proposals',()=>{
  const a=fork(),b=fork();
  a.mature();
  b.mature();
  b.finish();
  assert.equal(b.body.springs[2].p2,b.tip);
  assert.equal(a.body.springs.length,2);
  assert.equal(a.body.creatureEnergy,72);
  a.finish();
  assert.equal(a.body.springs[2].p2,a.tip);
  assert.equal(a.body.creatureEnergy,64);
  assert.equal(b.body.creatureEnergy,64);
});

test('a blocked opening cannot become an offer when a neighbor moves away later in the tick',()=>{
  const disk=cell(0,100,'locus/12/0');
  const f=fork({foreign:[mesh(12,[disk])]});
  f.mature();
  disk.pos.y=140;
  f.finish();
  assert.equal(f.body.springs.length,2);
  assert.equal(f.body.creatureEnergy,72);
});

test('R160, a silent or short site and an unidentified tip cannot borrow the next instruction’s reach',()=>{
  for(const options of [{rules:160},{reach:0},{reach:7.99},{invalid:true}]){
    const f=fork(options);
    if(options.invalid)f.tip.policyOrigin='locus/11/2';
    f.mature();
    f.tip.pos.x=602;
    f.finish();
    assert.equal(f.body.springs.length,2);
    assert.equal(f.body.creatureEnergy,72);
  }
});

test('late obstruction, loss, changed target, overreach or insufficient funds cancel the offer without a retry',()=>{
  for(const change of [
    f=>{
      const child=mesh(12,[cell(0,100,'locus/12/0')]);
      f.w.population.push(child);
      f.w.living.set(child.id,child);
    },
    f=>f.w.reefs={visible:()=>[{x:600,y:100.7,radius:.5}]},
    f=>f.body.creatureEnergy=7.99,
    f=>f.tip.detached=true,
    f=>f.root.detached=true,
    f=>f.w.living.delete(f.body.id),
    f=>f.tip.pos.x=604.01,
    f=>{
      const p=cell(604,106,'locus/11/3');
      f.body.massPoints.push(p);
      f.body.springs.push(spring(f.root,p));
    },
  ]){
    const f=fork({neural:true});
    f.mature();
    change(f);
    const before=JSON.stringify(f.body);
    f.finish();
    assert.equal(JSON.stringify(f.body),before,change.toString());
    assert.equal(f.remaps.length,0);
    f.body.creatureEnergy=72;
    f.finish();
    assert.equal(f.body.creatureEnergy,72);
  }
});
