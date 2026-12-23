import assert from 'node:assert/strict';
import test from 'node:test';
import { MOTOR_GAIN_RULES as rules, MOTOR_GAIN_FIELDS, seedMotorGains, mutateMotorGains,
  copyMotorGains, validMotorGains } from '../../sim-server/public/full-sim/js/classes/motorGains.mjs';
import { expressOrgan, sameOrgan, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const gains = p => MOTOR_GAIN_FIELDS.map(k=>p[k]);
async function basin(t, revision=rules, scale=1) {
  const w=await createBasin({rules:revision,seed:1321,scale,habitat:scale===1?'basin':'tidelands',
    controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

test('motor gains follow segmented rows and local exceptions with independent response signs',()=>{
  const sites=[17,-17,25].map((segmentSite,i)=>({segmentSite,segmentGroup:2,...(i<2 && {organRepeat:true})}));
  const b={id:13,blueprintPoints:sites};
  seedMotorGains(b,43);
  const [a,b2,single]=sites;
  assert.ok(sites.every(validMotorGains));
  assert.deepEqual(gains(a),gains(b2));
  assert.notDeepEqual(gains(single),gains(a));
  assert.deepEqual(gains(copyMotorGains({})),[0,0,0]);
  assert.ok(validPattern(sites,rules));
  for(const k of MOTOR_GAIN_FIELDS){
    b2[k]*=-1;
    assert.ok(!sameOrgan(a,b2) && !validPattern(sites,rules));
    expressOrgan(b2,a);
    assert.ok(sameOrgan(a,b2));
  }
  for(const p of sites)copyMotorGains(p);
  b.massPoints=structuredClone(sites);
  // Change just food on the shared row and fold on the exception.
  const draws=[0,.75,.5,.5,.5, .5,.5,0,.25,.5];
  mutateMotorGains(b,1,()=>draws.shift());
  assert.equal(draws.length,0);
  assert.deepEqual(sites.map(gains),[[.12,0,0],[.12,0,0],[0,0,-.12]]);
  assert.deepEqual(b.massPoints.map(gains),sites.map(gains));
  mutateMotorGains(b,0,()=>assert.fail('mutation disabled'));
  mutateMotorGains(b,1,()=>0);
  assert.equal(single.foldGain,-1);
});

test('a donor tract can free a single site and gain mutations consume their own random stream',()=>{
  const frame={blueprintPoints:[17,-33].map((frameSite,i)=>({
    ...copyMotorGains({}),frameSite,organRepeat:true,policyLocus:'locus/4/'+i,
  }))};
  const donor=structuredClone(frame);
  for(const p of donor.blueprintPoints)Object.assign(p,{foodGain:.7,bodyGain:-.8,foldGain:.1});
  const {blueprintPoints,loci}=copyTract(frame,donor,()=>.6);
  assert.deepEqual(loci,['locus/4/1']);
  assert.equal(blueprintPoints[0].organRepeat,true);
  assert.equal(blueprintPoints[1].organRepeat,undefined);
  assert.deepEqual(blueprintPoints.map(gains),[[0,0,0],[.7,-.8,.1]]);
  assert.deepEqual(gains(frame.blueprintPoints[1]),[0,0,0]);
  const channels=organismDraws(421), first=[];
  const sample=draw=>[draw(),draw.fangBias(),draw.weapon(),draw.touchBias(),draw.eyes(),draw.motion()];
  for(const make of [channels.reproduce,channels.fertilize]){
    const expected=sample(make(77,99));
    const draw=make(77,99),v=draw.motorGains();
    first.push(v);
    mutateMotorGains(donor,1,draw.motorGains);
    assert.deepEqual(sample(draw),expected);
    assert.equal(make(77,99).motorGains(),v);
    assert.notEqual(make(77,100).motorGains(),v);
  }
  assert.notEqual(first[0],first[1]);
});

test('every founder site gets a recipe without changing R190 morphology, then copies it at direct birth',async t=>{
  const old=await basin(t,rules-1,4);
  const prior=encodeBody(old.population[0]);
  assert.deepEqual(encodeBody(decodeBody(prior,old.state,rules-1)),prior);
  assert.throws(()=>decodeBody(prior,old.state,rules),/Invalid/);
  const w=await basin(t,rules,4);
  assert.equal(w.checkpoint.rng.getState(),old.checkpoint.rng.getState());
  for(const b of w.population){
    const other=old.living.get(b.id);
    assert.deepEqual(b.blueprintPoints.map(({foodGain,bodyGain,foldGain,...p})=>p),other.blueprintPoints);
    assert.deepEqual(b.motionGene,other.motionGene);
    assert.ok(b.blueprintPoints.every(validMotorGains));
    assert.deepEqual(b.massPoints.map(gains),b.blueprintPoints.map(gains));
    assert.ok(validPattern(b.blueprintPoints,rules));
    const local=b.blueprintPoints.filter(p=>!p.organRepeat);
    for(const k of MOTOR_GAIN_FIELDS)assert.equal(new Set(local.map(p=>p[k])).size,local.length);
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
    const parent=w.living.get(b.parentBodyId).blueprintPoints.map(gains);
    assert.deepEqual(b.blueprintPoints.map(gains),parent);
    assert.deepEqual(copy.living.get(b.id).massPoints.map(gains),parent);
  }
  const child=children[0];
  assert.throws(()=>decodeBody(encodeBody(child),w.state,rules-1),/Invalid/);
  const p=child.massPoints[0],site=child.blueprintPoints[0];
  for(const k of MOTOR_GAIN_FIELDS){
    const original=p[k];
    delete p[k];
    assert.throws(()=>decodeBody(encodeBody(child),w.state),/Invalid/);
    p[k]=.91;
    assert.throws(()=>decodeBody(encodeBody(child),w.state),/Invalid/);
    p[k]=site[k]=-1.001;
    assert.throws(()=>decodeBody(encodeBody(child),w.state,rules),/Invalid/);
    p[k]=site[k]=original;
  }
});

test('pollen and a resting seed retain motor gains but reject inconsistent genomes',async t=>{
  const w=await basin(t);
  w.controls.mutation=0;
  for(const b of w.population){
    b.ticksSinceBirth=Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy=b.currentMaxEnergy;
    b.canReproduce=false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
  }
  while(!w.dispersal.motes.length && w.tick<10)w.step();
  const grain=w.dispersal.motes[0];
  const donor=decodeGamete(encodeGamete(grain.donor),rules);
  assert.deepEqual(donor.genome.blueprintPoints.map(gains),w.living.get(donor.record.id).blueprintPoints.map(gains));
  delete donor.genome.blueprintPoints[0].foldGain;
  assert.throws(()=>decodeGamete(encodeGamete(donor),rules),/Invalid/);
  const receiver=w.population.find(b=>b.id!==donor.record.id);
  receiver.dispersalGenes.allocation=0;
  Object.assign(grain,{...receiver.massPoints[0].pos,vx:0,vy:0,threshold:0});
  w.step();
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const seed=copy.dispersal.motes.find(m=>m.kind==='seed');
  const embryo=decodeBody(seedFrame(seed,encodeBody),copy.state,rules);
  assert.deepEqual(embryo.alleleSource.loci,[]);
  const plan=w.living.get(embryo.alleleSource.frame).blueprintPoints;
  assert.deepEqual(embryo.massPoints.map(gains),plan.map(gains));
  assert.deepEqual(embryo.blueprintPoints.map(gains),plan.map(gains));
  embryo.massPoints[0].bodyGain=.997;
  assert.throws(()=>decodeBody(encodeBody(embryo),copy.state,rules),/Invalid/);
});

test('postnatal tissue inherits gains from its anchor and rebuilds from its own saved recipe',async t=>{
  const w=await basin(t), b=w.living.get(12);
  while(w.tick<30 && !b.maturation?.active)w.step();
  const {point,rods}=b.maturation.active;
  const s=rods[0].s, anchor=s.p1===point?s.p2:s.p1;
  assert.notDeepEqual(gains(point),[0,0,0]);
  assert.deepEqual(gains(point),gains(anchor));
  s.fray=.999;
  s.p2.pos.x+=.015*(s.p2.pos.x-s.p1.pos.x);
  s.p2.pos.y+=.015*(s.p2.pos.y-s.p1.pos.y);
  w.step();
  const traits=b.regeneration.jobs[0].bud.recipe.traits;
  assert.deepEqual(traits.slice(-3),gains(point));
  const read=()=>decodeBody(encodeBody(b),w.state,rules);
  assert.deepEqual(read().regeneration,b.regeneration);
  for(let i=1;i<=4;i++){
    const v=traits.at(-i);
    traits[traits.length-i]=-1.1;
    assert.throws(read,/Invalid/);
    traits[traits.length-i]=v;
  }
  while(w.tick<200 && b.regeneration)w.step();
  const replacement=b.maturation.active.point;
  assert.notEqual(replacement,point);
  assert.equal(replacement.policyOrigin,point.policyOrigin);
  assert.deepEqual(gains(replacement),gains(point));
});
