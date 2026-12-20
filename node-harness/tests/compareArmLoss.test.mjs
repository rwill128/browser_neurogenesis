import assert from 'node:assert/strict';
import test from 'node:test';
import { compareArmLoss } from '../../scripts/compare-arm-loss.mjs';

const entry = (id, extra = {}) => ({ id, born: 0, initial: 3, parent: null, ...extra });
const run = (rules, events, extra) => ({
  seed: 1321, scale: 4, backend: 'native-gpu', tick: 7000, rules, events, linkedAtAdmission: events.length, ...extra,
});
const loss = (tick, born = 0) => ({ tick, age: tick - born, after: 1 });

test('the same paired entry cohort is followed through death, partial loss and the inclusive cutoff', () => {
  const child = entry(3, { born: 1000, parent: 0 });
  const late = entry(4, { born: 1001, parent: 1 });
  const a = run(142, [
    entry(0, { died: 5000 }),
    entry(1, { belowTwo: loss(5000) }),
    entry(2, { first: { tick: 4730, after: 2 }, belowTwo: loss(5400) }),
    { ...child, belowTwo: loss(7000, 1000) },
    late,
  ]);
  const b = run(143, [
    { ...child, died: 6400, belowTwo: loss(6400, 1000) },
    entry(1, { died: 6000 }), entry(2), entry(0),
    { ...late, initial: 2, died: 1100 },
  ]);
  const result = compareArmLoss([b, a]);
  assert.equal(result.worlds[0].admittedThrough, 1000);
  assert.equal(result.pooled.enrolled, 4);
  assert.equal(result.pooled.founders, 3);
  const ages = result.pooled.atAge;
  assert.deepEqual(ages[5000], {
    alive: { r142: 3, r143: 4, both: 3 },
    linked: { r142: 2, r143: 4, both: 2 },
    linkedAmongBothAlive: { r142: 2, r143: 3 },
  });
  assert.deepEqual(ages[5400].alive, { r142: 3, r143: 3, both: 2 });
  assert.deepEqual(ages[5400].linked, { r142: 1, r143: 3, both: 0 });
  assert.deepEqual(ages[6000], {
    alive: { r142: 3, r143: 2, both: 1 },
    linked: { r142: 0, r143: 2, both: 0 },
    linkedAmongBothAlive: { r142: 0, r143: 1 },
  });
});

test('long runs exclude entries after renewal can already affect the world and keep seeds separate', () => {
  const reports = [];
  for (const rules of [143, 142]) {
    reports.push(run(rules, [entry(0), entry(1, { born: 2784 }), entry(2, { born: 2785, parent: rules })],
      { seed: 10, tick: 9600 }));
    reports.push(run(rules, [entry(0, { died: 250 })], { seed: 5 }));
  }
  const result = compareArmLoss(reports);
  assert.deepEqual(result.worlds.map(w => [w.seed, w.enrolled, w.admittedThrough]), [[5, 1, 1000], [10, 2, 2784]]);
  assert.equal(result.pooled.enrolled, 3);
  assert.equal(result.pooled.atAge[6000].alive.both, 2);
  assert.deepEqual(result, compareArmLoss(reports.toReversed()));
});

test('different entrants, partial reports and duplicate runs fail instead of silently shrinking the cohort', () => {
  const child = entry(3, { born: 20, parent: 0 }), a = run(142, [child]), b = run(143, [child]);
  for (const change of [{ id: 2 }, { born: 21 }, { initial: 4 }, { parent: 2 }, { parent: undefined }]) {
    assert.throws(() => compareArmLoss([a, run(143, [{ ...child, ...change }])]), /Different admission/);
  }
  assert.throws(() => compareArmLoss([a, run(143, [])]), /Different admission/);
  assert.throws(() => compareArmLoss([a, { ...b, backend: 'cpu' }]), /Pair both/);
  assert.throws(() => compareArmLoss([a, { ...b, tick: 7001 }]), /Pair both/);
  assert.throws(() => compareArmLoss([a, { ...b, events: [] }]), /complete audit/);
  assert.throws(() => compareArmLoss([a, { ...b, events: undefined }]), /complete audit/);
  assert.throws(() => compareArmLoss([a, b, b]), /Duplicate run/);
  assert.throws(() => compareArmLoss([a, run(143, [child, child])]), /Duplicate admission/);
  assert.throws(() => compareArmLoss([a]), /Pair both/);
  assert.throws(() => compareArmLoss([a, run(143, [{ ...child, died: 300, belowTwo: loss(400, 20) }])]),
    /Invalid arm loss/);
});
