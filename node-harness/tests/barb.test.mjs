import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { considerSurface, strike, toothAxis } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { toothLoad } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { applyExtension } from '../../sim-server/public/full-sim/js/engine/fangMechanics.mjs';
import { BARB_RULES, embedTooth, pullEmbedded, validEmbedding } from '../../sim-server/public/full-sim/js/engine/embedding.mjs';
import { caughtRadius } from '../../sim-server/public/full-sim/js/engine/barb.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';

const near = (x,y) => assert.ok(Math.abs(x-y)<1e-10, x+' vs '+y);
const cell = (x,mass) => ({
  pos:{x,y:0}, prevPos:{x,y:0}, mass, invMass:1/mass, radius:1,
  nodeType:N.EATER, localReserve:20, signature:.5, preference:.5, selectivity:1,
});
function animal(id,p,q) {
  return {id, massPoints:[p,q], springs:[{p1:p,p2:q,stiffness:160,restLength:2.2}],
    creatureEnergy:40, currentMaxEnergy:100, energyGainedFromPredation:0, surfaceGenes:{hardness:0}};
}

// The two meshes straddle the periodic seam. Start with the actual
// projection, impact, coating and transfer. Each later pose is a fresh
// surface query using the current tooth axis and target displacement.
function catchTooth({strength=.5, adhesion=0, rules=BARB_RULES}={}) {
  const fang = cell(99,2), target = cell(1.6,3);
  fang.nodeType = N.PREDATOR;
  target.adhesion = adhesion;
  const body = animal(1,fang,cell(96.8,1)), prey = animal(2,target,cell(3.8,1.5));
  const grid = {surfaceTick:10};
  function aim(x,y) {
    const tooth = applyExtension(toothAxis(body,fang,strength,true),fang);
    considerSurface(tooth,{bodyRef:prey,pointRef:target,originalIndex:0},x,y,x*x+y*y,1);
    return tooth;
  }
  fang.prevPos.x -= .3;
  const tooth = aim(2.6,0), load = toothLoad(tooth,body,fang);
  Object.assign(load,{structural:true,mechanics:true,available:20});
  assert.ok(strike(tooth,body,fang,grid,.25,20,load)>0);
  const hold = embedTooth(body,fang,prey,target,tooth,load,grid,rules);
  assert.ok(validEmbedding(hold,fang,target,rules));
  for (const p of [fang,target]) {
    Object.assign(p.prevPos,p.pos);
    p.impactLoad = p.pressureX = p.pressureY = 0;
  }
  const totals = () => {
    let px=0, py=0, angular=0, energy=0;
    for (const b of [body,prey]) for (const p of b.massPoints) {
      const x=p.pos.x-p.prevPos.x, y=p.pos.y-p.prevPos.y;
      px+=p.mass*x;
      py+=p.mass*y;
      angular+=p.mass*((p.pos.x+(b===prey?100:0))*y-p.pos.y*x);
      energy+=.5*p.mass*(x*x+y*y);
    }
    return {px,py,angular,energy};
  };
  const pull = ({x=2.6,y=0,vx=0,vy=0,retract=0}={}) => {
    for (const [i,p] of prey.massPoints.entries()) {
      p.pos.x = x-1+i*2.2;
      p.pos.y = y;
      p.prevPos.x = p.pos.x-vx;
      p.prevPos.y = p.pos.y-vy;
    }
    const t=aim(x,y);
    t.length-=retract;
    const before=totals(), poses=[...body.massPoints,...prey.massPoints].map(p=>({...p.pos}));
    const stores=()=>[body.creatureEnergy,prey.creatureEnergy,fang.localReserve,target.localReserve];
    const energy=stores();
    let result;
    grid.observeEmbeddedPull=(_a,_p,_b,_q,_h,impulse,work,released,details)=>{
      result={impulse,work,released,...details};
    };
    const held=pullEmbedded(body,fang,prey,target,x,y,t,hold,grid);
    const after=totals();
    for (const k of ['px','py','angular']) near(after[k],before[k]);
    near(before.energy-after.energy,(result?.work??0)+(result?.pushed??0));
    assert.deepEqual(poses,[...body.massPoints,...prey.massPoints].map(p=>p.pos));
    assert.deepEqual(stores(),energy);
    return {held,...result};
  };
  return {body,fang,prey,target,tooth,hold,grid,pull};
}

