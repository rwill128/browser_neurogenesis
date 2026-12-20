import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { pairedTrial, runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { observeSupply, supplyStats } from '../../sim-server/public/observatory/supplyTrial.mjs';

const basin = {seed:15, scale:1, habitat:'archipelago', rules:138, gpu:false};

function feedingGrid(width, height) {
  const size = config.GRID_CELL_SIZE, cols = Math.ceil(width / size);
  const grid = Array.from({length:cols * Math.ceil(height / size)}, () => []);
  grid.stationaryFoodCellSize = size;
  grid.pointCounts = new Uint32Array(grid.length);
  grid.surfaceTick = 1;
  function add(x, y, stock) {
    const p = {pos:{x,y}, life:1, radius:1, ...stock};
    grid[Math.floor(y / size) * cols + Math.floor(x / size)].push({particleRef:p});
    return p;
  }
  return {grid, add};
}

test('each real mouth sees the remaining material before its own withdrawal', async t => {
  const w = await createBasin(basin);
  t.after(() => w.dispose());
  const {grid,add} = feedingGrid(w.width,w.height);
  const p = add(80,80,{planktonEnergy:62});
  const water = {...w, state:{spatialGrid:grid}};
  const bodies = [w.living.get(9),w.living.get(6)];
  const observers = bodies.map(b=>observeSupply(water,b));
  grid.observeFood = {feeding(b) { for (const a of observers) a.feeding(b); }, bite() {}};
  water.tick++;
  w.fluid.depthField.fill(.125);
  // Give the two intact founders sequential contact with the same disk.
  // Matched pressure and zero affinity make stock and yield comparable.
  for (const [i,b] of bodies.entries()) {
    const m = b.massPoints.find(q=>q.nodeType===NodeType.EATER);
    const dx = p.pos.x-m.pos.x, dy = p.pos.y-m.pos.y;
    for (const q of b.massPoints) {
      q.pos.x+=dx; q.prevPos.x+=dx;
      q.pos.y+=dy; q.prevPos.y+=dy;
      q.shell=0;
    }
    b.setSpatialGrid(grid);
    Object.assign(b.surfaceGenes,{affinity:0,packing:0});
    b.tunedDepth = .125;
    b.creatureEnergy = b.currentMaxEnergy - (i ? 100 : 15.5);
    b._finalizeUpdateAndCheckStability(DT);
    if (!i) assert.equal(p.foodFraction,.75);
  }
  assert.ok(p.isEaten);
  assert.deepEqual(bodies.map(b=>b.energyGainedFromEating),[15.5,46.5]);
  assert.deepEqual(observers.map(o=>o.route.samples[1].stock),[[62,62,62],[46.5,46.5,46.5]]);
  for (const o of observers) assert.deepEqual(o.route.samples[1].counts,[1,1,1]);
});

function scene(x) {
  const {grid,add} = feedingGrid(200,150);
  const w = {tick:123, seed:2, rules:138, width:200, height:150, state:{spatialGrid:grid}};
  const b = {id:9, getAveragePosition:()=>({x,y:20})};
  return {w,b,add};
}

test('project the other path into this water, drawing each shared object once across the seam', () => {
  const left = scene(190);
  left.add(190,20,{planktonEnergy:80});
  const reference = observeSupply(left.w,left.b);
  left.w.tick++;
  reference.feeding(left.b);
  const {w,b,add} = scene(10);
  add(0,20,{planktonEnergy:40,foodFraction:.25});
  add(0,20,{detritusEnergy:5,foodFraction:.5});
  add(17,20,{planktonEnergy:20});
  add(180,20,{detritusEnergy:1});
  const a = observeSupply(w,b,reference.route,true);
  w.tick++;
  a.feeding({...b});
  assert.deepEqual(a.route.samples,[null]);
  a.feeding(b);
  const r = a.route.samples[1];
  assert.deepEqual(r.stock,[35,35,36]);
  assert.deepEqual(r.counts,[3,3,4]);
  assert.deepEqual(r.cross,{stock:[16,16,36],counts:[3,3,4]});
  assert.deepEqual(reference.route.samples[1].stock,[80,80,80]);
  const dots = [];
  for (let i=0; i<r.dots.length; i+=4) dots.push(r.dots.slice(i,i+4));
  assert.deepEqual(dots.sort((p,q)=>p[2]-q[2]),[[180,20,1,1],[0,20,5,1],[0,20,10,0],[17,20,20,0]]);
  assert.throws(()=>a.feeding(b),/Duplicate/);
  w.tick++;
  a.feeding(b);
  assert.equal(a.route.samples[2].cross,undefined);
});

test('bounding the illustration cannot truncate either measurement', () => {
  const {w,b,add} = scene(10);
  for (let i=0; i<162; i++) add(10,20,{planktonEnergy:10});
  const prior = observeSupply(w,b);
  const a = observeSupply(w,b,prior.route,true), plain = observeSupply(w,b,prior.route,false);
  w.tick++;
  for (const o of [prior,a,plain]) o.feeding(b);
  const {dots,omitted,...reading} = a.route.samples[1];
  assert.equal(dots.length,160*4);
  assert.equal(omitted,2);
  assert.deepEqual(reading.stock,[1620,1620,1620]);
  assert.deepEqual(reading.cross.counts,[162,162,162]);
  assert.deepEqual(plain.route.samples[1],reading);
});

const field = n => ({stock:[n,n,n],counts:n ? [1,1,1] : [0,0,0]});
function route(values, cross) {
  return {samples:[null,...values.map((v,i)=>v===null ? null :
    {x:i,y:0,...field(v),...(cross && {cross:field(cross[i])})})]};
}

test('only joint feeding passes count and gaps interrupt occupancy even with a shorter second life', () => {
  const values = [2,0,3,99,null,4,5,99];
  const a = route(values), b = route([1,1,1,null,99,0,0],[2,0,6,0,5,7,1]);
  const repeated = route(values,[0,1,0,7,0,4,0,9]);
  const s = supplyStats(a,b,repeated);
  assert.equal(s.samples,5);
  assert.deepEqual(s.ordinary[0],{radius:12,mean:14/5,occupied:4,longest:2});
  assert.deepEqual(s.blocked[1],{radius:24,mean:3/5,occupied:3,longest:3});
  assert.deepEqual(s.ordinaryInBlocked[2],{radius:48,mean:16/5,occupied:4,longest:2});
  assert.deepEqual(s.blockedInOrdinary[0],{radius:12,mean:1,occupied:2,longest:1});
  const empty = supplyStats(a,route([]));
  assert.equal(empty.samples,0);
  assert.deepEqual(empty.ordinary[0],{radius:12,mean:null,occupied:0,longest:0});
});

test('reject foreign paths and inconsistent observations on the repeated ordinary run', () => {
  const {w,b} = scene(10), {route:ref} = observeSupply(w,b);
  for (const key of ['id','seed','rules','start','width','height'])
    assert.throws(()=>observeSupply(w,b,{...ref,[key]:ref[key]+1}),/same animal/);
  const a = route([2]), blocked = route([3],[5]);
  assert.throws(()=>supplyStats(a,a),/Unmatched/);
  for (const change of [{x:10},{cross:null},{stock:[]},{stock:[2,2,3]},{counts:[1,2,2]}]) {
    const repeated = route([2],[6]);
    Object.assign(repeated.samples[1],change);
    assert.throws(()=>supplyStats(a,blocked,repeated),/Unmatched/);
  }
});

test('death before feeding cannot create an extra zero-stock sample', async t => {
  const w = await createBasin(basin);
  t.after(()=>w.dispose());
  w.step();
  w.living.get(7).creatureEnergy = .00001;
  const arm = await runArm(w,7,15,'motor',undefined,false,{supply:true});
  assert.equal(arm.death,2);
  assert.equal(arm.frames.length,2);
  assert.deepEqual(arm.route.samples,[null]);
  assert.equal(supplyStats(route([7]),arm.route).samples,0);
});

test('motor replay measures both paths and a third pass reproduces the ordinary continuation exactly', async t => {
  const w = await createBasin(basin);
  t.after(()=>w.dispose());
  while (w.tick<7) w.step();
  const file = await new Response(saveStream(w)).blob();
  const options = {id:9,start:7,mode:'motor',ticks:120};
  const {arms:[a,b],supply} = await pairedTrial(file,options,undefined,false);
  assert.equal(supply.samples,120);
  assert.deepEqual(supply,supplyStats(a.route,b.route));
  assert.equal(a.route.samples[0],null);
  assert.equal(a.route.samples.length,121);
  const i = a.frames.findIndex(f=>f.ate);
  assert.equal(i,66-options.start);
  assert.equal(b.frames.at(-1).loose,0);
  const normal = a.route.samples[i], held = b.route.samples[i];
  assert.notEqual(held.cross.stock[0],normal.stock[0]);
  assert.notEqual(held.cross.stock[0],held.stock[0]);
  const repeat = await runArm(w,9,120,'ordinary',undefined,false,{supply:true,reference:b.route});
  const both = supplyStats(a.route,b.route,repeat.route);
  assert.notDeepEqual(both.blockedInOrdinary,both.blocked);
  const reference = await createBasin(basin);
  t.after(()=>reference.dispose());
  while (reference.tick<127) reference.step();
  assert.equal(await digest(w),await digest(reference));
});
