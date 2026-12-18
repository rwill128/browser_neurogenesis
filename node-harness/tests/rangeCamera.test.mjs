import test from 'node:test';
import assert from 'node:assert/strict';
import { rangeCamera, nearestDot } from '../../sim-server/public/observatory/rangeCamera.mjs';

const world = { width: 9600, height: 7040 };
const members = [
  [{ x: 7020, y: 1930, id: 0 }, { x: 3300, y: 10, id: 2 }],
  [{ x: 7024, y: 1910, id: 1 }, { x: 6200, y: 130, id: 3 }],
];
const nearest = { a: 0, b: 1 };
const inside = (r, p) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

test('a joint range preserves the world aspect, both entire groups and a nonzero span', () => {
  const all = rangeCamera(world, ...members, nearest, 'world');
  assert.deepEqual(all, { ...world, x: 0, y: 0 });
  const combined = rangeCamera(world, ...members, nearest, 'groups');
  assert.ok(combined.width < world.width);
  assert.ok(Math.abs(combined.width / combined.height - world.width / world.height) < 1e-12);
  for (const p of members.flat()) assert.ok(inside(combined, p));
  assert.deepEqual(rangeCamera(world, ...members, null, 'neighbors'), combined);
  const point = { x: 150, y: 6800, id: 0 };
  const one = rangeCamera(world, [point], [point], null, 'groups');
  assert.ok(one.height >= 90 && inside(one, point));
});

test('neighborhoods fit both 100-unit circles up to each edge and exclude off-map hit targets', () => {
  const local = rangeCamera(world, ...members, nearest, 'neighbors');
  for (const group of members) {
    const p = group[0];
    for (const delta of [-100, 100]) assert.ok(inside(local, { x: p.x + delta, y: p.y + delta }));
    assert.ok(!inside(local, group[1]));
  }
  assert.equal(nearestDot(local, members, 7020, 1931, 5), 0);
  assert.equal(nearestDot(local, members, 3300, 10, 12), null);
  assert.equal(nearestDot(local, members, 7040, 1936, 5), null);
  for (const x of [0, world.width]) for (const y of [0, world.height]) {
    const a = { x, y, id: 0 };
    const b = { x: x ? x - 15 : 15, y: y ? y - 60 : 60, id: 1 };
    const view = rangeCamera(world, [a], [b], nearest, 'neighbors');
    assert.ok(inside(view, a) && inside(view, b));
    assert.ok(view.x >= 0 && view.x + view.width <= world.width);
    assert.ok(view.y >= 0 && view.y + view.height <= world.height);
  }
});
