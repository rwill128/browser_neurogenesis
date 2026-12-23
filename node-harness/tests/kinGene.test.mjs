import assert from 'node:assert/strict';
import test from 'node:test';
import { KIN_RULES as rules, seedKin, mutateKin } from '../../sim-server/public/full-sim/js/classes/kinGene.mjs';
import { expressOrgan, sameOrgan, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const flags = sites => sites.map(p=>p.spareKin);
async function basin(t, revision=rules, scale=1) {
  const w=await createBasin({rules:revision,seed:1321,scale,habitat:scale===1?'basin':'tidelands',
    controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

test('the kin response follows a repeated instruction, including false, while a local exception mutates independently',()=>{
  const sites=[17,-17,25].map((segmentSite,i)=>({segmentSite,segmentGroup:2,...(i<2 && {organRepeat:true})}));
  const b={id:12,blueprintPoints:sites};
  sites[0].spareKin=false;
  sites[2].spareKin=true;
  seedKin(b,53);
  assert.deepEqual(flags(sites),[false,false,true]);
  sites[1].spareKin=true;
  assert.ok(!sameOrgan(sites[0],sites[1]) && !validPattern(sites,rules));
  expressOrgan(sites[1],sites[0]);
  assert.ok(sameOrgan(sites[0],sites[1]) && validPattern(sites,rules));
  b.massPoints=structuredClone(sites);
  mutateKin(b,0,()=>assert.fail('mutation disabled'));
  const draws=[.199,.20];
  mutateKin(b,.20,()=>draws.shift());
  assert.equal(draws.length,0);
  assert.deepEqual(flags(sites),[true,true,true]);
  mutateKin(b,1,()=>.999);
  assert.deepEqual(flags(sites),[false,false,false]);
  assert.deepEqual(flags(b.massPoints),flags(sites));
});

test('a single-site donor tract releases its own allele without disturbing other birth draws',()=>{
  const frame={blueprintPoints:[17,-33].map((frameSite,i)=>({
    frameSite,organRepeat:true,policyLocus:'locus/5/'+i,spareKin:true,
  }))};
  const donor=structuredClone(frame);
  for(const p of donor.blueprintPoints)p.spareKin=false;
  const {blueprintPoints,loci}=copyTract(frame,donor,()=>.6);
  assert.deepEqual(loci,['locus/5/1']);
  assert.deepEqual(flags(blueprintPoints),[true,false]);
  assert.deepEqual(flags(frame.blueprintPoints),[true,true]);
  assert.equal(blueprintPoints[0].organRepeat,true);
  assert.equal(blueprintPoints[1].organRepeat,undefined);
  const channels=organismDraws(824), first=[];
  const sample=r=>[r(),r.motorGains(),r.fangBias(),r.weapon(),r.motion(),r.eyes()];
  for(const make of [channels.reproduce,channels.fertilize]){
    const before=sample(make(19,72));
    const draw=make(19,72),v=draw.spareKin();
    first.push(v);
    mutateKin(donor,1,draw.spareKin);
    assert.deepEqual(sample(draw),before);
    assert.equal(make(19,72).spareKin(),v);
    assert.notEqual(make(19,73).spareKin(),v);
  }
  assert.notEqual(first[0],first[1]);
});

test('R192 leaves prior anatomy and movement genes intact and transmits each site at birth',async t=>{
  const old=await basin(t,rules-1,4);
  const prior=encodeBody(old.population[0]);
  assert.deepEqual(encodeBody(decodeBody(prior,old.state,rules-1)),prior);
  assert.throws(()=>decodeBody(prior,old.state,rules),/Invalid/);
  const w=await basin(t,rules,4);
  assert.equal(w.checkpoint.rng.getState(),old.checkpoint.rng.getState());
  const sites=w.population.flatMap(b=>b.blueprintPoints);
  const fraction=flags(sites).filter(Boolean).length/sites.length;
  assert.ok(fraction>.4 && fraction<.6);
  for(const b of w.population){
    const other=old.living.get(b.id);
    assert.deepEqual(b.blueprintPoints.map(({spareKin,...p})=>p),other.blueprintPoints);
    assert.deepEqual(b.motionGene,other.motionGene);
    assert.ok(flags(b.blueprintPoints).every(x=>typeof x==='boolean'));
    assert.deepEqual(flags(b.massPoints),flags(b.blueprintPoints));
    assert.ok(validPattern(b.blueprintPoints,rules));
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
    const inherited=flags(w.living.get(b.parentBodyId).blueprintPoints);
    assert.deepEqual(flags(b.blueprintPoints),inherited);
    assert.deepEqual(flags(copy.living.get(b.id).massPoints),inherited);
  }
  const child=children[0];
  assert.throws(()=>decodeBody(encodeBody(child),w.state,rules-1),/Invalid/);
  const p=child.massPoints[0],site=child.blueprintPoints[0];
  const read=()=>decodeBody(encodeBody(child),w.state);
  delete p.spareKin;
  assert.throws(read,/Invalid/);
  p.spareKin=!site.spareKin;
  assert.throws(read,/Invalid/);
  for(const bad of [0,1,null,'false']){
    p.spareKin=site.spareKin=bad;
    assert.throws(read,/Invalid/);
  }
});

test('pollen and a dormant seed retain the boolean response through checkpoint restoration',async t=>{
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
  assert.deepEqual(flags(donor.genome.blueprintPoints),flags(w.living.get(donor.record.id).blueprintPoints));
  delete donor.genome.blueprintPoints[0].spareKin;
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
  assert.deepEqual(flags(embryo.massPoints),flags(w.living.get(embryo.alleleSource.frame).blueprintPoints));
  assert.deepEqual(flags(embryo.blueprintPoints),flags(embryo.massPoints));
  embryo.massPoints[0].spareKin=!embryo.massPoints[0].spareKin;
  assert.throws(()=>decodeBody(encodeBody(embryo),copy.state,rules),/Invalid/);
});

test('an outgrowth copies the anchor kin response and regrows the same way after fracture',async t=>{
  const w=await basin(t), b=w.living.get(12);
  for(const p of [...b.massPoints,...b.blueprintPoints])p.spareKin=true;
  while(w.tick<30 && !b.maturation?.active)w.step();
  const {point,rods}=b.maturation.active;
  assert.equal(point.spareKin,true);
  const s=rods[0].s;
  s.fray=.999;
  s.p2.pos.x+=.015*(s.p2.pos.x-s.p1.pos.x);
  s.p2.pos.y+=.015*(s.p2.pos.y-s.p1.pos.y);
  w.step();
  const traits=b.regeneration.jobs[0].bud.recipe.traits;
  assert.equal(traits.at(-1),true);
  const read=()=>decodeBody(encodeBody(b),w.state,rules);
  assert.deepEqual(read().regeneration,b.regeneration);
  traits[traits.length-1]=1;
  assert.throws(read,/Invalid/);
  traits[traits.length-1]=true;
  while(w.tick<200 && b.regeneration)w.step();
  const replacement=b.maturation.active.point;
  assert.notEqual(replacement,point);
  assert.equal(replacement.policyOrigin,point.policyOrigin);
  assert.equal(replacement.spareKin,true);
});
