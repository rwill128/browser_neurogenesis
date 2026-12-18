import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { clearGrowthSite } from '../../sim-server/public/full-sim/js/engine/growthSites.mjs';
import { meshClear } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';
import { fitBodyInsideWorld } from '../../sim-server/public/full-sim/js/engine/newbornStability.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { restSeed } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const W = 600, H = 440;
const settings = {
  EVOLUTION_RULES: 86,
  WORLD_WIDTH: W, WORLD_HEIGHT: H, GRID_CELL_SIZE: 24,
  BODY_REPULSION_RADIUS_FACTOR: 1.65, OFFSPRING_PLACEMENT_CLEARANCE_RADIUS: 3,
};
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' vs ' + expected);
const point = (x, y, radius = 1) => ({ pos: { x, y }, prevPos: { x: x - 1, y: y + 0.5 }, radius });
function shape(...massPoints) {
  const [p1, p2] = massPoints;
  return {
    massPoints,
    springs: p2 ? [{ p1, p2, restLength: 15 }] : [],
    getAveragePosition: SoftBody.prototype.getAveragePosition,
  };
}

test('a newborn keeps one continuous pose, previous positions and buds when its center wraps', () => {
  const b = shape(point(-7, H - 6), point(3, H + 8));
  const hidden = point(-15, H + 3);
  b.maturation = { pending: [{ point: hidden }] };
  const result = fitBodyInsideWorld(b, settings);
  assert.deepEqual(result.translation, { x: W, y: -H });
  assert.deepEqual(b.massPoints, [point(W - 7, -6), point(W + 3, 8)]);
  assert.deepEqual(hidden, point(W - 15, 3));
  assert.equal(b.springs[0].restLength, 15);
  assert.equal(fitBodyInsideWorld(b, settings).adjusted, false);
});

test('direct siblings, delayed seeds and new growth reject a crossing even if all disks are clear', () => {
  const bridge = shape(point(W - 12, H - 1), point(W + 14, H - 1));
  const cross = shape(point(2, -11), point(2, 9));
  const space = createBirthSpace(settings);
  const crowd = [bridge], index = buildReproductionIndex(crowd, crowd, settings);
  const original = structuredClone(cross.massPoints);
  assert.equal(meshClear(cross, bridge), true);
  for (const lookup of [index, null]) for (const parent of [bridge, null]) {
    assert.equal(space.canPlace(cross, parent, crowd, lookup), false);
    assert.equal(space.canPlace(cross, parent, crowd, lookup, 30, 0), true);
  }
  space.reserve(bridge);
  assert.equal(space.canPlace(cross, null, [], null), false);
  assert.equal(space.clearReserved(14, -1, 1), false);
  assert.equal(space.clearReserved(14, -1, 1, 3), false);
  assert.equal(space.clearReserved(19, -1, 1, 3), true);
  const bud = shape(cross.massPoints[0]);
  bud.spatialGrid = [];
  const fits = () => clearGrowthSite(bud, bud.massPoints, 2, 9, 1, settings);
  assert.equal(fits(), true);
  bud.spatialGrid.growthSpace = space;
  assert.equal(fits(), false, 'pending sibling strut');
  bud.spatialGrid.growthSpace = createBirthSpace(settings);
  bud.spatialGrid.growthSpace.clearLiveLinks = (...args) => index.isBudClear(...args);
  assert.equal(fits(), false, 'live strut');
  delete bud.spatialGrid.growthSpace;
  bud.spatialGrid.push([{ bodyRef: bridge, pointRef: bridge.massPoints[0] }]);
  assert.equal(fits(), false, 'standalone growth with only a point grid');
  bridge.isUnstable = true;
  assert.equal(fits(), true);
  assert.deepEqual(cross.massPoints, original, 'a failed placement only measures geometry');
});

test('crossing checks cover the farther end of a long arm across the cut', () => {
  // The centroid at y=272.5 is closest in the image shifted up by 440.
  // Only the original image crosses the proposed branch near y=0.
  const arm = shape(point(200, -10), point(200, 290), point(200, 400), point(200, 410));
  for (let i = 2; i < arm.massPoints.length; i++)
    arm.springs.push({ p1: arm.massPoints[i - 1], p2: arm.massPoints[i] });
  const branch = shape(point(180, 0), point(220, 0));
  assert.equal(meshClear(branch, arm, 0, H), true);
  assert.equal(meshClear(branch, arm, 0, 0, settings), false);
});

