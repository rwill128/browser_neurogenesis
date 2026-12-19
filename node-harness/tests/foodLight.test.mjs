import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { particleDraws, planktonFlux } from '../../sim-server/public/observatory/foodLight.mjs';

const start = (rules, seed = 1321, scale = 4, habitat = 'archipelago') =>
  createBasin({ scale, seed, habitat, gpu: false, rules });

async function digest(world) {
  const hash = createHash('sha256');
  for await (const block of checkpointFrames(world)) hash.update(block);
  return hash.digest('hex');
}

test('the same banks and starting animals can encounter four combinations of food and sunlight', async t => {
  const old = await start(102), w = await start(103);
  t.after(() => { old.dispose(); w.dispose(); });
  assert.equal(old.regions.transmission, null);
  assert.deepEqual(old.state.lightField, old.checkpoint.baseLight);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  assert.deepEqual(w.state.depthField, old.state.depthField);
  assert.deepEqual(w.state.nutrientField, old.state.nutrientField);
  assert.deepEqual(w.checkpoint.baseLight, old.checkpoint.baseLight);
  assert.deepEqual(w.regions.currents, old.regions.currents);
  assert.deepEqual(w.regions.labels, old.regions.labels);
  assert.equal(w.referenceBanks.count, old.referenceBanks.count);
  assert.deepEqual(w.rocks, old.rocks);
  assert.equal(w.population.length, old.population.length);
  for (let i = 0; i < w.population.length; i++)
    assert.deepEqual(encodeBody(w.population[i]), encodeBody(old.population[i]));
  const { fluid, state } = w;
  const { nutrientField: nutrients, lightField: light, depthField: depth } = state;
  const flux = planktonFlux(w.seed, fluid, depth, nutrients);
  const n = fluid.size;
  const areas = [0, 0, 0, 0];
  let shelf = 0;
  for (let i = 0; i < depth.length; i++) {
    const p = flux((i % n + .5) * fluid.scaleX, (Math.floor(i / n) + .5) * fluid.scaleY);
    assert.ok(p >= 0 && p <= 1);
    assert.equal(light[i], Math.fround(old.state.lightField[i] * w.regions.transmission[i] / 255));
    if (depth[i] >= .82) assert.equal(p, 0);
    // Compare *within* high-nutrient, shallow habitat, excluding deep gaps.
    if (depth[i] > .35 || nutrients[i] < 1.2) continue;
    shelf++;
    if ((light[i] < .15 || light[i] > .5) && (p < .1 || p > .75))
      areas[Number(light[i] > .5) * 2 + Number(p > .75)]++;
  }
  assert.ok(shelf > 1000);
  for (const area of areas) assert.ok(area > shelf * .01, JSON.stringify({ areas, shelf }));
});

test('supply joins across both seams, follows changing depth and nutrients, and ignores light', async t => {
  const w = await start(103, 11, 1);
  t.after(() => w.dispose());
  const { fluid, state, width, height } = w;
  const z = state.depthField.fill(.2), n = w.checkpoint.baseNutrients.fill(1.6);
  const flux = planktonFlux(11, fluid, z, n);
  const p = flux(2, 2);
  assert.ok(p > 0);
  assert.ok(Math.abs(flux(width + 2, 2 - height) - p) < 1e-12);
  state.lightField.fill(0);
  assert.ok(state.ambientFood(2, 2, () => p / 2));
  state.lightField.fill(1);
  assert.ok(!state.ambientFood(2, 2, () => p));
  z[0] = .95;
  assert.equal(flux(2, 2), 0);
  const before = state.particles.length;
  w.brush('feed', 2, 2);
  assert.equal(state.particles.length, before + 15);
  z[0] = .2;
  n[0] = .2;
  assert.equal(flux(2, 2), 0);
});

test('rejecting a proposal cannot relocate a later one, including beyond the low tick word', () => {
  const batch = (tick, accept) => {
    const rng = particleDraws(42);
    rng.start(tick);
    const a = rng.next();
    for (let k = 0; k < (accept ? 7 : 3); k++) a();
    const b = rng.next();
    return Array.from({ length: 7 }, b);
  };
  assert.deepEqual(batch(130, true), batch(130, false));
  assert.notDeepEqual(batch(130, true), batch(2 ** 32 + 130, true));
});

test('saved shade, independent food proposals and ridge recovery agree through a terrain epoch', async t => {
  const w = await start(103);
  t.after(() => w.dispose());
  assert.ok(w.terrain?.ridges);
  w.controls.food = 73;
  w.brush('shade', 830, 650);
  while (w.tick < 239) w.step();
  assert.ok(w.checkpoint.emissionDebt > 0);
  const r = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.deepEqual(w.regions.transmission, r.regions.transmission);
  assert.equal(await digest(r), await digest(w));
  for (let i = 0; i < 15; i++) { w.step(); r.step(); }
  assert.equal(await digest(r), await digest(w));
});

test('other habitats keep their original maps and particles', async t => {
  const old = await start(102, 112, 1, 'basin'), w = await start(103, 112, 1, 'basin');
  t.after(() => { old.dispose(); w.dispose(); });
  assert.equal(w.regions.transmission, null);
  assert.deepEqual(w.state.lightField, old.state.lightField);
  assert.deepEqual(w.state.particles.map(p => p.walkKey), old.state.particles.map(p => p.walkKey));
});
