import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RealWorld } from '../realWorld.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { Particle } from '../../sim-server/public/full-sim/js/classes/Particle.js';

const dimensions = { WORLD_WIDTH: 2400, WORLD_HEIGHT: 1600, GRID_CELL_SIZE: 25 };
function body(x, y, radius) {
  return { x, y, blueprintRadius: radius, getAveragePosition() { return this; } };
}

test('density includes its edge, clearance accepts tangency and growth expands the search', () => {
  const parent = body(0, 0, 1000);
  const neighbor = body(30, 40, 10);
  const bodies = [parent, neighbor];
  const index = buildReproductionIndex(bodies, bodies, dimensions);
  assert.equal(index.countNearby(parent, parent, 50), 1);
  assert.equal(index.isSpotClear(parent, 0, 0, 35, 5), true);
  assert.equal(index.isSpotClear(parent, 0, 0, 35.0000001, 5), false);
  neighbor.x = 2500;
  neighbor.blueprintRadius = 2499;
  index.refresh(1);
  assert.equal(index.countNearby(parent, parent, 50), 0);
  assert.equal(index.isSpotClear(parent, -1, 40, 3, 0), false);
  neighbor.isUnstable = true;
  assert.equal(index.isSpotClear(parent, -1, 40, 3, 0), true);
});

test('moving centers and radii match the reference across shuffled slots and out-of-world queries', () => {
  const rand = mulberry32(79);
  const bodies = Array.from({ length: 512 }, () => body(rand() * 2400, rand() * 1600, rand() * 29));
  const order = bodies.slice().reverse();
  const index = buildReproductionIndex(bodies, order, dimensions);
  for (let slot = 0; slot < order.length; slot++) {
    const parent = order[slot];
    parent.x = rand() * 2700 - 150;
    parent.y = rand() * 1900 - 150;
    parent.blueprintRadius = rand() * 75;
    index.refresh(slot);
    const x = parent.x + rand() * 100, y = parent.y + rand() * 100;
    const radius = 1 + rand() * 360, child = rand() * 17, clearance = 2;
    let nearby = 0, clear = true;
    for (const other of bodies) {
      if (other === parent || other.isUnstable) continue;
      if ((parent.x - other.x) ** 2 + (parent.y - other.y) ** 2 <= radius ** 2) nearby++;
      if ((x - other.x) ** 2 + (y - other.y) ** 2 < (child + other.blueprintRadius + clearance) ** 2) clear = false;
    }
    assert.equal(index.countNearby(parent, parent, radius), nearby);
    assert.equal(index.isSpotClear(parent, x, y, child, clearance), clear);
    if (slot % 7 === 0) parent.isUnstable = true;
  }
});

/** Exercise the real birth constructor, viability gates and energy/field debits.
 * A staggered cohort of mature parents makes the comparison run across ticks. */
function replay(useReproductionIndex, mode, count = 132, ticks = 10) {
  const dt = 1 / 240;
  const width = Math.round(800 * Math.sqrt(count / 132));
  const world = new RealWorld({
    world: { width, height: width }, dt, creatures: count, creatureCeiling: count * 3,
    particles: 16, configOverrides: {
      canCreaturesReproduceGlobally: true, FLUID_GRID_SIZE_CONTROL: 24,
      GRID_CELL_SIZE: 35, REPRO_LOCAL_DENSITY_RADIUS: 135,
      REPRO_FERTILITY_LOCAL_SOFT_NEIGHBORS: 5, REPRO_FERTILITY_LOCAL_HARD_NEIGHBORS: 16,
      REPRO_RESOURCE_MIN_NUTRIENT: 0.05, REPRO_RESOURCE_MIN_LIGHT: 0,
      OFFSPRING_PLACEMENT_CLEARANCE_RADIUS: 8, OFFSPRING_PLACEMENT_ATTEMPTS: 3,
      GROWTH_ENABLED: true, EDGE_LENGTH_TELEMETRY_ENABLED: false,
    },
  }, 739);
  for (const b of world.softBodyPopulation) {
    b.canReproduce = true;
    b.creatureEnergy = b.currentMaxEnergy;
    b.reproductionEnergyThreshold = 1;
    b.failedReproductionCooldown = b.id % 5;
    b.numOffspring = 2;
  }
  const snapshots = [], telemetry = [];
  let elapsed = 0, births = 0, blocked = 0;
  for (let tick = 1; tick <= ticks; tick++) {
    const start = performance.now();
    const result = stepWorld(world.worldState, dt, {
      config, rng: world.rand, ParticleClass: Particle, captureStepTiming: false,
      maintainCreatureFloor: false, maintainParticleFloor: false,
      useReproductionIndex, creatureExecutionMode: mode, creatureShuffleWithinIsland: true,
    });
    elapsed += performance.now() - start;
    births += result.spawnTelemetry.reproductionBirths;
    blocked += result.reproductionTelemetry.attemptsWithoutBirths;
    telemetry.push(result.reproductionTelemetry);
    if (count > 512 && tick === ticks) {
      // Avoid a second copy of a multi-thousand-body world in the stress run.
      const points = world.softBodyPopulation.map(b => [
        b.id, b.parentBodyId, b.creatureEnergy, b.blueprintRadius,
        b.massPoints.map(p => [p.pos.x, p.pos.y, p.nodeType]),
      ]);
      snapshots.push(createHash('sha256').update(JSON.stringify([world.rand.getState(), points])).digest('hex'));
    } else if (count <= 512 && (tick === 1 || tick === 5 || tick === ticks)) {
      // Hash every serializable field, including grown geometry, brains, RNG
      // and fluid buffers, without retaining large reference snapshots.
      const { world: state, rng } = world.saveStateSnapshot();
      snapshots.push(createHash('sha256').update(JSON.stringify({ state, rng })).digest('hex'));
    }
  }
  assert.ok(births > 0 && blocked > 0, 'scenario must exercise both acceptance and rejection');
  return { snapshots, telemetry, births, elapsed };
}

for (const mode of ['legacy_reverse', 'islands_shuffled']) {
  test('indexed and linear births preserve the full seeded trajectory in ' + mode, () => {
    const reference = replay(false, mode);
    const indexed = replay(undefined, mode);
    assert.deepEqual(indexed.snapshots, reference.snapshots);
    assert.deepEqual(indexed.telemetry, reference.telemetry);
  });
}

// BENCH_REPRODUCTION_INDEX=1 node --test node-harness/tests/reproductionIndex.test.mjs
// Time full steps under sustained birth pressure, excluding setup and hashing.
if (process.env.BENCH_REPRODUCTION_INDEX === '1') {
  test('large indexed birth workload matches the linear control', () => {
    for (const size of [1600, 3200]) {
      const indexed = replay(true, 'legacy_reverse', size, 6);
      const reference = replay(false, 'legacy_reverse', size, 6);
      assert.deepEqual(indexed.snapshots, reference.snapshots);
      assert.deepEqual(indexed.telemetry, reference.telemetry);
      console.log({ size, births: indexed.births, indexedMs: indexed.elapsed, linearMs: reference.elapsed });
    }
  });
}
