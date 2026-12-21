import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { validWeaponGenes } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { WEAPON_FIELDS, VENOM_FIELDS, sameWeaponGenes } from '../../sim-server/public/full-sim/js/classes/thornVenom.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function world(t,rules=154){
  const w=await createBasin({rules,seed:11,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  return w;
}
async function restore(t,w){
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  return copy;
}
const weapon={fangAngle:-Math.PI,thorn:true,venom:.6};
function arm(b) {
  const p=b.massPoints[2],plan=b.blueprintPoints[2];
  assert.equal(p.nodeType,N.PREDATOR);
  assert.equal(plan.policyLocus,p.policyOrigin);
  Object.assign(plan,weapon);
  Object.assign(p,weapon,{venomStock:.45,venomLoad:.21});
  return p;
}

test('R153 still round-trips exactly and rejects dormant weapon alleles',async t=>{
  const old=await world(t,153);
  old.step();
  const b=old.living.get(4),copy=await restore(t,old);
  assert.deepEqual(encodeBody(b),encodeBody(copy.living.get(4)));
  for(const p of [...b.massPoints,...b.blueprintPoints])
    for(const key of [...WEAPON_FIELDS,...VENOM_FIELDS])assert.equal(p[key],undefined);
  old.step();copy.step();
  assert.equal(await digest(copy),await digest(old));
  assert.throws(()=>decodeBody(encodeBody(b),old.state,154),/Invalid/);
  Object.assign(b.massPoints[2],weapon);
  assert.throws(()=>decodeBody(encodeBody(b),old.state,153),/Invalid/);
  assert.throws(()=>decodeBody(encodeBody(b),old.state),/Invalid/);
});

test('living thorn, envenomed eye and support references resume without transmitting either dose',async t=>{
  const w=await world(t),b=w.living.get(4);
  arm(b);
  b.massPoints.find(p=>p.nodeType===N.EYE).venomLoad=1;
  w.controls.mutation=0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for(const adult of w.population){
    adult.ticksSinceBirth=adult.effectiveReproductionCooldown+1;
    adult.creatureEnergy=adult.currentMaxEnergy;
    adult.canReproduce=true;
  }
  const copy=await restore(t,w);
  assert.deepEqual(encodeBody(copy.living.get(4)),encodeBody(b));
  w.step();copy.step();
  assert.equal(await digest(copy),await digest(w));
  const child=w.population.find(c=>c.parentBodyId===4&&c.pollenParentId==null);
  assert.ok(child);
  assert.ok(sameWeaponGenes(child.blueprintPoints[2],weapon));
  for(const p of [...child.massPoints,...child.blueprintPoints]){
    assert.ok(validWeaponGenes(p));
    for(const key of VENOM_FIELDS)assert.equal(p[key],undefined);
  }
});

test('validator binds recipes to their own sites and confines load and stock to exposed tissue',async t=>{
  const w=await world(t),b=w.living.get(4),p=arm(b),plan=b.blueprintPoints[2],other=b.massPoints[0];
  const read=rules=>decodeBody(encodeBody(b),w.state,rules);
  assert.throws(()=>read(153),/Invalid/);
  assert.deepEqual(encodeBody(read()),encodeBody(b));
  for(const site of [p,plan]){
    for(const [key,bad] of Object.entries({fangAngle:[Math.PI+.01,-4,NaN,'1'],thorn:[0,1,null],venom:[-.01,2,NaN,'1']})){
      const good=site[key];
      for(const value of bad){site[key]=value;assert.throws(()=>read(),/Invalid/)}
      delete site[key];assert.throws(()=>read(154),/Invalid/);
      site[key]=good;
    }
  }
  plan.fangAngle=Math.PI;
  assert.throws(()=>read(),/Invalid/);
  plan.fangAngle=-Math.PI;
  for(const key of VENOM_FIELDS){
    const good=p[key];
    for(const value of [-.01,Infinity,1.01,'1',null]){
      p[key]=value;assert.throws(()=>read(),/Invalid/);
    }
    p[key]=good;
    plan[key]=0;assert.throws(()=>read(),/Invalid/);delete plan[key];
  }
  p.venomStock=.61;assert.throws(()=>read(),/Invalid/);p.venomStock=.45;
  other.venomStock=0;assert.throws(()=>read(),/Invalid/);other.venomStock=undefined;
  b.observation.intruder={...weapon};
  assert.throws(()=>read(),/Invalid/);delete b.observation.intruder;
  assert.ok(read(154));
});

test('a detached support keeps its final dose while a pending organ can carry alleles alone',async t=>{
  const w=await world(t),b=w.living.get(4);
  const old=Object.assign(new MassPoint(4,4),weapon,{nodeType:N.PREDATOR,detached:true,venomLoad:.17,venomStock:.31});
  const point=Object.assign(new MassPoint(8,6),weapon,{nodeType:N.PREDATOR});
  b.maturation={active:null,perCell:3,waiting:0,
    pending:[{point,links:[new Spring(old,point,100,.5,5)],axis:b.massPoints[0],along:5,across:0}]};
  const read=()=>decodeBody(encodeBody(b),w.state,154);
  const [bud]=read().maturation.pending;
  assert.equal(bud.links[0].p1.venomLoad,.17);
  assert.equal(bud.links[0].p1.venomStock,.31);
  assert.ok(sameWeaponGenes(bud.point,weapon));
  for(const key of VENOM_FIELDS){
    point[key]=0;assert.throws(read,/Invalid/);point[key]=undefined;
  }
  delete point.thorn;assert.throws(read,/Invalid/);
});

test('cold pollen and seeds preserve the weapon map, rejecting mismatched donors and inherited doses',async t=>{
  const w=await world(t);
  w.controls.mutation=0;
  for(const id of [7,3]){
    const b=w.living.get(id);
    Object.assign(b.dispersalGenes,{affinity:.3,allocation:Number(id===7),mobilization:1});
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=Math.floor(.65*b.effectiveReproductionCooldown);
  }
  w.step();
  const [m]=w.dispersal.motes;
  assert.equal(m.kind,'pollen');
  Object.assign(m,{...w.living.get(3).massPoints[1].pos,vx:0,vy:0});
  const first=m.donor.genome.blueprintPoints[0];
  const unpack=rules=>decodeGamete(encodeGamete(m.donor),rules);
  assert.ok(unpack().genome.blueprintPoints.every(validWeaponGenes));
  assert.throws(()=>unpack(153),/Invalid/);
  first.thorn=!first.thorn;
  await assert.rejects(restore(t,w),/Invalid/);
  first.thorn=!first.thorn;
  first.venomLoad=0;assert.throws(()=>unpack(),/Invalid/);delete first.venomLoad;
  m.venom=0;await assert.rejects(restore(t,w),/Invalid/);delete m.venom;
  const copy=await restore(t,w);
  w.step();copy.step();
  assert.equal(await digest(copy),await digest(w));
  const [seed]=w.dispersal.motes;
  assert.equal(seed.kind,'seed');
  assert.ok(seed.embryo.blueprintPoints.every(validWeaponGenes));
  for(const p of seed.embryo.massPoints)for(const key of VENOM_FIELDS)assert.equal(p[key],undefined);
  seed.embryo.massPoints[0].venomLoad=0;
  await assert.rejects(restore(t,w),/Invalid/);
  seed.embryo.massPoints[0].venomLoad=undefined;
  const waking=await restore(t,copy);
  for(const v of [w,waking]){
    Object.assign(v.dispersal.motes[0],{x:165,y:315,vx:0,vy:0,readyAt:0,settleAt:0,leaving:null});
    v.state.lightField.fill(1);v.state.nutrientField.fill(1);
    v.step();
    const child=v.population.at(-1);
    assert.deepEqual([child.parentBodyId,child.pollenParentId],[3,7]);
    assert.ok(child.blueprintPoints.every((p,i)=>sameWeaponGenes(p,seed.embryo.blueprintPoints[i])));
  }
  assert.equal(await digest(waking),await digest(w));
});
