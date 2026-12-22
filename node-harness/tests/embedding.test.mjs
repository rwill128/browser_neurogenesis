import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { considerSurface, strike, toothAxis } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { toothLoad } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { applyExtension } from '../../sim-server/public/full-sim/js/engine/fangMechanics.mjs';
import { EMBEDDING_RULES, embedTooth, pullEmbedded, validEmbedding } from '../../sim-server/public/full-sim/js/engine/embedding.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const point = (x,mass=1) => ({
  pos:{x,y:0}, prevPos:{x,y:0}, mass, invMass:1/mass, radius:1, nodeType:N.EATER,
  signature:.5, preference:.5, selectivity:1, adhesion:0, localReserve:20,
});
const rod = (p1,p2) => ({ p1,p2,stiffness:160,restLength:2.2 });
const velocity = (p,x,y=0) => {p.prevPos.x=p.pos.x-x; p.prevPos.y=p.pos.y-y;};
function animal(id,p,q) {
  return { id, massPoints:[p,q], springs:[rod(p,q)], creatureEnergy:40,
    currentMaxEnergy:100, energyGainedFromPredation:0, surfaceGenes:{hardness:0} };
}

// The target is in the next periodic image. Entry uses the ordinary
// projection, rounded surface contact, impulse and feeding calculation.
function puncture({span=2.6, speed=.3, armor=0, hardness=0, adhesive=0}={}) {
  const fang=point(99,2), target=point(span-1,3);
  fang.nodeType=N.PREDATOR;
  target.adhesion=adhesive;
  target.shell=armor;
  const body=animal(1,fang,point(96.8)), prey=animal(2,target,point(span+1.2));
  prey.surfaceGenes.hardness=hardness;
  const tooth=applyExtension(toothAxis(body,fang,.5,true),fang);
  considerSurface(tooth,{bodyRef:prey,pointRef:target,originalIndex:0},span,0,span*span,target.radius);
  velocity(fang,speed);
  const load=toothLoad(tooth,body,fang);
  const grid={surfaceTick:3};
  Object.assign(load,{structural:true,mechanics:true,available:20});
  const paid=strike(tooth,body,fang,grid,.25,20,load);
  // A real patch records the old shell even after it is completely opened.
  if (armor) load.patch={before:armor,after:target.shell};
  const lodge=()=>embedTooth(body,fang,prey,target,tooth,load,grid);
  const hold=lodge(), contacts=[];
  grid.observeEmbeddedPull=(_a,_p,_b,_q,_hold,impulse,work,released)=>contacts.push({impulse,work,released});
  const pull=(x=span,y=0,axis=tooth)=>pullEmbedded(body,fang,prey,target,x,y,axis,hold,grid);
  return {body,fang,prey,target,tooth,grid,paid,load,lodge,hold,pull,contacts};
}

test('only a sufficiently deep physical puncture can wedge a foreign fang',()=>{
  const p=puncture();
  assert.ok(p.paid>0 && p.hold.depth>.5 && validEmbedding(p.hold,p.fang,p.target));
  assert.equal(puncture({span:3.15}).hold,null);
  assert.equal(puncture({speed:.002}).hold,null);
  assert.equal(puncture({speed:.1,armor:1,hardness:1}).hold,null);
  p.grid.omitEmbedding=()=>true;
  assert.equal(p.lodge(),null);
  delete p.grid.omitEmbedding;
  p.load.normalWork=0;
  assert.equal(p.lodge(),null);
  p.load.normalWork=p.load.work;
  p.fang.thorn=true;
  assert.equal(p.lodge(),null);
  p.fang.thorn=false;
  assert.equal(embedTooth(p.body,p.fang,p.body,p.target,p.tooth,p.load,p.grid),null);
});

test('an embedded tooth resists separation across a seam without biting twice, adding energy or teleporting',()=>{
  const p=puncture();
  const {body,prey,fang,target,contacts}=p;
  const energy=[body.creatureEnergy,prey.creatureEnergy,fang.localReserve,target.localReserve];
  const totals=()=>{
    let x=0,y=0,angular=0,ke=0;
    for (const q of [fang,target]) {
      const vx=q.pos.x-q.prevPos.x, vy=q.pos.y-q.prevPos.y;
      x+=q.mass*vx; y+=q.mass*vy; ke+=.5*q.mass*(vx*vx+vy*vy);
      angular+=q.mass*((q.pos.x+(q===target?100:0))*vy-q.pos.y*vx);
    }
    return {x,y,angular,ke};
  };
  velocity(fang,-.008,.03); velocity(target,.012,-.04);
  const positions=[{...fang.pos},{...target.pos}], before=totals(), opening=p.hold.depth;
  assert.equal(p.pull(),true);
  const after=totals();
  for (const k of ['x','y','angular']) near(after[k],before[k]);
  assert.ok(contacts[0].impulse>0 && contacts[0].work>0 && p.hold.depth<opening);
  near(before.ke-after.ke,contacts[0].work);
  assert.deepEqual([fang.pos,target.pos],positions);
  assert.deepEqual([body.creatureEnergy,prey.creatureEnergy,fang.localReserve,target.localReserve],energy);
  assert.ok(body.springs[0].fray>0 && prey.springs[0].fray>0);
  assert.ok(fang.pressureX>0 && target.pressureX<0);
});