test('moving, off-map and growing centers agree with independent nine-image occupancy and density', () => {
  const rng = mulberry32(302);
  const bodies = Array.from({ length: 80 }, () => {
    const x = rng() * W, y = rng() * H;
    return shape(point(x, y), point(x + 20 * rng(), y - 25 * rng()));
  });
  const index = buildReproductionIndex(bodies, bodies, settings), space = createBirthSpace(settings);
  const child = shape(point(-7, -2), point(7, 2));
  let accepted = 0, blocked = 0;
  for (let k = 0; k < 200; k++) {
    const j = k % bodies.length, parent = bodies[j];
    const x = k % 2 ? W - 8 + rng() * 16 : rng() * 25;
    const y = k % 3 ? H - 8 + rng() * 16 : rng() * H;
    parent.massPoints[0].pos = { x: x - 20, y: y + 14 };
    parent.massPoints[1].pos = { x: x + 30, y: y + 35 };
    parent.massPoints[1].radius = 1 + 4 * rng();
    index.refresh(j);
    const reach = k % 5 ? 80 : 900;
    let count = 0, clear = true;
    for (const b of bodies) {
      const c = b.getAveragePosition();
      let near = false;
      for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
        if ((c.x + dx - x) ** 2 + (c.y + dy - y) ** 2 <= reach ** 2) near = true;
        if (!clear) continue;
        const ax = x - dx, ay = y - dy;
        for (const p of child.massPoints) for (const q of b.massPoints) {
          const r = p.radius + q.radius;
          const d = Math.max(1.65 * r, r + (b === parent ? 0 : 3));
          if ((p.pos.x + ax - q.pos.x) ** 2 + (p.pos.y + ay - q.pos.y) ** 2 < d * d) clear = false;
        }
        if (!meshClear(child, b, ax, ay)) clear = false;
      }
      if (near && b !== parent) count++;
    }
    assert.equal(index.countNearby(parent, { x, y }, reach), count);
    assert.equal(space.canPlace(child, parent, bodies, index, x, y), clear);
    assert.equal(space.canPlace(child, parent, bodies, null, x, y), clear);
    if (clear) accepted++;
    else blocked++;
  }
  assert.ok(accepted && blocked);
});

const basin = async (t) => {
  const w = await createBasin({ seed: 231, rules: 86, scale: 1, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.fluid.reefs = null;
  return w;
};

test('a direct birth across a corner spends its own resources once at the wrapped site', async (t) => {
  const w = await basin(t);
  const p = w.population[0], c = p.getAveragePosition();
  p.translateBody(5 - c.x, 5 - c.y);
  w.population.splice(1);
  const index = buildReproductionIndex(w.population, w.population, config);
  p.creatureEnergy = p.currentMaxEnergy;
  p.canReproduce = true;
  p.failedReproductionCooldown = 0;
  p.numOffspring = 1;
  p.offspringSpawnRadius = 50;
  // Force a proposal at 225 degrees, then let the real constructor run.
  const first = [0, 0.625, 0.85], rng = mulberry32(6);
  const [child] = withRandomSource(() => first.shift() ?? rng(), () =>
    p.reproduce({ reproductionIndex: index, birthSpace: createBirthSpace(config) }));
  assert.equal(child.parentBodyId, p.id);
  assert.equal(p.reproductionEventsCompleted, 1);
  fitBodyInsideWorld(child, config);
  const { x, y } = child.getAveragePosition();
  const delta = 50 * (0.5 + 0.85 * 0.5) / Math.sqrt(2);
  close(x, W + 5 - delta);
  close(y, H + 5 - delta);
  const cell = Math.floor(y / w.fluid.scaleY) * w.fluid.size + Math.floor(x / w.fluid.scaleX);
  assert.equal(w.state.nutrientField[cell], Math.fround(1 - config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING));
  assert.equal(w.state.nutrientField.filter((v) => v < 1).length, 1);
});

test('a real resting embryo waits for the opposite corner to clear before germinating', async (t) => {
  const w = await basin(t);
  const [parent, blocker] = w.population;
  const embryo = withRandomSource(mulberry32(7), () => new SoftBody(-1, 380, 300, parent));
  w.dispersal.inherit(embryo, parent);
  embryo.creatureEnergy = 30;
  const m = { kind: 'seed', x: 0.01, y: 0.01, landed: true, readyAt: 0, age: 1, coat: 0.5 };
  restSeed(m, embryo, 86);
  const dormant = seedState(m);
  assert.notEqual(dormant, embryo);
  w.population.splice(0, w.population.length, blocker);
  w.dispersal.motes.push(m);
  const c = embryo.getAveragePosition(), q = blocker.massPoints[0].pos;
  const site = embryo.massPoints.find((p) => p.pos.x < c.x - 1 && p.pos.y < c.y - 1).pos;
  blocker.translateBody(site.x - c.x + m.x + W - q.x, site.y - c.y + m.y + H - q.y);
  assert.deepEqual(w.dispersal.step(DT, 1), []);
  assert.equal(seedState(m), dormant);
  assert.equal(w.state.nutrientField[0], 1);
  w.population.length = 0;
  m.readyAt = 0;
  const [child] = w.dispersal.step(DT, 1);
  assert.equal(w.dispersal.stats.germinated, 1);
  assert.ok(child.getMinX() < 0 && child.getMinY() < 0);
  close(child.getAveragePosition().x, m.x);
  close(child.getAveragePosition().y, m.y);
  assert.equal(w.state.nutrientField[0], Math.fround(1 - config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING));
});
