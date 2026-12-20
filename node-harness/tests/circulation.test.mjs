import test from 'node:test';
import assert from 'node:assert/strict';
import { circulate, debitCell } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';

function cell(x, localReserve) {
  const p = { radius: 1, pos: { x, y: 0 } };
  if (localReserve !== undefined) p.localReserve = localReserve;
  return p;
}
function mesh(values, links = [], energy = values.reduce((s, v) => s + (v ?? 0), 0)) {
  const massPoints = values.map((v, i) => cell(4 * i, v));
  return { massPoints, springs: links.map(([i, j]) => ({ p1: massPoints[i], p2: massPoints[j] })),
    creatureEnergy: energy, currentMaxEnergy: 100 * values.length };
}
function near(x, y) {
  assert.ok(Math.abs(x - y) <= 1e-11 * Math.max(1, Math.abs(y)), `${x} vs ${y}`);
}
function step(b, scratch) {
  const before = b.creatureEnergy;
  circulate(b, scratch);
  if (before >= 0) assert.equal(b.creatureEnergy, before, 'flow cannot change the global ledger');
  const amounts = b.massPoints.map(p => p.localReserve);
  assert.ok(amounts.every(x => Number.isFinite(x) && x >= 0));
  near(amounts.reduce((s, x) => s + x, 0), Math.max(0, before));
  return amounts;
}

test('a newborn starts with the actual transfer, even above capacity, and a new bud starts empty', () => {
  const b = mesh([undefined, undefined, undefined], [[0, 1], [1, 2]], 390);
  assert.deepEqual(step(b), [130, 130, 130]);
  b.springs.length = 0;
  b.creatureEnergy = 195;
  assert.deepEqual(step(b), [65, 65, 65]);
  b.massPoints.push(cell(12));
  b.currentMaxEnergy += 100;
  assert.deepEqual(step(b), [65, 65, 65, 0]);
  // A bite has already reduced both the struck site and the body reserve.
  b.massPoints[1].localReserve -= 20;
  b.creatureEnergy -= 20;
  assert.deepEqual(step(b), [65, 45, 65, 0]);
});

test('new gains follow headroom and costs draw proportionally, including depletion and refill', () => {
  const b = mesh([10, 90, 0], [], 150);
  assert.deepEqual(step(b), [32.5, 92.5, 25]);
  b.creatureEnergy = 75;
  assert.deepEqual(step(b), [16.25, 46.25, 12.5]);
  b.creatureEnergy = -1;
  assert.deepEqual(step(b), [0, 0, 0]);
  b.creatureEnergy = 60;
  assert.deepEqual(step(b), [20, 20, 20]);
  b.creatureEnergy = 390;
  step(b); // Excess is still owned by the body until the metabolic cap applies.
});

test('two cuts draw from the same opening balance before new intake becomes available', () => {
  const b = mesh(Array(4).fill(undefined), [], 200);
  const share = b.creatureEnergy / 4;
  b.creatureEnergy += 10; // A meal earlier in the same contact pass.
  for (const [index, paid] of [[1, 11], [1, 36], [2, 8]]) {
    b.creatureEnergy -= paid;
    debitCell(b, b.massPoints[index], share, paid);
  }
  assert.equal(b.creatureEnergy, 155);
  const opening = [50, 3, 42, 50];
  assert.deepEqual(b.massPoints.map(p => p.localReserve), opening);
  step(b).forEach((x, i) => near(x, opening[i] + (100 - opening[i]) * 10 / 255));
});

test('one exchange advances one hop, independently of edge direction and traversal order', () => {
  const links = [[0, 1], [1, 2], [2, 3]];
  const a = mesh([80, 0, 0, 0], links);
  const b = mesh([80, 0, 0, 0], links.toReversed().map(([i, j]) => [j, i]));
  const [, single] = step(mesh([80, 0], [[0, 1]]));
  near(single, 80 / 8 * (2 / 4) ** 2);
  const first = step(a);
  near(first[1], single / 2);
  assert.deepEqual(first.slice(2), [0, 0]);
  assert.deepEqual(step(b), first);
  const second = step(a);
  assert.ok(second[2] > 0 && second[3] === 0);
  step(b).forEach((v, i) => near(v, second[i]));
  assert.ok(step(a)[3] > 0);

  const long = mesh([80, 0], [[0, 1]]);
  long.massPoints[1].pos.x = 16;
  const [, across] = step(long);
  near(across, single / 16);
});

test('a highly branched hub cannot be overdrawn or overfilled, even with parallel links', () => {
  const n = 19;
  const links = Array.from({ length: n }, (_, i) => [0, i + 1]);
  const [, single] = step(mesh([80, 0], [[0, 1]]));
  for (const hub of [80, 0]) {
    const b = mesh([hub, ...Array(n).fill(80 - hub)], [...links, ...links]);
    b.massPoints.slice(1).forEach((p, i) => {
      p.pos = { x: 4 * Math.cos(i * 2 * Math.PI / n), y: 4 * Math.sin(i * 2 * Math.PI / n) };
    });
    const [center, ...rim] = step(b);
    near(center, hub ? 80 - single : single);
    for (const x of rim) near(x, hub ? single / n : 80 - single / n);
    for (let t = 0; t < 150; t++) assert.ok(Math.max(...step(b)) <= 80 + 1e-10);
  }
});

test('a cut and same-size rewiring use the live endpoints, with no refill across a missing link', () => {
  const b = mesh([80, 0, 0, 0], [[0, 1], [1, 2]]);
  const [a, mid, c, d] = b.massPoints;
  const scratch = {};
  step(b, scratch);
  b.springs[1] = { p1: c, p2: d };
  for (let t = 0; t < 8; t++) {
    const [x, y, z, w] = step(b, scratch);
    near(x + y, 80);
    assert.equal(z + w, 0);
  }
  // The retired cell's stock has already left the body. A new point
  // occupying the same array index must not inherit its old connection.
  const lost = mid.localReserve;
  b.creatureEnergy -= lost;
  mid.detached = true;
  b.massPoints[1] = cell(4);
  b.springs[0] = { p1: a, p2: d };
  const [, replacement, isolated, received] = step(b, scratch);
  assert.equal(replacement + isolated, 0);
  assert.ok(received > 0);
  assert.equal(mid.localReserve, lost);
});

test('missing, stale, self and retired links cannot leak flow or weaken a surviving connection', () => {
  const b = mesh([80, 0, 0], [[0, 1], [0, 2], [0, 0]]);
  const [p1] = b.massPoints, outside = cell(-2, 90);
  b.springs[1].detached = true;
  b.springs.push({ p1 }, { p1, p2: outside }, { p1, p2: { ...outside, detached: true } });
  const scratch = {};
  assert.deepEqual(step(b, scratch), [77.5, 2.5, 0]);
  assert.equal(outside.localReserve, 90);
  const next = mesh([0, 16], [[1, 0]]);
  next.massPoints[1].pos.x = 0;
  assert.deepEqual(step(next, scratch), [2, 14]);
});

test('repeated external debits and gains never turn local flow into a second source of reserve', () => {
  const b = mesh([2, 40, 20, 0, 95, 3, 80], [[0, 1], [1, 2], [2, 3], [2, 4], [4, 2], [3, 5]]);
  for (let t = 1; t <= 1000; t++) {
    b.creatureEnergy = t % 47 === 0 ? 0 : (t * 113 % 853) / 1.1;
    step(b);
  }
});
