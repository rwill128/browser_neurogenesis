import assert from 'node:assert/strict';
import test from 'node:test';
import { auditFangDiets, opponent, summarizeFangDiets } from '../../scripts/audit-fang-diets.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { CURRENT_RULES } from '../../sim-server/public/observatory/dimensions.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

// Minimal original collector format. Terminal intake and each age-600
// observation are independent checks against the directed pair ledger.
function fixture(tick = 3100) {
  const records = [], pairs = [], stats = [{ i: tick, alive: 0, born: 0, deaths: 0, energy: 0 }];
  function body(birth, parent, donor, death, light = 0, food = 0, prey = 0, endPrey = prey) {
    const id = records.length;
    const checks = birth + 600 <= tick && (!death || death > birth + 600)
      ? [{ t: birth + 600, light, food, prey }] : [];
    records.push({ id, birth, parent, donor, death, checks, end: { t: death ?? tick, prey: endPrey } });
    if (birth > 0) stats[0].born++;
    if (death) stats[0].deaths++;
    else stats[0].alive++;
    return id;
  }
  function pair(a, b, total, meals) {
    pairs.push({ a, b, total, meals });
    stats[0].energy += total;
  }
  return { body, pair, raw: { seed: 23, rules: 105, records, pairs, stats } };
}

test('relationship includes both parents in both directions and does not turn missing data into distant kin', () => {
  const a = { id: 5, birth: 30, parent: 4, donor: 0 };
  const b = { id: 6, birth: 40, parent: 0, donor: 3 };
  const c = { id: 7, birth: 45, parent: 2, donor: 0 };
  const founder = { id: 0, birth: 0 };
  assert.equal(opponent(a, founder), 'parent');
  assert.equal(opponent(founder, a), 'child');
  assert.equal(opponent(a, b), 'sharedParent');
  assert.equal(opponent(a, c), 'sharedParent');
  assert.equal(opponent(a, { id: 8, parent: 5, donor: 0 }), 'child');
  assert.equal(opponent(a, { id: 8, birth: 50, parent: 2 }), 'unknown');
  assert.equal(opponent(a, { id: 8, birth: 50, parent: 2, donor: null }), 'other');
  assert.equal(opponent(founder, { id: 1, birth: 0 }), 'other');
});

test('strict early majority, independent clocks, gross vs net, admission boundaries and two parents of one sprout', () => {
  const { body, pair, raw } = fixture();
  const a = body(0, null, null, null, 0, 0, 0, 2);
  const b = body(0, null, null, null);
  const x = body(1200, a, null, null, 4, 0, 6, 14);
  const y = body(1200, b, null, 1801, 1, 0, 3);
  body(1800, x, null, 1850); // x already a parent at the landmark.
  const child = body(1801, x, y, null, 0, 1, 3);
  body(3000, x, y, 3100); // Inclusive end, posthumous for y.
  body(3001, x, null, null); // One step too late.
  pair(x, a, 14, [1500, 2, 1800, 4, 1801, 8]);
  pair(y, x, 3, [1540, 3]);
  pair(child, x, 3, [1900, 3]); // x is already over 600 here.
  pair(a, child, 2, [2000, 2]);
  const before = structuredClone(raw);
  const result = summarizeFangDiets(raw);
  assert.deepEqual(raw, before);
  assert.deepEqual(summarizeFangDiets(raw), result);
  assert.deepEqual(result.byOpponent, { parent: 17, child: 0, sharedParent: 0, other: 5, unknown: 0 });
  const g = result.complete.primary;
  assert.equal(result.complete.births, 2);
  assert.deepEqual([g.animals, g.alreadyParentAt600, g.reproduced, g.reproducedWhileAlive, g.diedBy1800],
    [2, 1, 2, 1, 1]);
  assert.deepEqual([g.primaryAfterLosses, g.primaryFromOtherAlone], [1, 1]);
  assert.deepEqual(g.intake600, { light: 5, food: 0, prey: 9, lost: 3, netFromBites: 6 });
  assert.equal(g.gain600.parent, 6);
  assert.equal(g.loss600.other, 3);
  assert.deepEqual(g.links, { direct: 0, mother: 2, donor: 2, onDeathTick: 1, afterDeath: 1 });
  assert.deepEqual(g.children, { admitted: 2, incomplete: 1, diedDuringIncomplete: 1,
    diedBy600: 0, primary: 1, other: 0, noIntake: 0 });
  assert.deepEqual([g.parentsWithChildAt600, g.parentsWithPrimaryChild], [2, 2]);
  assert.equal(result.incomplete.primary, 1);
  assert.equal(result.incomplete.diedBy600, 2);
  assert.equal(result.incomplete.awaiting600, 1);
});

