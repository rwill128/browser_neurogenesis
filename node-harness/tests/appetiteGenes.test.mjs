import assert from 'node:assert/strict';
import test from 'node:test';
import { APPETITE_RULES, seedMotion, inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const keys = ['mealBias','hungerBias','mealValue','preyExposure'];
const mid = () => .5;
const seed = appetite => seedMotion(mid,mid,mid,mid,mid,mid,mid,mid,appetite);
const options = {seed:1321,scale:1,habitat:'basin',gpu:false};
function legacy(gene) {
  const prior = {...gene};
  for (const k of keys) delete prior[k];
  return prior;
}

test('four latent feeding preferences can be inherited and mutated independently', () => {
  const draws = [0,.25,.75,1];
  const sample = seed(() => draws.shift());
  assert.deepEqual(keys.map(k=>sample[k]),[0,.25,.75,1]);
  const a = {...seed(mid),foodSense:0,preySense:0};
  const b = {...a,...Object.fromEntries(keys.map(k=>[k,1]))};
  for (const [i,k] of keys.entries()) {
    let n = 0;
    const child = inheritMotion(a,b,0,mid,mid,mid,mid,mid,()=>n++===i ? 0 : 1);
    assert.deepEqual(child,{...a,[k]:1});
    const edits = keys.flatMap(key=>key===k ? [0,.75,.25] : [.9]);
    const mutant = inheritMotion(a,null,.25,mid,mid,mid,mid,mid,()=>edits.shift());
    assert.deepEqual(mutant,{...a,[k]:.59});
    assert.equal(edits.length,0);
  }
});

test('motion validation requires the whole appetite gene set only from rules 218', () => {
  assert.equal(APPETITE_RULES,218);
  const gene = seed(mid);
  assert.ok(validMotion(gene,{...gene},218) && validMotion(gene));
  assert.ok(validMotion(legacy(gene),null,217));
  assert.ok(!validMotion(gene,null,217) && !validMotion(legacy(gene),null,218));
  for (const k of keys) {
    const partial = {...gene};
    delete partial[k];
    assert.ok(!validMotion(partial,null,218) && !validMotion(partial));
    assert.ok(!validMotion(gene,{...gene,[k]:0},218));
    for (const v of [-.1,1.01,NaN,Infinity,true])
      assert.ok(!validMotion({...gene,[k]:v},null,218));
  }
});

for (const controller of ['genetic','adaptive'])
test(controller+' appetite draws leave existing founders and birth streams unchanged',async t=>{
  const prior = await createBasin({...options,controller,rules:217});
  t.after(()=>prior.dispose());
  const current = await createBasin({...options,controller,rules:218});
  t.after(()=>current.dispose());
  for (const b of current.population) {
    const old = prior.living.get(b.id);
    assert.deepEqual(legacy(b.motionGene),old.motionGene);
    assert.deepEqual(b.blueprintPoints,old.blueprintPoints);
  }
  for (const k of keys) {
    const values = current.population.map(b=>b.motionGene[k]);
    assert.ok(Math.min(...values)<.25 && Math.max(...values)>.75);
  }
  const draws = organismDraws(123);
  for (const channel of [draws.reproduce,draws.fertilize]) {
    function birth(world) {
      const [a,b] = world.population, child = {};
      const draw = channel(a.id,19);
      world.dispersal.inherit(child,a,channel===draws.fertilize ? b : null,draw);
      return {gene:child.motionGene,next:[draw(),draw.motion(),draw.motion.food(),
        draw.motion.prey(),draw.motion.spacing(),draw.motion.habitat(),draw.modulation()]};
    }
    const result = birth(current);
    assert.deepEqual(result,birth(current));
    assert.deepEqual({...result,gene:legacy(result.gene)},birth(prior));
    assert.ok(validMotion(result.gene,null,218));
  }
  for (const w of [prior,current]) {
    const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
    t.after(()=>copy.dispose());
    assert.equal(copy.rules,w.rules);
    assert.deepEqual(copy.population.map(b=>b.motionGene),w.population.map(b=>b.motionGene));
    copy.population[0].motionGene.hungerBias = 1.1;
    await assert.rejects(loadFrames(checkpointFrames(copy),undefined,{gpu:false}),/Invalid/);
  }
});

test('pollen and dormant seeds carry appetite through separate checkpoints',async t=>{
  const w = await createBasin({...options,controller:'adaptive',rules:218});
  t.after(()=>w.dispose());
  w.controls.mutation = 0;
  for (const b of w.population) {
    b.ticksSinceBirth = Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
  }
  while (!w.dispersal.motes.length && w.tick<10) w.step();
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const grain = copy.dispersal.motes[0];
  assert.equal(grain.kind,'pollen');
  const donor = grain.donor, a = donor.genome.motionGene;
  assert.deepEqual(a,w.living.get(donor.record.id).motionGene);
  const saved = a.mealBias;
  a.mealBias = saved===0 ? 1 : 0;
  await assert.rejects(loadFrames(checkpointFrames(copy),undefined,{gpu:false}),/Invalid/);
  a.mealBias = saved;
  const receiver = copy.living.get(0), b = receiver.motionGene;
  receiver.dispersalGenes.allocation = 0;
  Object.assign(grain,receiver.massPoints[0].pos,{vx:0,vy:0,threshold:0});
  copy.step();
  const restored = await loadFrames(checkpointFrames(copy),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  const child = restored.dispersal.motes.find(m=>m.kind==='seed').embryo;
  assert.equal(child.pollenParentId,donor.record.id);
  const g = child.motionGene;
  assert.ok(keys.every(k=>g[k]===a[k] || g[k]===b[k]));
  assert.ok(keys.some(k=>g[k]!==a[k]) && keys.some(k=>g[k]!==b[k]));
  delete g.preyExposure;
  await assert.rejects(loadFrames(checkpointFrames(restored),undefined,{gpu:false}),/Invalid/);
});
