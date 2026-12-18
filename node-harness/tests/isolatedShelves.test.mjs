import { journeyPanel, seedStock } from '../../sim-server/public/observatory/journeyView.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { initializeEnvironmentMaps } from '../../sim-server/public/full-sim/js/engine/initWorld.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createRegions } from '../../sim-server/public/observatory/regions.mjs';
import { createBasin, dimensions } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { referenceBanks } from '../../sim-server/public/observatory/referenceBanks.mjs';

function geography(seed, scale, rules) {
  const { width, height, fieldSize: size } = dimensions(scale, rules, 'archipelago');
  const fluid = { size, scaleX: width / size, scaleY: height / size, periodic: true };
  const state = { fluidField: fluid };
  const cfg = {
    ...config,
    EVOLUTION_RULES: rules,
    WORLD_WIDTH: width,
    WORLD_HEIGHT: height,
    FLUID_GRID_SIZE_CONTROL: size,
  };
  const rng = mulberry32(seed);
  initializeEnvironmentMaps(state, { config: cfg, rng });
  const regions = createRegions({ state, config: cfg, rng, archipelago: true });
  const { lightField: light, nutrientField: nutrients, depthField: depth } = state;
  const banks = referenceBanks(fluid, light, nutrients);
  let rich = 0;
  for (let i = 0; i < depth.length; i++)
    if (nutrients[i] >= 0.58 && nutrients[i] * light[i] >= 0.13614) rich++;
  return { depth, regions, rich, banks, nextDraw: rng() };
}

test('grouped shelves keep individual banks, regional labels and currents while exposing more deep water', () => {
  const old = geography(7319, 8, 93),
    next = geography(7319, 8, 94);
  assert.deepEqual(next.regions.labels, old.regions.labels);
  assert.deepEqual(next.regions.currents, old.regions.currents);
  assert.equal(next.nextDraw, old.nextDraw);
  assert.equal(old.banks.count, 21);
  assert.equal(next.banks.count, 10);
  assert.ok(next.rich > 0.3 * old.rich && next.rich < 0.6 * old.rich);
  let shallow = 0,
    unchanged = 0;
  for (let i = 0; i < old.depth.length; i++) {
    assert.ok(next.depth[i] >= old.depth[i]);
    if (next.depth[i] < 0.4) {
      shallow++;
      if (next.depth[i] === old.depth[i]) unchanged++;
    }
  }
  assert.ok(shallow > 0 && unchanged > 0.95 * shallow);
  assert.deepEqual(geography(7319, 2, 94).depth, geography(7319, 2, 93).depth);
});

test('compact oceans retain four rich banks and a changing local ridge on both reference seeds', () => {
  for (const seed of [1321, 7319]) {
    const { banks, rich, depth, regions } = geography(seed, 4, 94);
    assert.equal(banks.count, 4);
    assert.ok(regions.seabed);
    assert.ok(rich > depth.length * 0.1);
    // Distant water must join across both seams as the same physical map.
    assert.equal(banks.bankAt(2400 + 50, 1760 + 10), banks.bankAt(50, 10));
  }
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const chunk of checkpointFrames(w)) h.update(chunk);
  return h.digest('hex');
}

test('an R94 save reconstructs the same shelves and moving ridges without spending the population stream', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 4, rules: 94, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  assert.equal(w.referenceBanks.count, 4);
  assert.equal(w.terrain.ridges, 1);
  w.step();
  const restored = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.deepEqual(restored.state.depthField, w.state.depthField);
  w.step();
  restored.step();
  assert.equal(await digest(restored), await digest(w));
  const initial = w.state.depthField.slice();
  for (const basin of [w, restored])
    basin.terrain.refresh({ habitat: 'archipelago', rules: 94, tick: 48000 }, true);
  assert.notDeepEqual(initial, w.state.depthField);
  assert.deepEqual(restored.state.depthField, w.state.depthField);
  assert.deepEqual(restored.terrain.nutrients, w.terrain.nutrients);
  assert.deepEqual(restored.terrain.light, w.terrain.light);
});

test('ridgeless Archipelago keeps exposure through a cold save, birth and journey display', async (t) => {
  const world = await createBasin({ seed: 11, scale: 1, rules: 94, habitat: 'archipelago', gpu: false });
  t.after(() => world.dispose());
  assert.equal(!!world.regions.seabed, false);
  while (world.tick < 307) world.step();
  const m = world.dispersal.motes.find((m) => m.kind === 'seed');
  assert.equal(m.landed, false);
  assert.equal(m.exposure, 0);
  const open = () => loadFrames(checkpointFrames(world), undefined, { gpu: false });
  for (const bad of [-1, 600, 601]) {
    m.exposure = bad;
    await assert.rejects(open(), /Invalid or incompatible/);
  }
  // Start midway through the allowance at a site where the actual route stays shallow.
  m.exposure = 245;
  const resumed = await open();
  t.after(() => resumed.dispose());
  assert.equal(await digest(resumed), await digest(world));
  for (const w of [world, resumed]) {
    while (w.tick < 673) w.step();
    assert.equal(w.living.get(16).observation.seedExposure, 245);
    const view = unpackDisplay(packView(w, 16).packet);
    assert.match(journeyPanel(view, view.living.get(16)), /Deep-water exposure[\s\S]*245\.0 \/ 600/);
    const { stats, stock } = view.dispersal;
    assert.equal(stats.germinated + stats.eatenSeeds + stock.afloat + stock.resting, stats.pollinated);
    assert.match(seedStock(view.dispersal), /fate-strip/);
    assert.doesNotMatch(
      seedStock({ stats: { ...stats, pollinated: stats.pollinated + 1 }, stock }),
      /fate-strip/,
    );
  }
  assert.equal(await digest(resumed), await digest(world));
});
