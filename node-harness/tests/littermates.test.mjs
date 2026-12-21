import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeLittermates } from '../../scripts/summarize-littermates.mjs';

const run = cohort => ({
  start: 40, window: 5, age: 10, end: 55, areas: ['Bay', 'Reef'], cohort,
});
const birth = (id, frame, changes) => ({
  id, frame, born: 41, parent: 0, region: 0, seed: false,
  lastAge: 10, lastSize: 1, children: 0, broods: 0, ...changes,
});

test('count inherited tissue combinations once per animal and keep other tissues in each group', () => {
  const { direct } = summarizeLittermates(run([
    birth(20, 3, { mix: '002', children: 2 }),
    birth(21, 3, { mix: '229' }),
    birth(22, 3, { mix: '015' }),
    birth(23, 3, { mix: '111', region: 1 }),
    birth(24, 3, { mix: '022', seed: true }),
  ]));
  assert.equal(direct.byOrgans.both.n, 1);
  assert.equal(direct.byOrgans.both.children, 2);
  assert.equal(direct.byOrgans.collector.n, 1);
  assert.equal(direct.byOrgans.fang.n, 1);
  assert.equal(direct.regions[1].byOrgans.neither.n, 1);
});

test('a death at age zero and a breeding animal that died before follow-up stay in their birth cohorts', () => {
  const { all, direct, pairs } = summarizeLittermates(run([
    birth(20, 3, { lastAge: 0, parentFrame: 4, parentLive: 2 }),
    birth(21, 3, { lastAge: 9, children: 3, broods: 2, parentFrame: 3 }),
    birth(22, 3, { broods: 1 }),
    birth(23, 3, { region: 1, seed: true, children: 1 }),
  ]));
  assert.equal(all.n, 4);
  assert.equal(direct.n, 3);
  assert.equal(direct.byFrameChange.smaller.n, 1);
  assert.equal(direct.byFrameChange.same.children, 3);
  assert.equal(direct.byFrameChange.unknown.broods, 1);
  assert.equal(all.regions[1].name, 'Reef');
  assert.equal(all.regions[1].seeds, 1);
  const [group] = all.regions[0].byFrame;
  assert.deepEqual([group.frame, group.n, group.survived, group.withChildren, group.withBroods], [3, 3, 1, 1, 2]);
  assert.equal(group.broods, 3);
  assert.equal(group.meanChildren, 1);
  assert.equal(group.meanLastAge, 19 / 3);
  assert.equal(pairs.n, 0);
  assert.equal(pairs.multiple, 1);
  assert.equal(pairs.metrics.survival.larger, null);
});

test('one contrast per parent and tick averages tied extremes, excluding germination and middle sizes', () => {
  const input = run([
    birth(20, 3, { lastAge: 0 }),
    birth(21, 3, { children: 2, broods: 1 }),
    birth(22, 5, { children: 20 }),
    birth(23, 6, { children: 2, region: 1 }),
    birth(24, 6, { children: 4, region: 1 }),
    birth(25, 7, { seed: true }),
    birth(26, 9, { parent: 1 }),
    birth(27, 7, { born: 42, children: 2 }),
    birth(28, 8, { born: 42, lastAge: 5 }),
    birth(29, 9, { born: 43 }),
  ]);
  const original = structuredClone(input);
  const { pairs, direct } = summarizeLittermates(input);
  assert.deepEqual(input, original);
  assert.equal(direct.n, 9);
  assert.equal(pairs.parents, 1);
  assert.equal(pairs.n, 2);
  assert.equal(pairs.singletons, 2);
  assert.equal(pairs.multiple, 2);
  assert.deepEqual(pairs.events[0].smaller.ids, [20, 21]);
  assert.deepEqual(pairs.events[0].larger.ids, [23, 24]);
  assert.equal(pairs.metrics.survival.smaller, .75);
  assert.equal(pairs.metrics.survival.larger, .5);
  assert.equal(pairs.metrics.childRate.smaller, .75);
  assert.equal(pairs.metrics.broodRate.larger, 0);
  assert.deepEqual(pairs.metrics.meanChildren, {
    smaller: 1.5, larger: 1.5, largerHigher: 1, largerLower: 1, tied: 0,
  });
});

test('incomplete observation and accidental duplicate admissions cannot silently bias survival', () => {
  const row = birth(20, 3);
  assert.throws(() => summarizeLittermates({ ...run([row]), end: 54 }), /complete follow-up/);
  assert.throws(() => summarizeLittermates(run([row, row])), /repeated/);
  assert.throws(() => summarizeLittermates(run([{ ...row, lastAge: 11 }])), /outside window/);
});
