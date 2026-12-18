import test from 'node:test';
import assert from 'node:assert/strict';
import { budClear, meshClear } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { clearGrowthSite } from '../../sim-server/public/full-sim/js/engine/growthSites.mjs';

const config = {
  WORLD_WIDTH: 2400,
  WORLD_HEIGHT: 1760,
  GRID_CELL_SIZE: 24,
  GRID_COLS: 100,
  GRID_ROWS: 74,
  EVOLUTION_RULES: 69,
  BODY_REPULSION_RADIUS_FACTOR: 1.65,
};
const point = (x, y, radius = 1) => ({ pos: { x, y }, radius });
function limb(...massPoints) {
  return {
    massPoints,
    springs: massPoints.slice(1).map((p, i) => ({ p1: massPoints[i], p2: p })),
    getAveragePosition() {
      const axis = (k) => massPoints.reduce((s, p) => s + p.pos[k], 0) / massPoints.length;
      return { x: axis('x'), y: axis('y') };
    },
  };
}

test('a new tip cannot thread a branch through another animal at emergence', () => {
  // Cove #1096 at tick 958. The older #309 has not yet taken its turn.
  const parent = limb(point(1087.31983, 855.35429, 1.43583));
  const braced = limb(point(1090.19953, 858.89973, 1.59327), point(1087.772, 852.32901, 1.41314));
  const bud = [1089.57398, 855.3614, 0.47077];
  const grid = (parent.spatialGrid = Array.from({ length: config.GRID_COLS * config.GRID_ROWS }, () => []));
  for (const p of braced.massPoints)
    grid[Math.floor(p.pos.x / 24) + Math.floor(p.pos.y / 24) * config.GRID_COLS].push({
      pointRef: p,
      bodyRef: braced,
    });
  const clear = (cfg) => clearGrowthSite(parent, parent.massPoints, ...bud, cfg);
  assert.equal(clear({ ...config, EVOLUTION_RULES: 68 }), true);
  assert.equal(clear(config), false);
  const pop = [parent, braced],
    index = buildReproductionIndex(pop, pop, config);
  grid.growthSpace = { clearReserved: () => true, clearLiveLinks: index.isBudClear.bind(index) };
  assert.equal(clear(config), false);
  for (const q of braced.massPoints) q.pos.x += 12;
  index.refresh(1);
  assert.equal(clear(config), true);
});

test('whole spans block growth even when both endpoints are far outside the tip search', () => {
  const a = point(93, 150),
    b = point(115, 150);
  const brace = limb(point(100, 10), point(100, 490));
  const pop = [brace],
    idx = buildReproductionIndex(pop, pop, config);
  assert.equal(idx.isBudClear(null, [a, b], 120, 150, 1), false);
  assert.equal(idx.isBudClear(null, [b], 120, 150, 1), true);
  assert.equal(idx.isBudClear(brace, [a], 120, 150, 1), true);
  assert.equal(budClear(brace, [a], 98.75, 150, 1), false, 'the disk touches the strut');
  assert.equal(budClear(brace, [a], 98.6, 150, 1), true, 'the disk and branch clear the strut');
  brace.isUnstable = true;
  assert.equal(idx.isBudClear(null, [a], 120, 150, 1), true);
});

test('translated embryos test both sets of struts and disks without moving either body', () => {
  const a = limb(point(1, 7), point(19, 7)),
    b = limb(point(40, 41), point(40, 53));
  const snapshot = JSON.stringify([a, b]);
  assert.equal(meshClear(a, b), true);
  assert.equal(meshClear(a, b, 30, 40), false);
  assert.equal(meshClear(b, a, -30, -40), false);
  assert.equal(meshClear(a, b, 30, 47.25), false);
  assert.equal(meshClear(a, b, 30, 47.35), true);
  assert.equal(meshClear(a, limb(point(40, 47)), 30, 40), false);
  assert.equal(meshClear(limb(point(10, 7)), b, 30, 40), false);
  assert.equal(snapshot, JSON.stringify([a, b]));
});

test('the center index matches a full scan for long, growing and moving neighborhoods', () => {
  let seed = 492;
  const draw = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  const pop = Array.from({ length: 250 }, () => {
    const x = 2400 * draw(),
      y = 1760 * draw();
    return limb(
      point(x, y, 0.35 + draw()),
      point(x + 300 * draw() - 150, y + 80 * draw() - 40, 0.45 + draw()),
    );
  });
  const idx = buildReproductionIndex(pop, pop, config);
  let denied = 0;
  for (let i = 0; i < 1250; i++) {
    const k = Math.floor(draw() * pop.length),
      b = pop[k],
      p = b.massPoints[1];
    p.pos.x += 80 * draw() - 40;
    p.pos.y += 80 * draw() - 40;
    if (i % 10 === 0) {
      const q = point(p.pos.x + 35, p.pos.y - 11);
      b.massPoints.push(q);
      b.springs.push({ p1: p, p2: q });
    }
    idx.refresh(k);
    const x = 2400 * draw(),
      y = 1760 * draw(),
      r = 0.2 + draw() * 3;
    const anchors = [point(x + draw() * 120 - 60, y + draw() * 100 - 50)];
    const expected = pop.every(
      (o) => o === b || budClear(o, anchors, x, y, r, config.BODY_REPULSION_RADIUS_FACTOR),
    );
    if (!expected) denied++;
    assert.equal(idx.isBudClear(b, anchors, x, y, r), expected);
  }
  assert.ok(denied > 50 && denied < 1200);
});
