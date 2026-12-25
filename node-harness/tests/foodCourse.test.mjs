import {test} from 'node:test';
import assert from 'node:assert/strict';
import {takeFood} from '../../sim-server/public/full-sim/js/classes/Particle.js';
import config from '../../sim-server/public/full-sim/js/config.js';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {seedMeals} from '../../sim-server/public/observatory/seedFeeding.mjs';
import {foodCourse, FOOD_RANGE} from '../../sim-server/public/full-sim/js/classes/foodCourse.mjs';
import {applyGeneticMotion, motionPhenotype} from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9, x+' vs '+y);
const cfg={WORLD_WIDTH:247, WORLD_HEIGHT:259, GRID_CELL_SIZE:24};
const gene={
  pace:.5,phase:0,lag:.5,sweep:0,pulse:0,drive:0,touch:.5,bearing:.5,sight:.5,steer:.5,
  jetOffset:.5,motionGain:.5,tint:0,foodSense:1,foodApproach:1,foodCross:.5,foodLead:.5,
};
function animal(x,y) {
  const grid=[];
  grid.pointCounts=[];
  function add(x,y,props={}) {
    const i=Math.floor(x/cfg.GRID_CELL_SIZE)+Math.ceil(cfg.WORLD_WIDTH/cfg.GRID_CELL_SIZE)*Math.floor(y/cfg.GRID_CELL_SIZE);
    const q={pos:{x,y},vel:{x:0,y:0},planktonEnergy:1,life:1,...props};
    (grid[i]??=[{}]).push({particleRef:q});
    grid.pointCounts[i]=1;
    return q;
  }
  const mouth={nodeType:N.EATER,pos:{x,y},radius:2};
  const body={motionGene:{...gene},massPoints:[mouth],numEaterNodes:1,numEyeNodes:0,absoluteAgeTicks:0,
    spatialGrid:grid,getAveragePosition:()=>({x,y})};
  const sample=()=>foodCourse(body,motionPhenotype(body.motionGene),1/60,cfg);
  return {grid,body,add,mouth,sample};
}

test('a fresh sample chooses a living mouth and a finite stock across both short seam bins',()=>{
  const {grid,body,add,mouth,sample}=animal(2,1);
  const other={...mouth,pos:{x:90,y:80}};
  body.massPoints.push(other);
  body.numEaterNodes++;
  let target;
  grid.observeFood={course:(_,m,q)=>target=[m,q]};
  add(0,0,{life:0});
  add(2,3,{isEaten:true});
  add(3,1,{foodFraction:0});
  const seam=add(246,257);
  const local=add(95,80,{detritusEnergy:1});
  const v=sample();
  assert.deepEqual(target,[mouth,seam]);
  close(v.x,v.y);
  assert.ok(v.x<0);
  mouth.localPower=0;
  assert.ok(sample().x>0);
  assert.deepEqual(target,[other,local]);
  other.detached=true;
  assert.equal(sample(),undefined);
  mouth.localPower=1;
  seam.isEaten=true;
  assert.equal(sample(),undefined);
});

test('range, silence and held commands do not produce a persistent lock or sample a hidden object',()=>{
  const {body,add,sample,grid}=animal(120,120);
  add(120+FOOD_RANGE,120);
  assert.equal(sample(),undefined);
  const q=add(123,120);
  body.motionGene.foodSense=0;
  assert.equal(sample(),undefined);
  body.motionGene.foodSense=1;
  let n=0;
  grid.observeFood={course:()=>n++};
  applyGeneticMotion(body,1/60,null,{fresh:false});
  assert.equal(n,0);
  assert.ok(sample().x>0);
  assert.equal(n,1);
  q.isEaten=true;
  assert.equal(sample(),undefined);
  assert.equal(n,1);
});

test('signed lead projects current drift in world units, crossing rotates the vector and gain stays bounded',()=>{
  const {body,add,sample}=animal(120,120);
  const q=add(130,120);
  q.vel.y=.2;
  const g=body.motionGene;
  g.foodLead=1;
  let v=sample();
  close(v.x,v.y);
  g.foodLead=0;
  v=sample();
  close(v.x,-v.y);
  g.foodLead=.5;
  g.foodCross=1;
  v=sample();
  close(v.x,v.y);
  assert.ok(Math.hypot(v.x,v.y)<=1);
  assert.equal(v.keep,0);
  g.foodApproach=.5;
  v=sample();
  close(v.x,0);
  assert.ok(v.y>0);
  g.foodCross=.5;
  assert.equal(sample(),undefined);
  g.foodApproach=.25;
  assert.ok(sample().x<0);
  close(sample().keep,.5);
});

test('one cue turns three resting motors without eyes or neurons, and respects the usual jet offset',t=>{
  const old={};
  for(const key of Object.keys(cfg)) old[key]=config[key];
  Object.assign(config,cfg);
  t.after(()=>Object.assign(config,old));
  const {body,grid,add}=animal(120,120);
  const motors=[N.SWIMMER,N.JET,N.FOOT].map(nodeType=>({nodeType,pos:{x:118,y:120},radius:1,
    __actuationEvaluatedThisTick:1,jetData:{},swimmerActuation:{},footActuation:{}}));
  body.massPoints.push(...motors);
  body.motionGene.jetOffset=.75;
  const q=add(120,150);
  let scans=0;
  grid.observeFood={course:()=>scans++};
  const update=()=>applyGeneticMotion(body,1/60,null,{fresh:true});
  update();
  assert.equal(scans,1);
  const [swimmer,jet,foot]=motors;
  for (const p of motors) close(p.currentExertionLevel,30/Math.hypot(30,2));
  close(swimmer.swimmerActuation.angle,Math.PI/2);
  close(foot.footActuation.angle,Math.PI/2);
  close(jet.jetData.currentAngle,2*Math.PI);
  q.life=0;
  update();
  for (const p of motors) close(p.currentExertionLevel,0);
});

