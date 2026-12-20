import assert from 'node:assert/strict';
import test from 'node:test';
import { lossCounts, lossIfRemoved } from '../../sim-server/public/observatory/structuralLoss.mjs';
import { POINT, RecordedBody } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function mesh(n, edges) {
  const massPoints = Array.from({ length: n }, () => ({ tissueEnergy: 8 }));
  const springs = edges.map(([a, b]) => ({ p1: massPoints[a], p2: massPoints[b] }));
  return { massPoints, springs, creatureEnergy: 45, energyLostToShedding: 3 };
}

function check(body) {
  const expected = body.massPoints.map((_, i) => lossIfRemoved(body, i).length);
  assert.deepEqual(Array.from(lossCounts(body)), expected);
}

test('equal fragments keep the earliest surviving point, regardless of link order, mass or controller', () => {
  // Removing 2 leaves {0,4} and {1,3}. The latter contains the active brain.
  const edges = [[3, 1], [2, 3], [2, 4], [4, 0]];
  for (const links of [edges, edges.toReversed().map(([a, b]) => [b, a])]) {
    const body = mesh(5, links);
    Object.assign(body.massPoints[1], { mass: 40, neuronData: { isBrain: true } });
    for (const x of [...body.massPoints, ...body.springs, body.massPoints, body.springs, body]) Object.freeze(x);
    assert.deepEqual(lossIfRemoved(body, 2), [1, 3]);
    assert.deepEqual([...lossCounts(body)], [0, 0, 2, 1, 1]);
    assert.deepEqual(lossIfRemoved(body, 0), []);
    for (const i of [-1, 5, .5, undefined, '1']) assert.deepEqual(lossIfRemoved(body, i), []);
  }
});

test('a brace can preserve all tissue beyond a cut, but a bend or a link to absent tissue cannot', () => {
  const b = mesh(6, [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5]]);
  const p = b.massPoints;
  b.bends = [{ a: p[0], b: p[1], c: p[2] }];
  b.springs.push({ p1: p[0], p2: {} });
  assert.deepEqual(lossIfRemoved(b, 1), [0, 2]);
  check(b);
  b.springs.push({ p1: p[0], p2: p[2] }, { p1: p[2], p2: p[5] });
  assert.deepEqual(lossIfRemoved(b, 1), []);
  assert.deepEqual([...lossCounts(b)], [0, 0, 0, 0, 0, 0]);
});

test('disconnected inputs keep the largest remaining component, even outside the selected one', () => {
  const b = mesh(7, [[0, 3], [3, 6], [6, 5], [1, 4], [4, 2], [2, 1], [1, 2], [0, 0]]);
  assert.deepEqual(lossIfRemoved(b, 3), [0, 5, 6]);
  assert.deepEqual(lossIfRemoved(b, 5), [1, 2, 4]);
  check(b);
});

test('linear counts agree with exact shedding for every undirected graph through five points', () => {
  for (let n = 0; n <= 5; n++) {
    const edges = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) edges.push([i, j]);
    for (let mask = 0; mask < 2 ** edges.length; mask++) {
      check(mesh(n, edges.filter((_, i) => mask & (1 << i))));
    }
  }
});

test('a packed recording needs no genome and does not retain the borrowed shape', () => {
  const source = {
    points: new Float32Array(6 * POINT),
    links: new Uint32Array([7, 8, 0, 1, 1, 2, 2, 3, 3, 4]),
  };
  const b = new RecordedBody(17, source, POINT, 2);
  b.cellCount = 5;
  b.springCount = 4;
  Object.freeze(b);
  assert.deepEqual([...lossCounts(b)], [0, 1, 2, 1, 0]);
  assert.deepEqual(lossIfRemoved(b, 2), [3, 4]);
  assert.equal(b.shape, null);
});

test('generated meshes agree with the live aging pass on the points actually detached', async t => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 143, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  let collateral = 0;
  for (const b of w.population) {
    check(b);
    const points = b.massPoints;
    const counts = lossCounts(b), cut = counts.indexOf(Math.max(...counts));
    const expected = lossIfRemoved(b, cut);
    points[cut].maxAgeTicks = 1;
    assert.equal(b._applyNodeAgingAndSenescence(), expected.length + 1);
    const detached = points.flatMap((p, i) => p.detached && i !== cut ? [i] : []);
    assert.deepEqual(detached, expected);
    collateral += detached.length;
  }
  assert.ok(collateral > 0);
});
