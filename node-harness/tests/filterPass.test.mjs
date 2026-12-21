import assert from 'node:assert/strict';
import test from 'node:test';
import { FilterPass, reindexFilter } from '../../sim-server/public/full-sim/js/engine/filterPass.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { looseStock } from '../../sim-server/public/full-sim/js/classes/plankton.mjs';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);
const config={WORLD_WIDTH:200,WORLD_HEIGHT:200,GRID_CELL_SIZE:20};
function cell(x) {
  return {nodeType:N.EATER,pos:{x,y:50},prevPos:{x,y:50},radius:2,localReserve:40,intakeLastTick:0};
}
function setup(start=40) {
  const a=cell(start), b=cell(start+30);
  const body={id:11,massPoints:[a,b],springs:[{p1:a,p2:b}],numEaterNodes:2,creatureEnergy:80,
    currentMaxEnergy:200,energyGainedFromEating:0,tunedDepth:.5,surfaceGenes:{mucus:.85,breadth:.3,affinity:0}};
  const water={size:20, IX:()=>0,scaleX:10,scaleY:10,Vx:[0],Vy:[0],referenceSize:10,depthField:[.5]};
  const grid=[], particles=[], state={spatialGrid:grid,fluidField:water,simulationStep:0,particles};
  const scatter=(p,detritusEnergy)=>particles.push({pos:p.pos,detritusEnergy,life:3,radius:1});
  function grain(x,y,energy) {
    const p={pos:{x,y},radius:1,life:10,planktonEnergy:energy};
    (grid[Math.floor(x/20)+Math.floor(y/20)*10]??=[]).push({particleRef:p});
    return p;
  }
  function step(n=1) {
    let pass;
    while(n-->0){
      state.simulationStep++;
      pass=new FilterPass(state,config,1/60,scatter);
      pass.update(body);
    }
    return pass;
  }
  return {step,grain,grid,water,particles,body,a,b};
}

test('mouth identity, secretion reach, overlap and amber decide where a strand can form',()=>{
  for(const block of [s=>s.a.nodeType=N.PREDATOR,s=>s.b.detached=true,s=>s.body.surfaceGenes.mucus=.3,
    s=>s.b.pos.x=43,s=>s.b.dyeLoad=.8,s=>s.a.localPower=0]) {
    const s=setup();
    block(s); s.step(40);
    assert.equal(s.body.filterWeb,undefined);
    close(s.body.creatureEnergy,80);
  }
  const {step,body}=setup();
  step(1); assert.ok(body.filterWeb.integrity<.25);
  step(20); assert.ok(body.filterWeb.integrity>=.25);
  assert.ok(body.filterWeb.cost>0);
  close(body.creatureEnergy+body.filterWeb.cost,80);
});

test('a seam catch leaves finite stock, cannot double-credit a mouth, and delivers later to both cells',()=>{
  const {body,step,grain,a,b}=setup(190);
  const p=grain(5,50,300), miss=grain(8,51.1,10), owned=grain(18,50,20);
  step(12);
  const f=body.filterWeb;
  close(f.load,240);
  close(looseStock(p),60);
  assert.equal(f.caught,1);
  assert.equal(f.meals,0);
  close(looseStock(miss),10);
  close(looseStock(owned),20);
  close(body.creatureEnergy+f.cost,80);
  step();
  assert.ok(f.meals>0);
  close(a.intakeLastTick,b.intakeLastTick);
  close(a.intakeLastTick+b.intakeLastTick,f.meals);
  close(f.load+f.meals+looseStock(p),300);
  close(body.creatureEnergy+f.cost,80+f.meals);
  close(body.creatureEnergy,a.localReserve+b.localReserve);
});

test('external cargo pulls both free supports across a current, edge-on drag vanishes and a grip resists',()=>{
  function run(vx,vy,loaded=false,stuck=false) {
    const {step,body,water,a,b}=setup();
    step(60);
    if(loaded)body.filterWeb.load=200;
    a.isGrabbing=stuck;
    water.Vx[0]=vx; water.Vy[0]=vy;
    step();
    return [50-a.prevPos.y,50-b.prevPos.y,body.filterWeb.bow];
  }
  assert.deepEqual(run(1,0),[0,0,0]);
  const base=run(0,.4), heavy=run(0,.4,true), held=run(0,.4,true,true);
  assert.ok(base.every(x=>x>0));
  assert.ok(heavy.every((x,i)=>x>base[i]));
  assert.equal(held[0],0);
  close(held[1],heavy[1]);
});

test('a loaded snag or excessive stretch recoils, spills once and takes time to replace',()=>{
  for(const reef of [true,false]){
    const {body,step,particles,water,a,b,grain}=setup();
    step(48);
    grain(55,50,24); step();
    if(reef) water.reefs={visible:()=>[{x:55,y:50,radius:4}]};
    else b.pos.x=b.prevPos.x=104;
    water.Vy[0]=.8;
    step();
    const f=body.filterWeb;
    close(f.spilled,24);
    assert.equal(f.load,0);
    assert.equal(f.tears,1);
    assert.ok(a.prevPos.x>a.pos.x);
    assert.equal(particles.length,1);
    const p=particles[0];
    close(takeFood(p,p.detritusEnergy,0,100),24);
    close(looseStock(p),0);
    b.pos.x=b.prevPos.x=70;
    water.reefs=null;
    step(30); assert.equal(f.integrity,0);
    step(20); assert.ok(f.integrity>=.25);
    assert.equal(particles.length,1);
  }
});

test('closing an endpoint stops its meal, starvation loses integrity, a substitute bud cannot acquire the load',()=>{
  const {body,step,particles,a,b,grain}=setup();
  step(60);
  grain(55,50,15); step();
  const f=body.filterWeb;
  a.dyeLoad=.8;
  const pass=step();
  close(a.intakeLastTick,0);
  assert.ok(b.intakeLastTick>0 && f.integrity<1);
  const prev=body.massPoints;
  body.massPoints=[b,a];
  reindexFilter(body,prev,pass);
  assert.deepEqual([f.a,f.b],[1,0]);
  const old=body.massPoints;
  body.massPoints=[cell(70),a];
  reindexFilter(body,old,pass);
  assert.equal(f.a,-1);
  assert.equal(f.b,-1);
  close(particles[0].detritusEnergy+f.meals,15);
  assert.equal(f.load,0);
});

test('sealed control pays the same secretion bill until capture and an absent control has no membrane',()=>{
  const trials=['normal','sealed','absent'].map(mode=>{
    const {grid,step,grain,body}=setup();
    grid.filterTrial=()=>mode;
    step(19); grain(55,50,60); step();
    return body;
  });
  const [normal,sealed,absent]=trials;
  close(normal.creatureEnergy,sealed.creatureEnergy);
  close(normal.filterWeb.load,60);
  close(sealed.filterWeb.load,0);
  assert.equal(absent.filterWeb,undefined);
  close(absent.creatureEnergy,80);
});
