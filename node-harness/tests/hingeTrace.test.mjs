import assert from 'node:assert/strict';
import test from 'node:test';
import { hingePlot, pinnedBend, tracePath } from '../../sim-server/public/observatory/hingeTrace.mjs';
import { inspectBend } from '../../sim-server/public/observatory/jointAngle.mjs';

function animal() {
  const blueprintPoints = [
    [0, 0],
    [6, 0],
    [3, 3],
    [3, 0],
  ].map(([relX, relY], i) => ({
    relX,
    relY,
    policyLocus: 'locus/75/' + i,
  }));
  const massPoints = blueprintPoints.map((p) => ({
    pos: { x: p.relX, y: p.relY },
    radius: 1,
    policyOrigin: p.policyLocus,
  }));
  const blueprintSprings = [
    [0, 3],
    [3, 1],
    [1, 2],
    [2, 0],
  ].map(([p1Index, p2Index]) => ({ p1Index, p2Index }));
  const springs = blueprintSprings.map((s) => ({ p1: massPoints[s.p1Index], p2: massPoints[s.p2Index] }));
  return { id: 0, blueprintPoints, massPoints, springs, blueprintSprings };
}

test('the plotted bend distinguishes opposite folds even after the living array is reordered', () => {
  const body = animal();
  const { key } = inspectBend(body);
  const point = body.massPoints[3];
  point.pos.y = 3;
  const before = pinnedBend({}, body, key);
  assert.equal(before.pivot, point);
  assert.equal(Math.abs(before.angle), 90);
  body.massPoints.reverse();
  point.pos.y = -3;
  const after = pinnedBend({}, body, key);
  assert.equal(after.pivot, point);
  assert.equal(after.angle, -before.angle);
  assert.equal(after.a, before.a);
  assert.equal(after.b, before.b);
  const packet = { buffers: [], selectedId: body.id, development: { bend: inspectBend(body) } };
  assert.deepEqual(pinnedBend(packet, body, key), after);
  assert.equal(pinnedBend({ ...packet, selectedId: 2 }, body, key), null);
  assert.equal(pinnedBend(packet, body, 'hinge-different'), null);
  assert.equal(pinnedBend(packet, body, 'motor-test'), null);
  point.policyOrigin = 'unrelated';
  assert.equal(pinnedBend({}, body, key), null);
});

test('the trace leaves gaps after missed samples and wraps instead of drawing a spurious reversal', () => {
  const path = tracePath([
    { tick: 0, angle: 170 },
    { tick: 2, angle: -175 },
    { tick: 5, angle: -162 },
    { tick: 360, angle: -121 },
  ]);
  assert.equal(path.match(/M/g).length, 3);
  assert.equal(path.match(/L/g).length, 1);
  assert.ok(path.startsWith('M3.00 '));
  assert.ok(path.includes('M177.00 '));
});

test('redraws, pauses and lost selections cannot extend or contaminate an observation', () => {
  const elements = {};
  const panel = {
    hidden: true,
    querySelector(selector) {
      return (elements[selector] ??= {
        setAttribute(k, v) {
          this[k] = v;
        },
      });
    },
  };
  const plot = hingePlot(panel);
  const body = animal(),
    next = animal(),
    world = { tick: 800 };
  const { key } = inspectBend(body);
  const path = () => elements['.samples'].d;
  plot(world, body, key);
  assert.equal(panel.hidden, false);
  const first = path();
  plot(world, body, key);
  assert.equal(path(), first);
  for (let i = 0; i < 400; i++) {
    world.tick++;
    plot(world, body, key);
  }
  assert.equal(path().match(/L/g).length, 360);
  plot(world, next, key);
  assert.equal(path(), first);
  world.tick++;
  plot(world, next, key);
  assert.notEqual(path(), first);
  world.tick = 0;
  plot(world, next, key);
  assert.equal(path(), first);
  next.springs.shift();
  plot(world, next, key);
  assert.equal(panel.hidden, true);
  plot(world, body, key);
  plot(world, null, key);
  assert.equal(panel.hidden, true);
  plot({ tick: 120 }, animal(), key, 0);
  plot({ tick: 122 }, animal(), key, 0);
  assert.match(path(), /L/);
  plot({ tick: 124 }, animal(), key, 1);
  assert.doesNotMatch(path(), /L/);
});
