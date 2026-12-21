import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { seedMeals, touchSeed } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { dormantSeeds, seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { SEED_RADIUS } from '../../sim-server/public/observatory/seedTravel.mjs';
import { prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';

const config = {
  EVOLUTION_RULES: 84,
  WORLD_WIDTH: 240,
  WORLD_HEIGHT: 240,
  GRID_COLS: 10,
  GRID_ROWS: 10,
  GRID_CELL_SIZE: 24,
  BODY_REPULSION_RADIUS_FACTOR: 1.65,
  ENERGY_PER_PARTICLE: 62,
  CREATURE_POPULATION_CEILING: 500,
  canCreaturesReproduceGlobally: false,
};
function cell(x, y, nodeType = NodeType.EATER) {
  return { pos: { x, y }, prevPos: { x, y }, radius: 1, mass: 1, invMass: 1, nodeType };
}
function body(id, ...massPoints) {
  return {
    id,
    massPoints,
    springs: [],
    ticksSinceBirth: 10,
    creatureEnergy: 10,
    currentMaxEnergy: 100,
    energyGainedFromEating: 0,
    dispersalGenes: { coat: 0.5, digestion: 0.5, breadth: 0 },
    updateSelf() {},
    _getDyeEcologyStateAtBodyCenter() {},
    _resolveDyeEffectScale: () => 1,
  };
}
function seed(x, y, extra = {}) {
  return {
    kind: 'seed',
    x,
    y,
    age: 0,
    vx: 0,
    vy: 0,
    landed: true,
    leaving: null,
    readyAt: 5,
    settleAt: 2,
    coat: 0.5,
    embryo: { creatureEnergy: 12 },
    ...extra,
  };
}

test('mouth and seed must meet at the same time, including an exact endpoint tangent', () => {
  const p = cell(70, 120);
  assert.equal(touchSeed(p, 30, 120, seed(60, 80), 60, 160), false);
  assert.equal(touchSeed(p, 30, 120, seed(50, 80), 50, 160), true);
  // Reconstructing the final separation as start + delta loses one ulp here.
  const q = cell(7.1161621466070555, 20);
  q.radius = 1.9161621466070555;
  assert.equal(q.pos.x - 3, q.radius + SEED_RADIUS);
  assert.equal(touchSeed(q, 15.116162146607056, 20, seed(3, 20), 3, 20), true);
  q.pos.x += 1e-12;
  assert.equal(touchSeed(q, 15.116162146607056, 20, seed(3, 20), 3, 20), false);
});

test('one mouth shares its dose across seeds, respects capacity and leaves stable slots until all mouths finish', () => {
  const pollen = { kind: 'pollen' },
    far = seed(150, 150);
  const stock = [seed(40, 40), seed(40, 40), seed(40, 40)];
  const motes = [stock[0], pollen, stock[1], far, stock[2]];
  const stats = {},
    meals = seedMeals(motes, stats, config);
  meals.reset(1 / 120, motes.length);
  motes.forEach((m, i) => {
    if (m.kind === 'seed') meals.index(i, m, m.x, m.y);
  });
  function feed(id, room) {
    const p = cell(40, 40),
      b = body(id, p);
    b.currentMaxEnergy = b.creatureEnergy + room;
    meals.touch(b, p, p.pos.x, p.pos.y);
    assert.equal(b.creatureEnergy - 10, b.energyGainedFromEating);
    return b.energyGainedFromEating;
  }
  assert.equal(feed(1, 100), 31); // half a tick of work from all three reserves
  assert.equal(stats.eatenSeeds, 2);
  assert.equal(feed(2, 2), 2);
  assert.equal(feed(3, 100), 3);
  assert.equal(feed(4, 100), 0);
  assert.equal(stats.bittenSeeds, 3);
  assert.equal(stats.eatenSeeds, 3);
  assert.equal(stats.seedIntake, 36);
  assert.equal(motes.length, 5);
  meals.finish();
  assert.deepEqual(motes, [pollen, far]);
});

test('both mouths and fangs need local supply to feed on a compatible seed', () => {
  for (const type of [NodeType.EATER,NodeType.PREDATOR]) {
    const p = cell(40,40,type), q = cell(45,40,NodeType.EYE), b = body(7,p,q);
    p.predatorRadiusGene = 5;
    b._sanitizePredatorRadiusGene = n => n;
    b.energyGainedFromPredation = 0;
    b.surfaceGenes = { packing:0 };
    b.provisions = emptyProvisions();
    b.observation = {};
    const meal = seed(40,40);
    const meals = seedMeals([meal],{}, { ...config,EVOLUTION_RULES:150,PREDATOR_RADIUS_GENE_MAX:10 });
    function feed(stock) {
      p.localReserve = stock;
      q.localReserve = 10-stock;
      prepareTissuePower(b);
      meals.reset(1/60,1,1);
      meals.index(0,meal,40,40);
      meals.touch(b,p,40,40);
    }
    feed(0);
    assert.equal(meal.embryo.creatureEnergy,12);
    assert.equal(b.creatureEnergy,10);
    feed(5);
    assert.ok(meal.embryo.creatureEnergy<12 && b.creatureEnergy>10);
  }
});

test('R107 stores only the compatible part of a seed meal that fits in reserve', () => {
  const p = cell(40, 40), b = body(7, p);
  b.surfaceGenes = { packing: 1 };
  b.provisions = emptyProvisions();
  b.observation = {};
  b.currentMaxEnergy = 14;
  const resistant = seed(40, 40, { coat: 0 }), matched = seed(40, 40);
  const stats = {}, meals = seedMeals([resistant, matched], stats, { ...config, EVOLUTION_RULES: 107 });
  meals.reset(1 / 60, 2, 1);
  meals.index(0, resistant, 40, 40);
  meals.index(1, matched, 40, 40);
  meals.touch(b, p, 40, 40);
  assert.equal(stats.seedContacts, 2);
  assert.equal(stats.matchedContacts, 1);
  assert.equal(resistant.embryo.creatureEnergy, 12);
  assert.equal(matched.embryo.creatureEnergy, 8);
  assert.equal(stats.seedIntake, 4);
  assert.equal(b.observation.seedIntake, 4);
  assert.equal(b.energyGainedFromEating, 4);
  assert.equal(b.creatureEnergy, 13);
  assert.deepEqual(b.provisions, { ...emptyProvisions(), held: 1, seeds: 1 });
  assert.equal(b.autonomousInvestment, 1);
});

function arena(population, mode = 'legacy_reverse', bounded = false) {
  const state = {
    softBodyPopulation: population,
    particles: [],
    spatialGrid: Array.from({ length: 100 }, () => []),
    fluidField: {
      step() {},
      IX: () => 0,
      size: 1,
      scaleX: 240,
      scaleY: 240,
      referenceSize: 96,
      Vx: [0],
      Vy: [0],
    },
  };
  const rng = () => 0.071,
    living = new Map(population.map((b) => [b.id, b]));
  const dispersal = createDispersal({ state, config, rng, living });
  const step = () =>
    stepWorld(state, 1 / 60, {
      config,
      dispersal,
      rng,
      useContactBounds: bounded,
      creatureExecutionMode: mode,
      creatureShuffleWithinIsland: true,
      applyEmitters: false,
      applySelectedPointPush: false,
      captureInstabilityTelemetry: false,
      captureRemovalDetails: false,
    });
  return { step, motes: dispersal.motes, stats: dispersal.stats };
}

test('the full pass tracks surviving tissue through edits, pruning, growth and different execution orders', () => {
  for (const [mode, bounded] of [
    ['legacy_reverse', true],
    ['legacy_reverse', false],
    ['islands_deterministic'],
    ['islands_shuffled'],
  ]) {
    const shed = cell(15, 20),
      mouth = cell(18, 22),
      added = cell(52, 20);
    const a = body(11, shed, mouth),
      b = body(22, cell(92, 100)),
      dying = body(33, cell(100, 60));
    const { step, motes, stats } = arena([a, b, dying], mode, bounded);
    const old = seed(15, 20),
      crossed = seed(28, 22),
      fresh = seed(52, 20),
      dead = seed(100, 60);
    const moving = seed(85, 100, { landed: false, vx: 10, response: 2 });
    dormantSeeds.set(crossed, { creatureEnergy: 12 });
    motes.push({ kind: 'pollen', life: 0.001, age: 1 }, old, crossed, fresh, dead, moving);
    a.updateSelf = () => {
      shed.detached = true;
      a.massPoints = [mouth, added];
      mouth.pos.x = mouth.prevPos.x = 39;
    };
    dying.updateSelf = () => {
      dying.isUnstable = true;
    };
    assert.equal(step().computeTelemetry.mode, mode);
    assert.ok(moving.x > 96); // ends in the next bin, outside the resting mouth
    assert.equal(seedState(crossed).creatureEnergy, 0);
    assert.equal(crossed.embryo.creatureEnergy, 12);
    assert.equal(a.creatureEnergy, 22);
    assert.equal(b.creatureEnergy, 22);
    assert.equal(stats.eatenAfloat, 1);
    assert.deepEqual(motes, [old, fresh, dead]);
    a.updateSelf = () => {};
    step();
    assert.equal(a.creatureEnergy, 34);
    assert.deepEqual(motes, [old, dead]);
  }
});

test('any intact maternal tissue protects release until separation, then a returning mouth can feed', () => {
  const support = cell(42, 150, NodeType.PHOTOSYNTHETIC),
    mouth = cell(52, 150);
  const mother = body(22, support, mouth);
  const { step, motes, stats } = arena([mother]);
  const m = seed(42, 150, { leaving: mother.id });
  motes.push(m);
  mother.updateSelf = () => {
    support.pos.x = 65;
    mouth.pos.x = 32;
  };
  step();
  assert.equal(m.leaving, mother.id);
  assert.equal(stats.seedContacts, 0);
  mother.updateSelf = () => {
    mouth.pos.x = 52;
  };
  step();
  assert.equal(m.leaving, null);
  assert.equal(mother.creatureEnergy, 22);
  assert.equal(motes.length, 0);
});

test('entry time precedes slot order and translating across a bin boundary cannot change the meal', () => {
  function sample(offset, pickup) {
    const stock = [seed(21 + offset, 35), seed(23 + offset, 35)];
    const meals = seedMeals(stock, {}, config);
    meals.reset(1 / 60, 2, 44);
    stock.forEach((m, i) => meals.index(i, m, m.x, m.y));
    const p = cell(22 + offset, 35),
      b = body(18, p);
    b.currentMaxEnergy = 20;
    meals.touch(b, p, pickup + offset, 35);
    return stock.map((m) => m.embryo.creatureEnergy);
  }
  for (const offset of [0, 2, 3]) {
    assert.deepEqual(sample(offset, 22), [2, 12]); // already touching both
    assert.deepEqual(sample(offset, 38), [12, 2]); // arrives at the second seed first
  }
});

test('a failed root probe leaves the seed edible after a rock moves it across a bin boundary', () => {
  const settings = {
    ...config, canCreaturesReproduceGlobally: true, REPRO_RESOURCE_MIN_NUTRIENT: 0.58,
    globalNutrientMultiplier: 1, globalLightMultiplier: 1,
  };
  const reef = { id: 1, x: 105, y: 100, radius: 10, fixed: false, mass: 7, grips: 0, vx: 240, vy: 0 };
  const state = {
    softBodyPopulation: [], particles: [], nutrientField: [0], lightField: [1], simulationStep: 1,
    fluidField: { IX: () => 0, scaleX: 1, scaleY: 1 },
  };
  const reefs = state.fluidField.reefs = createReefs({
    config: settings, state: { softBodyPopulation: [], particles: [] }, snapshot: [reef],
  });
  const d = createDispersal({ config: settings, state, rng: () => assert.fail('unexpected draw') });
  const m = seed(118, 100, { age: 8, readyAt: 8, journey: Array(12).fill(0) });
  const p = cell(123, 100), eater = body(9, p), dt = 1 / 60;
  eater.currentMaxEnergy = 15;
  dormantSeeds.set(m, { creatureEnergy: 12, dispersalGenes: { dormancy: 0 } });
  d.motes.push(m);
  function feed() {
    assert.deepEqual(d.step(dt, 1), []);
    d.meals.touch(eater, p, p.pos.x, p.pos.y);
    d.meals.finish();
  }
  feed();
  assert.equal(d.stats.seedContacts, 0);
  assert.equal(m.readyAt, 8 + dt + 0.25);
  reefs.step(dt, d.motes);
  assert.ok(m.landed && m.x > 120 && m.vx === 0);
  state.simulationStep++;
  feed();
  assert.equal(m.journey[11], 1);
  assert.equal(m.age, 8 + dt + dt);
  assert.equal(seedState(m).creatureEnergy, 7);
  assert.deepEqual(m.bitten, { tick: 2, eater: 9, provision: 12 });
  assert.equal(d.motes[0], m);
});

test('seed processing scales with physical perimeter and fang size but never increases reach', () => {
  function bite({ rules = 93, radius = SEED_RADIUS, tooth = null, room = 200, coat = 0.5, x = 40 } = {}) {
    const settings = { ...config, EVOLUTION_RULES: rules, PREDATOR_RADIUS_GENE_MAX: 14 };
    const p = cell(x, 40, tooth === null ? NodeType.EATER : NodeType.PREDATOR);
    Object.assign(p, { radius, predatorRadiusGene: tooth });
    const b = body(7, p);
    b.observation = {};
    b.currentMaxEnergy = b.creatureEnergy + room;
    b._sanitizePredatorRadiusGene = (size) => size;
    b._resolveDyeEffectScale = (_, { affinityKey }) => {
      assert.equal(affinityKey, tooth === null ? 'EATER' : 'PREDATOR');
      return 1;
    };
    const m = seed(40, 40, { coat, embryo: { creatureEnergy: 200 } });
    const stats = {}, meals = seedMeals([m], stats, settings);
    meals.reset(1 / 60, 1, 80);
    meals.index(0, m, m.x, m.y);
    if (meals.jaws || tooth === null) meals.touch(b, p, x, 40);
    assert.equal(200 - m.embryo.creatureEnergy, stats.seedIntake);
    assert.equal(b.creatureEnergy - 10, stats.seedIntake);
    assert.equal(b.energyGainedFromEating, stats.seedIntake);
    assert.equal(b.observation.fangSeedIntake ?? 0, stats.fangSeedIntake ?? 0);
    assert.equal(stats.fangSeedIntake ?? 0, tooth ? stats.seedIntake : 0);
    return stats.seedIntake;
  }
  assert.equal(bite({ rules: 92 }), 62);
  assert.equal(bite({ rules: 92, tooth: 14 }), 0);
  assert.equal(bite(), 124);
  assert.equal(bite({ radius: 2 * SEED_RADIUS }), 186);
  assert.equal(bite({ tooth: 7 }), 62);
  assert.equal(bite({ tooth: 14 }), 124);
  assert.equal(bite({ tooth: 14, room: 0 }), 0);
  assert.equal(bite({ tooth: 14, room: 1 }), 1);
  assert.equal(bite({ tooth: 14, coat: 0.8 }), 0);
  assert.equal(bite({ tooth: 14, x: 40 + 2 * SEED_RADIUS + 0.001 }), 0);
});

test('a thorn cannot harvest a seed, even with a matching coat, room and full reserves',()=>{
  const p=cell(40,40,NodeType.PREDATOR);
  Object.assign(p,{radius:SEED_RADIUS,predatorRadiusGene:14,thorn:true});
  const b=body(7,p);
  b._sanitizePredatorRadiusGene=n=>n;
  const m=seed(40,40,{coat:.5,embryo:{creatureEnergy:200}});
  const stats={}, meals=seedMeals([m],stats,{...config,EVOLUTION_RULES:154,PREDATOR_RADIUS_GENE_MAX:14});
  meals.reset(1/60,1,80);
  meals.index(0,m,m.x,m.y);
  meals.touch(b,p,40,40);
  assert.equal(stats.seedContacts,0);
  assert.equal(m.embryo.creatureEnergy,200);
  assert.equal(b.creatureEnergy,10);
});