test('early deaths, deaths after enrollment, immature follow-up, ties and zero intake remain explicit', () => {
  const { body, pair, raw } = fixture(2400);
  const a = body(0, null, null, null);
  body(1, a, null, 601);
  body(10, a, null, 611);
  const tie = body(600, a, null, 2400, 1, 2, 3);
  pair(tie, a, 3, [1200, 3]);
  body(601, a, null, 1300, 0, 2);
  body(2300, a, null, 2301);
  body(2400, a, null, null);
  const { complete, incomplete } = summarizeFangDiets(raw);
  assert.deepEqual([complete.births, complete.diedBy600, complete.primary.animals, complete.other.animals,
    complete.noIntake.animals, complete.noIntake.diedBy1800, complete.other.diedBy1800], [3, 1, 0, 1, 1, 1, 1]);
  assert.deepEqual(incomplete, { births: 3, diedBy600: 1, awaiting600: 1, primary: 0, other: 1,
    noIntake: 0, diedAfter600: 1 });
});

test('missing age samples, malformed payments and unreconciled death, birth and energy totals fail closed', () => {
  const { body, pair, raw } = fixture();
  const a = body(0, null, null, null), child = body(200, a, null, 810, 1, 0, 2);
  pair(child, a, 2, [400, 2]);
  assert.equal(summarizeFangDiets(raw).complete.primary.diedBy1800, 1);
  for (const edit of [
    data => data.records[1].checks.pop(),
    data => data.records[1].end.prey++,
    data => data.records[1].checks[0].prey++,
    data => data.pairs[0].meals.pop(),
    data => data.pairs[0].meals[0] = 900,
    data => data.stats[0].energy++,
    data => data.stats[0].born++,
    data => data.stats[0].deaths++,
  ]) {
    const data = structuredClone(raw);
    edit(data);
    assert.throws(() => summarizeFangDiets(data));
  }
});

test('fresh small worlds preserve full state and physical predation totals, including deaths', async () => {
  for (const rules of [103, 104, 105, 109, 110, 111, 112].filter(r => r <= CURRENT_RULES)) {
    const open = () => createBasin({ rules, seed: rules >= 109 ? 42 : 1321, scale: 1, habitat: 'basin', gpu: false });
    const plain = await open();
    let expected;
    try {
      for (let i = 0; i < 75; i++) plain.step();
      expected = await digest(plain);
    } finally { plain.dispose(); }
    const w = await open();
    try {
      const result = await auditFangDiets(w, 75);
      assert.ok(result.predation > 0);
      assert.equal(result.digest, expected);
      assert.equal(result.deaths, w.deaths);
      assert.equal(result.born, w.births);
      assert.equal('observeExchange' in w.state.spatialGrid, false);
      await assert.rejects(auditFangDiets(w, 1), /tick zero/);
    } finally { w.dispose(); }
  }
});

test('later diets compare adjacent age intervals and follow only admissions in the next 1,200 ticks', () => {
  const { body, pair, raw } = fixture(3100);
  const source = body(0, null, null, null);
  // At the last inclusive birth date for the third window. Its earlier
  // light intake dominates lifetime totals even after two prey-majority spells.
  const x = body(100, source, null, null, 20, 0, 0, 6);
  raw.records[x].checks.push({ t: 1300, light: 21, food: 0, prey: 3 }, { t: 1900, light: 21, food: 1, prey: 6 });
  pair(x, source, 6, [701, 3, 1900, 3]);
  // One tick short of the third cutoff. Death during follow-up still counts.
  const y = body(101, source, null, 1302, 1, 0, 5, 7);
  raw.records[y].checks.push({ t: 1301, light: 2, food: 0, prey: 7 });
  pair(y, source, 7, [701, 5, 1301, 2]);
  body(700, source, null, 1900); // Died on the age-1200 check.
  body(701, source, null, null); // Alive, one step short of follow-up.
  body(1300, y, null, null); // Too early to be y's subsequent birth.
  body(1900, x, null, null); // After the second window, on the third boundary.
  body(3100, x, null, null); // Last tick of the last follow-up.
  const [second, third] = summarizeFangDiets(raw).ageWindows;
  assert.deepEqual(second, { fromAge: 601, endAge: 1200, followTo: 2400, incomplete: 4, diedByEnd: 1,
    atRisk: 2, measured: 2, missing: 0, primary: 2, reproduced: 1, reproducedWhileAlive: 1, repeated: 1,
    primaryAfterLosses: 2, primaryFromOtherAlone: 0, reproducedAfterLosses: 1,
    examples: [{ id: x, repeated: false, reproduced: true, gross: 3, lost: 0, other: 0, resources: 1 },
      { id: y, repeated: true, reproduced: false, gross: 2, lost: 0, other: 0, resources: 1 }] });
  assert.deepEqual(third, { fromAge: 1201, endAge: 1800, followTo: 3000, incomplete: 6, diedByEnd: 0,
    atRisk: 1, measured: 1, missing: 0, primary: 1, reproduced: 1, reproducedWhileAlive: 1, repeated: 1,
    primaryAfterLosses: 1, primaryFromOtherAlone: 0, reproducedAfterLosses: 1,
    examples: [{ id: x, repeated: true, reproduced: true, gross: 3, lost: 0, other: 0, resources: 1 }] });
  raw.records[x].checks[2].prey++;
  assert.throws(() => summarizeFangDiets(raw), /predation energy/);
});

