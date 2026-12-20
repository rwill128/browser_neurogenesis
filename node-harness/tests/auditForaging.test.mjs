import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { auditForaging, foragingTotals, nearMouth, pairShelf } from '../../scripts/audit-foraging.mjs';

test('a near miss is measured in current mouth diameters across the short final periodic bins', () => {
  const grid = Array.from({ length: 15 }, () => [{ pointRef: {} }]);
  grid.pointCounts = new Uint32Array(15).fill(1);
  const w = { width: 47, height: 25, state: { spatialGrid: grid } };
  const add = (x, y, attrs = {}) => {
    const q = { pos: { x, y }, radius: 1, life: 1, ...attrs };
    grid[Math.floor(y / 10) * 5 + Math.floor(x / 10)].push({ particleRef: q });
    return q;
  };
  const m = { pos: { x: -1, y: 24 }, radius: 1 };
  const touching = add(1, 24),
    near = add(3, 24),
    edge = add(46, 7);
  add(46, 7.00001);
  add(46, 24, { isEaten: true });
  add(46, 24, { life: 0 });
  const out = [];
  nearMouth(w, m, (q, gap) => out.push([q, gap]), [], 10);
  assert.deepEqual(
    out.sort((a, b) => a[1] - b[1]),
    [
      [touching, 0],
      [near, 1],
      [edge, 3],
    ],
  );
});

test('a shelf match is by birth state alone, without replacement and with periodic distance', () => {
  const body = (id, band, x, born, extra = {}) => ({
    id,
    band,
    x,
    y: 1,
    born,
    mouths: 2,
    brain: true,
    motors: 1,
    ...extra,
  });
  const rows = [
    body(9, 'offshore', 999, 1),
    body(2, 'offshore', 998, 2),
    body(3, 'shelf', 997, 0, { brain: false }),
    body(4, 'shelf', 1, 601, { death: 602 }),
    body(5, 'shelf', 4, 3, { motors: 3 }),
    body(6, 'shelf', 998, 603),
    body(7, 'shelf', 999, 0, { mouths: 0 }),
  ];
  const pairs = pairShelf({ width: 1000, height: 200 }, rows.reverse());
  assert.deepEqual(
    pairs.map((p) => [p.offshore.id, p.shelf.id, p.distance]),
    [
      [9, 4, 2],
      [2, 5, 6],
    ],
  );
});

test('full contacts, partial bites, immediate encounters and late sightings have distinct denominators', () => {
  const q = {
    stock: 11,
    one: 3,
    contact: 4,
    paid: 4,
    bites: 2,
    energy: 10,
    firstRoom: 10,
    sight: 2,
    approach: { foodClosure: 4, mouthClosure: -1 },
  };
  const r = {
    mouths: 2,
    brain: true,
    targets: [
      q,
      { ...q, firstRoom: 0, paid: null, bites: 0, energy: 0 },
      { ...q, sight: 4, approach: undefined },
      { ...q, contact: null, paid: null, bites: 0, energy: 0 },
      { ...q, detritus: true, sight: 5 },
    ],
    plankton: 20,
  };
  const a = foragingTotals([r]);
  assert.deepEqual(a.plankton, {
    near3: 4,
    near1: 4,
    touched: 3,
    fullAtTouch: 1,
    paid: 2,
    bites: 4,
    energy: 20,
    firstStock: 44,
    seenBeforeTouch: 1,
    approaches: 1,
    foodLed: 1,
    mouthLed: 0,
    foodClosure: 4,
    mouthClosure: -1,
  });
  assert.equal(a.detritus.paid, 1);
  assert.equal(a.detritus.seenBeforeTouch, 0);
});

test('the observer leaves a real birth cohort and the complete simulation unchanged', async () => {
  const fresh = () => createBasin({ scale: 1, seed: 4621, rules: 137, habitat: 'archipelago', gpu: false });
  const control = await fresh();
  let expected, final;
  try {
    for (let i = 1; i <= 1000; i++) {
      control.step();
      if (i === 900) expected = await digest(control);
    }
    final = await digest(control);
  } finally {
    control.dispose();
  }
  const w = await fresh();
  try {
    const result = await auditForaging(w, {
      ticks: 1000,
      age: 100,
      checkTick: 900,
      expect: expected,
      details: true,
    });
    assert.equal(result.hash, final);
    assert.ok(result.rows.some((r) => r.plankton > 0));
    for (const r of result.rows) {
      assert.equal(r.ticks, Math.min((r.death ?? 1000) - r.born, 100));
      assert.ok(r.born <= 900 && r.near1MouthTicks <= r.near3MouthTicks);
      assert.ok(r.near3MouthTicks <= r.mouthTicks);
      assert.ok(r.targets.every((q) => q.paid === null || q.contact !== null));
    }
    assert.equal(result.rows.length + result.excluded, w.births);
    assert.ok(!('observeFood' in w.state.spatialGrid));
  } finally {
    w.dispose();
  }
});
