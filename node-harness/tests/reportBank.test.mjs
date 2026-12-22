import test from 'node:test';
import assert from 'node:assert/strict';
import { bankSeries, reportBank } from '../../scripts/report-bank.mjs';

function census(tick, bodies, change = {}) {
  return { tick, bodies, residents: bodies.length, seed: 42, scale: 8, rules: 176, treatment: 'observed', bank: 2,
    births: 0, sprouts: 0, exits: 0, entries: 0, departures: [], deaths: [], outsideDeaths: [], comparisons: [],
    light: 0, overflow: 0, eaten: 0, prey: 0, plankton: 0, debris: 0, seeds: 0, nectar: 0, filter: 0,
    residentTicks: 0, ...change };
}
const mixed = { id: 12, nodes: [2, 1], light: 50, eat: 45, prey: 0 };

test('a return and second exit count once for fate, with death delay from the last crossing', () => {
  const result = reportBank([
    census(0, [mixed]),
    census(100, [], { exits: 2, entries: 1, firstEmpty: 10,
      departures: [{ tick: 10, id: 12, vx: -1 }, { tick: 85, id: 12, vx: 2 }] }),
    census(200, [], { firstEmpty: 101, outsideDeaths: [{ id: 12, tick: 110, exit: 85, cause: 'energy_depleted' }] }),
  ]);
  assert.equal(result.exits, 2);
  assert.equal(result.distinctDepartures, 1);
  assert.equal(result.eastwardWaterAtLastExit, 1);
  assert.equal(result.firstEmpty, 10);
  assert.equal(result.deathsInside, 0);
  assert.equal(result.depletedOutside, 1);
  assert.equal(result.medianTicksToDeathOutside, 25);
  assert.equal(result.medianFoodAfter, null);
});

test('gross lifetime labels, anatomy, retained light and paired windows measure different things', () => {
  const pair = (food, after) => ({ id: 1, before: { food, reserve: 0 }, after: { food: after, reserve: -2 } });
  const result = reportBank([census(100, [mixed]), census(1100, [mixed], {
    light: 40, overflow: 35, eaten: 15, plankton: 10, seeds: 5, comparisons: [pair(12, 5), pair(8, 9)],
  })]);
  assert.equal(result.light, 5);
  assert.equal(result.food, 15);
  assert.equal(result.mouthPlankton, 10);
  assert.equal(result.lastLightLedWithMouth, 1);
  assert.equal(result.lastLeafOnly, 0);
  assert.equal(result.pairedBodies, 1);
  assert.equal(result.pairedWindows, 2);
  assert.equal(result.medianFoodBefore, 10);
  assert.equal(result.medianFoodAfter, 7);
  assert.equal(result.lowerFoodAfter, 1);
});

test('reject mixed trials, missing residents and deaths without a matching exit', () => {
  const initial = census(0, [mixed]);
  assert.throws(() => reportBank([initial, census(5, [mixed], { bank: 3 })]), /Mixed/);
  assert.throws(() => reportBank([initial, census(5, [])]), /Population/);
  assert.throws(() => reportBank([initial, census(5, [mixed], {
    outsideDeaths: [{ id: 7, exit: 2, tick: 3 }],
  })]), /Unmatched/);
});

test('an empty bank can accumulate plankton but has no resident climate mean', () => {
  const [header, sample] = bankSeries([census(500, [], {
    away: 1, grains: 25, arrivals: 10, food: null, sun: null,
  })]).split('\n').map(line => line.split(','));
  assert.equal(sample.length, header.length);
  assert.equal(sample[header.indexOf('alive_outside')], '1');
  assert.equal(sample[header.indexOf('plankton_stock_count')], '25');
  assert.equal(sample[header.indexOf('mean_food_multiplier')], '');
  assert.equal(sample[header.indexOf('mean_sky_multiplier')], '');
});

test('bank exits need not be deep, and an animal can come back up the slope before death', () => {
  const r = census(0, [mixed]);
  const s = census(500, [], { exits: 1, departures: [{ id: 12, tick: 100, depth: .64 }],
    outsideDeaths: [{ id: 12, exit: 100, tick: 300, maxDepth: .9, depth: .72, cause: 'energy_depleted' }] });
  const ledger = (births, deaths) => ({ births, deaths });
  Object.assign(r, { worldBirths: 1, worldDeaths: 0, depth: { shelf: ledger(0,0), slope: ledger(0,0), offshore: ledger(0,0) } });
  Object.assign(s, { worldBirths: 2, worldDeaths: 1, depth: { shelf: ledger(0,0), slope: ledger(0,1), offshore: ledger(1,0) } });
  const report = reportBank([r, s]);
  assert.equal(report.reachedDeepBeforeDeath, 1);
  assert.equal(report.deepAtDeath, 0);
  assert.equal(report.depletedAtDepth, 0);
  assert.equal(report.depth.offshore.births, 1);
  s.worldBirths++;
  assert.throws(() => reportBank([r, s]), /Depth census mismatch/);
});
