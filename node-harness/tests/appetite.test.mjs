import {test} from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {takeFood} from '../../sim-server/public/full-sim/js/classes/Particle.js';
import {foodCourse} from '../../sim-server/public/full-sim/js/classes/foodCourse.mjs';
import {preyCourse,shareCourses} from '../../sim-server/public/full-sim/js/classes/preyCourse.mjs';
import {mealLevel} from '../../sim-server/public/full-sim/js/classes/appetite.mjs';
import {mixPreference} from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import {seedMeals} from '../../sim-server/public/observatory/seedFeeding.mjs';
import {digestibility} from '../../sim-server/public/observatory/seedDiet.mjs';

const cfg={WORLD_WIDTH:247,WORLD_HEIGHT:259,GRID_CELL_SIZE:24,EVOLUTION_RULES:218,
  GRID_COLS:11,GRID_ROWS:11,ENERGY_PER_PARTICLE:60};
const g={foodSense:true,foodApproach:1,foodLead:0,foodCross:0,preySense:true,preyApproach:1,
  preyLead:0,preyCross:0,mealBias:0,hungerBias:0,mealValue:0,preyExposure:0};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b);

function encounter() {
  const grid=[];
  grid.pointCounts=[];
  grid.stationaryFoodCellSize=24;
  const mouth={nodeType:N.EATER,pos:{x:120,y:120},radius:2,localReserve:10};
  const fang={nodeType:N.PREDATOR,pos:{x:120,y:120},radius:2};
  const body={id:0,massPoints:[mouth,fang],numEaterNodes:1,numPredatorNodes:1,numEyeNodes:0,
    spatialGrid:grid,creatureEnergy:10,currentMaxEnergy:100,energyGainedFromEating:0,
    _resolveDyeEffectScale:()=>1,_getDyeEcologyStateAtBodyCenter(){},dispersalGenes:{digestion:.99,breadth:0}};
  const sample={bodyRef:{id:3},pointRef:{shell:1,localReserve:55},x0:130,y0:120,
    preyVX:0,preyVY:0,reserve0:0,shell0:0};
  grid[60]=[sample];
  grid.pointCounts[60]=1;
  const grain={planktonEnergy:100,pos:{x:110,y:120},vel:{x:0,y:0},walkAge:3,radius:1,life:1};
  grid[59]=[{particleRef:grain}];
  const prey=preyCourse(body,g,cfg);
  const food=()=>foodCourse(body,g,1/60,cfg,prey);
  return {grid,body,mouth,grain,prey,food};
}

test('opposed signals give unused steering back to the rhythm, with the original rule retained for old saves',()=>{
  const {grid,body,prey,food}=encounter();
  let cue, f, p;
  grid.watchCourse=(b,m,t,v)=>{f=v};
  grid.watchPrey=(b,m,t,pt,v)=>{p=v};
  grid.watchAppetite=(b,c)=>{cue=c};
  const meal=food();
  assert.deepEqual(shareCourses(body,meal,prey,1,g),{x:0,y:0,keep:1});
  assert.equal(cue.preyShare,.5);
  assert.equal(cue.weight,0);
  assert.deepEqual(shareCourses(body,meal,prey),{x:0,y:0,keep:0});
  const mixed=shareCourses(body,meal,prey,.25,{...g,hungerBias:1});
  assert.ok(cue.preyShare>.8 && mixed.x>0);
  assert.equal(cue.baseline,.5);
  close(cue.weight,mixed.x*.25);
  const actual=mixPreference(mixed,{weight:.75,x:0,y:.75});
  close(f.x+p.x,actual.x);
  close(actual.y,.75);
  close(actual.keep+actual.y+actual.x,1);
  assert.equal(shareCourses(body,undefined,prey,1,g),prey);
  assert.equal(cue,null);
  assert.equal(shareCourses(body,meal,null,1,g),meal);
});

test('only the opening tissue at the sensed point informs appetite, including an empty unarmored cell',()=>{
  const {grid,body,prey,food}=encounter();
  grid[60][0].bodyRef.creatureEnergy=900;
  let cue;
  grid.watchAppetite=(b,c)=>{cue=c};
  assert.equal(prey.shell0,0);
  assert.equal(prey.reserve0,0);
  shareCourses(body,food(),prey,1,{...g,preyExposure:1});
  assert.equal(cue.exposure,1);
  assert.equal(cue.preyValue,0);
  assert.ok(cue.preyShare>.8);
  shareCourses(body,food(),prey,1,{...g,mealValue:1});
  assert.ok(cue.preyShare<.3);
  assert.equal(mealLevel(62),.5);
});

test('earlier bites cannot change a later steering sample until drift, or pay twice',t=>{
  const prior=config.EVOLUTION_RULES;
  t.after(()=>{config.EVOLUTION_RULES=prior});
  config.EVOLUTION_RULES=218;
  for(const scrap of [false,true]) {
    const {grain,food}=encounter();
    if(scrap)grain.detritusEnergy=100;
    assert.equal(food().offer,100);
    assert.equal(takeFood(grain,100,0,25),25);
    assert.equal(takeFood(grain,100,0,25),25);
    close(food().offer,100);
    grain.walkAge++;
    close(food().offer,50);
    close(takeFood(grain,100,0,100),50);
    close(food().offer,50);
    assert.equal(takeFood(grain,100,0,100),0);
  }
});

test('seed offers require a digestive match and keep their opening value after a bite',()=>{
  const {grid,body,mouth,food}=encounter();
  const seed={kind:'seed',x:123,y:120,vx:0,vy:0,coat:.51,leaving:null,embryo:{creatureEnergy:4}};
  const meals=seedMeals([seed],{},cfg);
  meals.reset(1/60,1,1);
  meals.index(0,seed,seed.x,seed.y);
  grid.seedCourse=meals.course;
  assert.equal(food().seed,false);
  seed.coat=.01;
  const before=food();
  assert.equal(before.seed,true);
  close(before.offer,4*digestibility(body.dispersalGenes,seed.coat));
  assert.ok(before.offer>0);
  meals.touch(body,mouth,120,120);
  assert.equal(seed.consumed,true);
  assert.equal(food().offer,before.offer);
  meals.touch(body,mouth,120,120);
  assert.equal(body.creatureEnergy,14);
});
