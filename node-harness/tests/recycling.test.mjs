import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../js/config.js';
import { NodeType as N, MovementType } from '../../js/classes/constants.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import { buildTissue, tissueEnergy } from '../../sim-server/public/full-sim/js/classes/tissue.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { recycle } from '../../sim-server/public/observatory/recycling.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' vs ' + expected);
const embodied = (b) => b.massPoints.reduce((n, p) => n + tissueEnergy(p), 0);
const meals = (w) => w.state.particles.filter((p) => p.detritusEnergy !== undefined);
const value = (food) => food.reduce((n, p) => n + p.detritusEnergy, 0);
async function basin(t, rules = 15) {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules });
  t.after(() => w.dispose());
  return w;
}

test('only paid cells carry tissue and an empty carcass produces no bait', () => {
  const state = { particles: [] };
  const settings = { ENERGY_PER_PARTICLE: 62, PARTICLE_POPULATION_CEILING: 8 };
  const cells = [4, 6, 8, 10].map((x) => ({ pos: { x, y: 2 }, prevPos: { x: x - 1, y: 2 } }));
  const b = { creatureEnergy: 0, massPoints: cells };
  const deposit = () => recycle(b, state, settings, mulberry32(31), 0.01);
  deposit();
  assert.equal(state.particles.length, 0);
  buildTissue(cells, 4, 2);
  assert.deepEqual(cells.map(tissueEnergy), [0, 0, 1, 1]);
  b.creatureEnergy = 148;
  deposit();
  assert.equal(state.particles.length, 3);
  near(value(state.particles), 150);
  for (const p of state.particles) {
    assert.ok(cells.some((c) => c.pos.x === p.pos.x && c.pos.y === p.pos.y));
    near(p.vel.x, 1);
    near(p.vel.y, 0);
  }
  assert.equal(b.creatureEnergy + embodied(b), 0);
  deposit();
  near(value(state.particles), 150);
  state.particles.length = 0;
  b.creatureEnergy = 150;
  settings.PARTICLE_POPULATION_CEILING = 1;
  deposit();
  near(value(state.particles), 50); // Undelivered shares dissipate.
  assert.equal(b.creatureEnergy, 0);
});

function chain(b, roles) {
  withRandomSource(mulberry32(37), () => {
    b.blueprintPoints = roles.map((nodeType, i) => ({
      nodeType,
      relX: 5 * i,
      relY: 0,
      mass: 1,
      radius: 1,
      movementType: MovementType.NEUTRAL,
      dyeColor: [0, 0, 0],
      canBeGrabber: false,
      activationIntervalGene: 1,
      predatorRadiusGene: 2,
    }));
    b.blueprintSprings = roles.slice(1).map((_, i) => ({
      p1Index: i,
      p2Index: i + 1,
      restLength: 5,
      isRigid: false,
      activationIntervalGene: 1,
    }));
    b._instantiatePhenotypeFromBlueprint(100, 100);
    b._calculateBlueprintRadius();
    b.initializeBrain();
    b.creatureEnergy = 0;
    b.ticksSinceBirth = 0;
    b.canReproduce = false;
    b.growthCooldownRemaining = 100;
  });
  return b;
}

function interact(b, item) {
  const grid = Array.from({ length: config.GRID_COLS * config.GRID_ROWS }, () => []);
  const cell = Math.floor(100 / config.GRID_CELL_SIZE);
  grid[cell + config.GRID_COLS * cell].push(item);
  b.setSpatialGrid(grid);
  withRandomSource(mulberry32(12), () => b._finalizeUpdateAndCheckStability(DT));
}

test('scavenging cannot draw the same liquid energy as predation or amplify a paid meal', async (t) => {
  const w = await basin(t);
  const prey = chain(w.population[0], [N.SWIMMER]);
  const predator = chain(w.population[1], [N.PREDATOR]);
  prey.creatureEnergy = 2;
  buildTissue(prey.massPoints, 6);
  predator.massPoints[0].currentExertionLevel = 1;
  interact(predator, { type: 'softbody_point', pointRef: prey.massPoints[0], bodyRef: prey });
  assert.ok(predator.energyGainedFromPredation > 0);
  near(prey.creatureEnergy + predator.creatureEnergy, 2);
  recycle(prey, w.state, config, mulberry32(52), DT);
  const [food] = meals(w);
  near(food.detritusEnergy + predator.creatureEnergy, 5);
  const eater = chain(w.population[2], [N.EATER]);
  eater.nutrientField.fill(4);
  const item = { type: 'particle', particleRef: food };
  interact(eater, item);
  interact(eater, item);
  assert.ok(food.isEaten);
  near(eater.creatureEnergy + predator.creatureEnergy, 5);
});

