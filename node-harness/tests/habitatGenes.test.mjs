import assert from 'node:assert/strict';
import test from 'node:test';
import { HABITAT_RULES, seedMotion, inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorFrame } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';

const mid = () => .5;
const axes = ['sun','land','water'];
const keys = axes.flatMap(axis => [axis+'Sense',axis+'Target',axis+'Weight']);
const seed = draw => seedMotion(mid,mid,mid,mid,mid,mid,mid,draw);

function previous(gene) {
  const copy = {...gene};
  for (const key of keys) delete copy[key];
  return copy;
}

test('habitat switches occur alone, together and dormant, with all three targets spanning the range', () => {
  const draw = mulberry32(217);
  const population = Array.from({length:2048},()=>seed(draw));
  const combinations = new Set(population.map(g => 4*g.sunSense + 2*g.landSense + g.waterSense));
  assert.equal(combinations.size,8);
  for (const axis of axes) {
    const active = population.filter(g => g[axis+'Sense']);
    assert.ok(active.length>580 && active.length<780);
    const target = axis+'Target';
    for (const key of [target, axis+'Weight']) {
      for (let i=0; i<10; i++) assert.ok(active.some(g => Math.floor(10*g[key])===i));
    }
    const edge = active.filter(g => Math.abs(g[target]-.5)>.4).length/active.length;
    assert.ok(axis==='water' ? edge<.3 : edge>.3);
  }
});

test('founders can prefer a plateau on either side of a shore without shifting depth or light draws', () => {
  for (const [x,target] of [[.19,0],[.35,.25],[.5,.5],[.65,.75],[.81,1]]) {
    const draws = [.1,.25,.8, .1,x,.75, .1,.4,.9];
    const g = seed(()=>draws.shift());
    assert.ok(Math.abs(g.landTarget-target)<1e-12);
    assert.equal(g.sunTarget,.15625);
    assert.equal(g.landWeight,.75);
    assert.equal(g.waterTarget,.4);
    assert.equal(g.waterWeight,.9);
    assert.equal(draws.length,0);
  }
});

test('a single dormant habitat locus can cross or mutate without activating the other senses', () => {
  const a = seed(mid);
  const b = {...a,...Object.fromEntries(keys.map(k=>[k,1]))};
  for (const [i,key] of keys.entries()) {
    let n = 0;
    const child = inheritMotion(a,b,0,mid,mid,mid,mid,()=>n++===i ? 0 : 1);
    assert.deepEqual(child,{...a,[key]:1});
    const binary = key.endsWith('Sense');
    const draws = keys.flatMap(k => k!==key ? [.9] : binary ? [0] : [0,.75,.25]);
    const mutant = inheritMotion(a,null,.25,mid,mid,mid,mid,()=>draws.shift());
    assert.deepEqual(mutant,{...a,[key]:binary ? 1 : .59});
  }
});

test('the habitat gene set must match the rules, donor and type of every locus', () => {
  assert.equal(HABITAT_RULES,217);
  const g = seed(mid);
  assert.ok(validMotion(g,{...g},217) && validMotion(g));
  assert.ok(validMotion(previous(g),null,216));
  assert.ok(!validMotion(g,null,216) && !validMotion(previous(g),null,217));
  for (const key of keys) {
    const partial = {...g};
    delete partial[key];
    assert.ok(!validMotion(partial,null,217) && !validMotion(partial));
    assert.ok(!validMotion(g,{...g,[key]:1},217));
    for (const v of [-.1,1.01,NaN,Infinity,true])
      assert.ok(!validMotion({...g,[key]:v},null,217));
    if (key.endsWith('Sense')) assert.ok(!validMotion({...g,[key]:.5},null,217));
  }
});

const options = {seed:1321,scale:1,habitat:'basin',gpu:false};
for (const controller of ['genetic','adaptive'])
test(controller+' habitat traits leave prior motion draws intact and persist through saves', async t => {
  const old = await createBasin({...options,controller,rules:216});
  t.after(()=>old.dispose());
  const w = await createBasin({...options,controller,rules:217});
  t.after(()=>w.dispose());
  for (const b of w.population) {
    const prior = old.living.get(b.id);
    assert.deepEqual(previous(b.motionGene),prior.motionGene);
    assert.deepEqual(b.blueprintPoints,prior.blueprintPoints);
  }
  const draws = organismDraws(123);
  for (const channel of [draws.reproduce,draws.fertilize]) {
    function birth(world) {
      const [a,b] = world.population, child = {};
      const draw = channel(a.id,19);
      world.dispersal.inherit(child,a,channel===draws.fertilize ? b : null,draw);
      return {gene:child.motionGene,next:[draw(),draw.motion(),draw.motion.food(),draw.motion.prey(),draw.motion.spacing()]};
    }
    const result = birth(w);
    assert.deepEqual(result,birth(w));
    assert.deepEqual({...result,gene:previous(result.gene)},birth(old));
    assert.ok(validMotion(result.gene,null,217));
  }
  for (const world of [old,w]) {
    const copy = await loadFrames(checkpointFrames(world),undefined,{gpu:false});
    t.after(()=>copy.dispose());
    assert.equal(copy.rules,world.rules);
    assert.deepEqual(copy.population.map(b=>b.motionGene),world.population.map(b=>b.motionGene));
    copy.population[0].motionGene.landSense = .25;
    await assert.rejects(loadFrames(checkpointFrames(copy),undefined,{gpu:false}),/Invalid/);
  }
});

test('habitat preferences from two parents survive a checkpoint as pollen and another as a dormant seed', async t => {
  const w = await createBasin({...options,controller:'adaptive',rules:217});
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
  const donor = decodeGamete(donorFrame(grain.donor,encodeGamete),217);
  const a = donor.genome.motionGene;
  assert.deepEqual(a,w.living.get(donor.record.id).motionGene);
  const receiver = copy.living.get(0), b = receiver.motionGene;
  receiver.dispersalGenes.allocation = 0;
  Object.assign(grain,receiver.massPoints[0].pos,{vx:0,vy:0,threshold:0});
  copy.step();
  const restored = await loadFrames(checkpointFrames(copy),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  const seed = restored.dispersal.motes.find(m=>m.kind==='seed');
  const child = decodeBody(seedFrame(seed,encodeBody),restored.state,217);
  assert.equal(child.pollenParentId,donor.record.id);
  const g = child.motionGene;
  assert.ok(keys.every(k=>g[k]===a[k] || g[k]===b[k]));
  assert.ok(keys.some(k=>g[k]!==a[k]) && keys.some(k=>g[k]!==b[k]));
  assert.equal(g.landSense,0);
  assert.equal(g.landTarget,a.landTarget);
  assert.equal(g.landWeight,b.landWeight);
});
