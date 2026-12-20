import assert from 'node:assert/strict';
import test from 'node:test';
import { supportPair, followSupport, replaySupports } from '../../scripts/replay-support.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { senescenceScale } from '../../sim-server/public/full-sim/js/classes/senescence.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function chain() {
  const massPoints = Array.from({ length: 7 }, (_, i) => ({
    nodeType: i % 2, ageTicks: 5000, maxAgeTicks: 5100, renewalStep: .2, renewedTicks: 22.25,
  }));
  return { id: 301, generation: 4, energyCostFromRenewal: 3, massPoints,
    springs: massPoints.slice(1).map((p2, i) => ({ p1: massPoints[i], p2 })) };
}

test('choose the largest eligible branch and a renewing non-support outside it before seeing outcomes', () => {
  const b = chain(), p = b.massPoints;
  // One-ended control #7 is on the shed side of the tie and cannot qualify.
  const pair = supportPair(b);
  assert.equal(pair.support.cell, 4);
  assert.equal(pair.support.due, 123);
  assert.deepEqual(pair.branch, [5,6,7]);
  assert.equal(pair.comparison.cell, 1);
  p[0].renewalStep = 0;
  assert.equal(supportPair(b).support.cell, 3);
  p[6].maxAgeTicks += 181;
  assert.equal(supportPair(b), undefined);
  p[6].maxAgeTicks--;
  assert.equal(supportPair(b).comparison.cell, 7);
  p[6].renewedTicks = 22;
  assert.equal(supportPair(b).comparison.due, 302);
  b.springs.push({ p1: p[0], p2: p[6] });
  assert.equal(supportPair(b), undefined);
});

async function fixture(t) {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 143, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.living.get(0);
  Object.assign(b.surfaceGenes, { renewal: .75, recycling: 1 });
  // Accelerate just two cells to exercise the real aging and accounting pass.
  for (const i of [3, 2]) {
    const p = b.massPoints[i];
    p.ageTicks = p.maxAgeTicks - (i === 3 ? 12 : 16);
    p.senescenceScale = senescenceScale(p.ageTicks, p.maxAgeTicks);
    p.reclaim = 1;
  }
  w.step();
  const plan = supportPair(b);
  assert.equal(plan.support.cell, 4);
  assert.equal(plan.comparison.cell, 3);
  assert.deepEqual(plan.branch, [5, 6, 7, 8]);
  return { w, b, plan };
}

test('single-cell treatment survives an index change and observation leaves a normal whole world identical', async t => {
  const { w, b, plan } = await fixture(t);
  const { w: control } = await fixture(t);
  const normal = followSupport(w, plan, 'normal');
  Object.defineProperty(w.state.spatialGrid, 'renewalTrial', { value: normal.trial });
  while (w.tick < normal.stop) {
    w.step(); control.step();
    normal.sample();
  }
  const observed = normal.result();
  assert.equal(await digest(w), await digest(control));
  assert.equal(observed.branch.cells.length, 4);
  assert.ok(observed.branchSun > 0 && observed.branchSun <= observed.sun);
  assert.ok(observed.supportExpired);
  assert.ok(observed.supportLost > observed.due);
  assert.ok(observed.losses.some(e => e.expired.includes(4)));
  assert.equal(observed.frames[0].cells.length, plan.count);
  assert.equal(observed.stop, observed.due + 120);
  assert.equal(b.surfaceGenes.renewal, .75);
});

test('three restored runs agree at opening, isolate one debit and keep previously paid wear', async t => {
  const { w, plan } = await fixture(t);
  const initial = await digest(w);
  const [row] = await replaySupports(w, [plan], false);
  assert.equal(await digest(w), initial);
  assert.equal(row.original, initial);
  assert.deepEqual(row.support.frames[0], row.comparison.frames[0]);
  assert.equal(row.support.supportLost, row.normal.due);
  assert.equal(row.support.branch.cellTicks, 0);
  assert.equal(row.support.branchSun, 0);
  assert.equal(row.support.supportTicks, 0);
  assert.equal(row.normal.branch.cellTicks, row.comparison.branch.cellTicks);
  assert.ok(row.normal.branch.cellTicks > 0);
  assert.equal(row.comparison.losses[0].tick, row.tick + plan.comparison.due);
  assert.deepEqual(row.comparison.losses[0].lost, [3]);
  assert.deepEqual(row.support.losses[0].lost, [4, 5, 6, 7, 8]);
  assert.deepEqual(row.support.losses[0].expired, [4]);
  assert.equal(row.comparison.supportLost, row.normal.supportLost);
});
