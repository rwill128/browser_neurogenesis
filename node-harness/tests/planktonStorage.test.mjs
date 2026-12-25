import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { groundAt } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { PLANKTON_RULES, looseStock } from '../../sim-server/public/full-sim/js/classes/plankton.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, habitat = 'archipelago', rules = PLANKTON_RULES) {
  const w = await createBasin({ seed: 11, scale: 1, habitat, rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

const stock = w => w.state.particles.map(p => [p.planktonEnergy, p.detritusEnergy, p.foodFraction, looseStock(p)]);

async function roundTrip(t, w) {
  const file = await new Response(saveStream(w)).blob();
  const load = captureReview => loadStream(file.stream(), undefined, { gpu: false, captureReview });
  const copy = await load();
  t.after(() => copy.dispose());
  assert.deepEqual(await load(stock), stock(w));
  assert.deepEqual(stock(copy), stock(w));
  assert.equal(await digest(copy), await digest(w));
  return copy;
}

test('initial and brush food carry the local stock from their own creation site across a save', async t => {
  const w = await basin(t), { fluid, state } = w;
  const { particles, nutrientField } = state;
  const check = p => {
    const i = fluid.IX(Math.floor(p.pos.x / fluid.scaleX), Math.floor(p.pos.y / fluid.scaleY));
    assert.equal(p.planktonEnergy, 62 * Math.max(0.1, Math.min(2, nutrientField[i])));
    assert.equal(Object.hasOwn(p, 'detritusEnergy'), false);
  };
  assert.ok(new Set(particles.map(p => p.planktonEnergy)).size > 1);
  particles.forEach(check);
  // Cross both seams. Depletion and the nutrient ceiling bound the stock.
  for (const [n, expected] of [[0, 6.2], [2, 124]]) {
    nutrientField.fill(n);
    const start = particles.length;
    w.brush('feed', 1, 1);
    assert.equal(particles.length, start + 15);
    assert.ok(particles.slice(start).every(p => p.planktonEnergy === expected));
  }
  nutrientField.fill(0.5);
  await roundTrip(t, w);
});

test('a real partial mouthful keeps the original whole-grain load and resumes exactly', async t => {
  const w = await basin(t), b = w.living.get(5);
  const mouth = b.massPoints.find(p => p.nodeType === NodeType.EATER);
  const [grain] = w.state.particles, initial = grain.planktonEnergy;
  w.state.particles.length = 1;
  grain.pos.copyFrom(mouth.pos);
  grain.vel.x = grain.vel.y = 0;
  b.creatureEnergy = b.currentMaxEnergy - 2;
  w.step();
  assert.ok(mouth.intakeLastTick > 0);
  assert.ok(grain.foodFraction > 0 && grain.foodFraction < 1);
  assert.equal(grain.planktonEnergy, initial);
  assert.equal(looseStock(grain), initial * grain.foodFraction);
  assert.equal(w.state.particles[0], grain);
  const copy = await roundTrip(t, w);
  for (let i = 0; i < 14; i++) { w.step(); copy.step(); }
  assert.equal(await digest(copy), await digest(w));
});

test('ambient inflow and recycled tissue in the same tick retain distinct whole and remaining quantities', async t => {
  const w = await basin(t, 'basin');
  const before = new Set(w.state.particles);
  w.state.nutrientField.fill(1.125);
  w.controls.food = 200;
  w.population[0]._markUnstable('test');
  w.step();
  const added = w.state.particles.filter(p => !before.has(p));
  const ambient = added.filter(p => p.detritusEnergy === undefined);
  assert.ok(ambient.length > 0 && ambient.every(p => p.planktonEnergy === 62 * 1.125));
  const scraps = added.filter(p => p.detritusEnergy !== undefined);
  assert.ok(scraps.length > 0 && scraps.every(p => !Object.hasOwn(p, 'planktonEnergy') && p.detritusEnergy > 0));
  const [scrap] = scraps, full = scrap.detritusEnergy;
  assert.equal(takeFood(scrap, full, 0, full / 2), full / 2);
  assert.equal(scrap.foodFraction, 0.5);
  assert.equal(looseStock(scrap), full / 2);
  await roundTrip(t, w);
});

test('restore and review reject missing, dual, out-of-range and wrong-version stock', async t => {
  const w = await basin(t), [grain] = w.state.particles;
  const reject = async world => {
    for (const captureReview of [undefined, v => v.tick])
      await assert.rejects(loadFrames(checkpointFrames(world), undefined, { gpu: false, captureReview }), /Invalid/);
  };
  for (const value of [undefined, null, '62', NaN, Infinity, 6.1999, 124.001]) {
    grain.planktonEnergy = value;
    await reject(w);
  }
  delete grain.planktonEnergy;
  await reject(w);
  grain.planktonEnergy = 62;
  grain.detritusEnergy = 20;
  await reject(w);
  delete grain.planktonEnergy;
  for (const value of [0, -1, Infinity, NaN, '1']) {
    grain.detritusEnergy = value;
    await reject(w);
  }
  grain.detritusEnergy = 1;
  grain.foodFraction = Number.MIN_VALUE;
  await reject(w);

  const old = await basin(t, 'basin', 116);
  old.brush('feed', 1, 1);
  old.step();
  assert.ok(old.state.particles.every(p => !Object.hasOwn(p, 'planktonEnergy')));
  const copy = await roundTrip(t, old);
  old.step();
  copy.step();
  assert.equal(await digest(copy), await digest(old));
  old.state.particles[0].planktonEnergy = 62;
  await reject(old);
});

for (const [habitat, rules, mass] of [['tidelands',204,1], ['tidelands',205,4], ['archipelago',205,1],
  ['tidelands',207,4], ['tidelands',208,3], ['archipelago',208,1]]) {
  test(`fresh food stock follows its source in ${habitat} under rules ${rules}`, async t => {
    const w = await basin(t, habitat, rules);
    const { particles, nutrientField } = w.state, f = w.fluid;
    assert.ok(particles.length);
    for (const p of particles) {
      const i = f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
      assert.equal(p.planktonEnergy, mass * 62 * Math.max(.1, Math.min(2, nutrientField[i])));
    }
    if (f.land) {
      const inland = particles.find(p => groundAt(f, p.pos.x, p.pos.y) >= .5);
      assert.equal(!!inland, rules >= 205);
      if (inland) {
        const { x, y } = inland.pos;
        inland.update(f.dt);
        assert.deepEqual([inland.pos.x, inland.pos.y], [x, y]);
      }
    }
    for (const n of [0,1,2]) {
      nutrientField.fill(n);
      const start = particles.length;
      w.brush('feed', 1, 1);
      assert.equal(particles.length, start + 15);
      for (const p of particles.slice(start)) assert.equal(p.planktonEnergy, mass * 62 * Math.max(.1,n));
    }
    const p = particles.at(-1);
    assert.equal(takeFood(p, p.planktonEnergy, 20, 27), 7);
    nutrientField.fill(.5);
    await roundTrip(t, w);
    for (const bad of [mass * 62 * .1 - .01, mass * 124 + .01]) {
      p.planktonEnergy = bad;
      await assert.rejects(loadFrames(checkpointFrames(w), undefined, {gpu:false}), /Invalid/);
    }
  });
}
