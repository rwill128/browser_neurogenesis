import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesDiet } from '../../scripts/audit-acquisition.mjs';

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