test('missing later samples stay unknown, and a lifetime majority can conceal a later tie', () => {
  const { body, pair, raw } = fixture();
  const source = body(0, null, null, null);
  body(1, source, null, null);
  const y = body(2, source, null, null, 1, 0, 5, 8);
  pair(y, source, 8, [500, 5, 1000, 3]);
  const old = summarizeFangDiets(raw);
  for (const r of old.ageWindows) {
    assert.deepEqual([r.atRisk, r.missing, r.measured], [2, 2, 0]);
    assert.deepEqual([r.primary, r.reproduced, r.repeated], [null, null, null]);
  }
  raw.records[y].checks.push({ t: 1202, light: 2, food: 2, prey: 8 });
  const [second, third] = summarizeFangDiets(raw).ageWindows;
  assert.deepEqual([second.atRisk, second.missing, second.measured, second.primary], [2, 1, 1, 0]);
  assert.equal(third.primary, null);
});


test('a high gross intake can disappear after returning energy to the other animal in that age window', () => {
  const { body, pair, raw } = fixture(3100);
  const parent = body(0, null, null, null);
  const other = body(0, null, null, null, 0, 0, 0, 9);
  const young = body(100, parent, null, null, 0, 0, 0, 18);
  raw.records[young].checks.push({ t: 1300, light: 4, food: 0, prey: 9 }, { t: 1900, light: 8, food: 0, prey: 18 });
  pair(young, other, 18, [1300, 9, 1301, 9]);
  pair(other, young, 9, [1300, 8, 1301, 1]);
  body(2000, young, null, null);
  const windows = summarizeFangDiets(raw).ageWindows;
  assert.deepEqual(windows.map(r => [r.primary, r.primaryFromOtherAlone, r.primaryAfterLosses, r.reproducedAfterLosses]),
    [[1, 1, 0, 0], [1, 1, 1, 1]]);
});

test('terminal diet includes short lives, separates living animals and follows both parents', () => {
  const { body, pair, raw } = fixture(180);
  raw.rules = 110;
  const founder = body(0, null, null, null);
  const a = body(10, founder, null, 100, 0, 0, 2);
  const b = body(15, founder, null, null, 0, 0, 1);
  const offspring = body(110, b, a, null, 0, 0, 3);
  body(120, founder, null, null);
  pair(a, founder, 2, [50, 2]);
  pair(b, founder, 1, [55, 1]);
  pair(offspring, founder, 3, [160, 3]);
  assert.equal(summarizeFangDiets(raw).terminal, undefined);
  raw.records.forEach((r, i) => Object.assign(r.end, { food: 0, light: [8,2,4,2,0][i] }));
  const t = summarizeFangDiets(raw).terminal;
  assert.deepEqual(t.totals, { light: 16, food: 0, prey: 6 });
  assert.equal(t.born, 4);
  assert.equal(t.parents, 2);
  assert.deepEqual(t.groups.map(g => [g.min,g.count,g.alive,g.parents,g.withMatchingChild]),
    [[0,3,2,2,2],[.2,3,2,2,2],[.5,2,1,1,1]]);
  raw.records[0].end.light = -1;
  assert.throws(() => summarizeFangDiets(raw));
});
