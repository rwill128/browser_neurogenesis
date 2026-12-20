import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { PLANKTON_RULES, looseStock } from '../../sim-server/public/full-sim/js/classes/plankton.mjs';
import { decodeParticles, encodeParticles } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} differs from ${b}`);

// Keep an intact founder and run just its physical contact pass. Place one
// grain within reach across a field boundary so mouth and food read different
// water. Exclude unrelated particles, other bodies, packing and upkeep.
async function bath(t, rules = PLANKTON_RULES) {
  const w = await createBasin({ seed: 11, habitat: 'archipelago', scale: 1, gpu: false, rules });
  t.after(() => w.dispose());
  const b = w.living.get(5), mouth = b.massPoints.find(p => p.nodeType === NodeType.EATER);
  const f = w.fluid, x = mouth.pos.x, y = Math.ceil(mouth.pos.y / f.scaleY) * f.scaleY + 0.05;
  const cell = (x, y) => f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
  const here = cell(x, mouth.pos.y), there = cell(x, y);
  assert.notEqual(here, there);
  Object.assign(b.surfaceGenes, { optimum: 0.125, breadth: 0, plasticity: 0, affinity: 0, packing: 0 });
  b.tunedDepth = 0.125;
  f.depthField.fill(0.875);
  const grid = [], bucket = Math.floor(x / config.GRID_CELL_SIZE) + config.GRID_COLS * Math.floor(y / config.GRID_CELL_SIZE);
  b.setSpatialGrid(grid);
  function grain(source) {
    w.state.nutrientField.fill(source);
    w.brush('feed', 30, 30);
    const p = w.state.particles.at(-1);
    Object.assign(p.pos, { x, y });
    return p;
  }
  function bite(p, { nutrient = 0.25, depth = 0.125, affinity = 0, room = 150 } = {}) {
    w.state.nutrientField[there] = nutrient;
    f.depthField[here] = depth;
    b.surfaceGenes.affinity = affinity;
    b.creatureEnergy = b.currentMaxEnergy - room;
    grid[bucket] = [{ type: 'particle', particleRef: p }];
    const start = b.energyGainedFromEating;
    b._finalizeUpdateAndCheckStability(DT);
    assert.equal(b.isUnstable, false);
    near(b.energyGainedFromEating - start, mouth.intakeLastTick);
    near(b.creatureEnergy - (b.currentMaxEnergy - room), mouth.intakeLastTick);
    return mouth.intakeLastTick;
  }
  return { grain, bite, copy: p => decodeParticles(encodeParticles([p]), w.state)[0] };
}

test('only R116 revalues an identical grain when the nutrient level at capture changes', async t => {
  for (const rules of [116, PLANKTON_RULES]) {
    const { grain, bite, copy } = await bath(t, rules);
    const p = grain(1.125), twin = copy(p);
    const poor = bite(p, { nutrient: 0.25 }), rich = bite(twin, { nutrient: 1.5 });
    assert.deepEqual([poor, rich], rules === 116 ? [15.5, 93] : [69.75, 69.75]);
    assert.ok(p.isEaten && twin.isEaten);
  }
});

test('the mouth still pays for pressure mismatch and high affinity can reduce yield from rich food', async t => {
  const { grain, bite } = await bath(t);
  const rich = 62 * 1.5;
  near(bite(grain(1.5)), rich);
  near(bite(grain(1.5), { depth: 0.875 }), rich * (0.35 + 0.65 / (1 + (0.75 / 0.32) ** 2)));
  near(bite(grain(1.5), { affinity: 1 }), rich * 1.12 / (0.33 + 1.5));
});

test('high uptake cannot extract more than the carried stock across partial and whole bites', async t => {
  const { grain, bite } = await bath(t);
  const p = grain(0.25), start = looseStock(p);
  assert.equal(start, 15.5);
  assert.equal(bite(p, { affinity: 1, room: 0 }), 0);
  assert.equal(looseStock(p), start);
  const paid = bite(p, { affinity: 1, room: start / 4 });
  assert.equal(paid, start / 4);
  assert.equal(p.foodFraction, 0.75);
  assert.equal(looseStock(p), start - paid);
  assert.equal(paid + bite(p, { affinity: 1, nutrient: 2 }), start);
  assert.equal(looseStock(p), 0);
  assert.equal(bite(p), 0);
});

test('partial detritus retains its concentration and does not lose the same share twice', async t => {
  const { grain, bite } = await bath(t);
  const scrap = grain(1);
  delete scrap.planktonEnergy;
  scrap.detritusEnergy = 93;
  assert.equal(bite(scrap, { room: 31 }), 31);
  near(looseStock(scrap), 62);
  near(bite(scrap, { affinity: 1 }), 62 * 1.12 / (0.33 + 1.5));
  assert.equal(looseStock(scrap), 0);
});