test('stillness and compression do no work, but retraction, separation or twisting can release a stationary tip',()=>{
  const p=puncture(), depth=p.hold.depth;
  velocity(p.fang,0); velocity(p.target,0);
  for(let i=0;i<100;i++) assert.equal(p.pull(),true);
  velocity(p.fang,.4);
  assert.equal(p.pull(),true);
  assert.equal(p.hold.depth,depth);
  assert.equal(p.body.springs[0].fray,undefined);
  assert.ok(p.contacts.every(c=>!c.work && !c.impulse && !c.released));
  velocity(p.fang,0);
  assert.equal(p.pull(2.6+depth+.001),false);
  assert.equal(p.pull(2.6,0,{...p.tooth,length:p.tooth.length-.7}),false);
  const turned={...p.tooth,ux:0,uy:1};
  assert.equal(p.pull(2.6,0,turned),false);
  assert.equal(p.pull(0,2.6,turned),true);
  assert.equal(p.pull(2.6,0,null),false);
});

test('withdrawal cannot exceed the remaining work budget, and a stiffer rim or adhesive coating raises it',()=>{
  function rip(opts,armor) {
    const p=puncture(opts);
    p.target.reactionArmor=armor;
    velocity(p.fang,0); velocity(p.target,1);
    assert.equal(p.pull(),false);
    const {work,impulse}=p.contacts[0];
    near(work,impulse*(1-impulse*(p.fang.invMass+p.target.invMass)/2));
    assert.ok(work>0 && work<.05);
    return work;
  }
  const loose=rip();
  assert.ok(rip({armor:.4,hardness:1})>loose);
  assert.ok(rip({adhesive:.7})>loose);
  assert.ok(rip({},.7)>loose);
});

test('successive small tugs can work a tip loose even against a fixed support',()=>{
  const p=puncture();
  p.fang.isFixed=true;
  const before={...p.fang.prevPos};
  const depth=p.hold.depth;
  for(let n=0;n<100;n++) {
    velocity(p.target,.01);
    if(!p.pull()) break;
    assert.ok(p.hold.depth>0 && p.hold.depth<depth);
  }
  assert.ok(p.contacts.length>1 && p.contacts.at(-1).released);
  assert.deepEqual(p.fang.prevPos,before);
  near(p.contacts.reduce((sum,c)=>sum+c.work,0),depth*2*p.tooth.tip*.0025);
});

test('the same wrench puts less work into a secondarily braced jaw and more into its prey',()=>{
  function trial(extra) {
    const p=puncture();
    if (extra) {
      const q=point(97);
      p.body.massPoints.push(q);
      p.body.springs.push(rod(p.fang,q));
    }
    velocity(p.fang,0); velocity(p.target,.2);
    assert.equal(p.pull(),false);
    return [p.body.springs[0].fray,p.prey.springs[0].fray,p.contacts[0].work];
  }
  const weak=trial(false), strong=trial(true);
  assert.ok(strong[0]<weak[0] && strong[1]>weak[1]);
  near(strong[2],weak[2]);
});

test('withdrawal stresses each socket behind the pull and spares neighboring lateral branches',()=>{
  const p=puncture();
  for (const b of [p.body,p.prey]) {
    const cell=b.massPoints[0];
    const q=point(cell.pos.x);
    q.pos.y=q.prevPos.y=2.2;
    b.massPoints.push(q);
    b.springs.unshift(rod(q,cell));
  }
  velocity(p.fang,-.08); velocity(p.target,.08);
  p.pull();
  for (const b of [p.body,p.prey]) {
    assert.equal(b.springs[0].fray,undefined);
    assert.ok(b.springs[1].fray>0);
  }
});

test('a tooth which loses its support or an endpoint cannot keep pulling, and malformed saved holds are rejected',()=>{
  const p=puncture();
  assert.ok(validEmbedding(p.hold,p.fang));
  for (const change of [{depth:0},{depth:1},{angle:2},{span:Infinity},{angle:null},{reach:3},{grip:2},{grip:false}])
    assert.equal(validEmbedding({...p.hold,...change},p.fang),false);
  assert.equal(validEmbedding({...p.hold,span:4},p.fang,p.target),false);
  p.target.detached=true;
  assert.equal(validEmbedding(p.hold,p.fang,p.target),false);
  assert.equal(p.pull(),false);
  p.target.detached=false;
  p.fang.detached=true;
  assert.equal(validEmbedding(p.hold,p.fang),false);
  assert.equal(p.pull(),false);
});

test('a real puncture blocks a second bite, persists through a worker handoff and relinquishes its target',async t=>{
  const w=await createBasin({scale:4,seed:1321,rules:EMBEDDING_RULES,controller:'adaptive',
    gpu:false,habitat:'archipelago'});
  t.after(()=>w.dispose());
  const fang=world=>world.living.get(112).massPoints.find(p=>p.policyOrigin==='locus/112/9');
  const meals=world=>world.living.get(112).energyGainedFromPredation;
  while (w.tick<18) w.step();
  const control=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>control.dispose());
  control.state.spatialGrid.omitEmbedding=()=>true;
  w.step();control.step();
  const lodged=fang(w).embedded;
  assert.equal(lodged.id,127);
  assert.equal(lodged.site,'locus/127/7');
  assert.equal(fang(control).embedded,undefined);
  const before=meals(w);
  assert.equal(before,meals(control));
  const restored=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  await enableParallelWater(restored);
  assert.deepEqual(fang(restored).embedded,lodged);
  const pulls=[];
  w.state.spatialGrid.observeEmbeddedPull=(a,p,b,q,h,impulse,work,released)=>{
    if (p===fang(w)) pulls.push({impulse,work,released});
  };
  w.step();control.step();restored.step();
  assert.equal(fang(w).embedded,lodged);
  assert.equal(meals(w),before);
  assert.ok(meals(control)>before);
  assert.equal(await digest(w),await digest(restored));
  w.step();restored.step();
  assert.equal(fang(w).embedded,undefined);
  assert.equal(meals(w),before);
  assert.equal(pulls.length,2);
  assert.ok(!pulls[0].released && pulls[1].released && pulls[1].work>0);
  assert.equal(await digest(w),await digest(restored));
});
