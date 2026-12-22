import assert from 'node:assert/strict';
import test from 'node:test';
import { runSurvey, summarizePrey } from '../../scripts/survey-prey-cohorts.mjs';

function fixture() {
  const records = [], pairs = [], stats = [{ i:2400, born:0, deaths:0, alive:0, energy:0 }];
  function birth(t, parent = null, donor = null, death = null, lights = []) {
    const id = records.length;
    const checks = [];
    for (const age of [600,1200,1800]) if (t && t + age <= 2400 && (death === null || death > t + age))
      checks.push({ t:t + age, prey:0, food:0, light:lights[age / 600 - 1] ?? 0 });
    records.push({ id, birth:t, parent, donor, death, checks,
      end:{ t:death ?? 2400, light:checks.at(-1)?.light ?? 0, food:0, prey:0 } });
    if (t) stats[0].born++;
    if (death) stats[0].deaths++;
    else stats[0].alive++;
    return id;
  }
  function pay(a,b,t,total) {
    pairs.push({ a,b,total,meals:[t,total] });
    stats[0].energy += total;
    const r = records[a];
    r.end.prey += total;
    for (const c of r.checks) if (c.t >= t) c.prey += total;
  }
  const parent = birth(0), unrelated = birth(0), pollen = birth(0);
  const x = birth(600,parent,pollen,null,[5,6,9]);
  birth(600,parent,null,1200); // Death on the age-600 check stays in the cohort.
  const y = birth(600,unrelated,pollen,2222,[2,2]); // Half sibling.
  birth(601,parent); // One tick too late for the complete cohort.
  birth(1200,x); // Too early for parent outcomes.
  birth(1201,x); // First eligible admission.
  birth(2400,x,y); // Last eligible admission, posthumous for y.
  pay(x,parent,1130,2);
  pay(x,unrelated,1200,8);
  pay(unrelated,x,1200,3); // Same pair, reverse direction.
  pay(x,unrelated,1201,8);
  pay(y,x,1800,4); // Second window, shared pollen parent.
  pay(x,unrelated,1801,10);
  return { seed:1, rules:177, records, pairs, stats };
}

test('a pair control must select two distinct individuals in a world with powered fangs', async () => {
  const world = { seed:1321, scale:4, rules:178, ticks:9000 };
  for (const omit of ['both/1/2','pressure/1/1','draw/1/-2','draw/2','pressure/0/9007199254740992'])
    await assert.rejects(runSurvey({ ...world, omit }),/Expected --omit/);
  await assert.rejects(runSurvey({ ...world, rules:177, omit:'draw/0/2' }),/Expected --omit/);
  const raw = fixture();
  raw.omit = { mechanism:'pressure', attacker:0, victim:1 };
  assert.deepEqual(summarizePrey(raw).omit,raw.omit);
});

test('fixed 1,800-tick cohort separates reciprocal losses, close kin and repeated prey feeding', () => {
  const raw = fixture(), before = structuredClone(raw);
  const a = summarizePrey(raw);
  assert.deepEqual(raw,before);
  assert.equal(a.eligible,3);
  assert.equal(a.at600.diedBy600,1);
  assert.deepEqual(a.windows.map(w=>w.alive),[2,2,1]);
  assert.deepEqual(a.windows.map(w=>w.majority),[1,2,1]);
  assert.deepEqual(a.windows.map(w=>w.otherMajority),[1,1,1]);
  assert.deepEqual(a.windows.map(w=>w.afterReciprocal),[1,2,1]);
  assert.deepEqual(a.windows.map(w=>w.afterLoss),[1,2,1]);
  // 8 outside close kin minus 3 lost ties the 5 light gained.
  assert.deepEqual(a.windows.map(w=>w.otherAfterLoss),[0,1,1]);
  assert.deepEqual(a.anyMajority,{ animals:2, parents:2, parentsWhileAlive:1, alive1800:1 });
  assert.deepEqual(a.repeatedOtherAfterLoss,{ animals:1, parents:1, parentsWhileAlive:1, alive1800:1 });
  const [x,y] = a.examples;
  assert.deepEqual(x.bins.map(w=>[w.lost,w.reciprocal]),[[3,3],[4,0],[0,0]]);
  assert.deepEqual(x.children.map(c=>[c.tick,c.route]),[[1201,'direct'],[2400,'seed']]);
  assert.deepEqual(y.children.map(c=>[c.tick,c.route,c.alive]),[[2400,'donor',false]]);
  assert.equal(y.bins[1].peers[0].relation,'sharedParent');
});

test('inconsistent energy on the final check cannot create a late prey specialist', () => {
  const raw = fixture();
  raw.records[3].checks.at(-1).prey++;
  assert.throws(()=>summarizePrey(raw),/Unmatched window intake/);
});
