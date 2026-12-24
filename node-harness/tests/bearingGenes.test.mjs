import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './fixtures/eyeSwimmer.mjs';
import { BEARING_RULES as rules, eyePlan, inheritEyes, inspectEyeResponses, rebindEyes, releaseEyes,
  seedEyeResponses, validEyePlan, validEyeRelease, validEyeResponses } from '../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const pair = r => [r.radial, r.lateral];
const noPair = r => !('radial' in r || 'lateral' in r);
const zero = () => assert.fail('mutation disabled');
const eye = t => {
  const b = fixture(t, false, false, rules);
  seedEyeResponses(b, mulberry32(2), false, mulberry32(38));
  return b;
};
async function basin(t, revision = rules, controller = 'adaptive') {
  const w = await createBasin({ seed:1321, scale:1, habitat:'basin', rules:revision, controller, gpu:false });
  t.after(() => w.dispose());
  return w;
}
async function restore(t,w) {
  const copy = await loadFrames(checkpointFrames(w), undefined, {gpu:false});
  t.after(() => copy.dispose());
  return copy;
}

test('founders gain independent optical channels while previous genes and chemical rows keep their draws', async t => {
  for (const controller of ['genetic', 'adaptive']) {
    const previous = await basin(t, rules-1, controller), fresh = await basin(t, rules, controller);
    assert.equal(previous.checkpoint.rng.getState(), fresh.checkpoint.rng.getState());
    const eyes = fresh.population.flatMap(b => b.eyeResponses);
    for (const sign of [-1, 1]) assert.ok(eyes.some(r => Math.sign(r.radial) === sign));
    assert.ok(eyes.some(r => !r.radial && !r.lateral));
    for (const b of fresh.population) {
      const old = previous.living.get(b.id);
      assert.deepEqual(b.eyeResponses.map(({radial,lateral,...r}) => r), old.eyeResponses);
      assert.deepEqual(b.motionGene, old.motionGene);
      assert.deepEqual(b.dyeReceptors, old.dyeReceptors);
      assert.ok(b.dyeReceptors.every(noPair));
      assert.ok(validEyeResponses(b, false, rules));
      assert.deepEqual(inspectEyeResponses(b).map(pair), b.eyeResponses.map(pair));
    }
    for (const w of [previous, fresh]) {
      w.step();
      const copy = await restore(t,w);
      w.step(); copy.step();
      assert.equal(await digest(copy), await digest(w));
    }
  }
});

test('either component can reverse in a single mutation without moving other genetic draws', t => {
  const streams = organismDraws(15);
  for (const channel of [streams.reproduce, streams.fertilize]) {
    const sample = draw => [draw(), draw.eyes(), draw.motion(), draw.receptors()];
    const expected = sample(channel(17,43));
    const draw = channel(17,43);
    const a = draw.bearing();
    draw.bearing();
    assert.deepEqual(sample(draw), expected);
    assert.equal(channel(17,43).bearing(), a);
    assert.notEqual(channel(17,44).bearing(), a);
  }
  const b = eye(t), child = eye(t);
  Object.assign(b.eyeResponses[0], {radial:.8, lateral:-.8});
  const draws = [.1, .01, .125, .1, .01, .875, .99, .99];
  inheritEyes(child, b, null, .5, mulberry32(5), false, () => draws.shift());
  assert.equal(draws.length, 0);
  assert.deepEqual(child.eyeResponses.map(pair), [[-.75,.75], pair(b.eyeResponses[1])]);
  assert.deepEqual(pair(b.eyeResponses[0]), [.8,-.8]);
});

