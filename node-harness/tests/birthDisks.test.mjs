import assert from 'node:assert/strict';
import test from 'node:test';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

const config = {
  EVOLUTION_RULES: 29,
  WORLD_WIDTH: 4800,
  WORLD_HEIGHT: 3520,
  GRID_CELL_SIZE: 24,
  BODY_REPULSION_RADIUS_FACTOR: 1.65,
  OFFSPRING_PLACEMENT_CLEARANCE_RADIUS: 3,
};
const pt = (x, y, radius = 1) => ({ pos: { x, y }, radius });
const body = (...massPoints) => ({
  massPoints,
  blueprintRadius: 10,
  getAveragePosition() {
    const n = this.massPoints.length;
    return {
      x: this.massPoints.reduce((v, p) => v + p.pos.x, 0) / n,
      y: this.massPoints.reduce((v, p) => v + p.pos.y, 0) / n,
    };
  },
  getMinX() {
    return Math.min(...this.massPoints.map((p) => p.pos.x - p.radius));
  },
  getMaxX() {
    return Math.max(...this.massPoints.map((p) => p.pos.x + p.radius));
  },
  getMinY() {
    return Math.min(...this.massPoints.map((p) => p.pos.y - p.radius));
  },
  getMaxY() {
    return Math.max(...this.massPoints.map((p) => p.pos.y + p.radius));
  },
});

test('a deformed arm reaches beyond a plan circle even when its center stays put', () => {
  // Minimal reduction of a static probe on #44406 in the 8× Trench t8400
  // checkpoint. Retain the observed center, tip, child center and radius.
  const pair = (x, y, a, b, r) => body(pt(a, b, r), pt(2 * x - a, 2 * y - b, r));
  const neighbor = pair(
    2461.4708047727568,
    1583.2976984060635,
    2489.1266322467454,
    1576.4500351532388,
    2.2935407704775,
  );
  const child = pair(
    2500.2192442290557,
    1573.985651032576,
    2490.455591953259,
    1576.0480975939747,
    1.9787993817720575,
  );
  const population = [neighbor],
    space = createBirthSpace(config);
  neighbor.blueprintRadius = 18.380574572179054;
  const index = buildReproductionIndex(population, population, config);
  assert.ok(index.isSpotClear(null, 2500.2192442290557, 1573.985651032576, 18.38057457217905, 3));
  assert.equal(space.canPlace(child, null, population, index), false);
  const center = neighbor.getAveragePosition();
  for (const p of neighbor.massPoints) Object.assign(p.pos, center);
  index.refresh(0);
  assert.equal(space.canPlace(child, null, population, index), true);
  neighbor.massPoints.push(pt(2490, 1576));
  index.refresh(0);
  assert.equal(space.canPlace(child, null, population, index), false);
  neighbor.massPoints.pop();
  index.refresh(0);
  assert.equal(space.canPlace(child, null, population, index), true);
});

test('a seed fits between arms, translating only at commit and respecting reef and wall padding', () => {
  const child = body(pt(470, 300), pt(490, 300));
  const neighbor = body(pt(76, 100), pt(124, 100));
  const population = [neighbor],
    index = buildReproductionIndex(population, population, config);
  const rocks = [{ x: 100, y: 100, radius: 7 }];
  const reefs = {
    visible(x0, y0, x1, y1) {
      return rocks.filter(
        (r) => r.x + r.radius >= x0 && r.x - r.radius <= x1 && r.y + r.radius >= y0 && r.y - r.radius <= y1,
      );
    },
  };
  const space = createBirthSpace(config, reefs),
    before = JSON.stringify(child);
  assert.equal(index.isSpotClear(null, 100, 100, 11, 3), false);
  assert.ok(space.canPlace(child, null, population, index, -380, -200));
  rocks[0].x = 109;
  assert.equal(space.canPlace(child, null, population, index, -380, -200), false);
  assert.equal(space.canPlace(child, null, population, index, -468.501, -200), false);
  assert.ok(space.canPlace(child, null, population, index, -468.5, -200));
  assert.equal(JSON.stringify(child), before);
});

