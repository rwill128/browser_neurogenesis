import assert from 'node:assert/strict';
import test from 'node:test';
import { FANG_BIAS_RULES as rules } from '../../sim-server/public/full-sim/js/classes/fangControl.mjs';
import { mutateFangBias, seedFangBias, setWeaponGenes, validFangBias } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { expressOrgan, sameOrgan, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const values = points => points.map(p=>p.fangBias);
async function basin(t, revision=rules, scale=1) {
  const w=await createBasin({rules:revision,seed:1321,scale,habitat:scale===1?'basin':'tidelands',
    controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

test('mirrored and repeated teeth share extension without reversing it, independently of angle',()=>{
  const pair=[17,-17].map(segmentSite=>({segmentSite,segmentGroup:2,organRepeat:true}));
  const single={segmentSite:25,segmentGroup:2};
  const b={id:27,blueprintPoints:[...pair,single]};
  seedFangBias(b,913);
  const [left,right]=pair;
  assert.equal(left.fangBias,right.fangBias);
  assert.notEqual(single.fangBias,left.fangBias);
  assert.ok(validPattern(b.blueprintPoints,rules));
  right.fangBias*=-1;
  assert.ok(!sameOrgan(left,right) && !validPattern(b.blueprintPoints,rules));
  left.fangAngle=.3;
  expressOrgan(right,left);
  assert.equal(right.fangAngle,-.3);
  assert.equal(right.fangBias,left.fangBias);
  assert.ok(sameOrgan(left,right));
  assert.equal(setWeaponGenes({},right,true).fangBias,left.fangBias);
  const before=values(b.blueprintPoints);
  seedFangBias(b,714);
  assert.deepEqual(values(b.blueprintPoints),before);
});

test('a shared small edit, an independent large edit, bounds and isolated birth draws',()=>{
  const points=[17,-33,49].map((frameSite,i)=>({frameSite,fangBias:0,policyLocus:'locus/4/'+i,
    ...(i!==1 && {organRepeat:true})}));
  const b={blueprintPoints:points,massPoints:structuredClone(points)};
  mutateFangBias(b,0,()=>assert.fail('mutation disabled'));
  const draws=[0,.75,.5,0,0,.01];
  mutateFangBias(b,.5,()=>draws.shift());
  assert.deepEqual(values(points),[.12,-1,.12]);
  assert.equal(draws.length,0);
  assert.deepEqual(values(b.massPoints),values(points));
  mutateFangBias(b,1,()=>0);
  assert.equal(points[1].fangBias,-1);
  const donor=structuredClone(b);
  donor.blueprintPoints[1].fangBias=.93;
  const tract=copyTract(b,donor,()=>.6);
  assert.equal(tract.blueprintPoints[1].fangBias,.93);
  assert.equal(points[1].fangBias,-1);
  for(const make of [organismDraws(773).reproduce,organismDraws(773).fertilize]){
    const a=make(19,72), prior=[a(),a.weapon(),a.touchBias(),a.retraction(),a.dyeAffinity()];
    const draw=make(19,72), first=draw.fangBias();
    mutateFangBias(b,1,draw.fangBias);
    assert.deepEqual([draw(),draw.weapon(),draw.touchBias(),draw.retraction(),draw.dyeAffinity()],prior);
    assert.equal(make(19,72).fangBias(),first);
    assert.notEqual(make(19,73).fangBias(),first);
  }
});

test('new founder biases leave other genes and world draws intact, then persist through direct birth and restore',async t=>{
  const old=await basin(t,rules-1,4);
  const prior=encodeBody(old.population[0]);
  assert.throws(()=>decodeBody(prior,old.state,rules),/Invalid/);
  assert.deepEqual(encodeBody(decodeBody(prior,old.state,rules-1)),prior);
  const w=await basin(t,rules,4);
  assert.equal(w.checkpoint.rng.getState(),old.checkpoint.rng.getState());
  const draws=w.population.flatMap(b=>values(b.massPoints));
  assert.ok(draws.every(validFangBias) && draws.some(x=>x<-.9) && draws.some(x=>x>.9));
  for(const b of w.population){
    const other=old.living.get(b.id);
    assert.deepEqual(b.blueprintPoints.map(({fangBias,...p})=>p),other.blueprintPoints);
    assert.deepEqual(b.motionGene,other.motionGene);
    assert.deepEqual(values(b.massPoints),values(b.blueprintPoints));
    assert.ok(validPattern(b.blueprintPoints,rules));
    const independent=values(b.blueprintPoints.filter(p=>!p.organRepeat));
    assert.equal(new Set(independent).size,independent.length);
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.canReproduce=true;
  }
  w.controls.mutation=0;
  w.state.nutrientField.fill(1);
  w.state.lightField.fill(1);
  w.step();
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const children=w.population.filter(b=>b.generation && b.pollenParentId==null);
  assert.ok(children.length>0);
  for(const b of children){
    const inherited=values(w.living.get(b.parentBodyId).blueprintPoints);
    assert.deepEqual(values(b.blueprintPoints),inherited);
    assert.deepEqual(values(copy.living.get(b.id).massPoints),inherited);
  }
  const child=children[0];
  assert.throws(()=>decodeBody(encodeBody(child),w.state,rules-1),/Invalid/);
  const p=child.massPoints[0];
  delete p.fangBias;
  assert.throws(()=>decodeBody(encodeBody(child),w.state),/Invalid/);
  p.fangBias=.91;
  assert.throws(()=>decodeBody(encodeBody(child),w.state),/Invalid/);
  p.fangBias=child.blueprintPoints[0].fangBias=1.001;
  assert.throws(()=>decodeBody(encodeBody(child),w.state,rules),/Invalid/);
});

test('pollen and a dormant seed retain the signed gene across a world save',async t=>{
  const w=await basin(t);
  w.controls.mutation=0;
  for(const b of w.population){
    b.ticksSinceBirth=Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy=b.currentMaxEnergy;
    b.canReproduce=false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
  }
  while(!w.dispersal.motes.length && w.tick<10) w.step();
  const grain=w.dispersal.motes[0];
  const donor=decodeGamete(encodeGamete(grain.donor),rules);
  assert.throws(()=>decodeGamete(encodeGamete(grain.donor),rules-1),/Invalid/);
  assert.deepEqual(values(donor.genome.blueprintPoints),values(w.living.get(donor.record.id).blueprintPoints));
  const receiver=w.population.find(b=>b.id!==donor.record.id);
  receiver.dispersalGenes.allocation=0;
  Object.assign(grain,{...receiver.massPoints[0].pos,vx:0,vy:0,threshold:0});
  w.step();
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const seed=copy.dispersal.motes.find(m=>m.kind==='seed');
  const embryo=decodeBody(seedFrame(seed,encodeBody),copy.state,rules);
  assert.deepEqual(embryo.alleleSource.loci,[]);
  const frame=w.living.get(embryo.alleleSource.frame);
  assert.deepEqual(values(embryo.massPoints),values(frame.blueprintPoints));
  assert.deepEqual(values(embryo.massPoints),values(embryo.blueprintPoints));
  embryo.massPoints[0].fangBias=.997;
  assert.throws(()=>decodeBody(encodeBody(embryo),copy.state,rules),/Invalid/);
});

test('a postnatal branch carries the anchor bias even after fracture and reconstruction',async t=>{
  const w=await basin(t), b=w.living.get(12);
  while(w.tick<30 && !b.maturation?.active) w.step();
  const {point,rods}=b.maturation.active;
  assert.match(point.policyOrigin,/^dev\//);
  const s=rods[0].s, anchor=s.p1===point?s.p2:s.p1;
  assert.notEqual(point.fangBias,0);
  assert.equal(point.fangBias,anchor.fangBias);
  s.fray=.999;
  s.p2.pos.x+=.015*(s.p2.pos.x-s.p1.pos.x);
  s.p2.pos.y+=.015*(s.p2.pos.y-s.p1.pos.y);
  w.step();
  const traits=b.regeneration.jobs[0].bud.recipe.traits;
  assert.equal(traits.at(-1),point.fangBias);
  const read=()=>decodeBody(encodeBody(b),w.state,rules);
  assert.deepEqual(read().regeneration,b.regeneration);
  traits[traits.length-1]=-1.1;
  assert.throws(read,/Invalid/);
  traits[traits.length-1]=point.fangBias;
  while(w.tick<200 && b.regeneration) w.step();
  const replacement=b.maturation.active.point;
  assert.notEqual(replacement,point);
  assert.equal(replacement.policyOrigin,point.policyOrigin);
  assert.equal(replacement.fangBias,point.fangBias);
});