test('the puncture records its real profile and rejects incompatible save data',()=>{
  const {hold,fang,target,tooth}=catchTooth();
  assert.equal(hold.head,tooth.tip);
  assert.equal(hold.shaft,.2*fang.radius);
  near(caughtRadius({head:.5,depth:.1}),.3);
  near(caughtRadius({head:.5,depth:.8}),.5);
  const old=catchTooth({rules:171}).hold;
  assert.ok(!('head' in old) && !('shaft' in old));
  assert.equal(validEmbedding(old,fang,target,BARB_RULES),false);
  assert.equal(validEmbedding(hold,fang,target,171),false);
  for (const mutation of [{head:undefined},{shaft:null},{shaft:0},{head:NaN},{head:.19},{head:.81},{shaft:.21}])
    assert.equal(validEmbedding({...hold,...mutation},fang,target,BARB_RULES),false);
  fang.radius*=1.5;
  assert.ok(validEmbedding(hold,fang,undefined,BARB_RULES));
  assert.equal(hold.shaft,.2);
});

test('the loaded flank transmits slip and strains both roots, unloading it costs no work',()=>{
  const p=catchTooth();
  const peel=p.pull({y:.25,vy:.025});
  assert.ok(peel.held && peel.tangent<0 && peel.work>0);
  for (const b of [p.body,p.prey]) {
    assert.ok(b.springs[0].fray>0);
    assert.ok(b.massPoints[1].impactLoad>0);
  }
  const control=catchTooth();
  control.grid.omitBarbPeel=()=>true;
  const free=control.pull({y:.25,vy:.025});
  assert.ok(free.held && !free.tangent && free.work<peel.work);
  const q=catchTooth();
  q.prey.springs.length=0;
  assert.ok(!q.pull({y:.25,vy:.025}).tangent);
  const reset=catchTooth().pull({y:.25,vy:-.025});
  assert.ok(!reset.tangent && !reset.work);
});

test('a wider head or adhesive coat engages more material, and a hard jerk pays only for release',()=>{
  function rip(options) {
    const p=catchTooth(options);
    const result=p.pull({y:.25,vx:1,vy:.5});
    assert.ok(!result.held && result.work>0 && result.work<.2);
    return result;
  }
  const smooth=rip({strength:0});
  assert.equal(smooth.tangent,0);
  const broad=rip({strength:.7});
  assert.ok(broad.work>smooth.work && broad.tangent<0);
  assert.ok(rip({strength:0,adhesion:.8}).work>smooth.work);
});

test('only fresh approach work seats the point deeper, bounded by actual overlap',()=>{
  const p=catchTooth(), before=p.hold.depth;
  assert.ok(p.pull({x:2.4}).held);
  near(p.hold.depth,before);
  const sink=p.pull({x:2.4,vx:-.1});
  assert.ok(sink.held && sink.pushed>0);
  near(sink.work,0);
  assert.ok(p.hold.depth>before && p.hold.depth<=.800000001);
  assert.ok(validEmbedding(p.hold,p.fang,p.target,BARB_RULES));
  const control=catchTooth();
  control.grid.omitBarbPress=()=>true;
  const dry=control.pull({x:2.4,vx:-.1});
  assert.ok(dry.held && !dry.pushed && !dry.work);
  near(control.hold.depth,before);
});

test('no creep or artificial pressure at rest, and retraction or turning can clear the contact',()=>{
  const p=catchTooth(), before={...p.hold};
  for (let i=0;i<128;i++) assert.ok(p.pull().held);
  assert.deepEqual(p.hold,before);
  assert.equal(p.fang.impactLoad,0);
  assert.equal(p.target.impactLoad,0);
  assert.equal(p.pull({retract:.7}).held,false);
  assert.equal(catchTooth().pull({x:2.14,y:1.32}).held,false);
});

test('a caught tooth presses and peels across a real parallel checkpoint without another meal',async t=>{
  const world=await createBasin({scale:4,seed:1321,habitat:'archipelago',controller:'adaptive',
    rules:BARB_RULES,gpu:false});
  t.after(()=>world.dispose());
  const fang=w=>w.living.get(112).massPoints.find(p=>p.policyOrigin==='locus/112/9');
  const meals=()=>world.living.get(112).energyGainedFromPredation;
  while (world.tick<19) world.step();
  const start=fang(world).embedded, before=meals(), depth=start.depth;
  assert.ok(start.id===127 && start.head>start.shaft);
  const restored=await loadFrames(checkpointFrames(world),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  await enableParallelWater(restored);
  assert.deepEqual(fang(restored).embedded,start);
  let reaction;
  world.state.spatialGrid.observeEmbeddedPull=(_a,p,_b,_q,_h,_j,_w,_r,info)=>{
    if (p===fang(world)) reaction=info;
  };
  world.step(); restored.step();
  assert.ok(reaction.pushed>0 && reaction.tangent && start.depth>depth);
  assert.equal(meals(),before);
  assert.equal(await digest(world),await digest(restored));
  world.step(); restored.step();
  assert.ok(reaction.released && reaction.work>0);
  assert.equal(fang(world).embedded,undefined);
  assert.equal(meals(),before);
  assert.equal(await digest(world),await digest(restored));
});
