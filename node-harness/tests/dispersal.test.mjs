import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { compatibility, createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';

function position(body, x, y) {
  const p = body.massPoints[0].pos;
  body.translateBody(x - p.x, y - p.y);
}

// Two actual spring bodies with a controlled affinity and reproductive clock.
// Hold body positions fixed to isolate water transport and substrate effects.
async function pair(t) {
  const world = await createBasin({ seed: 1321, gpu: false });
  t.after(() => world.dispose());
  const { population, state, fluid } = world;
  // Choose a pair with no passive solar uptake, independent of generated order.
  const pair = population.filter(b=>b.massPoints.every(p=>p.nodeType!==NodeType.PHOTOSYNTHETIC)).slice(0,2);
  population.splice(0,population.length,...pair);
  for(let i=0;i<2;i++) population[i].id=population[i].lineageRootId=i;
  fluid.reefs = null; // isolate the reproductive gate from rock occupancy

  const [father, mother] = population;
  const system = createDispersal({ state, config, rng: mulberry32(97) });
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  for (const body of population) {
    assert.ok(body.massPoints.every(p => p.nodeType !== NodeType.PHOTOSYNTHETIC));
    body.creatureEnergy = body.currentMaxEnergy;
    body.ticksSinceBirth = Math.ceil(0.6 * body.effectiveReproductionCooldown);
    body.dispersalGenes = { allocation: 0, affinity: 0.02, tolerance: 0.25, dormancy: 0.2 };
  }
  father.dispersalGenes.allocation = 1;
  father.dispersalGenes.dormancy = 0.8;
  father.generation = 4;
  mother.generation = 2;
  father.reproductionCooldownGene = 220;
  mother.reproductionCooldownGene = 100;
  position(father, 300, 220);
  position(mother, 80, 110);
  rebuildSpatialGrid(state, config);
  state.nutrientField.fill(1);
  state.lightField.fill(1);
  fluid.Vx.fill(0);
  fluid.Vy.fill(0);
  const initial = father.creatureEnergy;
  for (let t = 0; t < 600 && !system.motes.length; t++) system.step(DT, 1);
  assert.equal(system.stats.released, 1);
  const pollen = system.motes[0];
  assert.equal(pollen.kind, 'pollen');
  assert.ok(pollen.energy > 0 && pollen.energy < initial - father.creatureEnergy);
  assert.equal(pollen.donor.record.id, 0);
  father.ticksSinceBirth = 0;
  return { system, state, fluid, population, father, mother, pollen, initial };
}

function pollinate({ system, population, state, mother, pollen }) {
  population.shift(); // donor has died before contact
  position(mother, pollen.x, pollen.y);
  rebuildSpatialGrid(state, config);
  assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.stats.pollinated, 1);
  assert.equal(system.motes.length, 1);
  const seed = system.motes[0];
  assert.equal(seed.kind, 'seed');
  assert.ok(seed.embryo instanceof SoftBody);
  assert.equal(mother.ticksSinceBirth, 0);
  assert.equal(mother.canReproduce, false);
  assert.equal(mother.reproductionEventsCompleted, 1);
  return seed;
}

test('matching is continuous through the hue seam and unrelated to species names', () => {
  const receiver = { affinity: 0.98, tolerance: 0.2 };
  const match = affinity => compatibility(receiver, { affinity, tolerance: 0.2 });
  assert.equal(match(0.98), 1);
  assert.ok(match(0.02) > match(0.12) && match(0.12) > 0);
  assert.equal(match(0.48), 0);
});

test('a paid pollen genome is detached from its donor and entrains in sampled water', async t => {
  const { system, fluid, pollen, father, mother, state } = await pair(t);
  const original = pollen.donor.genome.blueprintPoints[0].radius;
  father.blueprintPoints[0].radius += 2;
  assert.equal(pollen.donor.genome.blueprintPoints[0].radius, original);
  father.dispersalGenes.allocation = 0;
  father.ticksSinceBirth = father.effectiveReproductionCooldown;
  mother.dispersalGenes.affinity = 0.52;
  position(mother, pollen.x, pollen.y);
  rebuildSpatialGrid(state, config);
  pollen.vx = pollen.vy = 0;
  const { x, y } = pollen;
  system.step(DT, 1);
  assert.equal(system.stats.pollinated, 0, 'selfing and incompatible receivers are excluded');
  assert.equal(pollen.x, x);
  fluid.Vx.fill(0.35);
  for (let i = 0; i < 60; i++) system.step(DT, 1);
  assert.ok(pollen.x > x + 10);
  assert.equal(pollen.y, y);
  while (pollen.life > 0) system.step(DT, 1);
  assert.equal(system.stats.expiredPollen, 1);
  assert.equal(system.motes.length, 0);
});

