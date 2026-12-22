import test from 'node:test';
import assert from 'node:assert/strict';
import {seedMeals} from '../../sim-server/public/observatory/seedFeeding.mjs';
import {dormantSeeds} from '../../sim-server/public/observatory/seed-state.mjs';
import {NodeType} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {emptyProvisions} from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import {
  SHARED_SEED_TICKS, SHARED_SEED_ROWS, startSharedSeeds, stopSharedSeeds, snapshotSharedSeeds,
  sharedSeedFor, validSharedSeeds,
} from '../../sim-server/public/observatory/sharedSeeds.mjs';

const mote=()=>({kind:'seed',x:11,y:10,coat:.35,landed:true,journey:[1,11,10,3,11,10,11,10,4,11,10,0]});
const state=()=>({parentBodyId:0,pollenParentId:19,creatureEnergy:100});
const basin=(tick=10,grid={})=>({tick,rules:168,state:{spatialGrid:grid}});

test('settled, dormant seed paid two consumers on one tick without waking, double-counting or changing physics',()=>{
  function run(enabled){
    const grid={},w=basin(10,grid),m=mote(),s=state(),stats={},motes=[m];
    s.creatureEnergy=15;
    dormantSeeds.set(m,s);
    Object.defineProperty(m,'embryo',{get(){assert.fail('Woke the dormant embryo')}});
    const meals=seedMeals(motes,stats,{EVOLUTION_RULES:168,GRID_COLS:1,GRID_ROWS:1,
      GRID_CELL_SIZE:24,WORLD_WIDTH:24,WORLD_HEIGHT:24,ENERGY_PER_PARTICLE:30});
    if(enabled)assert(startSharedSeeds(w));
    const balances=[];
    function feed(id,room,digestion=.35){
      const p={nodeType:NodeType.EATER,pos:{x:10,y:10},radius:1};
      const b={id,massPoints:[p],spatialGrid:grid,creatureEnergy:1,currentMaxEnergy:1+room,
        energyGainedFromEating:0,observation:{},dispersalGenes:{digestion,breadth:0},
        surfaceGenes:{packing:1},provisions:emptyProvisions(),
        _getDyeEcologyStateAtBodyCenter(){},_resolveDyeEffectScale(){return 1}};
      meals.touch(b,p,10,10);
      balances.push([id,b.creatureEnergy,b.energyGainedFromEating,b.provisions.held,p.localReserve]);
    }
    w.tick++;meals.reset(1/60,1,w.tick);meals.index(0,m,m.x,m.y);
    feed(7,20,.01);feed(8,0);feed(9,5);feed(10,100);feed(11,50);
    meals.finish();
    assert.equal(motes.length,0);
    if(enabled){
      const data=snapshotSharedSeeds(w),r=data.rows[0];
      assert(validSharedSeeds(data,w.tick,w.rules));
      assert.deepEqual([r.parent,r.donor,r.firstEater,r.remaining,r.coTicks,r.coRuns],[0,19,9,0,1,1]);
      assert.deepEqual(r.parts.map(p=>[p.id,p.amount]),[[9,5],[10,10]]);
      assert.deepEqual(balances[2],[9,4.75,5,1.25,4.75]);
      assert.equal(r.parts[0].amount+r.parts[1].amount,stats.seedIntake);
    }
    return {stats,balances,s,m:{...m}};
  }
  assert.deepEqual(run(true),run(false));
});

function observe(w=basin()){
  assert(startSharedSeeds(w));
  const grid=w.state.spatialGrid,actors=new Map(),stock=new WeakMap();
  function bite(m,t,id,gain=1,slot=0){
    w.tick=t;
    if(!stock.has(m))stock.set(m,state());
    const child=stock.get(m);
    const b=actors.get(id)??{id,massPoints:[{},{}]};
    actors.set(id,b);
    m.bitten??={tick:t,eater:id,provision:child.creatureEnergy};
    child.creatureEnergy-=gain;
    return grid.observeSeedBite(b,b.massPoints[slot],m,child,t,gain,.8,.9);
  }
  return {w,bite,stock,grid};
}

