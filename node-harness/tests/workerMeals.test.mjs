import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { NodeType as N } from '../../js/classes/constants.js';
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
      meals,feeders:[a,b],center:body.getAveragePosition(),hasField:false,
    });
    return {seen,stock:particles.map(p=>p.life),intake:[a,b].map(p=>p.intakeLastTick)};
  }
  const serial=consume(world.population[0],false);
  const parallel=consume(world.population[1],true);
  assert.deepEqual(serial.seen,[[0,1],[0,0],[0,3],[1,0]]);
  assert.deepEqual(parallel,serial);
});
