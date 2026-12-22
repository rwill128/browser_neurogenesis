import assert from 'node:assert/strict';
import test from 'node:test';
import { LOCAL_RENEWAL_RULES as local } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const alleles=rows=>rows.map(p=>p.renewalBias);
async function basin(t,rules=local,controller='adaptive'){
  const w=await createBasin({seed:11,scale:1,habitat:'archipelago',rules,gpu:false,controller});
  t.after(()=>w.dispose());
  return w;
}
async function restore(t,w){
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  return copy;
}
async function invalid(w){
  for(const captureReview of [undefined,v=>v.tick])
    await assert.rejects(loadFrames(checkpointFrames(w),undefined,{gpu:false,captureReview}),/Invalid/);
}

test('local renewal stays out of earlier layouts and survives every founder controller',async t=>{
  const old=await basin(t,local-1),body=old.population[4];
  assert.deepEqual(encodeBody((await restore(t,old)).living.get(body.id)),encodeBody(body));
  assert.throws(()=>decodeBody(encodeBody(body),old.state,local),/Invalid/);
  for(const p of [...body.massPoints,...body.blueprintPoints]){
    assert.equal(Object.hasOwn(p,'renewalBias'),false);
    p.renewalBias=0;
  }
  assert.throws(()=>decodeBody(encodeBody(body),old.state,local-1),/Invalid/);
  for(const mode of ['neural','genetic','adaptive']){
    const w=await basin(t,local,mode),copy=await restore(t,w);
    for(const b of w.population){
      const back=copy.living.get(b.id);
      assert.ok(alleles(b.massPoints).every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
      assert.deepEqual(alleles(back.blueprintPoints),alleles(b.massPoints));
      assert.deepEqual(alleles(back.massPoints),alleles(b.massPoints));
    }
  }
});

test('a renewal allele is finite, signed, point-only and tied to its physical site',async t=>{
  const w=await basin(t),b=w.population[4],p=b.massPoints[2];
  const site=b.blueprintPoints.find(s=>s.policyLocus===p.policyOrigin);
  const read=rules=>decodeBody(encodeBody(b),w.state,rules);
  const reject=()=>{ for(const rules of [undefined,local])assert.throws(()=>read(rules),/Invalid/) };
  for(const x of [-1,0,1]){
    site.renewalBias=p.renewalBias=x;
    assert.equal(read().massPoints[2].renewalBias,x);
    assert.deepEqual(encodeBody(read(local)),encodeBody(b));
  }
  for(const bad of [-1.001,1.001,NaN,Infinity,'0',null,false,undefined]){
    site.renewalBias=p.renewalBias=bad;
    reject();
  }
  site.renewalBias=1;p.renewalBias=-1;
  reject();
  const origin=p.policyOrigin;
  for(const name of [undefined,'locus/9999/9']){p.policyOrigin=name;reject()}
  p.policyOrigin=origin;
  p.renewalBias=1;
  for(const obj of [site,p]){
    delete obj.renewalBias;
    reject();
    obj.renewalBias=1;
  }
  for(const obj of [b,b.surfaceGenes,b.dispersalGenes,b.observation,b.springs[0]]){
    obj.renewalBias=0;
    reject();
    delete obj.renewalBias;
  }
  assert.doesNotThrow(read);
});

test('a pending growth site carries an allele without being a blueprint index',async t=>{
  const w=await basin(t),b=w.population[1],g=b.growthGenome;
  const op=g.growthProgram.find(o=>o.op==='GROW');
  Object.assign(g,{growthStages:[],growthProgram:[op],growthChancePerTick:1,
    growthPlan:{symmetryMode:'bilateral',symmetryCoupling:1,appendageBias:1,
      branchDepthCap:3,bend:0,extension:1,taper:.94,continuation:1},
    nodesPerGrowthWeights:[{count:3,weight:1}],
    distanceRangeWeights:[{min:6,max:9,key:'near',weight:1}],edgeTypeWeights:[{weight:1,type:'soft'}]});
  b.creatureEnergy=b.currentMaxEnergy;b.growthCooldownRemaining=0;
  for(const s of b.springs){s.isRigid=false;s.contractility=.16}
  assert.ok(withRandomSource(mulberry32(14),()=>b._attemptGrowthStep(DT)));
  const read=()=>decodeBody(encodeBody(b),w.state,local);
  const {active,pending}=read().maturation;
  assert.ok(pending.length && [active,...pending].every(q=>Number.isFinite(q.point.renewalBias)));
  delete b.maturation.pending[0].point.renewalBias;
  assert.throws(read,/Invalid/);
});

test('pollen matches the living donor and a dormant seed protects provisional embryo loci',async t=>{
  const w=await basin(t);
  w.controls.mutation=0;
  for(const id of [7,3]){
    const b=w.living.get(id);
    Object.assign(b.dispersalGenes,{affinity:.3,allocation:Number(id===7),mobilization:1});
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=Math.floor(.65*b.effectiveReproductionCooldown);
  }
  w.step();
  const [grain]=w.dispersal.motes;
  assert.equal(grain.kind,'pollen');
  Object.assign(grain,{...w.living.get(3).massPoints[1].pos,vx:0,vy:0});
  const donor=grain.donor,plan=donor.genome.blueprintPoints,v=plan[0].renewalBias;
  const read=rules=>decodeGamete(encodeGamete(donor),rules);
  for(const rules of [undefined,local])
    assert.deepEqual(alleles(read(rules).genome.blueprintPoints),alleles(plan));
  assert.throws(()=>read(local-1),/Invalid/);
  delete plan[0].renewalBias;
  for(const rules of [undefined,local])assert.throws(()=>read(rules),/Invalid/);
  plan[0].renewalBias=v===0?1:0;
  assert.doesNotThrow(read);
  await invalid(w);
  plan[0].renewalBias=v;
  grain.renewalBias=0;
  await invalid(w);
  delete grain.renewalBias;
  const copy=await restore(t,w);
  copy.step();
  const [mote]=copy.dispersal.motes;
  assert.equal(mote.kind,'seed');
  const after=await restore(t,copy),seed=after.dispersal.motes[0];
  const b=seed.embryo,point=b.massPoints[0],site=b.blueprintPoints[0];
  assert.deepEqual(alleles(b.massPoints),alleles(b.blueprintPoints));
  seed.renewalBias=0;
  await invalid(after);
  delete seed.renewalBias;
  delete point.renewalBias;
  await invalid(after);
  point.renewalBias=site.renewalBias;
  // A genuinely new organ gets its permanent locus only on admission.
  site.policyLocus=null;point.policyOrigin='embryo/0';
  const wake=rules=>decodeBody(encodeBody(b),{},rules);
  for(const rules of [undefined,local])assert.doesNotThrow(()=>wake(rules));
  point.renewalBias=site.renewalBias===0?1:0;
  for(const rules of [undefined,local])assert.throws(()=>wake(rules),/Invalid/);
});
