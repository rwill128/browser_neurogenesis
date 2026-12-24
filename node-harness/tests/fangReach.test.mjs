import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { toothReach, TOOTH_REACH, MAX_TOOTH_REACH } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { FangPass, projectFang } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { foldSignal } from '../../sim-server/public/full-sim/js/engine/fangFold.mjs';
import { validEmbedding } from '../../sim-server/public/full-sim/js/engine/embedding.mjs';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { BITE_EFFICIENCY } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';

const config = { EVOLUTION_RULES:200, WORLD_WIDTH:100, WORLD_HEIGHT:100, GRID_CELL_SIZE:10,
  PREDATOR_RADIUS_GENE_MAX:10, ENERGY_SAPPED_PER_PREDATION_BASE:0, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:2 };
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-9, a+' vs '+b);
const point = (x,y=40) => ({ pos:{x,y}, prevPos:{x,y}, radius:1, invMass:1, mass:1, nodeType:N.EATER,
  localReserve:20, linkCount:1, policyOrigin:x });
function body(id,p,q) {
  return { id, massPoints:[p,q], springs:[{p1:p,p2:q,stiffness:160}], surfaceGenes:{hardness:.25},
    creatureEnergy:40, currentMaxEnergy:100, energyGainedFromPredation:0, energyCostFromPredatorNodes:0,
    _resolveDyeEffectScale:()=>1, _sanitizePredatorRadiusGene:n=>n };
}
function fixture(reach=2, distance=4.8, offset=0) {
  const fang = Object.assign(point(99), {nodeType:N.PREDATOR,predatorRadiusGene:5,fangReach:reach});
  const prey = point(distance-1,40+offset);
  const attacker = body(0,fang,point(97)), victim = body(1,prey,point(distance+1,40+offset));
  const hits = [], grid = attacker.spatialGrid = { surfaceTick:0,
    observeFangStress:(b,p,tooth,load,shock,flex) => hits.push({tooth,load,shock,flex}) };
  const pass = new FangPass();
  function step(rules=200, reefs) {
    grid.surfaceTick++;
    pass.finish([attacker,victim],{...config,EVOLUTION_RULES:rules},grid,reefs);
    close(attacker.creatureEnergy+victim.creatureEnergy+attacker.energyCostFromPredatorNodes,80);
  }
  return { attacker, victim, fang, prey, step, hits };
}

test('the shaft changes length independently of width, support angle and withdrawal',()=>{
  const {attacker,fang} = fixture();
  const project = (rules=200) => projectFang(attacker,fang,{...config,EVOLUTION_RULES:rules});
  fang.fangAngle = .6;
  fang.fangBend = .4;
  for (const [gene,ratio] of [[undefined,1],[NaN,1],[.2,.7],[.7,.7],[1.6,1.6],[3,2]]) {
    fang.fangReach = gene;
    for (const extension of [.1,.5,1]) {
      fang.fangExtension = extension;
      const t = project();
      close(t.length+t.tip,1+extension*(TOOTH_REACH*ratio-1));
      close(t.tip,.49);
      close(t.rootX,1);
      close(t.rootY,0);
      close(t.ux,Math.cos(1));
      close(t.uy,Math.sin(1));
    }
  }
  close(toothReach(fang,200),MAX_TOOTH_REACH);
  const old = project(199);
  close(old.length+old.tip,TOOTH_REACH);
  close(old.ux,Math.cos(.6));
  fang.fangExtension = 0;
  assert.equal(project(),null);
  fang.thorn = true;
  assert.deepEqual(project(),project(199));
  close(project().ux,Math.cos(.6));
  close(project().length+project().tip,TOOTH_REACH);
  fang.thorn = false;
  fang.fangExtension = 1;
  attacker.springs[0].detached = true;
  assert.equal(project(),null);
});

test('a long fang bites and lodges across a seam, then comes free when turned away',()=>{
  const {attacker,fang,prey,step,hits} = fixture();
  step(199);
  step(200,{rocks:[{x:102,y:40,radius:.6}]});
  fang.fangExtension = .8;
  step();
  assert.equal(hits.length,0);
  fang.fangExtension = 1;
  step();
  assert.equal(hits.length,1);
  assert.ok(attacker.energyGainedFromPredation>0);
  close(hits[0].tooth.x,4.8);
  assert.ok(validEmbedding(fang.embedded,fang,prey,200));
  assert.ok(!validEmbedding(fang.embedded,fang,prey,199));
  assert.ok(!validEmbedding(fang.embedded,{...fang,fangReach:1.5},prey,200));
  fang.fangBend = 1;
  step();
  assert.equal(fang.embedded,undefined);
  assert.equal(hits.length,1);
});

