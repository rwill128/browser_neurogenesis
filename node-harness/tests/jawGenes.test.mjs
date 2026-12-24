import assert from 'node:assert/strict';
import test from 'node:test';
import { JAW_RULES as rules, JAW_FIELDS, validJawGenes, seedJaws, mutateJaws } from '../../sim-server/public/full-sim/js/classes/jawGenes.mjs';
import { expressOrgan, sameOrgan, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const genes=p=>JAW_FIELDS.map(k=>p[k]);
async function basin(t, revision=rules, controller='adaptive', scale=1) {
  const w=await createBasin({rules:revision,seed:1321,scale,habitat:scale===1?'basin':'tidelands',controller,gpu:false});
  t.after(()=>w.dispose());
  return w;
}

test('the two hands share reach and muscle response and mirror both angular gains through mutation and crossover',()=>{
  const sites=[17,-33,49].map((frameSite,i)=>({frameSite,policyLocus:'locus/7/'+i,...(i<2&&{organRepeat:true})}));
  const b={id:7,blueprintPoints:sites,massPoints:[{},{},{}]};
  seedJaws(b,19);
  const [a,h,free]=sites;
  const mirror=()=>assert.deepEqual(genes(h),[a.fangReach,-a.fangSwing,-a.touchTurn,a.touchGain]);
  mirror();
  assert.notDeepEqual(genes(a),genes(free));
  assert.ok(sameOrgan(a,h));
  h.touchTurn=a.touchTurn;
  assert.ok(!validPattern(sites,rules));
  expressOrgan(h,a);
  assert.ok(validPattern(sites,rules));
  mutateJaws(b,0,()=>assert.fail());
  const rng=organismDraws(72);
  for(const make of [rng.reproduce,rng.fertilize]){
    const draw=make(22,100), before=genes(a);
    mutateJaws(b,1,draw.jaws);
    assert.notDeepEqual(genes(a),before);
    assert.deepEqual(sites.map(genes),b.massPoints.map(genes));
    assert.ok(sites.every(validJawGenes));
    mirror();
    assert.equal(draw.weapon(),make(22,100).weapon());
  }
  const donor=structuredClone(b);
  donor.blueprintPoints[1].touchTurn=0;
  const result=copyTract(b,donor,()=>.6);
  assert.deepEqual(result.loci,['locus/7/1']);
  assert.equal(result.blueprintPoints[1].touchTurn,0);
  assert.ok(!result.blueprintPoints[1].organRepeat);
  mirror();
});

test('ordinary Tidelands births copy the new loci without altering the founding body plans',async t=>{
  const old=await basin(t,199,'adaptive',4), w=await basin(t,rules,'adaptive',4);
  assert.equal(w.checkpoint.rng.getState(),old.checkpoint.rng.getState());
  for(const b of w.population){
    assert.deepEqual(b.blueprintPoints.map(({fangReach,fangSwing,touchTurn,touchGain,...p})=>p),
      old.living.get(b.id).blueprintPoints);
    assert.ok(b.blueprintPoints.every(validJawGenes) && validPattern(b.blueprintPoints,rules));
    assert.deepEqual(b.massPoints.map(genes),b.blueprintPoints.map(genes));
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.canReproduce=true;
  }
  w.controls.mutation=0;
  w.state.nutrientField.fill(1);
  w.state.lightField.fill(1);
  w.step();
  const born=w.population.filter(b=>b.generation && b.pollenParentId==null);
  assert.ok(born.length);
  for(const b of born){
    assert.deepEqual(b.blueprintPoints.map(genes),w.living.get(b.parentBodyId).blueprintPoints.map(genes));
    assert.deepEqual(b.massPoints.map(genes),b.blueprintPoints.map(genes));
    assert.ok(b.massPoints.every(p=>p.fangBend===undefined));
  }
});

for(const controller of ['genetic','adaptive','neural'])test(controller+' sockets and muscle state survive a restart',async t=>{
  const w=await basin(t,rules,controller);
  for(let i=0;i<30;i++)w.step();
  const b=w.population.find(b=>b.massPoints.some(p=>Math.abs(p.fangBend)>.01));
  assert.ok(b);
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.deepEqual(encodeBody(copy.living.get(b.id)),encodeBody(b));
  for(let i=0;i<10;i++){w.step();copy.step()}
  assert.equal(await digest(w),await digest(copy));
  const f=b.massPoints.find(p=>p.fangBend!==undefined);
  const read=()=>decodeBody(encodeBody(b),w.state,rules);
  assert.throws(()=>decodeBody(encodeBody(b),w.state,199),/Invalid/);
  for(const [k,v] of [['fangBend',-1.3],['touchTurn',1.3],['touchGain',2],['fangReach',0],['fangSwing',null]]){
    const saved=f[k];f[k]=v;assert.throws(read,/Invalid/);f[k]=saved;
  }
  b.blueprintPoints[0].fangBend=.1;
  assert.throws(read,/Invalid/);
});

test('pollen and dormant seeds carry only heritable linkage settings',async t=>{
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
  assert.deepEqual(donor.genome.blueprintPoints.map(genes),w.living.get(donor.record.id).blueprintPoints.map(genes));
  delete donor.genome.blueprintPoints[0].touchGain;
  assert.throws(()=>decodeGamete(encodeGamete(donor),rules),/Invalid/);
  const receiver=w.population.find(b=>b.id!==donor.record.id);
  receiver.dispersalGenes.allocation=0;
  Object.assign(grain,{...receiver.massPoints[0].pos,vx:0,vy:0,threshold:0});
  w.step();
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const seed=copy.dispersal.motes.find(m=>m.kind==='seed');
  const embryo=decodeBody(seedFrame(seed,encodeBody),copy.state,rules);
  assert.deepEqual(embryo.massPoints.map(genes),embryo.blueprintPoints.map(genes));
  assert.ok(embryo.massPoints.every(p=>p.fangBend===undefined));
});

test('regrowing a detached bud restores its original gains after a fracture',async t=>{
  const w=await basin(t), b=w.living.get(12);
  while(w.tick<30 && !b.maturation?.active)w.step();
  const {point,rods}=b.maturation.active;
  const s=rods[0].s;
  s.fray=.999;
  s.p2.pos.x+=.015*(s.p2.pos.x-s.p1.pos.x);
  s.p2.pos.y+=.015*(s.p2.pos.y-s.p1.pos.y);
  w.step();
  const traits=b.regeneration.jobs[0].bud.recipe.traits;
  assert.deepEqual(traits.slice(-4),genes(point));
  assert.ok(point.touchGain);
  const read=()=>decodeBody(encodeBody(b),w.state,rules);
  assert.deepEqual(read().regeneration,b.regeneration);
  traits[traits.length-1]=2;
  assert.throws(read,/Invalid/);
  traits[traits.length-1]=point.touchGain;
  while(w.tick<200 && b.regeneration)w.step();
  const replacement=b.maturation.active.point;
  assert.notEqual(replacement,point);
  assert.deepEqual(genes(replacement),genes(point));
});
