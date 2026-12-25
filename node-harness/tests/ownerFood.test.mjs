import {test} from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {foodCourse} from '../../sim-server/public/full-sim/js/classes/foodCourse.mjs';
import {shareCourses} from '../../sim-server/public/full-sim/js/classes/preyCourse.mjs';
import {motionPhenotype} from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import {Particle} from '../../sim-server/public/full-sim/js/classes/Particle.js';
import {indexBins,reserveBins} from '../../sim-server/public/full-sim/js/engine/residentBins.mjs';
import {driftPool} from '../../sim-server/public/observatory/parallelDrift.mjs';
import {seedMeals} from '../../sim-server/public/observatory/seedFeeding.mjs';
import {FOOD_SIZE,packFood,readFood,writeFood,commitFood} from '../../sim-server/public/observatory/ownerFood.mjs';

function setup(t) {
  const cfg = {WORLD_WIDTH:247,WORLD_HEIGHT:259,GRID_CELL_SIZE:24,GRID_COLS:11,GRID_ROWS:11,
    EVOLUTION_RULES:221,ENERGY_PER_PARTICLE:60};
  const old = Object.fromEntries(Object.keys(cfg).map(k=>[k,config[k]]));
  Object.assign(config,cfg);
  t.after(()=>Object.assign(config,old));
  const grid = [];
  grid.pointCounts = [];
  grid.stationaryFoodCellSize = 24;
  const mouth = {nodeType:N.EATER,pos:{x:2,y:1},radius:2};
  const grain = {pos:{x:240,y:1},vel:{x:.2,y:-.1},life:1,planktonEnergy:100,walkAge:1};
  grid[10] = [{particleRef:grain}];
  const gene = {foodSense:1,foodApproach:.8,foodCross:.7,foodLead:.9,preySense:1,
    mealBias:.7,hungerBias:.8,mealValue:.9,preyExposure:.2};
  const body = {id:5,numEaterNodes:2,numPredatorNodes:1,spatialGrid:grid,motionGene:gene,
    massPoints:[{...mouth,localPower:0},mouth],creatureEnergy:12,currentMaxEnergy:30,
    dispersalGenes:{digestion:.99,breadth:0}};
  const draft = {...body,spatialGrid:{},massPoints:structuredClone(body.massPoints)};
  const views = [];
  grid.watchCourse = (...args)=>views.push(args);
  grid.observeFood = {genetic(){}};
  const prey = {keep:.4,x:.6,y:0,reserve0:21,shell0:.27,owner:{id:1}};
  const g = motionPhenotype(gene);
  function decide(b) {
    const food = foodCourse(b,g,1/60,config,prey,.75);
    const stroke = shareCourses(b,food,prey,.75,g);
    return {stroke,offer:food?.offer,seed:food?.seed};
  }
  const data = new Float64Array(2+FOOD_SIZE).fill(-17);
  const send = cells=>assert.ok(packFood(body,data,1,cells));
  function run(cells) {
    assert.ok(readFood(draft,data,1,cells));
    const choice = decide(draft);
    writeFood(draft,data,1);
    assert.equal(data[0],-17);
    assert.equal(data.at(-1),-17);
    return choice;
  }
  return {body,mouth,grain,views,grid,data,draft,send,run,commit:()=>commitFood(body,data,1),decide};
}

// Give the particles physical slots in the opposite order to their
// public ordinals, as can happen after compaction or recycling.
function resident(particles) {
  const field = {solver:{}}, pool = driftPool(field,[{}]);
  const settings = {IS_WORLD_WRAPPING:true,EVOLUTION_RULES:221};
  for (const [i,p] of particles.entries())
    Object.assign(p,{update:Particle.prototype.update,fluidField:field,walkKey:i,radius:1});
  const n = 7, xy = new Float64Array(2*(n+particles.length)), sight = {xy,n};
  assert.ok(pool.stageSight(sight,[...particles].reverse(),settings));
  const signals = sight.foodSignals;
  assert.ok(signals.buffer instanceof SharedArrayBuffer);
  assert.ok(pool.stageSight(sight,particles,settings));
  assert.equal(sight.foodSignals,signals);
  const bins = reserveBins(null,121,sight.driftCapacity,true);
  bins.epoch = 1;
  bins.stride = sight.driftStride;
  bins.order.set(sight.driftRows.subarray(0,particles.length));
  indexBins(bins,xy,null,n,n+particles.length,true,11,24,247,259);
  return {foodSignals:signals,foodParticles:particles,food:{...bins,n,xy,signals,width:247,height:259,size:24}};
}

test('a resident search reads opening stock, velocity and original order across the seam',t=>{
  const {body,mouth,grain,views,grid,data,draft,send,run,commit,decide}=setup(t);
  const other = {...grain,detritusEnergy:4,vel:{x:-.8,y:.5}};
  const empty = {...grain,foodFraction:0,pos:{x:246,y:1}};
  grain.foodFraction = .75;
  grid[10].push({particleRef:other},{particleRef:empty});
  const cells = resident([grain,other,empty]);
  const expected = decide(body);
  assert.equal(expected.offer,75);
  const recorded = views.pop();
  grid[10] = []; // No coordinator-side fallback can see the target.
  send(cells);
  assert.equal(readFood(draft,data,1,{}),false);
  grain.foodFraction=0;
  grain.vel.x=10;
  assert.deepEqual(run(cells),expected);
  assert.equal(views.length,0);
  commit();
  assert.deepEqual(views,[recorded]);
  assert.equal(views[0][1],mouth);
  assert.equal(views[0][2],grain);
});

