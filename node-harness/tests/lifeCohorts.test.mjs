import test from 'node:test';
import assert from 'node:assert/strict';
import { lifeCohorts, validCohorts } from '../../sim-server/public/observatory/lifeCohorts.mjs';
import { recordChild } from '../../sim-server/public/observatory/experience.mjs';

function fixture(tick = 0) {
  const w = {
    tick,
    births: 0,
    deaths: 0,
    living: new Map(),
    get population() {
      return this.living.values();
    },
  };
  let tracker = lifeCohorts(w);
  function admit(id, mother, donor) {
    const b = {
      id,
      parentBodyId: mother?.id,
      pollenParentId: donor?.id,
      observation: { tick: w.tick, offspring: 0, experience: { choices: 0, updates: 0, first: null } },
    };
    w.living.set(id, b);
    if (mother) w.births++;
    for (const p of [mother, donor])
      if (p && w.living.has(p.id)) {
        p.absoluteAgeTicks = w.tick - p.observation.tick;
        recordChild(p, id, p === donor ? 'pollen' : donor ? 'seed' : 'direct');
      }
    tracker.admit(b);
    return b;
  }
  function at(t, events) {
    while (w.tick < t) {
      if (++w.tick === t) events?.();
      tracker.endTick();
    }
  }
  function death(b) {
    tracker.death(b);
    w.deaths++;
    w.living.delete(b.id);
  }
  function restore() {
    const saved = JSON.parse(JSON.stringify(tracker.snapshot()));
    tracker = lifeCohorts(w, saved);
    assert.deepEqual(tracker.snapshot(), saved);
    return saved;
  }
  return { w, at, admit, death, restore, report: () => tracker.report() };
}

test('each birthday gets the full horizon, including first receipts and deaths on the last tick', () => {
  const { at, admit, death, restore, report } = fixture();
  const founder = admit(0);
  let a, b, c, d, e;
  at(1, () => {
    a = admit(1, founder);
    b = admit(2, founder);
    c = admit(3, founder);
  });
  at(600, () => {
    d = admit(4, founder);
    e = admit(5, founder);
  });
  at(601, () => admit(6, founder));
  assert.deepEqual(
    report().groups.map((r) => r.admitted),
    [5, 1],
  );
  at(1800);
  restore();
  at(1801, () => {
    Object.assign(a.observation.experience, { choices: 900, updates: 51 });
    admit(7, a);
    admit(8, a); // second sibling
    death(a);
    death(b);
  });
  assert.deepEqual(report().groups[0], {
    from: 1,
    to: 600,
    complete: false,
    admitted: 5,
    reproduced: 1,
    died: 1,
    withoutChild: 1,
    pending: 2,
    noUpdates: 0,
    medians: { age: 1800, choices: 900, updates: 51 },
  });
  restore();
  at(1802, () => {
    admit(9, c);
    death(c);
  }); // already reached 1800
  at(2399, () => {
    Object.assign(d.observation.experience, { choices: 1, updates: 0 });
    admit(10, founder, d); // pollen receipt while still registered
    death(d);
  });
  at(2400, () => death(e));
  const group = report().groups[0];
  assert.deepEqual(group, {
    from: 1,
    to: 600,
    complete: true,
    admitted: 5,
    reproduced: 2,
    died: 2,
    withoutChild: 1,
    pending: 0,
    noUpdates: 1,
    medians: { age: 1799.5, choices: 450.5, updates: 25.5 },
  });
  group.medians.age = 0;
  assert.equal(report().groups[0].medians.age, 1799.5);
  restore();
});

test('observation starts at the next admission, not with residents or earlier conceptions', () => {
  const { at, admit, death, restore, report } = fixture(97);
  const resident = admit(1),
    donor = admit(2);
  assert.deepEqual(report().groups, []);
  at(98, () => {
    death(donor);
    admit(3, resident, donor);
  });
  at(1800);
  restore();
  assert.equal(report().groups[0].pending, 1);
  at(1898);
  assert.equal(report().groups[0].withoutChild, 1);
  at(30000);
  assert.equal(report().groups.length, 10);
  assert.ok(report().groups.every((g) => !g.admitted));
  assert.ok(validCohorts(report(), 30000));
  restore();
});

test('two living parents get separate first-child counters, restored summaries reject corrupt rows', () => {
  const { w, at, admit, restore, report } = fixture();
  const founder = admit(0);
  let mom, dad;
  at(1, () => {
    mom = admit(1, founder);
    dad = admit(2, founder);
  });
  at(100, () => {
    Object.assign(mom.observation.experience, { choices: 4, updates: 1 });
    Object.assign(dad.observation.experience, { choices: 8, updates: 3 });
    admit(3, mom, dad);
  });
  assert.deepEqual(report().groups[0].medians, { age: 99, choices: 6, updates: 2 });
  const good = restore();
  for (const corrupt of [
    (s) => s.report.groups[0].medians.age++,
    (s) => (s.report.groups[0].complete = true),
    (s) => s.report.groups[0].admitted++,
    (s) => s.report.groups[0].pending--,
    (s) => (s.report.groups[0].noUpdates = 3),
    (s) => (s.counts[0][0] = [99, 1, 99, 1]),
    (s) => (s.counts[0][0] = [99, 2, 100]),
    (s) => (s.counts[0][1] = [2, -1, 5, 3]),
    (s) => (s.counts[0][1] = [4, 1, 9, 1]),
    (s) => {
      s.counts[0][0] = [1, 1, 99, 1];
      s.report.groups[0].medians.age = 50; // No parent with one or fewer choices.
    },
    (s) => s.counts[0].pop(),
  ]) {
    const bad = structuredClone(good);
    corrupt(bad);
    assert.throws(() => lifeCohorts(w, bad), /Invalid life cohorts/);
  }
  w.living.delete(3);
  assert.throws(() => lifeCohorts(w, good), /Invalid life cohorts/);
});
