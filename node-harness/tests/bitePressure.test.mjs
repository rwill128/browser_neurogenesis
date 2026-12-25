import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { BITE_EFFICIENCY, toothLoad } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { startBiteFlow, snapshotBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { strikeCaption } from '../../sim-server/public/observatory/biteMarks.mjs';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);
const point=x=>({pos:{x,y:15},prevPos:{x,y:15},radius:1,invMass:1,mass:1,nodeType:N.EATER,
  localReserve:20,linkCount:1,policyOrigin:x});
function body(id,p,q){
  return {id,massPoints:[p,q],springs:[{p1:p,p2:q,stiffness:160}],surfaceGenes:{hardness:.25},
    creatureEnergy:40,currentMaxEnergy:100,energyGainedFromPredation:0,energyCostFromPredatorNodes:0,
    _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
}
function trial(rules=178,span=2.6){
  const p=point(99),q=point(span-1);
  Object.assign(p,{nodeType:N.PREDATOR,predatorRadiusGene:5});
  q.shell=.08;
  const a=body(0,p,point(97)),b=body(1,q,point(span+1));
  const cfg={EVOLUTION_RULES:rules,GRID_CELL_SIZE:10,WORLD_WIDTH:100,WORLD_HEIGHT:100,
    PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:0,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:2};
  const impacts=[],meals=[],drinks=[];
  const grid={observeLoad:(...args)=>impacts.push(args[5]),observeExchange:(x,y,n)=>meals.push(n),
    observeEmbeddedMeal:(x,y,p,q,n)=>drinks.push(n)};
  const world={tick:0,rules,state:{spatialGrid:grid},living:new Map([[0,a],[1,b]])};
  startBiteFlow(world);
  const pass=new FangPass();
  const total=()=>a.creatureEnergy+b.creatureEnergy+a.energyCostFromPredatorNodes;
  function step(){
    const start=total();
    grid.surfaceTick=++world.tick;
    pass.finish([a,b],cfg,grid);
    world.biteFlow=snapshotBiteFlow(world);
    for(const x of [a,b]) near(x.creatureEnergy,x.massPoints.reduce((n,p)=>n+p.localReserve,0));
    near(total(),start);
  }
  return {p,q,a,b,world,grid,step,impacts,meals,drinks};
}

test('a supported socket presses a still target across a seam, pays locally and recoils',()=>{
  const {p,q,a,b,step,impacts,world}=trial();
  step();
  const [l]=impacts;
  assert.ok(l.driveCost>0 && a.energyGainedFromPredation>0);
  near(l.driveCost,a.energyCostFromPredatorNodes);
  near(p.localReserve,20-l.driveCost+a.energyGainedFromPredation);
  near(q.localReserve,20-a.energyGainedFromPredation);
  const recoil=p.prevPos.x-p.pos.x;
  assert.ok(recoil>0);
  near(recoil,q.pos.x-q.prevPos.x);
  near(l.driveCost*BITE_EFFICIENCY,recoil**2+l.work);
  assert.ok(validBiteFlow(world.biteFlow,world));
  assert.match(recentBites(world,b),/Energy spent pressing/);
  const load=world.biteFlow.rows[0].contact.load;
  near(load.driveCost,l.driveCost);
  load.driveCost=-1;
  assert.equal(validBiteFlow(world.biteFlow,world),false);
});

test('no powered blow from a thorn, empty socket, old save, withdrawal, unsupported or unreachable tip',()=>{
  for (const mode of ['thorn','off','empty','old','withdrawn','unsupported','miss','poisoned']){
    const {p,q,a,grid,step}=trial(mode==='old'?177:178,mode==='miss'?3.3:2.6);
    if(mode==='thorn')p.thorn=true;
    if(mode==='off')grid.omitBitePressure=()=>true;
    if(mode==='poisoned')p.toxinLoad=1;
    if(mode==='empty')a.creatureEnergy=p.localReserve=a.massPoints[1].localReserve=0;
    if(mode==='withdrawn')p.fangExtension=0;
    if(mode==='unsupported')a.springs.length=0;
    step();
    near(a.energyCostFromPredatorNodes,0);
    near(a.energyGainedFromPredation,0);
    near(q.shell,.08);
  }
});

test('a failed press costs energy and an empty stomach cannot fund the impact with the meal',()=>{
  const {p,q,a,step,impacts}=trial(178,3.18);
  p.localReserve=a.massPoints[1].localReserve=.0001;
  a.creatureEnergy=.0002;
  q.shell=1;
  step();
  assert.ok(impacts[0].driveCost>0 && impacts[0].driveCost<=.0001);
  near(a.energyGainedFromPredation,0);
  assert.ok(q.shell>0 && q.shell<1);
  assert.ok(p.localReserve>=0);
});

test('powered oblique work balances motion and the finite motor payment with friction',()=>{
  for(const energy of [1e-6,.002,3]){
    const {a,b,p,q}=trial();
    const tooth={ux:1,uy:0,first:1.6,tip:.45,radius:1,x:2.8,y:.5,item:{bodyRef:b,pointRef:q}};
    q.prevPos.y+=.12;
    const points=[...a.massPoints,...b.massPoints];
    const motion=()=>points.reduce((v,p)=>v+.5*((p.pos.x-p.prevPos.x)**2+(p.pos.y-p.prevPos.y)**2),0);
    const start=motion(),l=toothLoad(tooth,a,p,true,false,{speed:.5,energy});
    assert.ok(l.friction>0 && l.driveCost>0 && l.driveCost<=energy);
    near(l.driveSpeed*l.impulse,l.driveCost*BITE_EFFICIENCY);
    near(start+l.driveCost*BITE_EFFICIENCY,motion()+l.work);
  }
});

test('lodged intake follows only the original living tissue, stops on release or inhibition and uses no second blow',()=>{
  for(const mode of ['drink','off','retract','replacement','inhibited','full']){
    const {a,b,p,q,step,impacts,drinks,meals,grid,world}=trial();
    step();
    assert.ok(p.embedded);
    for(const m of [...a.massPoints,...b.massPoints]) Object.assign(m.prevPos,m.pos);
    const paid=a.energyGainedFromPredation;
    if(mode==='off')grid.omitEmbeddedMeal=()=>true;
    if(mode==='retract')p.fangExtension=0;
    if(mode==='replacement')q.policyOrigin+=10;
    if(mode==='inhibited')p.toxinLoad=1;
    if(mode==='full')a.currentMaxEnergy=a.creatureEnergy;
    step();
    assert.equal(impacts.length,1);
    if(mode==='drink'){
      assert.ok(drinks[0]>0 && drinks[0]<=5);
      near(a.energyGainedFromPredation,paid+drinks[0]);
      near(meals[1],drinks[0]);
      near(world.biteFlow.rows[0].embeddedGain,drinks[0]);
      assert.match(strikeCaption(world.biteFlow.rows[0]),/#0 drew from #1/);
      assert.ok(validBiteFlow(world.biteFlow,world));
      assert.match(recentBites(world,a),/lodged fang/);
      world.biteFlow.rows[0].embeddedGain=999;
      assert.equal(validBiteFlow(world.biteFlow,world),false);
    }else{
      assert.equal(drinks.length,0,mode);
      near(a.energyGainedFromPredation,paid);
    }
  }
});

test('a live puncture resumes with the same target, subsequent meals and full world state',async t=>{
  const w=await createBasin({scale:4,seed:1321,rules:178,controller:'adaptive',gpu:false,habitat:'archipelago'});
  t.after(()=>w.dispose());
  while(w.tick<15)w.step();
  const a=w.living.get(112);
  const prior=a.energyGainedFromPredation;
  assert.ok(a.massPoints.some(p=>p.embedded?.id===127));
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  let meals=0;
  copy.state.spatialGrid.observeEmbeddedMeal=(a,b,p,q,n)=>{if(a.id===112 && b.id===127)meals+=n;};
  for(let i=0;i<45;i++){w.step();copy.step();}
  assert.ok(meals>0 && a.energyGainedFromPredation>=prior+meals-1e-8);
  assert.equal(await digest(w),await digest(copy));
});

test('direct and embedded feeding draw only through an open wound and debit each connected cell',()=>{
  const old=trial(210), live=trial(211);
  for(const t of [old,live]) t.step();
  const paid=live.a.energyGainedFromPredation;
  assert.ok(paid>0);
  near(paid,2*old.a.energyGainedFromPredation);
  near(live.q.localReserve,20-paid/2);
  near(live.b.massPoints[1].localReserve,20-paid/2);
  near(old.b.massPoints[1].localReserve,20);
  near(live.impacts[0].penetration,old.impacts[0].penetration);
  for(const t of [old,live]) {
    assert.ok(t.p.embedded);
    for(const m of [...t.a.massPoints,...t.b.massPoints]) Object.assign(m.prevPos,m.pos);
    t.step();
    assert.ok(t.drinks[0]>0);
    assert.ok(validBiteFlow(t.world.biteFlow,t.world));
  }
  assert.ok(live.drinks[0]>old.drinks[0]);
  // The impact frayed the connection before the lodged fang took a second drink.
  const fraction=1-live.b.springs[0].fray;
  assert.ok(fraction>0 && fraction<1);
  near(live.b.massPoints[1].localReserve,20-paid/2-live.drinks[0]*fraction/(1+fraction));
});

test('toxin still reaches the fang through a depleted wound and an unbroken shell stops withdrawal',()=>{
  const t=trial(211);
  t.q.localReserve=0;
  t.q.toxinStock=.25;
  t.b.creatureEnergy=20;
  t.step();
  assert.ok(t.a.energyGainedFromPredation>0 && t.p.toxinLoad>0);
  const blocked=trial(211);
  blocked.p.localReserve=blocked.a.massPoints[1].localReserve=.0001;
  blocked.a.creatureEnergy=.0002;
  blocked.q.shell=1;
  blocked.step();
  assert.ok(blocked.q.shell>0);
  near(blocked.b.creatureEnergy,40);
});