test('both pursuers sample the opening grain even if one has already eaten on its turn',()=>{
  const {grid,sample,add,body,mouth}=animal(120,120);
  const close=add(124,120);
  add(108,120);
  grid.stationaryFoodCellSize=cfg.GRID_CELL_SIZE;
  const other={...body,massPoints:[{...mouth,pos:{x:123,y:120}}]};
  const prepared=foodCourse(other,motionPhenotype(gene),1/60,cfg);
  assert.ok(sample().x>0 && prepared.x>0);
  assert.equal(takeFood(close,1,0,10),1);
  assert.deepEqual(foodCourse(other,motionPhenotype(gene),1/60,cfg),prepared);
  assert.equal(takeFood(close,1,0,10),0);
  grid.stationaryFoodCellSize=0;
  assert.ok(sample().x<0);
  // The next opening bin no longer contains the depleted particle.
  grid[5+5*11].pop();
  grid.stationaryFoodCellSize=cfg.GRID_CELL_SIZE;
  assert.ok(sample().x<0);
});

function plant({body,grid}, motes, rules = 215) {
  const meals = seedMeals(motes, {}, {...cfg, EVOLUTION_RULES:rules,
    GRID_COLS:11, GRID_ROWS:11, ENERGY_PER_PARTICLE:60});
  body.id = 0;
  body.dispersalGenes = {digestion:.99, breadth:0};
  meals.reset(1/60,motes.length,1);
  for (const [i,m] of motes.entries()) {
    if (m.kind === 'seed') meals.index(i,m,m.x,m.y);
  }
  grid.seedCourse = meals.course;
  return meals;
}
const seedAt = (x,y,extra) => ({kind:'seed',x,y,vx:0,vy:0,coat:.01,leaving:null,...extra});

test('mouths compare compatible coats and loose particles in one range across short seam bins',()=>{
  const a=animal(2,1), {grid,body,add,sample}=a;
  const grain=add(12,1);
  const resistant=seedAt(2,2,{coat:.5}), leaving=seedAt(4,1,{leaving:0});
  const edible=seedAt(246,257);
  const motes=[resistant,leaving,{kind:'pollen'},edible];
  let seen;
  grid.observeFood={course:(b,p,q)=>seen=q,seedCourse:(b,p,q)=>seen=q};
  plant(a,motes,214);
  assert.ok(sample().x>0);
  assert.equal(seen,grain);
  plant(a,motes);
  const v=sample();
  assert.equal(seen,edible);
  close(v.x,v.y);
  assert.ok(v.x<0);
  leaving.leaving=null;
  assert.ok(sample().x>0);
  assert.equal(seen,leaving);
  body.dispersalGenes.digestion=.25;
  sample();
  assert.equal(seen,grain);
  grain.life=0;
  assert.equal(sample(),undefined);
  body.dispersalGenes.digestion=.99;
  plant(a,[seedAt(2+FOOD_RANGE,1)]);
  assert.equal(sample(),undefined);
});

test('only active mouths steer. A new command tracks drift, landing, and the nearest available meal',()=>{
  const a=animal(120,120), {body,grid,mouth,sample,add}=a;
  const second={...mouth,pos:{x:145,y:120}};
  body.massPoints.push(second);
  body.numEaterNodes++;
  const seed=seedAt(155,120,{vy:.2});
  plant(a,[seed]);
  const grain=add(120,105);
  let picked;
  grid.watchCourse=(b,p,q,v,seed)=>{picked=[p,q,seed]};
  body.motionGene.foodLead=1;
  const v=sample();
  assert.deepEqual(picked,[second,seed,true]);
  close(v.x,v.y);
  seed.vy=0;
  seed.landed=true;
  close(sample().y,0);
  second.localPower=0;
  assert.ok(sample().y<0);
  assert.deepEqual(picked,[mouth,grain,false]);
  second.detached=true;
  second.localPower=1;
  sample();
  assert.equal(picked[1],grain);
  grain.life=0;
  assert.ok(sample().x>0);
  assert.equal(picked[1],seed);
  body.motionGene.foodSense=0;
  assert.equal(sample(),undefined);
});

test('prepared and local commands see the same opening seed but only one mouth can empty it',()=>{
  const a=animal(120,120), {body,mouth,sample}=a;
  const seed=seedAt(123,120,{embryo:{creatureEnergy:4}});
  const meals=plant(a,[seed]);
  Object.assign(body,{creatureEnergy:10,currentMaxEnergy:100,energyGainedFromEating:0,
    _resolveDyeEffectScale:()=>1,_getDyeEcologyStateAtBodyCenter(){}});
  mouth.localReserve=10;
  const before=sample();
  assert.ok(before.x>0);
  assert.equal(body.creatureEnergy,10);
  meals.touch(body,mouth,120,120);
  assert.equal(body.creatureEnergy,14);
  assert.equal(seed.consumed,true);
  assert.deepEqual(sample(),before);
  meals.touch(body,mouth,120,120);
  assert.equal(body.creatureEnergy,14);
  meals.finish();
  meals.reset(1/60,0,2);
  assert.equal(meals.course,null);
  assert.equal(sample(),undefined);
});
