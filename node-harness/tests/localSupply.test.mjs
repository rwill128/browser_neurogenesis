import assert from 'node:assert/strict';
import test from 'node:test';
import { radii, sampleSupply } from '../../sim-server/public/observatory/localSupply.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function scene(width = 211, height = 155, size = 24) {
  const cols = Math.ceil(width / size);
  const grid = Array.from({ length: cols * Math.ceil(height / size) }, () => [{ pointRef: {} }]);
  grid.pointCounts = new Uint32Array(grid.length).fill(1);
  grid.stationaryFoodCellSize = size;
  const particles = [];
  const w = { width, height, state: { spatialGrid: grid, particles } };
  function add(x, y, stock) {
    const p = { pos: { x, y }, life: 1, radius: 2, ...stock };
    particles.push(p);
    grid[Math.floor(y / size) * cols + Math.floor(x / size)].push({ particleRef: p });
    return p;
  }
  return { w, add };
}

test('remaining stock uses inclusive center distances across both short seam bins', () => {
  assert.deepEqual(radii, [12, 24, 48]);
  const { w, add } = scene();
  const a = add(210, 154, { planktonEnergy: 24, foodFraction: .25 });
  const b = add(11, 154, { detritusEnergy: 5, foodFraction: .125 });
  const c = add(210, 23, { planktonEnergy: 4, life: .1 });
  const d = add(47, 154, { planktonEnergy: 3 });
  add(47.01, 154, { planktonEnergy: 99 }); // Rim intersects, center outside.
  add(210, 154, { life: 0 });
  add(210, 154, { isEaten: true });
  w.state.spatialGrid[0].push({ seedRef: { x: 0, y: 0, creatureEnergy: 90 } });
  w.state.particles.push({ life: 1, pos: a.pos, detritusEnergy: 200 }); // Emitted after indexing.
  const visited = [], runs = [];
  const sample = sampleSupply(w, -1, -1, runs, 24, (p, energy) => visited.push([p, energy]));
  assert.deepEqual(sample, { x: -1, y: -1, stock: [11, 15, 18], counts: [2, 3, 4] });
  assert.equal(visited.length, 4);
  assert.deepEqual(new Map(visited), new Map([[a, 6], [b, 5], [c, 4], [d, 3]]));
  a.foodFraction = .125;
  b.isEaten = true;
  assert.deepEqual(sampleSupply(w, 210, 154, runs, 24).stock, [3, 7, 10]);
  assert.deepEqual(sample.stock, [11, 15, 18]);
});

test('periodic queries agree with an independent scan, including circles wider than the map', () => {
  let seed = 171;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const runs = [];
  for (const [width, height, size] of [[211, 155, 24], [76, 91, 9], [32, 21, 12]]) {
    const { w, add } = scene(width, height, size);
    for (let i = 1; i <= 200; i++)
      add(random() * width, random() * height, i % 2 ?
        { planktonEnergy: i, foodFraction: .5 } : { detritusEnergy: i });
    const delta = (d, span) => d - span * Math.round(d / span);
    for (let j = 0; j < 40; j++) {
      const x = (random() * 3 - 1) * width, y = (random() * 3 - 1) * height;
      const stock = [0, 0, 0], counts = [0, 0, 0];
      for (const p of w.state.particles) {
        const d = Math.hypot(delta(p.pos.x - x, width), delta(p.pos.y - y, height));
        for (let i = 0; i < radii.length; i++) if (d <= radii[i]) {
          counts[i]++;
          stock[i] += p.detritusEnergy ?? p.planktonEnergy * .5;
        }
      }
      const visited = new Set();
      const sample = sampleSupply(w, x, y, runs, size, p => visited.add(p));
      assert.deepEqual(sample, { x, y, stock, counts });
      assert.equal(visited.size, counts[2]);
    }
  }
});

test('missing, nonpositive and nonfinite live stock fail rather than estimating a yield', () => {
  for (const value of [undefined, -1, 0, Infinity, NaN]) {
    const { w, add } = scene();
    add(40, 10, { planktonEnergy: value });
    assert.throws(() => sampleSupply(w, 10, 10, [], 24), /stock/);
  }
});

test('a real feeding pass uses the active grid and rejects sampling after particle movement', async t => {
  const w = await createBasin({ scale: 1, seed: 4, habitat: 'archipelago', rules: 138, gpu: false });
  t.after(() => w.dispose());
  const grid = w.state.spatialGrid;
  let passes = 0;
  grid.observeFood = {
    sight() {}, bite() {},
    feeding(b) {
      const { x, y } = b.getAveragePosition();
      const { counts, stock } = sampleSupply(w, x, y);
      assert.ok(counts[0] <= counts[1] && counts[1] <= counts[2]);
      assert.ok(stock[0] <= stock[1] && stock[1] <= stock[2]);
      passes++;
    },
  };
  w.step();
  assert.ok(passes > 0);
  assert.throws(() => sampleSupply(w, 0, 0), /active feeding grid/);
});