test('a fixed biparental embryo survives both parents, settles and spends local resources exactly once', async t => {
  const fixture = await pair(t);
  const { system, population, state, mother, pollen, fluid } = fixture;
  const initial = mother.creatureEnergy;
  const seed = pollinate(fixture);
  const child = seed.embryo;
  assert.ok(child.creatureEnergy < initial - mother.creatureEnergy + pollen.energy);
  assert.equal(child.parentBodyId, mother.id);
  assert.equal(child.pollenParentId, 0);
  assert.deepEqual(child.seedParents.map(p => p.id), [1, 0]);
  assert.equal(child.pollenRootId, 0);
  assert.equal(child.lineageRootId, 1);
  assert.equal(child.generation, 5);
  assert.ok(child.dispersalGenes.dormancy > 0.2 && child.dispersalGenes.dormancy < 0.8);
  assert.ok(child.reproductionCooldownGene > 100 && child.reproductionCooldownGene < 220);
  assert.ok(child._evaluateBlueprintViability().ok);
  const reserve = child.creatureEnergy;
  population.length = 0;
  rebuildSpatialGrid(state, config);
  while (!seed.landed) assert.deepEqual(system.step(DT, 1), []);
  const { x, y } = seed;
  const i = fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
  state.lightField[i] = 0;
  fluid.Vx.fill(1);
  for (let j = 0; j < 400; j++) assert.deepEqual(system.step(DT, 1), []);
  assert.equal(seed.x, x);
  assert.equal(seed.y, y);
  assert.equal(seed.embryo, child);
  state.lightField[i] = 1;
  state.nutrientField[i] = 0;
  for (let j = 0; j < 30; j++) assert.deepEqual(system.step(DT, 1), []);
  state.nutrientField[i] = 1;
  for (let j = 0; j < 30; j++) assert.deepEqual(system.step(DT, 0), []);
  assert.equal(state.nutrientField[i], 1);
  const queue = system.step(DT, 1);
  assert.equal(queue.length, 1);
  assert.equal(queue[0], child);
  assert.equal(child.id, -1, 'the shared admission queue assigns the final ID');
  assert.ok(child.creatureEnergy < reserve);
  assert.ok(Math.abs(child.getAveragePosition().x - x) < 1e-6);
  assert.ok(Math.abs(child.getAveragePosition().y - y) < 1e-6);
  assert.ok(state.nutrientField[i] < 1 && state.lightField[i] < 1);
  assert.equal(child.spatialGrid, state.spatialGrid);
  assert.equal(child.particles, state.particles);
  assert.equal(system.stats.germinated, 1);
  assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.motes.length, 0);
});

test('a crowded landing expires without resource debit or artificial restocking', async t => {
  const fixture = await pair(t);
  const { system, mother, state, population } = fixture;
  const seed = pollinate(fixture);
  while (!seed.landed) system.step(DT, 1);
  position(mother, seed.x, seed.y);
  rebuildSpatialGrid(state, config);
  while (seed.life > 0) assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.stats.expiredSeeds, 1);
  assert.equal(system.stats.germinated, 0);
  assert.ok(state.nutrientField.every(x => x === 1));
  population.length = 0;
  rebuildSpatialGrid(state, config);
  for (let i = 0; i < 120; i++) assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.motes.length, 0);
});

test('seeded fertilization replays and direct offspring inherit the dispersal traits', async t => {
  async function run() {
    const fixture = await pair(t);
    const child = pollinate(fixture).embryo;
    const direct = {};
    fixture.system.inherit(direct, child);
    assert.deepEqual(direct.dispersalGenes, child.dispersalGenes);
    assert.notEqual(direct.dispersalGenes, child.dispersalGenes);
    return { blueprint: child.exportBlueprint(), genes: child.dispersalGenes };
  }
  assert.deepEqual(await run(), await run());
});

test('simultaneous compatible contacts can spend a receiver’s reproductive budget only once', async t => {
  const { system, father, mother } = await pair(t);
  father.ticksSinceBirth = Math.floor(0.6 * father.effectiveReproductionCooldown);
  for (let i = 0; i < 240 && system.motes.length < 2; i++) system.step(DT, 1);
  father.ticksSinceBirth = 0;
  assert.equal(system.motes.length, 2);
  const { x, y } = mother.massPoints[0].pos;
  for (const m of system.motes) Object.assign(m, { x, y, vx: 0, vy: 0 });
  assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.stats.pollinated, 1);
  assert.equal(system.motes.filter(m => m.kind === 'seed').length, 1);
  assert.equal(system.motes.filter(m => m.kind === 'pollen').length, 1);
  assert.equal(mother.reproductionEventsCompleted, 1);
  assert.deepEqual(mother.reproduce({ maxOffspring: 1 }), []);
});
