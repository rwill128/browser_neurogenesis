#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin, habitats } from '../sim-server/public/observatory/world.mjs';

/** Hash the data that drives the viewer, excluding clocks and graphics resources. */
function checkpoint(world) {
  const { tick, population, births, deaths, maxGeneration, changed, fluid, state } = world;
  const hash = createHash('sha256');
  for (const b of population) {
    assert.strictEqual(world.living.get(b.id), b, `untracked body at tick ${tick}`);
    assert.ok(Number.isFinite(b.creatureEnergy), `non-finite energy in body ${b.id}`);
    const cells = b.massPoints.map((p) => {
      assert.ok(Number.isFinite(p.pos.x) && Number.isFinite(p.pos.y), `invalid cell in body ${b.id}`);
      return [p.pos.x, p.pos.y, p.nodeType];
    });
    hash.update(
      JSON.stringify([b.id, b.parentBodyId, b.lineageRootId, b.generation, b.creatureEnergy, cells]),
    );
  }
  for (const plane of [
    state.nutrientField,
    state.lightField,
    fluid.Vx,
    fluid.Vy,
    fluid.densityR,
    fluid.densityG,
    fluid.densityB,
  ]) {
    assert.ok(plane.every(Number.isFinite), `non-finite field at tick ${tick}`);
    hash.update(plane);
  }
  hash.update(JSON.stringify(state.particles.map((p) => [p.pos.x, p.pos.y, p.life])));
  const roots = new Set(population.map((b) => b.lineageRootId)).size;
  const mixes = new Set(population.map((b) => b.observation.cellMix)).size;
  // Use cumulative gross intake, including organisms removed before this checkpoint.
  const gains = state.globalEnergyGains;
  const diet = [gains.photosynthesis, gains.eating, gains.predation];
  for (const body of population) {
    diet[0] += body.energyGainedFromPhotosynthesis;
    diet[1] += body.energyGainedFromEating;
    diet[2] += body.energyGainedFromPredation;
  }
  const total = diet.reduce((sum, v) => sum + v);
  const intake = total > 0 ? diet.map((v) => Math.round((100 * v) / total)).join('/') : '—';
  return {
    tick,
    alive: population.length,
    roots,
    mixes,
    births,
    deaths,
    maxGeneration,
    changed,
    intake,
    hash: hash.digest('hex'),
  };
}

/** Run sequentially because the organism classes share a runtime configuration. */
export async function runBasin({ seed, habitat, steps, light }) {
  const world = await createBasin({ seed, habitat, gpu: false });
  try {
    if (light != null) world.controls.light = light;
    const startCount = world.population.length;
    const samples = [checkpoint(world)];
    let previous = new Map(world.living);
    for (const b of previous.values()) {
      assert.equal(b.generation, 0);
      assert.equal(b.lineageRootId, b.id);
      assert.equal(b.parentBodyId, null);
    }
    for (let i = 1; i <= steps; i++) {
      const { births, deaths } = world;
      world.step();
      if (births !== world.births || deaths !== world.deaths) {
        // A parent can die on the birth tick, so consult the prior population.
        for (const b of world.population) {
          if (previous.has(b.id)) continue;
          const parent = previous.get(b.parentBodyId) ?? b.seedParents?.[0];
          assert.ok(parent, `orphaned child ${b.id} at tick ${i}`);
          assert.equal(b.lineageRootId, parent.lineageRootId);
          const donor = b.seedParents?.[1];
          if (donor) {
            assert.equal(donor.id,b.pollenParentId);
            assert.equal(donor.lineageRootId,b.pollenRootId);
          }
          assert.equal(b.generation, Math.max(parent.generation,donor?.generation ?? 0) + 1);
        }
        previous = new Map(world.living);
      }
      assert.equal(world.living.size, world.population.length, `duplicate or stale ID at tick ${i}`);
      assert.equal(
        world.population.length,
        startCount + world.births - world.deaths,
        `unexplained spawn or death at tick ${i}`,
      );
      if (i % 300 === 0 || i === steps) samples.push(checkpoint(world));
    }
    return samples;
  } finally {
    world.dispose();
  }
}

// Importable by the shorter unit regression without parsing the test runner's arguments.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      seed: { type: 'string', default: '1321' },
      habitat: { type: 'string', default: 'basin' },
      steps: { type: 'string', default: '1200' },
      light: { type: 'string' },
    },
  });
  const seed = Number(values.seed);
  const steps = Number(values.steps);
  const { habitat } = values;
  const light = values.light == null ? undefined : Number(values.light);
  assert.ok(
    light == null || (Number.isFinite(light) && light >= 0 && light <= 200),
    'Light must be 0 to 200 percent',
  );
  assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Use an unsigned 32-bit seed');
  assert.ok(Number.isSafeInteger(steps) && steps > 0, 'Use a positive integer for --steps');
  assert.ok(Object.hasOwn(habitats, habitat), `Choose a habitat from ${Object.keys(habitats).join(', ')}`);

  const samples = await runBasin({ seed, habitat, steps, light });
  assert.deepEqual(await runBasin({ seed, habitat, steps, light }), samples, 'CPU replay diverged');
  console.log('Intake (%) in order of light, food and predation. Anatomy changes are counted under changed.');
  console.table(samples.map(({ hash, ...metrics }) => ({ ...metrics, digest: hash.slice(0, 12) })));
  console.log(`${habitats[habitat].name} matched across two CPU runs with seed ${seed} for ${steps} ticks.`);
}