test('the surface gap applies to pending seeds and direct siblings, leaving growth and parent spacing unchanged', () => {
  const space = createBirthSpace(config),
    parent = body(pt(50, 50)),
    child = body(pt(54, 50));
  const population = [parent],
    index = buildReproductionIndex(population, population, config);
  assert.equal(space.canPlace(child, null, population, index), false);
  assert.ok(space.canPlace(child, parent, population, index));
  const newborn = body(pt(58, 50));
  space.reserve(newborn);
  assert.equal(space.canPlace(child, parent, population, index), false);
  assert.ok(space.clearReserved(54, 50, 1), 'later growth retains the original repulsion check');
  child.massPoints[0].pos.x = 63;
  assert.ok(space.canPlace(child, parent, population, index), 'exact surface tangency');
  const bud = pt(67, 50);
  parent.massPoints.push(bud);
  space.reserve(parent, 1);
  index.refresh(0);
  assert.ok(space.canPlace(child, parent, population, index), 'a bud on the parent is not a second sibling');
  assert.equal(
    space.canPlace(child, null, population, index),
    false,
    'another embryo must clear this adult bud',
  );
  parent.massPoints.pop();
  index.refresh(0);
  assert.ok(space.canPlace(child, null, population, index), 'a shed bud leaves no phantom exclusion');
});

test('shuffled movement, deletion, changing radii, long arms and translations match a brute-force disk oracle', () => {
  const rand = mulberry32(3817),
    population = [];
  for (let i = 0; i < 256; ++i) {
    const x = rand() * 1200 - 80,
      y = rand() * 900 - 30;
    const b = body(pt(x, y), pt(x + rand() * 130, y + rand() * 30, rand() * 11 + 0.5));
    b.blueprintRadius = i % 2 ? 0.05 : 150;
    population.push(b);
  }
  const order = population.slice().reverse();
  const index = buildReproductionIndex(population, order, config),
    space = createBirthSpace(config);
  const candidate = body(pt(32, 44, 0.8), pt(38, 52, 2.8), pt(61, 54, 4.4));
  let accepts = 0,
    rejects = 0;
  for (let trial = 0; trial < 4000; ++trial) {
    const slot = Math.floor(rand() * order.length),
      adult = order[slot];
    if (trial % 13 === 0) adult.isUnstable = !adult.isUnstable;
    const p = adult.massPoints[0];
    p.pos.x = rand() * 1200 - 100;
    p.pos.y = rand() * 1000 - 100;
    p.radius = 0.5 + rand() * 11.5;
    if (trial % 6 === 0 && adult.massPoints.length === 2)
      adult.massPoints.push(pt(100 + rand() * 800, 100 + rand() * 500, 4));
    else if (trial % 5 === 0 && adult.massPoints.length === 3) adult.massPoints.pop();
    index.refresh(slot);
    const dx = rand() * 1000,
      dy = rand() * 750,
      parent = trial % 2 && !adult.isUnstable ? adult : null;
    const expected = population.every(
      (b) =>
        b.isUnstable ||
        candidate.massPoints.every((a) =>
          b.massPoints.every((q) => {
            const r = a.radius + q.radius;
            return (
              (a.pos.x + dx - q.pos.x) ** 2 + (a.pos.y + dy - q.pos.y) ** 2 >=
              Math.max(r * 1.65, r + (b === parent ? 0 : 3)) ** 2
            );
          }),
        ),
    );
    assert.equal(space.canPlace(candidate, parent, population, index, dx, dy), expected, 'trial ' + trial);
    assert.equal(
      space.canPlace(candidate, parent, population, null, dx, dy),
      expected,
      'unindexed trial ' + trial,
    );
    if (expected) accepts++;
    else rejects++;
  }
  assert.ok(accepts > 200 && rejects > 200);
});