test('a pollen tract carries just its eye and a target change binds an independent response', t => {
  const mother = eye(t), father = eye(t), child = eye(t);
  Object.assign(father.eyeResponses[0], {radial:-1, lateral:.1});
  Object.assign(father.eyeResponses[1], {radial:.8, lateral:-1});
  const donor = { eyeGenes:eyePlan(father), eyeChanges:releaseEyes(father), donorFrame:false, loci:['locus/20/0'] };
  assert.ok(validEyePlan({...father,eyeGenes:donor.eyeGenes}, father, false, rules));
  inheritEyes(child, mother, donor, 0, zero, false, zero);
  assert.deepEqual(child.eyeResponses.map(pair), [[-1,.1], pair(mother.eyeResponses[1])]);
  father.eyeResponses[0].radial = 0;
  assert.equal(child.eyeResponses[0].radial, -1);
  assert.ok(!validEyePlan({...father,eyeGenes:donor.eyeGenes}, father, false, rules));
  child.massPoints[0].eyeTargetType = child.blueprintPoints[0].eyeTargetType = 1;
  inheritEyes(child, mother, donor, 0, mulberry32(12), false, () => .75);
  assert.deepEqual(pair(child.eyeResponses[0]), [.5,.125]);
  assert.ok(validEyeResponses(child, false, rules));
});

test('a newly grown eye can transmit a pair through its growth program and keep it through reattachment', t => {
  const b = eye(t), child = eye(t);
  const grown = {...b.massPoints[0], policyOrigin:'dev/site-22-0/0/0/0/tip/1/12_locus/20/0.5/12_locus/20/1.5'};
  b.massPoints.push(grown);
  rebindEyes(b,false);
  assert.ok(validEyeResponses(b,false,rules));
  Object.assign(b.eyeResponses.at(-1), {radial:.35, lateral:-.7});
  child.growthGenome = {growthProgram:[{site:{id:'site-22-0'}}]};
  const donor = {eyeGenes:eyePlan(b), eyeChanges:releaseEyes(b), donorFrame:false, loci:[]};
  assert.ok(validEyeRelease(donor.eyeChanges, donor.eyeGenes, false, false, rules));
  inheritEyes(child,b,donor,0,zero,false,zero);
  child.massPoints.push({...grown});
  rebindEyes(child,false);
  assert.deepEqual(pair(inspectEyeResponses(child).at(-1)), [.35,-.7]);
  delete donor.eyeChanges[0].lateral;
  assert.ok(!validEyeRelease(donor.eyeChanges, donor.eyeGenes, false, false, rules));
  child.massPoints.at(-1).eyeTargetType = 1;
  rebindEyes(child,false);
  assert.notDeepEqual(pair(inspectEyeResponses(child).at(-1)), [.35,-.7]);
  assert.ok(validEyeResponses(child,false,rules));
});

test('checkpoints enforce the rule boundary on living eyes, pollen, dormant offspring and dye receptors', async t => {
  async function deny(w,r,k,v) {
    const before = {...r};
    if (v === undefined) delete r[k];
    else r[k] = v;
    try { await assert.rejects(loadFrames(checkpointFrames(w),undefined,{gpu:false}), /Invalid/); }
    finally { delete r[k]; Object.assign(r,before); }
  }
  const old = await basin(t,rules-1);
  await deny(old,old.population.flatMap(b=>b.eyeResponses)[0],'radial',.4);
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const b of w.population) {
    b.ticksSinceBirth = Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
  }
  const withEyes = m => m.kind === 'pollen' && m.donor.genome.eyeGenes.length;
  w.step();
  const grain = w.dispersal.motes.find(withEyes);
  const receiver = w.population.find(b=>b.eyeResponses.length && b.id!==grain.donor.record.id);
  receiver.dispersalGenes.allocation = 0;
  Object.assign(grain,{...receiver.massPoints[0].pos,vx:0,vy:0,threshold:0});
  w.step();
  const seed = w.dispersal.motes.find(m=>m.kind==='seed');
  const copy = await restore(t,w);
  const saved = copy.dispersal.motes.find(m=>m.kind==='seed');
  assert.ok(saved.embryo.eyeResponses.length);
  assert.deepEqual(saved.embryo.eyeResponses,seed.embryo.eyeResponses);
  await deny(w,receiver.eyeResponses[0],'radial',undefined);
  await deny(w,receiver.dyeReceptors[0],'lateral',.2);
  await deny(w,w.dispersal.motes.find(withEyes).donor.genome.eyeGenes[0],'lateral',-1.01);
  await deny(w,seed.embryo.eyeResponses[0],'radial',NaN);
});