test('a resident grain wins a tie at the same mouth, but a seed at an earlier mouth wins first',t=>{
  const {body,grain,views,grid,draft,send,run,commit,decide}=setup(t);
  const cells = resident([grain]);
  const seed = {kind:'seed',x:11,y:1,vx:.1,vy:-.2,coat:.01,leaving:null,embryo:{creatureEnergy:4}};
  const meals = seedMeals([seed],{},config);
  for (const earlier of [false,true]) {
    if (earlier) {
      Object.assign(body.massPoints[0],{localPower:1,pos:{x:111,y:1}});
      draft.massPoints = structuredClone(body.massPoints);
      seed.x=120;
    }
    meals.reset(1/60,1,1);
    meals.index(0,seed,seed.x,seed.y);
    grid.seedCourse = meals.course;
    cells.food.seeds = cells.seedSignals = meals.course.snapshot(cells.seedSignals);
    const expected = decide(body);
    assert.equal(expected.seed,earlier);
    const recorded = views.pop();
    send(cells);
    assert.deepEqual(run(cells),expected);
    commit();
    assert.deepEqual(views.pop(),recorded);
    assert.equal(recorded[2],earlier?seed:grain);
  }
});

test('a resident motor mixes a seam-crossing meal with prey and publishes the actual winning mouth only on acceptance',t=>{
  const {body,mouth,grain,views,decide,send,run,commit}=setup(t);
  const choice = decide(body);
  const recorded = views.pop();
  assert.equal(choice.offer,100);
  send();
  grain.planktonEnergy = 0;
  grain.vel.x = 0;
  assert.deepEqual(run(),choice);
  assert.equal(views.length,0);
  commit();
  assert.deepEqual(views[0],recorded);
  assert.equal(views[0][1],mouth);
  assert.equal(views[0][2],grain);
});

test('a grain-only command preserves the held rhythm fraction and needs no display hooks to steer',t=>{
  const {body,views,grid,data,draft,send,commit}=setup(t);
  const g = motionPhenotype(body.motionGene);
  const sample = b=>foodCourse(b,g,1/60,config);
  const expected = sample(body);
  const recorded = views.pop();
  assert.ok(expected.keep>0 && expected.keep<1);
  for (const watching of [true,false]) {
    if (!watching) delete grid.watchCourse;
    send();
    readFood(draft,data,1);
    assert.deepEqual(sample(draft),expected);
    writeFood(draft,data,1);
    commit();
    assert.deepEqual(views,watching?[recorded]:[]);
    views.length = 0;
  }
});

test('the same seed diet and opening offer reach the worker without transferring the embryo',t=>{
  const {body,mouth,views,grid,send,run,commit,decide}=setup(t);
  const seed = {kind:'seed',x:246,y:257,vx:.1,vy:-.2,coat:.4,leaving:null,embryo:{creatureEnergy:4}};
  const meals = seedMeals([seed],{},config);
  meals.reset(1/60,1,1);
  meals.index(0,seed,seed.x,seed.y);
  grid.seedCourse = meals.course;
  send();
  assert.equal(run().seed,false); // The closer seed is indigestible.
  seed.coat = .01;
  const choice = decide(body);
  const recorded = views.pop();
  assert.ok(choice.seed && choice.offer>0);
  send();
  seed.embryo.creatureEnergy = 0;
  assert.deepEqual(run(),choice);
  commit();
  assert.deepEqual(views,[recorded]);
  assert.equal(views[0][1],mouth);
  assert.equal(views[0][2],seed);
});

test('a late search, a held thrust, a fresh miss and an intervention remain distinct',t=>{
  const {body,mouth,views,grid,data,draft,send,run,commit}=setup(t);
  send();
  run(); // Rejected worker publication cannot update the viewer.
  send();
  readFood(draft,data,1);
  writeFood(draft,data,1);
  commit();
  assert.equal(views.length,0);
  mouth.dyeLoad=100;
  send();
  assert.equal(run().offer,undefined);
  commit();
  assert.deepEqual(views,[[body]]);
  grid.observeFood.course = ()=>{};
  assert.equal(packFood(body,data,1),false);
});

test('a worker reads frozen seed provisions and skips pollen, indigestible coats and the releasing parent',t=>{
  const {body,grain,grid,draft,send,run,commit,decide,views}=setup(t);
  const cells = resident([grain]);
  const seed = {kind:'seed',x:245,y:1,vx:.1,vy:-.2,coat:.01,leaving:null,embryo:{creatureEnergy:4}};
  const motes = [{kind:'pollen'}, seed, {...seed,x:246,coat:.4}, {...seed,x:246,leaving:body.id}];
  const meals=seedMeals(motes,{},config);
  meals.reset(1/60,motes.length,1);
  for (let i=1;i<motes.length;i++) meals.index(i,motes[i],motes[i].x,motes[i].y);
  grid.seedCourse = meals.course;
  const expected = decide(body);
  assert.ok(expected.seed && expected.offer>0);
  const live = views.pop();
  assert.equal(live[2],seed);
  cells.food.seeds = cells.seedSignals = meals.course.snapshot();
  send(cells);
  seed.embryo.creatureEnergy=0;
  seed.vx=0;
  assert.deepEqual(run(cells),expected);
  assert.equal(views.length,0);
  commit();
  assert.deepEqual(views,[live]);
  meals.reset(1/60,motes.length,2);
  meals.index(3,motes[3],246,1);
  const reused = meals.course.snapshot(cells.food.seeds);
  assert.equal(reused,cells.food.seeds);
  send(cells);
  assert.equal(run(cells).seed,false);
  commit();
  assert.equal(views.at(-1)[2],grain);
  assert.equal(draft.spatialGrid.foodSample,undefined);
});
