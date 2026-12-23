import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import {
  browserScales,
  createBasin,
  dimensions,
  DEFAULT_HABITAT,
  habitats,
  maxBrowserScale,
} from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { spawnParticle } from '../../sim-server/public/full-sim/js/engine/initWorld.mjs';
import { Particle } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { parseOptions } from '../../scripts/run-world.mjs';

test('an Archipelago trades starting density for space, keeping cell spacing and biological controls', () => {
  const { name, ...archipelago } = habitats.archipelago;
  assert.deepEqual({ ...archipelago, name: habitats.basin.name }, habitats.basin);
  assert.equal(name, 'Archipelago');
  assert.throws(() => dimensions(8, 76, 'archipelago'));
  for (const scale of browserScales('archipelago')) {
    const island = dimensions(scale, 77, 'archipelago');
    const basin = dimensions(scale, 76);
    assert.deepEqual({ ...island, founders: island.founders * 4 }, basin);
  }
  assert.equal(maxBrowserScale('basin'), 16);
  for (const habitat of ['archipelago', 'tidelands']) {
    assert.equal(maxBrowserScale(habitat), 32);
    assert.equal(dimensions(32, undefined, habitat).founders, 11264);
  }
  const args = ['--webgpu', '--scale', '24', '--out', '.', '--ticks', '1'];
  assert.equal(DEFAULT_HABITAT, 'tidelands');
  assert.equal(parseOptions(args).habitat, DEFAULT_HABITAT);
  assert.throws(() => parseOptions([...args, '--habitat', 'basin']), /scale/);
  assert.equal(parseOptions([...args, '--habitat', 'archipelago']).scale, 24);
});

// Wrapped four-neighbour connectivity on the actual simulation lattice. A component
// is a property of a thresholded field, not a prediction of where bodies live.
function components(world, eligible) {
  const { lightField, nutrientField } = world.state;
  const n = world.fluid.size;
  const available = new Uint8Array(n * n);
  const queue = new Int32Array(n * n);
  const sizes = [];
  for (let i = 0; i < available.length; i++) available[i] = eligible(lightField[i], nutrientField[i]);
  let tail;
  function visit(i) {
    if (!available[i]) return;
    available[i] = 0;
    queue[tail++] = i;
  }
  for (let i = 0; i < available.length; i++) {
    if (!available[i]) continue;
    tail = 0;
    visit(i);
    for (let head = 0; head < tail; head++) {
      const j = queue[head];
      visit(j % n ? j - 1 : j + n - 1);
      visit(j % n < n - 1 ? j + 1 : j + 1 - n);
      visit((j + n * n - n) % (n * n));
      visit((j + n) % (n * n));
    }
    sizes.push(tail);
  }
  return sizes.sort((a, b) => b - a);
}

test('a sparser world has extensive poor water, distinct banks and partial links through marginal conditions', async (t) => {
  const world = await createBasin({ seed: 7319, scale: 8, habitat: 'archipelago', gpu: false, rules: 92 });
  t.after(() => world.dispose());
  const { state, fluid } = world;
  const sites = fluid.size ** 2;
  assert.equal(world.population.length, 704);
  const poor = components(world, (light, nutrients) => light < 0.02 && nutrients < 0.4);
  const banks = components(world, (light, nutrients) => nutrients >= 0.58 && light * nutrients >= 0.14);
  const possible = components(world, (_, nutrients) => nutrients >= 0.58);
  assert.ok(poor[0] > sites * 0.2);
  assert.ok(banks[4] > sites * 0.01);
  assert.ok(possible[0] > 1.5 * banks[0] && possible[0] < sites * 0.3);
  // Check both ends of the source distribution and verify that starting
  // life reaches deep water without being screened by the food source.
  const ix = ({ x, y }) => fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
  const deep = (i) => state.nutrientField[i] <= 0.22;
  assert.ok(world.population.some((body) => deep(ix(body.getAveragePosition()))));
  assert.ok(state.particles.length > 1000 && state.particles.length < world.particles / 2);
  assert.ok(state.particles.every((particle) => !deep(ix(particle.pos))));
  const i = state.nutrientField.findIndex((deepValue) => deepValue <= 0.22);
  const x = ((i % fluid.size) + 0.5) * fluid.scaleX;
  const y = (Math.floor(i / fluid.size) + 0.5) * fluid.scaleY;
  const count = state.particles.length;
  const draws = [x / world.width, y / world.height, 0];
  spawnParticle(state, { WORLD_WIDTH: world.width, WORLD_HEIGHT: world.height }, Particle, () =>
    draws.shift(),
  );
  assert.equal(state.particles.length, count);
  world.brush('feed', x, y);
  assert.equal(state.particles.length, count + 15);
});

test('archipelago shelves, currents, depleted fields and subsequent food proposals survive a save', async (t) => {
  const original = await createBasin({ seed: 41, scale: 2, habitat: 'archipelago', gpu: false });
  t.after(() => original.dispose());
  original.brush('shade', 122, 250);
  for (let i = 0; i < 25; i++) original.step();
  const save = (world) => new Response(saveStream(world)).blob();
  const file = await save(original);
  const advance = async (world) => {
    for (let i = 0; i < 30; i++) world.step();
    return gunzipSync(await (await save(world)).arrayBuffer());
  };
  const expected = await advance(original);
  const restored = await loadStream(file.stream(), undefined, { maxScale: maxBrowserScale });
  t.after(() => restored.dispose());
  assert.equal(restored.habitat, 'archipelago');
  assert.deepEqual(restored.state.depthField, original.state.depthField);
  assert.deepEqual(restored.regions.labels, original.regions.labels);
  assert.deepEqual(restored.regions.currents, original.regions.currents);
  assert.equal(Buffer.compare(await advance(restored), expected), 0);
});

test('a 4× Archipelago has several banks at the same starting density as its old single-bank seed', async () => {
  for (const [seed, rules] of [[1321, 77], [1321, 78], [7319, 78]]) {
    const w = await createBasin({ seed, scale: 4, rules, habitat: 'archipelago', gpu: false });
    try {
      const sites = w.fluid.size ** 2;
      const major = (lightSupply) => components(w, (l, n) => n >= 0.58 && l * n >= lightSupply)
        .filter((size) => size * w.fluid.scaleX * w.fluid.scaleY >= 40000);
      const banks = major(0.13614);
      assert.equal(w.founders, 176);
      if (rules === 77) {
        assert.equal(banks.length, 1);
        assert.ok(banks[0] > sites / 3);
        continue;
      }
      assert.ok(banks.length >= 4);
      const rich = banks.reduce((sum, size) => sum + size, 0);
      assert.ok(rich > sites / 10 && rich < sites / 4);
      assert.ok(banks[0] < rich / 2);
      const poor = components(w, (l, n) => l <= 0.10 && n < 0.30);
      assert.ok(poor.reduce((sum, size) => sum + size, 0) > sites / 2);
      // A less demanding population could bridge some gaps in seed 7319.
      // Neither screen is consulted by any organism.
      if (seed === 7319) assert.ok(major(0.067).length < banks.length);
    } finally {
      w.dispose();
    }
  }
});
