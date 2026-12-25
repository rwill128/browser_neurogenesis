import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { NodeType as N } from '../../js/classes/constants.js';
import { Particle, takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { looseStock } from '../../sim-server/public/full-sim/js/classes/plankton.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { FIRST, LINK_END, MEAL_WORDS, NODE_END, searchMeals } from '../../sim-server/public/observatory/workerMeals.mjs';
import { indexBins, reserveBins } from '../../sim-server/public/full-sim/js/engine/residentBins.mjs';

function propose(body, particles, width=100, height=100, size=24) {
  const n=7, xy=new Float64Array(2*(n+particles.length));
  const cols=Math.ceil(width/size);
  const bins=reserveBins(null,cols*Math.ceil(height/size),particles.length,true);
  bins.stride=8;
  bins.epoch=1;
  for (const [i,p] of particles.entries()) {
    xy.set([p.pos.x,p.pos.y],2*(n+i));
    bins.order[i]=(99-i)*8;
  }
  indexBins(bins,xy,null,n,n+particles.length,true,cols,size,width,height);
  const offset=5, first=53;
  const data=new Float64Array(first+MEAL_WORDS+1).fill(-99);
  data[offset+FIRST]=first;
  searchMeals(body,{...bins,n,xy,width,height,size},data,offset);
  assert.equal(data[first+MEAL_WORDS],-99);
  return {data,first,start:data[offset+NODE_END],end:data[offset+LINK_END],particles};
}

const disk = x => ({pos:{x,y:12},radius:1,life:1,detritusEnergy:2});
test('worker visits node then spring mouths, reversing only the grains within each bin across a seam',()=>{
  const a={...disk(99),nodeType:N.EATER}, b={...disk(110),nodeType:N.EATER};
  const body={massPoints:[a,b],springs:[{p1:a,p2:b,mouth:1,girth:1}]};
  const {data,first,start,end}=propose(body,[97,98,1,0,4,6,10,29].map(disk));
  const pairs=(from,to)=>{
    const out=[];
    for(let j=from;j<to;j+=4) out.push([data[j],data[j+1]]);
    return out;
  };
  assert.deepEqual(pairs(first,start),[[0,1],[0,0],[0,3],[0,2],[1,6]]);
  assert.deepEqual(pairs(start,end),[[0,5],[0,4],[0,3],[0,2]]);
});

test('a missing grid or a crowded last mouth cancels the entire proposal without writing into the next mesh',()=>{
  const a={...disk(20),nodeType:N.EATER}, b=disk(31);
  const body={massPoints:[a,b],springs:[{p1:a,p2:b,mouth:1,girth:1}]};
  const food=Array.from({length:MEAL_WORDS/4},()=>disk(20));
  const full=propose(body,food);
  assert.equal(full.end-full.first,MEAL_WORDS);
  const overflow=propose(body,[...food,disk(25)]);
  assert.deepEqual([overflow.start,overflow.end],[-1,-1]);
  const d=new Float64Array(128);
  d[FIRST]=40;
  searchMeals(body,null,d,0);
  assert.equal(d[NODE_END],-1);
  assert.equal(d[LINK_END],-1);
  d[FIRST]=0;
  searchMeals({massPoints:[],springs:[]},null,d,0);
  assert.equal(d[NODE_END],0);
  assert.equal(d[LINK_END],0);
});

test('live stock, prior bites and partial uptake give the same ordered result for two competing node mouths',async t=>{
  const world=await createBasin({seed:7319, rules:204, gpu:false});
  t.after(()=>world.dispose());
  const {GRID_CELL_SIZE:size, GRID_COLS:cols, GRID_ROWS:rows, WORLD_WIDTH:w, WORLD_HEIGHT:h}=config;
  function consume(body,worker) {
    const a=body.massPoints[0], b=body.massPoints[1];
    for (const [i,p] of [a,b].entries()) {
      p.nodeType=N.EATER;
      p.radius=2;
      p.shell=0;
      p.localReserve=10;
      p.pos.x=size+i;
      p.pos.y=12;
      p.fedLastTick=true;
      p.intakeLastTick=55;
    }
    const edge=body.springs[0];
    Object.assign(edge,{p1:a,p2:b,restLength:1,mouth:0});
    body.massPoints=[a,b];
    body.springs=[edge];
    body.numEaterNodes=2;
    body.currentMaxEnergy=100;
    body.creatureEnergy=50;
    body.energyGainedFromEating=0;
    const grid=Array.from({length:cols*rows},()=>[]);
    grid.pointCounts=new Uint32Array(grid.length);
    const seen=[];
    const particles=[size-1,size-2,size-3,size+1,size].map(disk);
    for (const particleRef of particles) grid[Math.floor(particleRef.pos.x/size)].push({particleRef});
    grid.observeFood={contact:(_,p,g)=>seen.push([p===a?0:1,particles.indexOf(g)]),bite(){}};
    grid.blockLooseUptake=(_,p,g)=>p===a && g===particles[0];
    body.setSpatialGrid(grid);
    const meals=worker && propose(body,particles,w,h,size);
    particles[2].radius=.1;
    particles[4].life=0;
    body._finalizeUpdateAndCheckStability(DT,undefined,worker,worker && {
      meals,interactionPoints:[a,b],center:body.getAveragePosition(),
    });
    return {seen,stock:particles.map(p=>p.life),intake:[a,b].map(p=>p.intakeLastTick)};
  }
  const serial=consume(world.population[0],false);
  const parallel=consume(world.population[1],true);
  assert.deepEqual(serial.seen,[[0,1],[0,0],[0,3],[1,0]]);
  assert.deepEqual(parallel,serial);
});

test('the staged organ list preserves field forces between two feeding resets',async t=>{
  const w=await createBasin({seed:7319,rules:221,scale:1,gpu:false});
  t.after(()=>w.dispose());
  const body=w.population.find(b=>b.massPoints.length>=4);
  const prey=w.population.find(b=>b!==body);
  const [mouth,idle,field,fang]=body.massPoints, target=prey.massPoints[0];
  const {GRID_CELL_SIZE:size,GRID_COLS:cols,GRID_ROWS:rows}=config;
  body.massPoints=[mouth,idle,field,fang];
  Object.assign(mouth,{nodeType:N.EATER,fedLastTick:true,intakeLastTick:2});
  Object.assign(idle,{nodeType:N.EYE});
  Object.assign(field,{nodeType:N.REPULSOR,radius:2,currentExertionLevel:1,localPower:1});
  Object.assign(fang,{nodeType:N.PREDATOR,fedLastTick:true,intakeLastTick:3});
  const grid=Array.from({length:cols*rows},()=>[]);
  grid.pointCounts=new Uint32Array(grid.length);
  body.setSpatialGrid(grid);
  Object.assign(field.pos,{x:3*size-1,y:3*size});
  Object.assign(target.pos,{x:3*size+1,y:3*size});
  const k=3*cols+2;
  grid[k].push({bodyRef:body,pointRef:field},{bodyRef:body,pointRef:mouth});
  grid[k+1].push({bodyRef:prey,pointRef:target});
  grid.pointCounts[k]=2;
  grid.pointCounts[k+1]=1;
  const seen=[];
  grid.observeFieldForce=(_,p,b,q,x)=>{
    assert.ok(p===field && b===prey && q===target && x<0);
    seen.push([mouth.intakeLastTick,fang.intakeLastTick]);
  };
  body._finalizeUpdateAndCheckStability(DT,undefined,true,{
    interactionPoints:[mouth,field,fang],center:body.getAveragePosition(),
    meals:{first:0,start:0,end:0},
  });
  assert.deepEqual(seen,[[0,3]]);
  assert.equal(fang.intakeLastTick,0);
  assert.equal(fang.fedLastTick,false);
});

// A radius-two mouth at x=1 faces one grain across the periodic seam.
// Keep the support and its spring passive. Match pressure exactly and
// switch off packing so gross intake, local credit and lost stock agree.
async function fringeFixture(t,rules,habitat,capacity=200) {
  const world=await createBasin({seed:7319,rules,gpu:false,habitat});
  t.after(()=>world.dispose());
  const {GRID_CELL_SIZE:size,GRID_COLS:cols,GRID_ROWS:rows,WORLD_WIDTH:w,WORLD_HEIGHT:h}=config;
  const body=world.population[0], [mouth,base]=body.massPoints, edge=body.springs[0];
  Object.assign(mouth,{nodeType:N.EATER,radius:2,shell:0});
  Object.assign(mouth.pos,{x:1,y:12});
  Object.assign(base,{nodeType:N.EYE});
  Object.assign(base.pos,{x:6,y:12});
  Object.assign(edge,{p1:mouth,p2:base,restLength:5,mouth:0});
  Object.assign(body,{massPoints:[mouth,base],springs:[edge],numEaterNodes:1,
    currentMaxEnergy:capacity,tunedDepth:.25});
  Object.assign(body.surfaceGenes,{affinity:0,packing:0});
  world.fluid.depthField.fill(.25);
  function run(worker,{distance=5,fringe=1,energy=40,dye=0,earlier=0,empty=false,affinity=0,stockIn=16,scrap=false}) {
    const grid=Array.from({length:cols*rows},()=>[]);
    grid.pointCounts=new Uint32Array(grid.length);
    body.setSpatialGrid(grid);
    body.creatureEnergy=energy;
    body.energyGainedFromEating=0;
    body.surfaceGenes.fringe=fringe;
    body.surfaceGenes.affinity=affinity;
    const reserve=Math.max(20,energy-100);
    Object.assign(mouth,{dyeLoad:dye,localPower:1,localReserve:reserve});
    base.localReserve=energy-reserve;
    const grain=new Particle(w+1-distance,12,world.fluid);
    Object.assign(grain,{size:1,radius:1,[scrap ? "detritusEnergy":"planktonEnergy"]:stockIn});
    const particles=empty ? [] : [grain];
    if (!empty) grid[Math.floor(grain.pos.x/size)+cols*Math.floor(12/size)].push({particleRef:grain});
    const meals=worker && propose(body,particles,w,h,size);
    // Another creature can take a bite after the worker submits its candidates.
    if (earlier) assert.equal(takeFood(grain,stockIn,0,earlier),earlier);
    const before=empty ? 0 : looseStock(grain);
    body._finalizeUpdateAndCheckStability(DT,undefined,worker,worker && {
      meals,interactionPoints:[mouth],center:body.getAveragePosition(),
    });
    assert.equal(body.isUnstable,false);
    const gain=body.creatureEnergy-energy;
    assert.ok(Math.abs(body.energyGainedFromEating-gain)<1e-10);
    assert.ok(Math.abs(mouth.intakeLastTick-gain)<1e-10);
    assert.ok(Math.abs(mouth.localReserve-reserve-gain)<1e-10);
    const stock=empty ? 0 : looseStock(grain);
    // Digestion at high affinity can saturate, wasting some material.
    if (affinity) assert.ok(before-stock+1e-10>=gain);
    else assert.ok(Math.abs(before-stock-gain)<1e-10);
    return {gain,stock,contact:mouth.feedingContact};
  }
  return options=>{
    const serial=run(false,options);
    assert.deepEqual(run(true,options),serial);
    return serial;
  };
}

test('rules 205 let the outer fringe catch a real grain across a seam',async t=>{
  const old=await fringeFixture(t,204);
  assert.equal(old({distance:3}).gain,16);
  assert.equal(old({distance:5}).gain,0);
  const bite=await fringeFixture(t,205);
  assert.equal(bite({distance:3.125,fringe:0}).gain,0);
  assert.equal(bite({distance:4,fringe:.5}).gain,16);
  assert.equal(bite({distance:4.125,fringe:.5}).gain,0);
  assert.deepEqual(bite({distance:5}),{gain:16,stock:0,contact:true});
  assert.deepEqual(bite({distance:5.125}),{gain:0,stock:16,contact:false});
  assert.equal(bite({empty:true}).gain,0);
});

test('rules 206 extend the feeding disk without extending a bare mouth',async t=>{
  const bite=await fringeFixture(t,206);
  assert.equal(bite({distance:3.125,fringe:0}).gain,0);
  assert.equal(bite({distance:5,fringe:.5}).gain,16);
  assert.equal(bite({distance:5.125,fringe:.5}).gain,0);
  assert.equal(bite({distance:7}).gain,16);
  assert.equal(bite({distance:7.125}).gain,0);
});

test('a fringe can only take live stock within its reach, activity and available room',async t=>{
  const bite=await fringeFixture(t,205);
  assert.deepEqual(bite({earlier:12}),{gain:0,stock:4,contact:false});
  assert.deepEqual(bite({earlier:16}),{gain:0,stock:0,contact:false});
  assert.deepEqual(bite({dye:.8}),{gain:0,stock:16,contact:false});
  assert.deepEqual(bite({dye:.4}),{gain:8,stock:8,contact:true});
  assert.deepEqual(bite({energy:196}),{gain:4,stock:12,contact:true});
  assert.deepEqual(bite({energy:200}),{gain:0,stock:16,contact:true});
});

test('a mouth digests fresh Tidelands grains separately, with no multiplier on dead tissue',async t=>{
  const old=await fringeFixture(t,204,'tidelands');
  const options={distance:3,stockIn:62,affinity:1};
  const single=old(options).gain;
  assert.ok(single>0 && single<62);
  const bite=await fringeFixture(t,205,'tidelands',320);
  const clump=bite({...options,stockIn:4*62});
  assert.ok(Math.abs(clump.gain-4*single)<1e-10);
  assert.equal(clump.stock,0);
  assert.equal(bite({...options,scrap:true}).gain,single);
  assert.deepEqual(bite({distance:3,stockIn:4*62,energy:310}),{gain:10,stock:238,contact:true});
  const lean=await fringeFixture(t,208,'tidelands',320);
  assert.ok(Math.abs(lean({...options,stockIn:3*62}).gain-3*single)<1e-10);
  assert.equal(lean({...options,scrap:true}).gain,single);
  assert.deepEqual(lean({distance:3,stockIn:3*62,energy:310}),{gain:10,stock:176,contact:true});
});
