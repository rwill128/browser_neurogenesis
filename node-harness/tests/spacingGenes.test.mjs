import assert from 'node:assert/strict';
import test from 'node:test';
import { SPACING_RULES, seedMotion, inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorFrame } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';

const mid = () => .5;
const keys = ['spacingSense','spacingSimilar','spacingGap','spacingWeight'];
function previous({spacingSense, spacingSimilar, spacingGap, spacingWeight, ...rest}) {
  return rest;
}

test('spacing can be silent, with either preference and any stored gap or weight', () => {
  const draw = mulberry32(216);
  const groups = [[],[],[],[]];
  for (let i = 0; i < 1024; i++) {
    const g = seedMotion(mid,mid,mid,mid,mid,mid,draw);
    assert.ok(validMotion(g,null,216));
    groups[2*g.spacingSense+g.spacingSimilar].push(g);
  }
  for (const group of groups) {
    assert.ok(group.length > 190 && group.length < 320);
    for (const key of ['spacingGap','spacingWeight']) {
      assert.ok(group.some(g => g[key] < .1));
      assert.ok(group.some(g => g[key] > .9));
    }
  }
});

test('each spacing locus can cross or mutate independently, even when disabled', () => {
  const a = {...seedMotion(mid,mid,mid,mid,mid,mid,mid), spacingGap:0, spacingWeight:1};
  const b = {...a, spacingSense:1, spacingSimilar:1, spacingGap:1, spacingWeight:0};
  for (const [i,key] of keys.entries()) {
    let n = 0;
    const child = inheritMotion(a,b,0,mid,mid,mid,() => n++ === i ? 0 : .9);
    assert.deepEqual(child,{...a,[key]:b[key]});
    const draws = keys.flatMap(k => k === key ? (i < 2 ? [0] : [0,.75,.25]) : [.9]);
    const mutant = inheritMotion(a,null,.25,mid,mid,mid,() => draws.shift());
    assert.deepEqual(mutant,{...a,[key]:[1,1,.09,1][i]});
  }
  const down = [0,0,0,0,.75,0,0,.75];
  const changed = inheritMotion(b,null,1,mid,mid,mid,() => down.shift());
  assert.deepEqual(keys.map(k => changed[k]),[0,0,.865,0]);
});

test('R216 requires both binary decisions and both continuous spacing loci in a matching body and donor', () => {
  assert.equal(SPACING_RULES,216);
  const g = seedMotion(mid,mid,mid,mid,mid,mid,mid);
  assert.ok(validMotion(g,{...g},216) && validMotion(g));
  assert.ok(validMotion(previous(g),null,215));
  assert.ok(!validMotion(g,null,215) && !validMotion(previous(g),null,216));
  for (const key of keys) {
    const partial = {...g};
    delete partial[key];
    assert.ok(!validMotion(partial,null,216) && !validMotion(partial));
    assert.ok(!validMotion(g,{...g,[key]:1},216));
    for (const value of [-.1,1.01,NaN,Infinity,true])
      assert.ok(!validMotion({...g,[key]:value},null,216));
  }
  for (const key of keys.slice(0,2)) assert.ok(!validMotion({...g,[key]:.5},null,216));
});

const options = {seed:1321,scale:1,habitat:'basin',gpu:false};
for (const controller of ['genetic','adaptive'])
test(controller+' spacing preserves older founder and birth draws and round-trips a checkpoint', async t => {
  const old = await createBasin({...options,controller,rules:215});
  t.after(() => old.dispose());
  const w = await createBasin({...options,controller,rules:216});
  t.after(() => w.dispose());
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
      world.dispersal.inherit(child,a,channel === draws.fertilize ? b : null,draw);
      return {gene:child.motionGene,next:[draw(),draw.motion(),draw.motion.food(),draw.motion.prey(),draw.recycling()]};
    }
    const result = birth(w);
    assert.deepEqual(result,birth(w));
    assert.deepEqual({...result,gene:previous(result.gene)},birth(old));
    assert.ok(validMotion(result.gene,null,216));
  }
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => copy.dispose());
  assert.deepEqual(copy.population.map(b => b.motionGene),w.population.map(b => b.motionGene));
  copy.population[0].motionGene.spacingSimilar = .25;
  await assert.rejects(loadFrames(checkpointFrames(copy),undefined,{gpu:false}),/Invalid/);
});

test('a dormant seed inherits a different preference and gap through restored pollen', async t => {
  const w = await createBasin({...options,controller:'adaptive',rules:216});
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  for (const b of w.population) {
    b.ticksSinceBirth = Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
  }
  while (!w.dispersal.motes.length && w.tick < 10) w.step();
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => copy.dispose());
  const grain = copy.dispersal.motes[0];
  assert.equal(grain.kind,'pollen');
  const donor = decodeGamete(donorFrame(grain.donor,encodeGamete),216);
  const a = donor.genome.motionGene;
  assert.deepEqual(a,w.living.get(donor.record.id).motionGene);
  const receiver = copy.living.get(0), b = receiver.motionGene;
  assert.notEqual(a.spacingSimilar,b.spacingSimilar);
  assert.notEqual(a.spacingGap,b.spacingGap);
  receiver.dispersalGenes.allocation = 0;
  Object.assign(grain,receiver.massPoints[0].pos,{vx:0,vy:0,threshold:0});
  copy.step();
  const restored = await loadFrames(checkpointFrames(copy),undefined,{gpu:false});
  t.after(() => restored.dispose());
  const seed = restored.dispersal.motes.find(m => m.kind === 'seed');
  const child = decodeBody(seedFrame(seed,encodeBody),restored.state,216);
  assert.equal(child.pollenParentId,donor.record.id);
  assert.equal(child.motionGene.spacingSimilar,b.spacingSimilar);
  assert.equal(child.motionGene.spacingGap,a.spacingGap);
  assert.equal(child.motionGene.spacingWeight,a.spacingWeight);
});
