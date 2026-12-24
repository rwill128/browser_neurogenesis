import test from 'node:test';
import assert from 'node:assert/strict';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {FangPass} from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import {BITE_EFFICIENCY} from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import {intercept} from '../../sim-server/public/full-sim/js/engine/thornInterception.mjs';

const config = { WORLD_WIDTH:600, WORLD_HEIGHT:440, GRID_CELL_SIZE:24,
  PREDATOR_RADIUS_GENE_MAX:10, ENERGY_SAPPED_PER_PREDATION_BASE:2, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0 };
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
const cell=(x,y,nodeType=N.EATER,radius=1)=>({pos:{x,y},prevPos:{x,y},nodeType,radius,
  mass:1,invMass:1,localReserve:20,linkCount:1,shell:0,predatorRadiusGene:5});
function body(id,...massPoints) {
  return {id,massPoints,springs:[],surfaceGenes:{hardness:.3,toxin:0,resistance:0},
    creatureEnergy:20*massPoints.length,currentMaxEnergy:100,
    energyGainedFromPredation:0,energyCostFromPredatorNodes:0,
    _sanitizePredatorRadiusGene:n=>n,_resolveDyeEffectScale:()=>1};
}
const joint=(p1,p2)=>({p1,p2,stiffness:160,restLength:5});
function fixture({surface=false,offset=0,seam=false,side=false,rules=202}={}) {
  const x=seam?599:50, right=seam?-1:50;
  const fang=cell(x,40,N.PREDATOR,2), root=cell(x-5,40);
  const a=body(1,fang,root);
  a.springs.push(joint(fang,root));
  const spine=side?cell(right+3,43,N.PREDATOR,2):cell(right+5.5,40+offset,surface?N.PHOTOSYNTHETIC:N.PREDATOR,1.5);
  const anchor=side?cell(right+3,48):cell(right+10.5,40+offset);
  Object.assign(spine,{thorn:true,fangBias:1,venom:0,fangAngle:0});
  const b=body(2,spine,anchor);
  b.springs.push(joint(spine,anchor));
  const contacts=[],grid={surfaceTick:12,observeInterception:(body,p,other,q,t,load)=>{
    assert.equal(body,a);
    assert.equal(p,fang);
    assert.equal(q,spine);
    contacts.push({t,load});
  }};
  const run=(population=[a,b],rocks=[])=>new FangPass().finish(population,{...config,EVOLUTION_RULES:rules},grid,{rocks});
  return {a,b,fang,root,spine,anchor,contacts,grid,run};
}

function shiftPoint({spine,anchor},dx) {
  for (const p of [spine,anchor]) {
    p.pos.x+=dx;
    p.prevPos.x+=dx;
  }
}

test('a projecting thorn stops a real meal and the socket pays to push, including across a seam',()=>{
  for (const surface of [false,true]) for (const seam of [false,true]) for (const reverse of [false,true]) {
    const {a,b,fang,spine,contacts,run}=fixture({surface,seam});
    run(reverse?[b,a]:[a,b]);
    assert.equal(contacts.length,1);
    const {load}=contacts[0];
    assert.ok(load.driveCost>0 && load.work>0);
    close(a.energyCostFromPredatorNodes,load.driveCost);
    close(a.creatureEnergy,40-load.driveCost);
    assert.equal(a.energyGainedFromPredation,0);
    assert.equal(b.creatureEnergy,40);
    assert.equal(spine.shell,0);
    assert.ok(fang.impactLoad>0 && spine.impactLoad>0 && fang.rootStrain>0);
    assert.equal(spine.toxinLoad,undefined);
    assert.equal(fang.embedded,undefined);
  }
});

test('only a physically deployed point can intercept and a sheathed control restores the meal',()=>{
  for (const mode of ['legacy','dormant','turned','unpowered','missing support','omit','sheathed']) {
    const {a,b,spine,contacts,grid,run}=fixture({rules:mode==='legacy'?201:202,surface:mode==='dormant'});
    if(mode==='dormant')spine.fangBias=0;
    if(mode==='turned')spine.fangAngle=Math.PI/2;
    if(mode==='unpowered')spine.dyeLoad=1;
    if(mode==='missing support')b.springs.length=0;
    if(mode==='omit')grid.omitInterception=()=>true;
    if(mode==='sheathed')grid.omitThorn=()=>true;
    run();
    assert.equal(contacts.length,0,mode);
    assert.ok(a.energyGainedFromPredation>0 && b.creatureEnergy<40,mode);
  }
});

