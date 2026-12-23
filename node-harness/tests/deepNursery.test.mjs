import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { openingQuote, canOpen } from '../../sim-server/public/observatory/seedOpening.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { CAPACITY } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { DEEP_PASSAGE_RULES, DEEP_WATER } from '../../sim-server/public/full-sim/js/engine/deepPassage.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

async function basin(t, rules = DEEP_PASSAGE_RULES) {
  const w = await createBasin({ rules, habitat:'archipelago', seed:1321, scale:1, controller:'adaptive', gpu:false });
  t.after(() => w.dispose());
  w.state.lightField.fill(0);
  w.state.nutrientField.fill(1);
  w.state.depthField.fill(DEEP_WATER);
  return w;
}

test('stored food cannot bypass either the parent depth or the nursery depth', async t => {
  const w = await basin(t);
  const b = w.population[0], f = w.fluid, center = b.getAveragePosition();
  const i = f.IX(Math.floor(center.x / f.scaleX), Math.floor(center.y / f.scaleY));
  b.creatureEnergy = b.currentMaxEnergy;
  b.numOffspring = 1;
  b.offspringSpawnRadius = 120;
  b.canReproduce = true;
  b.provisions.held = CAPACITY;
  w.state.nutrientField.fill(.4);
  let trials = 0, admissions = 0;
  const birthSpace = {
    canPlace() { trials++; return true; },
    reserve() { admissions++; },
  };
  function attempt() {
    const draw = mulberry32(138);
    let first = true;
    return withRandomSource(() => {
      const u = draw();
      if (!first) return u;
      first = false;
      return 0;
    }, () => b.reproduce({birthSpace}));
  }
  assert.deepEqual(attempt(), []);
  assert.equal(trials, 0);
  w.state.depthField[i] = .3;
  assert.deepEqual(attempt(), []);
  assert.ok(trials > config.OFFSPRING_PLACEMENT_ATTEMPTS, 'also tried nearby fallback sites');
  assert.equal(admissions, 0);
  assert.equal(b.provisions.held, CAPACITY);
  assert.equal(b.creatureEnergy, b.currentMaxEnergy);
  b.failedReproductionCooldown = 0;
  w.state.depthField.fill(.3);
  assert.equal(attempt().length, 1);
  assert.equal(admissions, 1);
  assert.ok(b.provisions.held < CAPACITY);
});

function preparePair(w) {
  const [donor, bearer] = w.population;
  w.population.length = 2;
  for (const b of w.population) {
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = .6 * b.effectiveReproductionCooldown;
    Object.assign(b.dispersalGenes, {allocation:b === donor ? 1 : 0, affinity:.4, tolerance:.25});
  }
  w.state.simulationStep = 14;
  return [donor, bearer];
}

test('deep contacts leave grain afloat and ready seeds can still reach a dark shelf', async t => {
  const w = await basin(t), d = w.dispersal;
  const [donor, bearer] = preparePair(w);
  // Use the same successful donor draw on either side of the shelf edge.
  d.step(DT, 1);
  assert.equal(d.motes.length, 0);
  assert.equal(donor.creatureEnergy, donor.currentMaxEnergy);
  w.state.depthField.fill(.3);
  d.step(DT, 1);
  const [grain] = d.motes;
  assert.equal(grain.kind, 'pollen');
  donor.ticksSinceBirth = 0;
  Object.assign(grain, bearer.massPoints[0].pos, {vx:.1, vy:0, threshold:0});
  const x = grain.x;
  w.state.depthField.fill(DEEP_WATER);
  w.state.simulationStep++;
  d.step(DT, 1);
  assert.equal(d.motes[0], grain);
  assert.notEqual(grain.x, x);
  assert.equal(bearer.creatureEnergy, bearer.currentMaxEnergy);
  w.state.depthField.fill(.3);
  w.state.simulationStep++;
  d.step(DT, 1);
  const [seed] = d.motes;
  assert.equal(seed.kind, 'seed');
  assert.ok(bearer.creatureEnergy < bearer.currentMaxEnergy);

  w.population.length = 0;
  w.state.depthField.fill(DEEP_WATER);
  const embryo = seedState(seed);
  embryo.dispersalGenes.mobilization = 1;
  const budget = embryo.creatureEnergy;
  seed.readyAt = 0;
  const quote = openingQuote(seed, w.state, config);
  assert.ok(canOpen(quote, config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING));
  const admissions = {seedTicks:0};
  assert.deepEqual(d.step(DT, 0, null, admissions), []);
  assert.equal(admissions.seedTicks, 0);
  const start = seed.x;
  assert.deepEqual(d.step(DT, 1), []);
  assert.equal(d.motes[0], seed);
  assert.equal(seed.landed, false);
  assert.notEqual(seed.x, start);
  seed.landed = true;
  seed.readyAt = 0;
  assert.deepEqual(d.step(DT, 1), []);
  assert.equal(d.motes[0], seed);
  assert.equal(seedState(seed).creatureEnergy, budget);
  assert.ok(w.state.nutrientField.every(n => n === 1));
  w.state.depthField.fill(.3);
  seed.readyAt = 0;
  assert.equal(d.step(DT, 1).length, 1);
  assert.equal(d.motes.length, 0);
  assert.equal(d.stats.germinated, 1);
});

test('previous rules still permit offshore reproduction and deep germination', async t => {
  const w = await basin(t, DEEP_PASSAGE_RULES - 1), d = w.dispersal;
  const [donor, bearer] = preparePair(w);
  assert.ok(donor._reproductionResourceScale(donor.getAveragePosition()) > 0);
  d.step(DT, 1);
  const [grain] = d.motes;
  assert.equal(grain.kind, 'pollen');
  donor.ticksSinceBirth = 0;
  Object.assign(grain, bearer.massPoints[0].pos, {vx:0, vy:0, threshold:0});
  w.state.simulationStep++;
  d.step(DT, 1);
  const [seed] = d.motes;
  assert.equal(seed.kind, 'seed');
  w.population.length = 0;
  seedState(seed).dispersalGenes.mobilization = 1;
  seed.readyAt = 0;
  seed.landed = true;
  assert.equal(d.step(DT, 1).length, 1);
});
