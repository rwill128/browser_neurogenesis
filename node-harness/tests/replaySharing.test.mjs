import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { followSharing, replaySharing } from '../../scripts/replay-sharing.mjs';
import { MATERIAL_RATE } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' vs ' + b);
const choice = { id: 3, cell: 4 };

// These founders reach the same tile naturally at tick 12. Change only
// this tile's starting concentration in tests of limited or empty water.
async function fixture(t, rules = 120) {
  const w = await createBasin({ seed: 1321, scale: 1, rules, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 12; ++i) w.step();
  const f = w.fluid;
  const tileOf = p => f.IX(Math.floor(p.pos.x/f.scaleX), Math.floor(p.pos.y/f.scaleY));
  const point = w.living.get(3).massPoints[3], tile = tileOf(point);
  assert.equal(tileOf(w.living.get(4).massPoints[3]), tile);
  const save = async () => {
    const dir = await mkdtemp(join(tmpdir(), 'draw-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const source = join(dir, 'before.ngz');
    await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
    return source;
  };
  return { w, tile, point, save };
}

test('limited supply redistributes a fixed amount across a matched opening draw', async t => {
  const { w, tile, point, save } = await fixture(t);
  const stock = point.reclaim, price = w.state.spatialGrid.nutrientExchange.perUnit;
  w.state.nutrientField[tile] = .001;
  const available = w.state.nutrientField[tile], source = await save();
  const ticks = 3;
  w.step();
  const receipt = { ...w.living.get(4).lastExchange };
  w.step();
  w.step();
  const expect = await digest(w);
  const r = await replaySharing({ ...choice, source, ticks, expect });
  const { organic, drained } = r.arms;
  assert.equal(r.reference, expect);
  assert.equal(organic.end, expect);
  assert.notEqual(drained.end, expect);
  assert.equal(drained.removed, stock);
  assert.deepEqual(organic.animals[1].firstReceipt, receipt);
  assert.equal(organic.animals[1].energy.at(-1), w.living.get(4).creatureEnergy);
  for (const arm of [organic, drained]) {
    const { draw, cells, animals } = arm;
    assert.equal(draw.tile, tile);
    assert.equal(draw.available, available);
    assert.equal(draw.remaining, 0);
    near(draw.delivered * price, available);
    assert.deepEqual(cells.map(p => [p.id, p.cell]), [[3, 4], [4, 4]]);
    for (const p of cells) {
      assert.ok(!('renewalMaterial' in p || 'renewalWork' in p));
      assert.equal(p.nutrient, available);
      assert.equal(p.pricingNutrient, .1);
      near(p.requested + p.reused, DT);
      near(p.delivered, p.requested * available / (price * draw.demand));
      near(p.after, p.before - p.reused + p.captured - p.overflow);
      near(p.captured, .9 * p.trait * (p.reused + p.delivered));
      assert.ok(p.unmet > 0 && p.charged > 0);
    }
    assert.deepEqual(animals.map(a => a.energy.length), [ticks + 1, ticks + 1]);
  }
  near(r.effect.requestIncrease, organic.cells[0].reused);
  assert.equal(drained.cells[0].before, 0);
  assert.equal(drained.cells[0].reused, 0);
  assert.ok(drained.cells[0].after > 0);
  assert.equal(drained.cells[1].price, organic.cells[1].price);
  assert.equal(drained.cells[1].charged, organic.cells[1].charged);
  assert.equal(drained.cells[1].requested, organic.cells[1].requested);
  assert.equal(organic.animals[1].energy[1], drained.animals[1].energy[1]);
  assert.ok(r.effect.neighborDelivery > 0);
  near(r.effect.neighborDelivery, -r.effect.focalDelivery);
  near(r.effect.neighborDelivery, organic.cells[1].delivered - drained.cells[1].delivered);
  assert.deepEqual(r.effect.neighbors, [{ id: 4, delivery: r.effect.neighborDelivery }]);
});

test('R143 settlement separates renewal from basal reuse for the drained cell and its neighbor', async t => {
  const { w, tile, save } = await fixture(t, 143);
  const points = [3, 4].map(id => w.living.get(id).massPoints[3]);
  for (const p of points) p.maxAgeTicks = 16; // 12 ticks old at the opening draw
  w.state.nutrientField[tile] = .001;
  const source = await save();
  w.step();
  const r = await replaySharing({ ...choice, source, expect: await digest(w) });
  const { organic, drained } = r.arms;
  for (const [i, p] of organic.cells.entries()) {
    assert.ok(p.renewalMaterial > 0 && p.renewalWork > 0 && p.charged > p.renewalWork);
    near(p.renewalMaterial, DT * MATERIAL_RATE * points[i].renewalStep);
    near(p.renewalWork, w.living.get(p.id).energyCostFromRenewal);
    near(p.after, p.before - p.renewalMaterial - p.reused + p.captured - p.overflow);
  }
  assert.equal(drained.cells[0].renewalMaterial, 0);
  assert.equal(drained.cells[0].renewalWork, 0);
  assert.equal(drained.cells[1].renewalWork, organic.cells[1].renewalWork);
  near(r.effect.requestIncrease, organic.cells[0].reused);
  assert.ok(r.effect.neighborDelivery > 0);
});

test('an unconstrained draw leaves the neighbor fully supplied in both arms', async t => {
  const { save } = await fixture(t);
  const source = await save();
  const r = await replaySharing({ ...choice, source });
  assert.equal(r.ticks, 1);
  assert.equal(r.arms.organic.draw.share, 1);
  assert.equal(r.arms.drained.draw.share, 1);
  assert.ok(r.arms.organic.draw.remaining > r.arms.drained.draw.remaining);
  assert.ok(r.effect.requestIncrease > 0);
  assert.equal(r.effect.neighborDelivery, 0);
  assert.deepEqual(r.arms.organic.cells[1], r.arms.drained.cells[1]);
  await assert.rejects(replaySharing({ ...choice, source, expect: 'wrong' }), /reference digest/);
});

test('an empty tile still bills tissue that dies. Watching ends at opening settlement', async t => {
  const { w, tile } = await fixture(t);
  w.state.lightField.fill(0);
  w.state.nutrientField[tile] = 0;
  w.living.get(4).creatureEnergy = .0001;
  const grid = w.state.spatialGrid, step = w.step.bind(w);
  t.mock.method(w, 'step', () => {
    if (w.tick > 12) {
      for (const key of ['quoteMaintenance', 'observeRecycling', 'observeDraw']) assert.ok(!(key in grid));
      assert.equal(grid.nutrientExchange.watch, undefined);
      assert.equal(grid.nutrientExchange.observer, undefined);
    }
    step();
  });
  const row = await followSharing(w, { ...choice, ticks: 3 });
  assert.equal(w.tick, 15);
  assert.equal(row.draw.share, 0);
  assert.equal(row.draw.available, 0);
  assert.ok(row.cells.every(c => c.nutrient === 0 && c.pricingNutrient === .1));
  assert.equal(row.cells[1].delivered, 0);
  assert.ok(row.cells[1].charged > 0 && row.cells[1].reused > 0);
  assert.equal(row.animals[1].death, 13);
  assert.equal(row.animals[1].cause, 'energy_depleted');
  assert.deepEqual(row.animals[1].energy, [.0001, null]);
});

test('a debit between pricing and settlement changes only the concentration available at the draw', async t => {
  const { w, tile } = await fixture(t);
  w.state.nutrientField[tile] = .5;
  const pool = w.state.spatialGrid.nutrientExchange, finish = pool.finish.bind(pool);
  // Isolate timing without depending on where any offspring are admitted.
  t.mock.method(pool, 'finish', (field, dt) => {
    field[tile] -= .25;
    finish(field, dt);
  });
  const row = await followSharing(w, choice);
  assert.equal(row.draw.available, .25);
  assert.ok(row.cells.every(c => c.nutrient === .5 && c.pricingNutrient === .5));
});

test('reject unsuitable cells and incompatible observers without overwriting a hook', async t => {
  const { w, point } = await fixture(t);
  const attempt = options => followSharing(w, { ...choice, ...options });
  await assert.rejects(attempt({ id: 9999 }), /living animal/);
  await assert.rejects(attempt({ cell: 0 }), /one-based/);
  await assert.rejects(attempt({ ticks: 0 }), /positive tick/);
  const grid = w.state.spatialGrid, before = point.reclaim;
  grid.quoteMaintenance = () => 1;
  await assert.rejects(attempt({ drain: true }), /dedicated replay/);
  assert.equal(point.reclaim, before);
  assert.equal(grid.quoteMaintenance(), 1);
  delete grid.quoteMaintenance;
  point.reclaim = 0;
  await assert.rejects(attempt({}), /no opening stock/);
  point.reclaim = before;
  await assert.rejects(attempt({ cell: 1 }), /shared with a different/);
  for (const key of ['quoteMaintenance', 'observeRecycling', 'observeDraw']) assert.ok(!(key in grid));
  const old = await fixture(t, 119);
  await assert.rejects(followSharing(old.w, choice), /predates shared/);
});
