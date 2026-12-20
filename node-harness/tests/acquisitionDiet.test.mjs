import assert from 'node:assert/strict';
import test from 'node:test';
import { earlier, eligible, enroll, matchesDiet } from '../../scripts/audit-acquisition.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { IMAGE, POSE, SIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';

// The eating counter already includes every seed payment.
const intake = (eaten, seeds, prey = 0, light = 0) => ({
  energyGainedFromEating: eaten,
  observation: seeds === undefined ? {} : { seedIntake: seeds },
  energyGainedFromPredation: prey,
  energyGainedFromPhotosynthesis: light,
});

test('exclusive requires a loose meal and excludes even small payments from other sources', () => {
  assert.equal(matchesDiet(intake(0), 'exclusive'), false);
  assert.equal(matchesDiet(intake(.25), 'exclusive'), true);
  assert.equal(matchesDiet(intake(5, 0), 'exclusive'), true);
  for (const other of [intake(5, 5), intake(5, .01), intake(5, 0, .01), intake(5, 0, 0, .01)])
    assert.equal(matchesDiet(other, 'exclusive'), false);
});

test('majority compares loose intake with seeds, prey and light combined, excluding ties', () => {
  assert.equal(matchesDiet(intake(0), 'majority'), false);
  assert.equal(matchesDiet(intake(1), 'majority'), true);
  assert.equal(matchesDiet(intake(6, 6), 'majority'), false);
  // At 8 eaten, loose intake is 5 and all other sources sum to 3 + 1.5 + .5.
  assert.equal(matchesDiet(intake(7.75, 3, 1.5, .5), 'majority'), false);
  assert.equal(matchesDiet(intake(8, 3, 1.5, .5), 'majority'), false);
  assert.equal(matchesDiet(intake(8.25, 3, 1.5, .5), 'majority'), true);
});

test('no-solar includes unfed animals and other diets with exactly zero light income', () => {
  assert.equal(matchesDiet(intake(0), 'no-solar'), true);
  assert.equal(matchesDiet(intake(4, 4, 10), 'no-solar'), true);
  assert.equal(matchesDiet(intake(4, 0, 0, Number.EPSILON), 'no-solar'), false);
});

test('an unsupported diet cannot silently select a cohort', () => {
  assert.throws(() => matchesDiet(intake(3), 'mixed'), RangeError);
});

test('any removes only the diet restriction and mixed receptor families qualify independently', async t => {
  for (const b of [intake(0), intake(0, 0, 12, 1), intake(3, 3), intake(5, 0, 1, 2)])
    assert.equal(matchesDiet(b, 'any'), true);
  const w = await createBasin({ rules:114, seed:4093, habitat:'basin', scale:1, gpu:false });
  t.after(() => w.dispose());
  const b = w.living.get(24), nd = b.brain.brainNode.neuronData;
  const qualifies = (memory, mask) => eligible({ ...b,
    brain:{ brainNode:{ neuronData:{ ...nd, temporal:{ gene:{ mask } } } } } }, { diet:'any', memory });
  for (const memory of ['image','pose']) {
    assert.equal(qualifies(memory, IMAGE | POSE | SIGHT), true);
    assert.equal(qualifies(memory, SIGHT), false);
    assert.equal(eligible({ ...b, isUnstable:true }, { diet:'any', memory }), false);
  }
  assert.equal(qualifies('pose', IMAGE), false);
  assert.equal(qualifies('image', POSE), false);
  // Even before the first meal or learned change, the gene is present.
  assert.equal(nd.temporal.gene.mask, IMAGE);
  assert.equal(nd.learningUpdates, 0);
  assert.ok(earlier(w,'any','image').has(b));
  const result = await enroll(w,{ history:23, ticks:1, gpu:false, screen:true, diet:'any', memory:'image' });
  assert.equal(result.memory, 'image');
  assert.equal(result.counts.diet, result.counts.living);
  assert.ok(result.selected.some(r => r.id === b.id && r.first.tick === 24));
  for (const r of result.selected) assert.ok(w.living.get(r.id).temporalGene.mask & IMAGE);
});

test('a bad filter or legacy memory request cannot silently return an empty cohort', () => {
  const empty = { population:[], rules:114 };
  assert.throws(() => earlier(empty, 'exclusive', 'both'), /Unknown memory/);
  assert.throws(() => earlier(empty, 'mixed', 'image'), /Unknown diet/);
  assert.throws(() => earlier({ ...empty, rules:113 }, 'any', 'pose'), /rules 114/);
});
