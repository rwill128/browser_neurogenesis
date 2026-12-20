import assert from 'node:assert/strict';
import test from 'node:test';
import { armLossObserver, auditArmLoss } from '../../scripts/audit-arm-loss.mjs';
import { advance, digest } from '../../scripts/replay-world.mjs';
import { shedDisconnected } from '../../sim-server/public/full-sim/js/classes/connectivity.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function frame(id, sites, edges) {
  const blueprintPoints = sites.map((frameSite, i) => ({ frameSite, policyLocus: `locus/${id}/${i}` }));
  const massPoints = blueprintPoints.map(p => ({
    policyOrigin: p.policyLocus, ageTicks: 30, maxAgeTicks: 100, nodeType: 3,
  }));
  return {
    id, blueprintPoints, massPoints, creatureEnergy: 50, observation: { tick: 0 },
    blueprintSprings: edges.map(([p1Index, p2Index]) => ({ p1Index, p2Index })),
    springs: edges.map(([a, b]) => ({ p1: massPoints[a], p2: massPoints[b] })),
  };
}

function fixture(...population) {
  const w = { tick: 0, births: 0, deaths: 0, population, living: new Map(population.map(b => [b.id, b])) };
  const audit = armLossObserver(w);
  return { w, step() { w.tick++; audit.observe(); }, result: () => audit.result(true) };
}

function expire(body, ...points) {
  for (const p of points) p.ageTicks = p.maxAgeTicks + (p.renewedTicks ?? 0);
  const lost = new Set(points);
  shedDisconnected(body, lost, 100);
  for (const p of lost) p.detached = true;
  body.massPoints = body.massPoints.filter(p => !lost.has(p));
  body.springs = body.springs.filter(s => !lost.has(s.p1) && !lost.has(s.p2));
}

const arms = [[0, 1], [1, 2], [3, 0], [4, 3]];

test('peripheral shedding, a broken ray and loss of the hub alone give separate readings', () => {
  const b = frame(1, [0, 17, 18, -33, -34, 49, 50, 51], [...arms, [0, 5], [5, 6], [6, 7], [1, 3]]);
  const f = fixture(b);
  const [hub, , , , , base, endpoint, tip] = b.massPoints;
  expire(b, tip);
  f.step();
  assert.equal(f.result().all.first.loss, 0);

  // The disconnected endpoint is chronologically old but still functional.
  Object.assign(endpoint, { ageTicks: 102, renewedTicks: 2.25 });
  expire(b, base);
  // Growth can restore the array length within the same step.
  for (const id of [0, 1]) {
    const p = { policyOrigin: 'dev/new/' + id };
    b.massPoints.push(p);
    b.springs.push({ p1: b.massPoints[1], p2: p });
  }
  f.step();
  assert.equal(f.result().all.belowTwo.loss, 0);
  expire(b, hub);
  f.step();
  const { all, events: [row] } = f.result();
  assert.equal(row.initial, 3);
  assert.equal(row.first.tick, 2);
  assert.equal(row.first.after, 2);
  assert.deepEqual(row.first.lost.map(p => [p.site, p.remainingLife]), [[49, 0], [50, .25]]);
  assert.equal(all.first.shedCells, 1);
  assert.equal(all.first.expiredCells, 1);
  assert.equal(row.belowTwo.tick, 3);
  assert.equal(row.belowTwo.after, 0);
  assert.equal(row.belowTwo.survivingPairs, 2);
  assert.equal(all.belowTwo.hubExpired, 1);
  assert.equal(all.belowTwo.onlyHubLost, 1);
  assert.equal(all.belowTwo.hubGoneTwoPairsRemain, 1);
});

test('a connector expiring elsewhere can shed the younger hub and both rays on the death tick', () => {
  const b = frame(1, [0, 17, 18, 33, 34, ...Array(7)], [...arms, [0, 5], [5, 6], [6, 7],
    [7, 8], [8, 9], [9, 10], [10, 11]]);
  const f = fixture(b);
  expire(b, b.massPoints[5]);
  f.w.deaths++;
  f.w.living.delete(b.id);
  f.step();
  const { all, events: [row] } = f.result();
  assert.equal(row.first.afterExpiry, 2);
  assert.equal(row.first.after, 0);
  assert.equal(all.first.thresholdCrossedByShedding, 1);
  assert.equal(all.first.hubShed, 1);
  assert.equal(all.first.shedCells, 5);
  assert.equal(all.first.diedOnLossTick, 1);
  assert.equal(all.first.deathBefore, 0);
});

test('death before removal and incomplete follow-up stay separate, including at the age cutoff', () => {
  const make = id => frame(id, [0, 17, 18, 33, 34], arms);
  const dead = make(1), older = make(2), child = make(3);
  const f = fixture(dead, older);
  child.observation = { tick: 1 };
  child.parentBodyId = 1;
  dead.unstableReason = 'energy';
  f.w.population = [older, child];
  f.w.living.delete(1);
  f.w.deaths++;
  f.w.living.set(3, child);
  f.w.births++;
  for (let i = 0; i < 6000; i++) f.step();
  assert.equal(f.result().throughAge6000.enrolled, 2);
  expire(older, older.massPoints[2], older.massPoints[4]);
  f.step();
  const { all, throughAge6000, events } = f.result();
  assert.equal(events[0].reason, 'energy');
  assert.equal(events[2].parent, 1);
  assert.equal(all.first.deathBefore, 1);
  assert.equal(all.first.expiredCells, 2);
  assert.equal(all.first.intactAtCutoff, 1);
  assert.equal(throughAge6000.enrolled, 3);
  assert.equal(throughAge6000.first.intactAtCutoff, 2);
  assert.equal(throughAge6000.first.loss, 0);
  assert.equal(throughAge6000.first.deathBefore, 1);
});

test('the admission census leaves a complete CPU world checksum unchanged', async () => {
  const options = { seed: 1321, scale: 1, rules: 142, gpu: false };
  const w = await createBasin({ ...options, habitat: 'archipelago' });
  let expect;
  try {
    for (let i = 0; i < 24; i++) await advance(w, false);
    expect = await digest(w);
  } finally { w.dispose(); }
  const result = await auditArmLoss({ ...options, ticks: 24, expect, events: true });
  assert.equal(result.hash, expect);
  assert.ok(result.linkedAtAdmission > 0);
  assert.equal(result.events.length, result.linkedAtAdmission);
});