test('aggregate multiple mouths, count disjoint shared ticks, hold detached snapshots and suppress single-eater seeds',()=>{
  const {w,bite}=observe(),m=mote();
  bite(m,11,6);bite(m,11,6,2,1);bite(m,12,6);
  assert.equal(snapshotSharedSeeds(w),undefined);
  bite(m,13,7);
  const f=snapshotSharedSeeds(w);
  assert.deepEqual([f.rows[0].coTicks,f.rows[0].lastTogether],[0,null]);
  assert.deepEqual(f.rows[0].parts[0],{id:6,first:11,last:12,bites:3,amount:4,slot:0});
  bite(m,14,7);bite(m,14,6);bite(m,14,7);
  bite(m,15,6);bite(m,15,7);bite(m,15,8);
  bite(m,17,7);bite(m,17,6);bite(m,18,6,2,1);
  const r=sharedSeedFor(w,7);
  assert.deepEqual([r.coTicks,r.coRuns,r.lastTogether,r.last,r.parts[0].slot],[3,2,17,18,1]);
  assert.deepEqual([f.rows[0].remaining,f.rows[0].parts[0].amount],[95,4]);
  assert.deepEqual(sharedSeedFor({buffers:{},sharedSeeds:f},6),f.rows[0]);
  assert.equal(sharedSeedFor(w,9),undefined);
  w.tick+=SHARED_SEED_TICKS;
  assert.equal(snapshotSharedSeeds(w),undefined);
});

test('same coordinates and ancestry never merge motes, even after a long pause between payers',()=>{
  const {w,bite}=observe(),a=mote(),b=mote();
  bite(a,11,0);bite(b,11,1);
  assert.equal(snapshotSharedSeeds(w),undefined);
  bite(b,12,2);
  const bSerial=sharedSeedFor(w,2).serial;
  bite(a,5000,2);bite(b,5000,0);
  const data=snapshotSharedSeeds(w);
  assert(validSharedSeeds(data,w.tick,w.rules));
  assert.deepEqual(data.rows.map(r=>r.serial),[bSerial,1]);
  assert.deepEqual(data.rows.map(r=>r.parts.map(p=>p.id)),[[1,2,0],[0,2]]);
});

test('a resumed partial seed never assigns prior portions to the saved first eater',()=>{
  const {w,bite,stock}=observe(basin(60)),m=mote();
  m.bitten={tick:12,eater:4,provision:100};
  stock.set(m,{...state(),creatureEnergy:40});
  bite(m,61,5,3);
  assert.equal(snapshotSharedSeeds(w),undefined);
  bite(m,62,6,2);
  const r=sharedSeedFor(w,5);
  assert.deepEqual([r.first,r.firstEater,r.start,r.earlier,r.remaining],[12,4,61,60,35]);
  assert.equal(sharedSeedFor(w,4),undefined);
  assert(validSharedSeeds(snapshotSharedSeeds(w),62,w.rules));
});

test('cache eviction conservatively restarts observed amounts and truncated sets remain balanced',()=>{
  const {w,bite}=observe(),m=mote();
  bite(m,11,23);
  for(let i=0;i<400;i++)bite(mote(),12,i);
  bite(m,13,24);
  assert.equal(snapshotSharedSeeds(w),undefined);
  for(let i=25;i<39;i++)bite(m,14,i);
  const row=sharedSeedFor(w,24);
  assert.equal(row.serial,1);
  assert.equal(row.earlier,1);
  assert.equal(row.other,7);
  assert.equal(row.parts.length,8);
  assert(validSharedSeeds(snapshotSharedSeeds(w),w.tick,w.rules));
  for(let i=0;i<300;i++){
    const a=mote();bite(a,15,1);bite(a,15,2);
  }
  const d=snapshotSharedSeeds(w);
  assert.equal(d.rows.length,SHARED_SEED_ROWS);
  assert(validSharedSeeds(d,w.tick,w.rules));
});

