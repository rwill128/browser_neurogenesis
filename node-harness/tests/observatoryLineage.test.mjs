import test from 'node:test';
import assert from 'node:assert/strict';
import { RealWorld } from '../realWorld.mjs';
import { rebuildSpatialGrid, stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';

/** A small seeded world using the actual growth, physics and reproduction code. */
function createWorld() {
  return new RealWorld({
    world: { width: 1200, height: 800 }, dt: 0.001,
    creatures: 2, particles: 0, creatureCeiling: 12, creatureFloor: 7,
    configOverrides: {
      canCreaturesReproduceGlobally: true,
      REPRO_MIN_FERTILITY_SCALE: 1,
      FLUID_GRID_SIZE_CONTROL: 24,
      FLUID_STEP_EVERY_N_TICKS: 1,
      LANDSCAPE_DYE_EMITTERS_ENABLED: false,
      LANDSCAPE_VELOCITY_EMITTERS_ENABLED: false,
      REPRO_RESOURCE_MIN_NUTRIENT: 0,
      REPRO_RESOURCE_MIN_LIGHT: 0,
      GROWTH_ENABLED: false
    },
    stepBehavior: { allowReproduction: true, maintainCreatureFloor: true }
  }, 3);
}

/** Give the founders energy and room to reproduce on the first tick. */
function startFamilies(world) {
  for (const body of world.softBodyPopulation) {
    body.canReproduce = true;
    body.numOffspring = 2;
    body.creatureEnergy = body.currentMaxEnergy;
    body.reproductionEnergyThreshold = 1;
    body.offspringSpawnRadius = 150;
  }
  return world.step(world.config.dt);
}

test('siblings, unrelated offspring and immigrants draw unique IDs from one sequence', () => {
  const world = createWorld();
  world.worldState.nextSoftBodyId = 0; // Simulate a scenario with a stale allocator.
  const result = startFamilies(world);
  assert.equal(result.reproductionTelemetry.successfulParents, 2);
  assert.deepEqual(result.spawnTelemetry, { reproductionBirths: 4, floorSpawns: 1, totalSpawns: 5 });
  assert.deepEqual(world.softBodyPopulation.map(b => b.id), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(world.nextSoftBodyId, 7);
  for (const child of world.softBodyPopulation.slice(2, 6)) {
    assert.equal(child.generation, 1);
    assert.equal(child.lineageRootId, child.parentBodyId);
    assert.ok(child.parentBodyId === 0 || child.parentBodyId === 1);
  }
  const immigrant = world.softBodyPopulation[6];
  assert.equal(immigrant.birthOrigin, 'floor_spawn');
  assert.equal(immigrant.parentBodyId, null);
  assert.equal(immigrant.lineageRootId, immigrant.id);
});

test('round trip preserves founder zero, absent parents, live grid bindings and selection', () => {
  const world = createWorld();
  startFamilies(world);
  const child = world.softBodyPopulation.find(b => b.parentBodyId === 0);
  const snapshot = world.saveStateSnapshot();
  snapshot.selection = { selectedBodyId: child.id, selectedPointIndex: 0 };
  snapshot.world.nextSoftBodyId = 42; // Gaps from historical deaths must survive.
  world.loadStateSnapshot(JSON.parse(JSON.stringify(snapshot)));

  for (const body of world.softBodyPopulation) assert.equal(body.spatialGrid, world.spatialGrid);
  assert.equal(world.configViews.runtime.selectedInspectBody.id, child.id);
  assert.equal(world.configViews.runtime.selectedInspectBody.parentBodyId, 0);
  assert.equal(world.softBodyPopulation[0].parentBodyId, null);
  assert.equal(world.softBodyPopulation[6].ticksSinceLastReproduction, null);
  assert.equal(world.nextSoftBodyId, 42);
  world.softBodyPopulation[6].isUnstable = true;
  const removed = world.step(world.config.dt).removedBodies;
  const immigrant = removed.find(b => b.bodyId === 6);
  assert.equal(immigrant.parentBodyId, null);
  assert.equal(immigrant.ticksSinceLastReproduction, null);
  assert.equal(world.softBodyPopulation.at(-1).id, 42);
});

test('legacy saves repair reused IDs, reconnect generations and honor step zero', () => {
  const world = createWorld();
  const snapshot = world.saveStateSnapshot();
  const founder = snapshot.world.softBodies[0];
  // In the old format, each first child got the ID of its parent.
  for (const generation of [1, 2]) {
    const child = structuredClone(founder);
    Object.assign(child.state, { generation, parentBodyId: 0, birthOrigin: 'reproduction_offspring' });
    snapshot.world.softBodies.push(child);
  }
  snapshot.world.nextSoftBodyId = 1;
  world.worldState.simulationStep = 100;
  world.loadStateSnapshot(snapshot);
  assert.equal(world.worldState.simulationStep, 0);
  assert.deepEqual(world.softBodyPopulation.map(b => b.id), [0, 1, 2, 3]);
  assert.deepEqual(world.softBodyPopulation.map(b => b.parentBodyId), [null, null, 0, 2]);
  assert.deepEqual(world.softBodyPopulation.map(b => b.lineageRootId), [0, 1, 0, 0]);
  assert.equal(world.nextSoftBodyId, 4);
});

test('resuming a world does not reweight the growth genome', () => {
  const world = createWorld();
  world.configViews.runtime.GROWTH_ENABLED = true;
  const snapshot = JSON.parse(JSON.stringify(world.saveStateSnapshot()));
  world.loadStateSnapshot(snapshot);
  world.step(world.config.dt);
  const restored = world.softBodyPopulation.find(b => b.id === 0);
  assert.deepEqual(restored.growthGenome, snapshot.world.softBodies[0].state.growthGenome);
});

test('grid reuse clears both departed bodies and expired particles', () => {
  const world = createWorld();
  const state = world.worldState;
  const particle = { pos: { x: 1, y: 1 }, life: 1 };
  state.particles.push(particle);
  rebuildSpatialGrid(state, world.configViews);
  const occupied = state.spatialGrid.filter(cell => cell.length);
  assert.ok(state.spatialGrid[0].some(entry => entry.particleRef === particle));
  assert.ok(occupied.some(cell => cell.some(entry => entry.bodyRef)));
  particle.life = 0;
  state.softBodyPopulation.length = 0;
  rebuildSpatialGrid(state, world.configViews);
  assert.ok(occupied.every(cell => cell.length === 0));
  assert.ok(state.spatialGrid.every(cell => cell.length === 0));
});

test('saves restore the actual landscape and active tiles into a fresh world', () => {
  const world = createWorld();
  Object.assign(world.configViews.runtime, {
    LANDSCAPE_DYE_EMITTERS_ENABLED: true,
    LANDSCAPE_DYE_EMITTER_COUNT: 3,
    LANDSCAPE_VELOCITY_EMITTERS_ENABLED: true,
    LANDSCAPE_VELOCITY_EMITTER_COUNT: 2
  });
  world.step(world.config.dt);
  const saved = world.saveStateSnapshot();
  assert.equal(saved.world.landscapeDyeEmitters.length, 3);
  assert.equal(saved.world.landscapeVelocityEmitters.length, 2);
  assert.ok(saved.world.fluidField.carrierTiles.length);
  assert.ok(saved.world.fluidField.momentumTiles.length);
  const restored = createWorld();
  restored.loadStateSnapshot(JSON.parse(JSON.stringify(saved)));
  const resumed = restored.saveStateSnapshot();
  assert.deepEqual(resumed.world.landscapeDyeEmitters, saved.world.landscapeDyeEmitters);
  assert.deepEqual(resumed.world.landscapeVelocityEmitters, saved.world.landscapeVelocityEmitters);
  assert.deepEqual(resumed.world.fluidField.carrierTiles, saved.world.fluidField.carrierTiles);
  assert.deepEqual(resumed.world.fluidField.momentumTiles, saved.world.fluidField.momentumTiles);
  assert.deepEqual(resumed.rng, saved.rng);
});

test('fluid schedules progress without a caller-managed tick, including after restore', () => {
  const world = createWorld();
  const state = world.worldState;
  world.configViews.runtime.FLUID_STEP_EVERY_N_TICKS = 3;
  const ticks = [];
  // Observe the real solver without replacing its computations.
  const observe = () => {
    const fluid = state.fluidField;
    const step = fluid.step.bind(fluid);
    fluid.step = tick => { ticks.push(tick); return step(tick); };
  };
  observe();
  world.step(world.config.dt);
  world.step(world.config.dt);
  world.loadStateSnapshot(world.saveStateSnapshot());
  observe();
  for (let i = 0; i < 5; i++) world.step(world.config.dt);
  assert.deepEqual(ticks, [0, 3, 6]);
  assert.equal(state.fluidField.dt, world.config.dt * 3);
});

test('optional timing leaves the same seeded simulation and zeroes only timing results', () => {
  const run = captureStepTiming => {
    const world = createWorld();
    const result = stepWorld(world.worldState, world.config.dt, {
      configViews: world.configViews, rng: world.rand, captureStepTiming
    });
    return { result, state: world.saveStateSnapshot().world };
  };
  const profiled = run(true);
  const fast = run(false);
  assert.ok(Object.values(fast.result.stepTiming).every(ms => ms === 0));
  assert.deepEqual(fast.state, profiled.state);
});

test('compact death records preserve provenance and obey the viewer history limit', () => {
  const world = createWorld();
  for (const body of world.softBodyPopulation) {
    body.isUnstable = true;
    body.unstableReason = 'energy_depleted';
  }
  const result = stepWorld(world.worldState, world.config.dt, {
    configViews: world.configViews, rng: world.rand,
    captureRemovalDetails: false, maxRecentInstabilityDeaths: 1
  });
  assert.equal(result.removedCount, 2);
  assert.equal(world.worldState.instabilityTelemetry.recentDeaths.length, 1);
  assert.equal(world.worldState.instabilityTelemetry.totalRemoved, 2);
  for (const record of result.removedBodies) {
    assert.equal(record.bodyId, record.lineageRootId);
    assert.equal(record.parentBodyId, null);
    assert.equal(record.unstableReason, 'energy_depleted');
    assert.equal(record.hereditaryBlueprint, null);
    assert.equal(record.physiology, null);
  }
});
