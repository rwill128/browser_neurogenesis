import assert from 'node:assert/strict';
import test from 'node:test';
import { APPETITE_RULES, PURSUIT_RULES, seedMotion, inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const mid = () => .5;
const options = {seed:1321,scale:1,habitat:'basin',gpu:false};

for (const [name,rules,keys,seed] of [
  ['appetite',218,['mealBias','hungerBias','mealValue','preyExposure'],
    draw=>seedMotion(mid,mid,mid,mid,mid,mid,mid,mid,draw)],
  ['pursuit',219,['interceptGain','pursuitTurn','targetFidelity','gripDraw'],
    draw=>seedMotion(mid,mid,mid,mid,mid,mid,mid,mid,mid,draw)],
]) {
const motionDraw = draw => Object.assign(()=>.5,{[name]:draw});
function legacy(gene) {
  const prior = {...gene};
  for (const k of keys) delete prior[k];
  return prior;
}

test(`four latent ${name} preferences can be inherited and mutated independently`, () => {
  const draws = [0,.25,.75,1];
  const sample = seed(() => draws.shift());
  assert.deepEqual(keys.map(k=>sample[k]),[0,.25,.75,1]);
  const a = {...seed(mid),foodSense:0,preySense:0};
  const b = {...a,...Object.fromEntries(keys.map(k=>[k,1]))};
  for (const [i,k] of keys.entries()) {
    let n = 0;
    const child = inheritMotion(a,b,0,motionDraw(()=>n++===i ? 0 : 1));
    assert.deepEqual(child,{...a,[k]:1});
    const edits = keys.flatMap(key=>key===k ? [0,.75,.25] : [.9]);
    const mutant = inheritMotion(a,null,.25,motionDraw(()=>edits.shift()));
    assert.deepEqual(mutant,{...a,[k]:.59});
    assert.equal(edits.length,0);
  }
});

test(`motion validation requires the whole ${name} gene set from rules ${rules}`, () => {
  assert.equal(name === 'appetite' ? APPETITE_RULES : PURSUIT_RULES,rules);
  const gene = seed(mid);
  assert.ok(validMotion(gene,{...gene},rules) && validMotion(gene));
  assert.ok(validMotion(legacy(gene),null,rules-1));
  assert.ok(!validMotion(gene,null,rules-1) && !validMotion(legacy(gene),null,rules));
  for (const k of keys) {
    const partial = {...gene};
    delete partial[k];
    assert.ok(!validMotion(partial,null,rules) && !validMotion(partial));
    assert.ok(!validMotion(gene,{...gene,[k]:0},rules));
    for (const v of [-.1,1.01,NaN,Infinity,true])
      assert.ok(!validMotion({...gene,[k]:v},null,rules));
  }
});

for (const controller of ['genetic','adaptive'])
test(`${controller} ${name} draws leave existing founders and birth streams unchanged`,async t=>{
  // Tidelands already had contractile links at 218. Other habitats gain
  // them at 219 independently of the new motion draws.
  const stock = rules === PURSUIT_RULES ? {...options,habitat:'tidelands',scale:4} : options;
  const prior = await createBasin({...stock,controller,rules:rules-1});
  t.after(()=>prior.dispose());
  const current = await createBasin({...stock,controller,rules});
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
        draw.motion.prey(),draw.motion.spacing(),draw.motion.habitat(),
        rules > APPETITE_RULES ? draw.motion.appetite() : null,draw.modulation()]};
    }
    const result = birth(current);
    assert.deepEqual(result,birth(current));
    assert.deepEqual({...result,gene:legacy(result.gene)},birth(prior));
    assert.ok(validMotion(result.gene,null,rules));
  }
  for (const w of [prior,current]) {
    const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
    t.after(()=>copy.dispose());
    assert.equal(copy.rules,w.rules);
    assert.deepEqual(copy.population.map(b=>b.motionGene),w.population.map(b=>b.motionGene));
    copy.population[0].motionGene[keys[1]] = 1.1;
    await assert.rejects(loadFrames(checkpointFrames(copy),undefined,{gpu:false}),/Invalid/);
  }
});

test(`pollen and dormant seeds carry ${name} through separate checkpoints`,async t=>{
  const w = await createBasin({...options,controller:'adaptive',rules});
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
  const saved = a[keys[0]];
  a[keys[0]] = saved===0 ? 1 : 0;
  await assert.rejects(loadFrames(checkpointFrames(copy),undefined,{gpu:false}),/Invalid/);
  a[keys[0]] = saved;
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
  delete g[keys[3]];
  await assert.rejects(loadFrames(checkpointFrames(restored),undefined,{gpu:false}),/Invalid/);
});
}
