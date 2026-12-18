import test from 'node:test';
import assert from 'node:assert/strict';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const point = (x, y, radius = 1) => ({ pos: { x, y }, radius });
const body = (...massPoints) => ({ massPoints });

test('placements can interlock with the parent without pushing cells apart', () => {
  const space = createBirthSpace({ WORLD_WIDTH: 200, WORLD_HEIGHT: 100, BODY_REPULSION_RADIUS_FACTOR: 1.65 });
  const parent = body(point(18, 40), point(30, 40));
  assert.ok(space.clear(body(point(24, 40)), parent));
  assert.ok(!space.clear(body(point(21, 40)), parent));
  space.reserve(body(point(23.9, 48.1, 4)));
  assert.ok(!space.clear(body(point(30, 47))));
  assert.ok(space.clear(body(point(35, 48))));
  assert.ok(!space.clear(body(point(199, 18))));
});

function collisions(population, factor) {
  const cells = population.flatMap(b => b.massPoints.map(p => ({ ...p.pos, r: p.radius, id: b.id })));
  cells.sort((a, b) => a.x - b.x);
  const maxRadius = Math.max(...cells.map(c => c.r));
  let count = 0;
  for (let i = 0; i < cells.length; i++) {
    const a = cells[i];
    for (let j = i + 1; j < cells.length; j++) {
      const b = cells[j];
      if (b.x - a.x > factor * (a.r + maxRadius)) break;
      if (a.id !== b.id && Math.hypot(b.x - a.x, b.y - a.y) < factor * (a.r + b.r)) count++;
    }
  }
  return count;
}

test('initial placement resolves intersections without dropping or rerolling founders', async () => {
  const settings = { seed: 1321, scale: 4, gpu: false };
  const before = await createBasin({ ...settings, rules: 7 });
  assert.ok(collisions(before.population, 1) > 0);
  const anatomy = before.population.map(b => b.blueprintPoints);
  before.dispose();
  const after = await createBasin({ ...settings, rules: 8 });
  try {
    assert.equal(after.population.length, 704);
    assert.deepEqual(after.population.map(b => b.blueprintPoints), anatomy);
    assert.equal(collisions(after.population, config.BODY_REPULSION_RADIUS_FACTOR), 0);
    assert.equal(after.rocks.length, 160);
  } finally {
    after.dispose();
  }
});

test('before reef projection, direct newborns clear the parent, rocks and other pending births', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 8 });
  t.after(() => w.dispose());
  let checked = 0;
  const advance = w.reefs.step;
  w.reefs.step = (...args) => {
    const babies = w.population.filter(b => !b.observation);
    assert.equal(collisions(babies, 1), 0);
    for (const b of babies) {
      const parent = w.living.get(b.parentBodyId);
      if (!parent || b.pollenParentId != null) continue;
      assert.equal(collisions([b, parent], config.BODY_REPULSION_RADIUS_FACTOR), 0);
      for (const { pos, radius } of b.massPoints) {
        for (const r of w.rocks) assert.ok(Math.hypot(pos.x - r.x, pos.y - r.y) >= radius + r.radius);
      }
      checked++;
    }
    advance(...args);
    for (const b of babies) assert.equal(w.living.get(b.id), b);
  };
  for (let i = 0; i < 240; i++) await w.step();
  assert.ok(checked > 0);
});
