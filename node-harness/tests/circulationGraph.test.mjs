import test from 'node:test';
import assert from 'node:assert/strict';
import { circulate } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { settleLocal } from '../../sim-server/public/full-sim/js/engine/localEnergy.mjs';

// Independently resolve every spring exactly as before the topology cache.
// Keep the same arithmetic order so even a one-bit discrepancy fails.
function reference(body, local) {
  const { massPoints: cells, springs } = body;
  if (local) {
    if (!settleLocal(body)) return;
  } else {
    // Run only the old stock normalization, with no diffusion.
    circulate({ ...body, springs: [] });
  }
  const edges = [], degree = new Uint32Array(cells.length), delta = new Float64Array(cells.length);
  for (const { p1, p2, detached } of springs) {
    if (detached || !p1 || !p2 || p1 === p2 || p1.detached || p2.detached) continue;
    const a = cells.indexOf(p1), b = cells.indexOf(p2);
    if (a < 0 || b < 0) continue;
    edges.push([a, b]);
    degree[a]++;
    degree[b]++;
  }
  for (const [a, b] of edges) {
    const p = cells[a], q = cells[b], dx = p.pos.x - q.pos.x, dy = p.pos.y - q.pos.y;
    const r = p.radius + q.radius;
    const travel = Math.min(1, r*r / (dx*dx + dy*dy));
    const amount = (p.localReserve - q.localReserve) * (1/8) * travel / Math.max(degree[a], degree[b]);
    delta[a] -= amount;
    delta[b] += amount;
  }
  for (let i = 0; i < cells.length; i++) cells[i].localReserve += delta[i];
}

function point(i) {
  return { pos: { x: i*2.3, y: i%3 }, radius: 1 + (i%5)/8, localReserve: (i*13 + 5) % 39 };
}

function mesh(n) {
  const massPoints = Array.from({ length: n }, (_, i) => point(i));
  const springs = massPoints.slice(1).map((p2, i) => ({ p1: massPoints[i], p2 }));
  return { massPoints, springs, currentMaxEnergy: n*100, creatureEnergy: n*20 };
}

function compare(body, scratch, local = true) {
  const expected = structuredClone(body);
  reference(expected, local);
  circulate(body, scratch, local);
  const bits = b => new BigUint64Array(Float64Array.from(b.massPoints, p => p.localReserve).buffer);
  assert.deepEqual(bits(body), bits(expected));
}

test('late rewires discard partial flow, skipped links can return, and replacements inherit no old edges', () => {
  const body = mesh(12);
  const { massPoints: cells, springs } = body, last = springs.at(-1);
  const step = () => compare(body, {});
  step();
  step();
  last.p1 = cells[1]; // Changes the divisor of two already visited edges.
  step();
  last.detached = true;
  step();
  last.detached = false;
  step();
  cells[2].detached = true;
  step();
  cells[2].detached = false;
  step();
  const retired = cells[7];
  cells[7] = point(14);
  step();
  for (const edge of springs) {
    if (edge.p1 === retired) edge.p1 = cells[7];
    if (edge.p2 === retired) edge.p2 = cells[7];
  }
  step();
  step();
});

test('moving meshes of different sizes retain exact flow with one shared scratch area', () => {
  const scratch = {}, population = [4, 64, 10, 24].map(mesh);
  for (let tick = 1; tick <= 100; tick++) for (const body of population) {
    const { massPoints: cells, springs } = body;
    const point = cells[tick % cells.length];
    point.pos.x -= 1.7;
    point.radius += .05;
    if (tick % 7 === 0) cells.reverse();
    if (tick % 11 === 0) springs.reverse();
    if (tick % 20 === 1) springs.push({ p1: cells[0], p2: cells[1] });
    if (tick % 20 === 0) springs.pop();
    compare(body, scratch, tick % 2 === 0);
  }
});
