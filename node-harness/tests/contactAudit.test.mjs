import assert from 'node:assert/strict';
import test from 'node:test';
import { contactAudit } from '../../sim-server/public/observatory/contactAudit.mjs';

function body(id, cells, links = []) {
  const massPoints = cells.map(([x, y, radius = 0.5]) => ({ pos: { x, y }, radius }));
  const springs = links.map(([i, j]) => ({ p1: massPoints[i], p2: massPoints[j] }));
  return { id, massPoints, springs };
}
const world = (...population) => ({ width: 640, height: 480, population, tick: 900 });
function pair(offset = 0) {
  return [
    body(
      9 + offset,
      [
        [3, 7],
        [84, 7],
      ],
      [[0, 1]],
    ),
    body(
      2 + offset,
      [
        [5, 5],
        [5, 9],
        [67, 9],
        [67, 5],
      ],
      [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    ),
  ];
}

test('the baseline records old tangles, counts new episodes and preserves earlier reports', () => {
  const [a, b] = pair(),
    w = world(a, b),
    sample = contactAudit(w);
  const original = structuredClone(w);
  const initial = sample();
  assert.deepEqual(w, original);
  assert.deepEqual(initial.change, {
    baseline: true,
    started: 1,
    ended: 0,
    examples: [{ ids: [2, 9], links: 2, x: 5, y: 7 }],
    exits: [],
  });
  assert.equal(initial.totals.initialPairs, 1);
  assert.equal(initial.totals.pairTicks, 0);
  assert.equal(initial.totals.onsets, 0);
  assert.equal(initial.totals.activePairs, 1);
  w.population.reverse();
  w.tick++;
  const continued = sample();
  assert.equal(continued.change, null);
  assert.equal(continued.totals.initialPairTicks, 1);
  assert.equal(continued.totals.linkTicks, 2);
  assert.equal(continued.totals.longest, null);
  w.tick++;
  for (const p of a.massPoints) p.pos.y += 60;
  const clear = sample();
  assert.deepEqual(clear.change.exits, [{ ids: [2, 9], from: 900, through: 901, initial: true }]);
  assert.equal(clear.totals.activePairs, 0);
  w.tick++;
  for (const p of a.massPoints) p.pos.y -= 60;
  const first = sample();
  assert.equal(first.change.baseline, false);
  assert.equal(first.totals.onsets, 1);
  assert.equal(first.totals.longest.ticks, 1);
  b.springs.pop();
  w.tick++;
  const next = sample();
  assert.equal(next.totals.onsets, 1);
  assert.equal(next.totals.pairTicks, 3);
  assert.equal(next.totals.linkTicks, 5);
  assert.equal(next.totals.initialPairTicks, 1);
  assert.equal(first.totals.longest.ticks, 1);
  assert.deepEqual(next.totals.longest, { ids: [2, 9], from: 903, through: 904, ticks: 2 });
  w.tick++;
  w.population.pop();
  const final = sample();
  assert.equal(final.totals.bodyTicks, 9);
  assert.equal(final.totals.steps, 5);
  assert.deepEqual(final.change.exits, [{ ids: [2, 9], from: 903, through: 904, initial: false }]);
  assert.throws(sample, /consecutive/);
  w.tick += 2;
  assert.throws(sample, /consecutive/);
});

test('tangency is clear and deep overlap has a strict half-radius threshold', () => {
  const a = body(0, [[20, 20, 1]]),
    b = body(11, [[24, 20, 3]]),
    w = world(a, b),
    sample = contactAudit(w);
  sample();
  w.tick++;
  assert.equal(sample().totals.overlaps, 0);
  b.massPoints[0].pos.x = 22;
  w.tick++;
  const edge = sample().totals;
  assert.equal(edge.overlaps, 1);
  assert.equal(edge.deepOverlaps, 0);
  b.massPoints[0].pos.x = 21;
  w.tick++;
  const deep = sample().totals;
  assert.equal(deep.overlaps, 2);
  assert.equal(deep.deepOverlaps, 1);
  assert.equal(deep.pairTicks, 0);
  assert.deepEqual(deep.deepest, { tick: 903, depth: 0.75, ids: [0, 11], cells: [0, 0] });
  assert.equal(edge.deepest.depth, 0.5);
});

test('bounded event details keep exact totals, including arrivals, deaths and span endpoints', () => {
  const w = world(),
    sample = contactAudit(w);
  sample();
  for (let i = 0; i < 10; i++) {
    const row = pair(i * 10);
    for (const b of row) for (const p of b.massPoints) p.pos.y += i * 22;
    w.population.push(...row);
  }
  w.population.push(
    body(
      111,
      [
        [1, 300],
        [5, 300],
      ],
      [[0, 1]],
    ),
    body(
      112,
      [
        [5, 300],
        [5, 304],
      ],
      [[0, 1]],
    ),
  );
  w.tick++;
  const start = sample();
  assert.equal(start.totals.onsets, 10);
  assert.equal(start.totals.linkTicks, 20);
  assert.equal(start.change.examples.length, 8);
  assert.equal(start.totals.deepOverlaps, 1);
  w.population = [];
  w.tick++;
  const end = sample();
  assert.equal(end.change.ended, 10);
  assert.equal(end.change.exits.length, 8);
  assert.equal(end.totals.activePairs, 0);
});
