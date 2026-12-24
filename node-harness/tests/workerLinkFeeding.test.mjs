import test from 'node:test';
import assert from 'node:assert/strict';
import { feedLinks, findLinkMeals } from '../../sim-server/public/full-sim/js/engine/linkFeeding.mjs';
import { indexBins, reserveBins } from '../../sim-server/public/full-sim/js/engine/residentBins.mjs';
import { FOOD_YIELD, emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';

const config={EVOLUTION_RULES:204,WORLD_WIDTH:100,WORLD_HEIGHT:100,GRID_CELL_SIZE:24,
  ENERGY_PER_PARTICLE:FOOD_YIELD};
const water={IX:()=>0,depthField:[.5],scaleX:10,scaleY:10};
const point=(x,y=40)=>({pos:{x,y},radius:1,localReserve:10});
function world(coordinates) {
  const p1=point(94), p2=point(109);
  const edge={p1,p2,restLength:15,mouth:1,girth:1};
  const particles=coordinates.map(([x,y=40,radius=.5],id)=>
    ({pos:{x,y},radius,life:1,planktonEnergy:40,id}));
  const grid=Array.from({length:25},()=>[{pointRef:p1}]);
  grid.pointCounts=new Uint32Array(25).fill(1);
  grid.surfaceTick=91;
  const log=[];
  grid.observeFood={
    linkContact:(body,edge,p,t)=>log.push(['contact',body.springs.indexOf(edge),p.id,t]),
    linkBite:(body,edge,p,meal,t)=>log.push(['bite',body.springs.indexOf(edge),p.id,t,meal]),
  };
  const body={massPoints:[p1,p2],springs:[edge],spatialGrid:grid,
    surfaceGenes:{breadth:0,affinity:0,packing:0},tunedDepth:.5,
    currentMaxEnergy:500,creatureEnergy:20,energyGainedFromEating:0,
    _resolveDyeEffectScale:()=>1};
  const n=10, xy=new Float64Array(2*(n+particles.length));
  const bins=reserveBins(null,25,particles.length,true);
  bins.stride=8;
  bins.epoch=1;
  for (const p of particles) {
    const {x,y}=p.pos;
    grid[Math.floor(x/24)+5*Math.floor(y/24)].push({particleRef:p});
    xy.set([x,y],2*(n+p.id));
    bins.order[p.id]=8*(101-p.id*3); // stable slots differ from encounter order
  }
  indexBins(bins,xy,null,n,n+particles.length,true,5,24,100,100);
  return {body,particles,edge,grid,log,food:{...bins,n,xy,width:100,height:100,size:24,cols:5}};
}

// Capture the forward order, then apply the same per-spring bin reversal
// as the owner writer. A padded range catches ordinal vs raw-offset errors.
function propose({body,particles,food}) {
  const records=[];
  assert.equal(findLinkMeals(body,food,(e,p,t,d2,k)=>records.push([e,p,t,d2,k])),true);
  const data=new Float64Array(14+4*records.length).fill(-1);
  let end=7;
  for (let i=0; i<records.length;) {
    let after=i+1;
    while (after<records.length && records[i][0]===records[after][0] &&
        records[i][4]===records[after][4]) after++;
    for (let j=after-1; j>=i; j--) {
      data.set(records[j].slice(0,4),end);
      end+=4;
    }
    i=after;
  }
  return {records,data,start:7,end,particles};
}

test('link geometry crosses a short last column, excludes covered spans and halts on overflow',()=>{
  const a=world([[1],[95],[98],[4],[3],[94.5],[8.5],[5,42.4],[6,42],[2,41]]);
  a.body.massPoints.push(point(103));
  const {records}=propose(a);
  assert.deepEqual(records.map(([edge,p,,,k])=>[edge,p,k]),[
    [0,1,8],[0,2,9],[0,0,5],[0,3,5],[0,8,5],[0,9,5],
  ]);
  assert.equal(records[2][2],7/15);
  assert.equal(records[4][3],4);
  const seen=[];
  assert.equal(findLinkMeals(a.body,a.food,(e,p)=>{ seen.push(p); return seen.length<2; }),false);
  assert.deepEqual(seen,[1,2]);
  assert.deepEqual(a.log,[]);
  for (const change of [
    a=>a.edge.p2.pos.x=96, a=>a.edge.mouth=0, a=>a.edge.detached=true,
    a=>a.edge.p1.detached=true, a=>a.edge.fray=1,
  ]) {
    const b=world([[95]]);
    change(b);
    assert.equal(propose(b).records.length,0);
  }
});

test('the live stock, supply, shrinkage, inhibition and contact order decide worker-proposed meals',()=>{
  const run=(parallel,change=()=>{})=>{
    const a=world([[1],[95],[98],[2],[3,41,1],[4,41,.68],[5,41.5],[6]]);
    const {body,edge,particles,log}=a;
    edge.mouth=.25;
    body.springs.push({...edge,mouth:1});
    const meals=parallel ? propose(a) : undefined;
    // Both mouth surfaces see opening disks. One disk shrinks out of
    // reach and another vanishes before either spring gets its turn.
    takeFood(particles[4],40,0,30);
    takeFood(particles[2],40,0,40);
    const field={...water};
    change(a,field);
    feedLinks(body,field,config,{},undefined,meals);
    return {log,particles,energy:body.creatureEnergy,gain:body.energyGainedFromEating,
      reserves:body.massPoints.map(p=>p.localReserve),provisions:body.provisions,
      markers:body.springs.map(e=>[e.feedTick,e.feedAt])};
  };
  const result=run(true);
  assert.deepEqual(result,run(false));
  assert.deepEqual(result.log.filter(r=>r[0]==='contact').map(r=>r[2]),[1,7,5,3,0,1,7,3,0]);
  for (const change of [
    a=>a.body.currentMaxEnergy=34,
    a=>a.grid.blockLooseUptake=(_b,_e,p)=>p.id!==1,
    a=>{ a.body.provisions=emptyProvisions(); a.body.surfaceGenes.packing=1; },
    a=>a.edge.p1.localPower=a.edge.p2.localPower=0,
    a=>a.edge.coat=.9,
    a=>a.edge.fray=.5,
    a=>a.particles[1].detritusEnergy=9,
    (_a,f)=>Object.assign(f,{densityR:[20],densityG:[20],densityB:[0]}),
  ]) assert.deepEqual(run(true,change),run(false,change));
});

test('an empty accepted range skips the live search, a missing proposal runs it',()=>{
  const a=world([[2]]);
  feedLinks(a.body,water,config,{},1,{start:7,end:7});
  assert.equal(a.log.length,0);
  feedLinks(a.body,water,config,{},1);
  assert.equal(a.log.length,2);
});
