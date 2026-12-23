import test from 'node:test';
import assert from 'node:assert/strict';
import { feedLinks } from '../../sim-server/public/full-sim/js/engine/linkFeeding.mjs';
import { maintainLinks } from '../../sim-server/public/full-sim/js/engine/linkMetabolism.mjs';
import { FOOD_YIELD, emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { ATE, TOUCH } from '../../sim-server/public/full-sim/js/classes/firstMeals.mjs';
import { looseStock } from '../../sim-server/public/full-sim/js/classes/plankton.mjs';
import { foodDetail, startFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';

const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a+' != '+b);
const config = {EVOLUTION_RULES:193, WORLD_WIDTH:100, WORLD_HEIGHT:100, GRID_CELL_SIZE:24,
  ENERGY_PER_PARTICLE:FOOD_YIELD};
const field = {IX:()=>0,depthField:[.5],scaleX:10,scaleY:10};
const cell = x => ({nodeType:NodeType.EYE, radius:1, pos:{x,y:40}, localReserve:10});
function fixture({x=40, at=x+3, y=40, material, grain}={}) {
  const p1=cell(x), p2=cell(x+12);
  const edge={p1,p2,restLength:12,mouth:1,girth:1,conductivity:.5,barb:0,armor:0,photo:0,...material};
  const grid=[];
  grid.surfaceTick=11;
  grid.pointCounts=new Uint32Array(25);
  grain ??= {pos:{x:at,y}, life:1, planktonEnergy:40, radius:.5};
  const slot=Math.floor(grain.pos.x/24)+5*Math.floor(grain.pos.y/24);
  grid[slot]=[{pointRef:p1},{particleRef:grain}];
  grid.pointCounts[slot]=1;
  const log={current:0};
  const body={massPoints:[p1,p2], springs:[edge], spatialGrid:grid, numEaterNodes:0, id:7,
    surfaceGenes:{breadth:0,affinity:0,packing:0}, tunedDepth:.5, observation:{firstMeals:log},
    energyGainedFromEating:0, creatureEnergy:20, currentMaxEnergy:100};
  const eat=(water=field)=>feedLinks(body,water,config,{},1);
  return {body,grain,edge,p1,p2,grid,log,eat};
}

test('a grain between two eyes pays the nearer end more and the exposed span records the catch',()=>{
  const {body,grain,edge,p1,p2,log,grid,eat}=fixture();
  const world={tick:10,width:100,height:100,rules:193,state:{spatialGrid:grid,simulationStep:11}};
  assert.ok(startFoodHistory(world));
  world.tick++;
  eat();
  close(body.creatureEnergy,60);
  close(body.energyGainedFromEating,40);
  close(p1.localReserve,40);
  close(p2.localReserve,20);
  close(looseStock(grain),0);
  assert.equal(log.current,TOUCH|ATE);
  assert.equal(edge.feedTick,11);
  close(edge.feedAt,.25);
  assert.ok(!Object.keys(edge).includes('feedTick'));
  const detail=foodDetail(world,body);
  assert.equal(detail.window.last.link,true);
  assert.equal(detail.window.last.mouth,1);
  assert.equal(detail.window.blind,1);
  grid.surfaceTick++;
  eat();
  assert.equal(edge.feedTick,11);
  close(body.creatureEnergy,60);
});

test('feeding wraps across the short final bin once, with a common finite supply for competing consumers',()=>{
  const a=fixture({x:98,at:1,material:{mouth:.25}});
  const b=fixture({x:-2,grain:a.grain});
  a.eat();
  close(a.grain.foodFraction,.75);
  close(a.grain.radius,.5*Math.sqrt(.75));
  close(a.body.energyGainedFromEating,10);
  b.eat();
  close(b.body.energyGainedFromEating,30);
  close(looseStock(a.grain),0);
  close(a.body.creatureEnergy+b.body.creatureEnergy,80);
});

test('detritus is finite, and packed food is excluded from liquid endpoint reserves',()=>{
  const grain={pos:{x:43,y:40},life:1,detritusEnergy:40,radius:.5};
  const {body,p1,p2,eat}=fixture({grain});
  body.provisions=emptyProvisions();
  body.surfaceGenes.packing=1;
  body.currentMaxEnergy=40;
  eat();
  close(body.energyGainedFromEating,20);
  close(looseStock(grain),20);
  close(body.provisions.held,5);
  close(body.creatureEnergy,35);
  close(p1.localReserve+p2.localReserve,35);
});

test('contact requires an exposed, functional span and a meal marker requires payment',()=>{
  for(const prepare of [
    a=>a.edge.mouth=0, a=>a.edge.detached=true, a=>a.p1.detached=true,
    a=>a.edge.fray=1, a=>a.p1.localPower=a.p2.localPower=0,
    a=>a.p2.pos.x=41.9, a=>a.body.massPoints.push(cell(43)), a=>a.grain.pos.y=40.83,
    a=>a.grain.pos.x=40.9, a=>a.grid.blockLooseUptake=()=>true, a=>a.body.currentMaxEnergy=20,
  ]) {
    const a=fixture();
    prepare(a);
    a.eat();
    close(looseStock(a.grain),40);
    assert.equal(a.edge.feedTick,undefined);
    assert.equal(a.log.current&ATE,0);
    close(a.body.creatureEnergy,20);
  }
});

test('coating, serrations, pigment, injury, stretch and amber reduce uptake. Resistance costs upkeep',()=>{
  const amount=(material,prepare,water)=>{
    const a=fixture({material});
    prepare?.(a);
    a.eat(water);
    return a.body.energyGainedFromEating;
  };
  close(amount({coat:1}),10);
  close(amount({barb:1}),22);
  close(amount({photo:1}),14);
  close(amount({fray:.5}),20);
  close(amount({},a=>a.p2.pos.x=64),20);
  const amber={...field,densityR:[20],densityG:[20],densityB:[0]};
  const blocked=amount({},null,amber);
  assert.ok(blocked>0 && blocked<40);
  close(amount({},a=>a.body.chemistry={Amber:1},amber),40);
  const plain=fixture(), protectedMouth=fixture();
  protectedMouth.body.chemistry={Amber:1};
  const cost=a=>maintainLinks(a.body,field,config,1).cost;
  close(cost(protectedMouth)-cost(plain),.5);
});

test('in a full Tidelands step, withholding only link uptake preserves contact but removes the catch',async()=>{
  const {createBasin}=await import('../../sim-server/public/observatory/world.mjs');
  async function sample(block) {
    const w=await createBasin({seed:1321,habitat:'tidelands',scale:4,rules:193,controller:'adaptive',gpu:false});
    try {
      const grid=w.state.spatialGrid;
      const touched=new Set(), paid=new Set();
      grid.blockLooseUptake=(body,site)=>{
        if (!(site.mouth>0 && site.p1 && site.p2)) return false;
        touched.add(body.id);
        return block;
      };
      grid.observeLinkMeal=(b,s,p,amount,t)=>{
        assert.ok(amount>0 && t>0 && t<1);
        assert.equal(s.feedTick,grid.surfaceTick);
        assert.ok(b.springs.includes(s));
        if(!b.massPoints.some(p=>p.nodeType===NodeType.EATER)) paid.add(b.id);
      };
      for(let i=0;i<12;++i) w.step();
      return {touched,paid};
    } finally {w.dispose()}
  }
  const live=await sample(false), blocked=await sample(true);
  assert.ok(live.paid.size>0);
  assert.ok([...live.paid].some(id=>blocked.touched.has(id)));
  assert.equal(blocked.paid.size,0);
});