test('the fold sense and the physical strike use the same bent shaft and straightening control',()=>{
  for (const straight of [false,true]) {
    const {attacker,fang,step,hits} = fixture();
    fang.fangAngle = .6;
    fang.fangBend = Math.PI/2-.6;
    attacker.spatialGrid.straightWeapon = () => straight;
    const own = point(99,44.8);
    own.localReserve = 0;
    attacker.massPoints.push(own);
    fang.fangExtension = 0;
    close(foldSignal(attacker,fang,config),straight ? 0 : .6/3.4);
    fang.fangExtension = 1;
    step();
    assert.equal(hits.length,1);
    assert.equal(hits[0].tooth.item.bodyRef===attacker,!straight);
    close(hits[0].tooth.ux,straight ? 1 : 0);
  }
});

test('at equal oblique overlap a longer shaft transmits less impulse and puts more bending load on the root',()=>{
  function measure(reach,offset) {
    const {step,hits,attacker} = fixture(reach,TOOTH_REACH*reach+.75,offset);
    // Isolate the normal impulse. Static friction can counteract its torque.
    attacker.spatialGrid.omitFangFriction = () => true;
    step();
    assert.equal(hits.length,1);
    return hits[0];
  }
  const short = measure(1,.55), long = measure(2,.55);
  close(short.load.normal,long.load.normal);
  close(short.load.driveSpeed,long.load.driveSpeed);
  assert.ok(long.load.impulse < short.load.impulse);
  assert.ok(long.flex > short.flex);
  const axial = measure(1,0), axialLong = measure(2,0);
  close(axial.load.impulse,axialLong.load.impulse);
  close(axial.flex,axialLong.flex);
});

test('only this tick’s stroke supplies work, in the direction of contact and within the socket speed and energy limits',()=>{
  // Keep the final mesh and angle identical across all trials. The grid
  // must see the initial pose before the actuator moves on its body turn.
  function run(delta,turn,{straight=false,rules=200,reserve=20,reach=2}={}) {
    const exposed = .8*(TOOTH_REACH*reach-1);
    const {attacker,victim,fang,hits} = fixture(reach,2+exposed-.22,.55);
    const spatialGrid = Object.assign(Array(100), attacker.spatialGrid, {straightWeapon:()=>straight});
    const state = {spatialGrid, softBodyPopulation:[attacker,victim], particles:[]};
    for (const b of state.softBodyPopulation) {
      b.__newbornStabilityApplied = true;
      b.spatialGrid = spatialGrid;
      b.updateSelf = () => {};
    }
    // Keep opening power constant while limiting the stock available to
    // pay for the impact. The subsequent bite may not finance itself.
    for (const p of attacker.massPoints) p.localReserve = reserve;
    attacker.creatureEnergy = 2*reserve;
    attacker.currentMaxEnergy = 5*reserve;
    fang.fangExtension = .8-delta;
    fang.fangBend = -turn;
    attacker.updateSelf = () => { fang.fangExtension = .8; fang.fangBend = 0; };
    stepWorld(state,1/60,{
      config:{...config,EVOLUTION_RULES:rules,GRID_ROWS:10,GRID_COLS:10,BODY_REPULSION_RADIUS_FACTOR:1},
      useContactBounds:true, maintainCreatureFloor:false, maintainParticleFloor:false,
      allowReproduction:false, applySelectedPointPush:false, applyEmitters:false,
    });
    const load = hits[0]?.load;
    if (!load) {
      close(attacker.energyCostFromPredatorNodes,0);
      return 0;
    }
    let motion = 0;
    for (const b of state.softBodyPopulation) for (const p of b.massPoints)
      motion += .5*p.mass*((p.pos.x-p.prevPos.x)**2+(p.pos.y-p.prevPos.y)**2);
    close(load.driveCost*BITE_EFFICIENCY,motion+load.work);
    assert.ok(load.driveCost>0 && load.driveCost<=reserve);
    close(attacker.energyCostFromPredatorNodes,load.driveCost);
    close(attacker.creatureEnergy+victim.creatureEnergy+load.driveCost,40+2*reserve);
    return load.driveSpeed;
  }
  const still = run(0,0);
  assert.ok(still>0);
  assert.ok(run(.1,0)>still);
  assert.ok(run(0,.04)>still);
  assert.ok(run(0,-.04)<still);
  close(run(-.1,0),0);
  close(run(0,-.2),0);
  close(run(0,.2,{straight:true}),still);
  close(run(.8,1),.52*Math.sqrt(1.32));
  const limited = run(.8,1,{reserve:1e-5});
  assert.ok(limited>0 && limited<still);
  close(run(.1,.04,{rules:199,reach:1}),run(0,0,{rules:199,reach:1}));
});