test('fragments, a senescent bridge and the final cells are disjoint energy accounts', async (t) => {
  const w = await basin(t);
  const b = chain(w.population[0], Array(6).fill(N.SWIMMER));
  b.creatureEnergy = 100;
  b.absoluteAgeTicks = config.NODE_MAX_AGE_TICKS_MIN;
  buildTissue(b.massPoints, 12);
  b.massPoints[2].maxAgeTicks = 1;
  // Exercise real aging, split, removal and scattering without propulsion or metabolic costs.
  b.updateSelf = (dt, field, scatter) => b._finalizeUpdateAndCheckStability(dt, scatter);
  w.step();
  assert.equal(b.massPoints.length, 3);
  near(b.creatureEnergy, 60);
  near(embodied(b), 3);
  near(value(meals(w)), 42);
  const first = new Set(meals(w));
  const final = b.massPoints.map((p) => ({ x: p.pos.x, y: p.pos.y }));
  for (const p of b.massPoints) p.maxAgeTicks = 2;
  w.step();
  assert.ok(!w.population.includes(b));
  const last = meals(w).filter((p) => !first.has(p));
  near(value(last), 63);
  near(value(last) + value([...first]), 105); // The expired bridge dissipated one unit.
  for (const p of last) assert.ok(final.some((c) => c.x === p.pos.x && c.y === p.pos.y));
  w.step();
  assert.ok(meals(w).every((p) => first.has(p) || last.includes(p)));
});

test('direct brood shares one construction debit after transferring liquid reserves', async (t) => {
  const w = await basin(t);
  assert.ok(w.population.every((b) => embodied(b) === 0));
  let found = false;
  withRandomSource(mulberry32(93), () => {
    for (const b of w.population) {
      b.numOffspring = 2;
      b.canReproduce = true;
      b.failedReproductionCooldown = 0;
      b.creatureEnergy = b.currentMaxEnergy;
      b.lightField.fill(1);
      b.nutrientField.fill(1);
      const before = b.creatureEnergy;
      const brood = b.reproduce();
      if (!brood.length) continue;
      const transfer = brood.reduce((n, child) => n + child.creatureEnergy, 0);
      const paid = before - b.creatureEnergy - transfer;
      near(
        brood.reduce((n, child) => n + embodied(child), 0),
        paid / 2,
      );
      assert.ok(paid > 0);
      if (brood.length === 2) {
        found = true;
        break;
      }
    }
  });
  assert.ok(found);
});

async function digest(w) {
  const hash = createHash('sha256');
  for await (const chunk of checkpointBlocks(w)) hash.update(chunk);
  return hash.digest('hex');
}

test('paid adult cells and fertilized embryos persist through a deterministic checkpoint', async (t) => {
  const w = await basin(t);
  const founders = new Set(w.population);
  for (let i = 0; i < 480; i++) {
    w.step();
    if (
      w.dispersal.motes.some((m) => m.embryo) &&
      w.population.some((b) => founders.has(b) && b.totalGrowthEnergySpent > 0)
    )
      break;
  }
  const grown = w.population.find((b) => founders.has(b) && b.totalGrowthEnergySpent > 0);
  assert.ok(grown);
  near(embodied(grown), grown.totalGrowthEnergySpent / 2);
  const seed = w.dispersal.motes.find((m) => m.embryo);
  assert.ok(seed && embodied(seed.embryo) > 0);
  const snapshot = await new Response(saveStream(w)).blob();
  for (let i = 0; i < 15; i++) w.step();
  const expected = await digest(w);
  const restored = await loadStream(snapshot.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.ok(restored.dispersal.motes.some((m) => m.embryo && embodied(m.embryo) > 0));
  for (let i = 0; i < 15; i++) restored.step();
  assert.equal(await digest(restored), expected);
});

test('a depleted fragment releases its paid tissue once and the food survives a save', async (t) => {
  const w = await basin(t);
  const b = chain(w.population[0], Array(6).fill(N.SWIMMER));
  buildTissue(b.massPoints, 12);
  const detached = b.massPoints.slice(0, 2);
  b.creatureEnergy = 0;
  b.massPoints[2].maxAgeTicks = 1;
  const scatter = (point, energy) => {
    assert.equal(point.tissueEnergy, 0);
    assert.equal(energy, 1);
    const particle = w.state.particles[detached.indexOf(point)];
    particle.detritusEnergy = energy;
  };
  b._applyNodeAgingAndSenescence(scatter);
  assert.equal(value(meals(w)), 2);
  assert.equal(embodied(b), 3);
  assert.ok(detached.every((p) => tissueEnergy(p) === 0));
  const file = await new Response(saveStream(w)).blob();
  const restored = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.equal(value(meals(restored)), 2);
  assert.equal(embodied(restored.living.get(b.id)), 3);
});