test('a stationary tip touching only another tip does no work without socket pressure',()=>{
  for (const pressure of [true,false]) {
    const trial=fixture();
    shiftPoint(trial,1.2); // gap between cell rims exceeds either projection
    const {a,b,fang,spine,contacts,grid,run}=trial;
    if (!pressure) grid.omitBitePressure=()=>true;
    run();
    assert.equal(contacts.length,1);
    assert.equal(contacts[0].t.item.guard.first,Infinity);
    assert.equal(b.creatureEnergy,40);
    assert.equal(a.energyGainedFromPredation,0);
    if (pressure) assert.ok(contacts[0].load.driveCost>0);
    else {
      assert.equal(contacts[0].load,null);
      assert.equal(a.creatureEnergy,40);
      assert.equal(fang.impactLoad,undefined);
      assert.equal(spine.impactLoad,undefined);
      assert.equal(fang.rootStrain,undefined);
    }
  }
});

test('a protruding guard breaks even a previously embedded hold on that same cell',()=>{
  const {a,b,spine,fang,run}=fixture();
  spine.policyOrigin=11;
  fang.embedded={id:b.id,site:spine.policyOrigin};
  run();
  assert.equal(fang.embedded,undefined);
  assert.equal(a.energyGainedFromPredation,0);
  assert.equal(b.creatureEnergy,40);
});

test('a dry surface thorn can wound a passing cell, spare kin, or stop the fang, once per pose',()=>{
  for (const mode of ['stab','spare','block']) {
    const trial=fixture({surface:true});
    shiftPoint(trial,-1);
    const {a,b,fang,spine,grid,run,contacts}=trial;
    a.parentBodyId=b.id;
    spine.spareKin=mode==='spare';
    fang.fangExtension=mode==='block'?1:0;
    fang.prevPos.x-=.35;
    fang.toxinStock=1;
    a.surfaceGenes.toxin=.8;
    spine.prevPos.x+=.15;
    let wounded=0;
    grid.observeThorn=()=>wounded++;
    run();
    assert.equal(wounded,mode==='stab'?1:0);
    assert.equal(contacts.length,mode==='block'?1:0);
    assert.equal(a.creatureEnergy<40,mode!=='spare');
    assert.equal(b.creatureEnergy,40);
    assert.equal(spine.toxinLoad,undefined);
    assert.equal(fang.toxinStock,1);
    assert.equal(b.energyGainedFromPredation,0);
  }
});

test('a transverse hit transfers angular momentum to the defending stalk and spends work only once',()=>{
  const {a,b,fang,spine,anchor,contacts,run}=fixture({side:true});
  const cells=[...a.massPoints,...b.massPoints];
  const state=()=>cells.reduce((s,p)=>{
    const vx=p.pos.x-p.prevPos.x, vy=p.pos.y-p.prevPos.y;
    s.px+=vx; s.py+=vy; s.L+=p.pos.x*vy-p.pos.y*vx; s.E+=.5*(vx*vx+vy*vy);
    return s;
  },{px:0,py:0,L:0,E:0});
  fang.prevPos.x-=.1;
  spine.prevPos.y+=.07;
  const before=state();
  run();
  assert.equal(contacts.length,1);
  const {load,t}=contacts[0], after=state();
  close(t.item.station,3);
  assert.ok(load.impulse>0 && load.friction>0);
  assert.notEqual(anchor.prevPos.x,anchor.pos.x);
  close(after.px,before.px);
  close(after.py,before.py);
  close(after.L,before.L);
  close(after.E+load.work,before.E+load.driveCost*BITE_EFFICIENCY);
  assert.equal(a.energyGainedFromPredation,0);
});

test('neither weapon can intercept through a rock or earlier tissue on its own axis',()=>{
  for (const side of [false,true]) for (const rock of [false,true]) {
    const {a,b,contacts,run}=fixture({side:true});
    const x=side?53:52, y=side?41.7:40;
    const obstacle=body(3,cell(x,y,N.EATER,.16));
    run(rock?[a,b]:[a,b,obstacle],rock?[{x,y,radius:.16}]:[]);
    assert.equal(contacts.length,0);
    if (!side && !rock) assert.ok(obstacle.creatureEnergy<20);
  }
});

test('the shaft is finite and its rounded cap and near flank have different reaction arms',()=>{
  const tooth={ux:1,uy:0,tip:.5,length:6,first:Infinity};
  const guard={ux:0,uy:-1,tip:.25,length:3,first:Infinity};
  const point={radius:1};
  const flank=intercept(tooth,guard,point,4,2);
  close(flank.t,3.25);
  close(flank.s,2);
  const cap=intercept(tooth,guard,point,4,3.6);
  close(cap.t,3.55);
  close(cap.s,3);
  assert.equal(intercept(tooth,guard,point,4,3.8),undefined);
  assert.equal(intercept(tooth,{...guard,first:1},point,4,2),undefined);
  assert.equal(intercept({...tooth,first:3},guard,point,4,2),undefined);
});