test('chain and restore a prior recorder, never replace a later observer, and exclude old rules',()=>{
  let calls=0;
  const grid={observeSeedBite(...args){
    assert.equal(this,grid);calls++;
    assert.deepEqual(args.slice(-2),[.8,.9]);return 'prior';
  }};
  const before=Object.getOwnPropertyDescriptor(grid,'observeSeedBite');
  const {w,bite}=observe(basin(10,grid));
  assert(startSharedSeeds(w));
  assert.equal(bite(mote(),11,3),'prior');assert.equal(calls,1);
  stopSharedSeeds(w);
  assert.deepEqual(Object.getOwnPropertyDescriptor(grid,'observeSeedBite'),before);
  assert(startSharedSeeds(w));
  const replaced=()=>{};
  grid.observeSeedBite=replaced;
  stopSharedSeeds(w);assert.equal(grid.observeSeedBite,replaced);
  assert.equal(startSharedSeeds({...w,rules:83}),false);
});

test('decoder rejects fake shared records, stale rows, impossible totals, missing or duplicate eaters',()=>{
  const {w,bite}=observe(),m=mote();
  bite(m,11,0,.125);bite(m,11,1,.375);
  const data=snapshotSharedSeeds(w);
  assert(validSharedSeeds(data,w.tick,w.rules));
  for(const alter of [
    r=>r.parts.pop(),r=>r.parts[0].amount+=1,r=>r.parts[1].id=0,r=>r.coTicks++,
    r=>r.firstEater=-1,r=>r.last++,r=>r.parts[0].last--,r=>r.parts[1].amount=0,
    r=>r.lastTogether=9,r=>r.remaining=NaN,r=>r.earlier=-1,r=>r.serial=0
  ]){
    const z=structuredClone(data);alter(z.rows[0]);
    assert.equal(validSharedSeeds(z,w.tick,w.rules),false);
  }
  assert(!validSharedSeeds(data,w.tick+SHARED_SEED_TICKS,w.rules));
  assert(!validSharedSeeds(data,w.tick,83));
});

test('historical journeys may be absent and a pruned cell can have no current index',()=>{
  const w=basin(0);w.rules=84;
  const {bite,stock}=observe(w),m=mote();
  delete m.journey;
  stock.set(m,{creatureEnergy:100,parentBodyId:-1,pollenParentId:0});
  bite(m,1,0);
  w.tick=2;
  const s=stock.get(m);
  s.creatureEnergy-=5;
  w.state.spatialGrid.observeSeedBite({id:1,massPoints:[]},{},m,s,2,5,1,1);
  const data=snapshotSharedSeeds(w),r=data.rows[0];
  assert.equal(validSharedSeeds(data,2,84),true);
  assert.deepEqual([r.parent,r.donor,r.release,r.formed,r.firstEater],[null,0,null,null,0]);
  assert.deepEqual(r.parts.map(p=>p.slot),[0,-1]);
  r.release=0;r.formed=1;
  assert.equal(validSharedSeeds(data,2,84),false);
});

test('a valid trajectory can start at zero but neither fusion nor first intake can occur that same tick',()=>{
  const {w,bite}=observe(basin(1)),m=mote();
  m.journey=[0,0,0,1,0,0,0,0];
  bite(m,2,0);bite(m,2,1);
  const data=snapshotSharedSeeds(w);
  assert(validSharedSeeds(data,2,84));
  data.rows[0].release=1;
  assert(!validSharedSeeds(data,2,84));
});

test('an unlisted eater taking several portions alone does not create a shared tick',()=>{
  const {w,bite}=observe(),m=mote();
  for(let i=1;i<9;i++)bite(m,i+10,i);
  bite(m,19,11);bite(m,19,11,1,1);
  assert.equal(sharedSeedFor(w,1).coTicks,0);
  bite(m,19,12);bite(m,19,11);
  assert.equal(sharedSeedFor(w,1).coTicks,1);
  assert(validSharedSeeds(snapshotSharedSeeds(w),19,w.rules));
});
