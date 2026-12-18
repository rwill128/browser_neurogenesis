#!/usr/bin/env node
/**
 * Historical active-mouth assay (through rules 60). A rooted three-cell filter feeder has a
 * spring-mounted mouth and a functioning eye. A pump maintains a uniform
 * current. Packets of food pass at varying offsets, independently of actions.
 * Mouth exertion affects both capture radius and real metabolic expenditure.
 *
 * The experiment supplies no rewards, target commands or food coordinates
 * to the brain. It measures energy change after SoftBody.updateSelf. Parent
 * policies are tested in fresh bodies on an unseen stream with training off.
 * Children use the ordinary SoftBody(parent) constructor and no experience.
 * A separate test disables sight in both adult and offspring arms, preserving eye upkeep.
 * This distinguishes a general change in effort from a benefit of seeing.
 */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../js/config.js';
import { learningDiscount, validateRules } from '../sim-server/public/observatory/world.mjs';
import { FluidField } from '../js/classes/FluidField.js';
import { Particle } from '../js/classes/Particle.js';
import { SoftBody } from '../js/classes/SoftBody.js';
import { NodeType as N, MovementType as M, RLRewardStrategy } from '../js/classes/constants.js';
import { runtimeState, syncRuntimeState } from '../js/engine/runtimeState.js';
import { initializeSpatialGrid } from '../js/engine/initWorld.mjs';
import { rebuildSpatialGrid } from '../js/engine/stepWorld.mjs';
import { withRandomSource } from '../js/engine/randomScope.mjs';
import { mulberry32 } from '../js/engine/random.mjs';

const dt = 1 / 60;
const setup = {
  TRANSMIT_LEARNING: true, RECURRENT_LEARNING: true, SENSORY_CONTROL: true,
  TRAINING_INTERVAL_FRAMES: 10,
  WORLD_WIDTH: 64, WORLD_HEIGHT: 64, GRID_CELL_SIZE: 16, GRID_COLS: 4, GRID_ROWS: 4,
  GROWTH_ENABLED: false, VARY_ANATOMY: false, GLOBAL_MUTATION_RATE_MODIFIER: 0,
  BODY_SCALE_MUTATION_CHANCE: 0, RLRewardStrategy_MUTATION_CHANCE: 0,
  NODE_MAX_AGE_TICKS_MIN: 30000, NODE_MAX_AGE_TICKS_MAX: 30000,
  IS_WORLD_WRAPPING: false, DYE_ECOLOGY_ENABLED: false, FORCE_ALL_SPRINGS_RIGID: false,
  BODY_REPULSION_RADIUS_FACTOR: 1.65, BODY_FLUID_ENTRAINMENT_FACTOR: 0.18,
  FLUID_CURRENT_STRENGTH_ON_BODY: 5.5, PARTICLE_FLUID_INFLUENCE: 0.26,
  EYE_DETECTION_RADIUS: 30, EATING_RADIUS_MULTIPLIER_BASE: 1.4, EATING_RADIUS_MULTIPLIER_MAX_BONUS: 2.6,
  ENERGY_PER_PARTICLE: 4, ENERGY_PER_MASS_POINT_BONUS: 500,
  BASE_NODE_EXISTENCE_COST: 1.75, NEURON_NODE_ENERGY_COST: 0.8, EATER_NODE_ENERGY_COST: 0.85,
  globalNutrientMultiplier: 1, globalLightMultiplier: 1,
};

class FilterFeeder extends SoftBody {
  createShape(x, y) {
    this.blueprintPoints = [N.NEURON, N.EYE, N.EATER].map((nodeType, i) => ({
      nodeType, relX: [4, -4, 0][i], relY: [7, 7, 0][i], mass: 1, radius: i === 2 ? 2 : 1,
      movementType: i === 2 ? M.NEUTRAL : M.FIXED, canBeGrabber: false, dyeColor: [0, 0, 0],
      neuronDataBlueprint: i === 0 ? { hiddenLayerSize: 8 } : null,
      activationIntervalGene: 1, predatorRadiusGene: 2,
    }));
    this.blueprintSprings = [0, 1, 2].map(i => ({
      p1Index: i, p2Index: (i + 1) % 3, restLength: i === 0 ? 8 : Math.sqrt(65),
      stiffness: 260, damping: 22, isRigid: false, activationIntervalGene: 1,
    }));
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
    this.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
  }
}

const policy = b => b.brain.brainNode.neuronData;
const founder = seed => withRandomSource(mulberry32(seed), () => new FilterFeeder(1, 32, 32));
const child = (seed, parent) => withRandomSource(mulberry32(seed), () => new SoftBody(2, 32, 32, parent));
const tensors = ['weightsIH', 'weightsHH', 'weightsHO', 'biasesH', 'biasesO'];

function freshAdult(seed, source) {
  const adult = founder(seed);
  for (const key of tensors) policy(adult)[key] = structuredClone(policy(source)[key]);
  return adult;
}

function run(body, seed, ticks, rate, sight = true) {
  const fluidField = new FluidField(16, 0, 0, dt, 4, 4);
  const state = { softBodyPopulation: [body], particles: [], fluidField };
  syncRuntimeState({ fluidField, softBodyPopulation: state.softBodyPopulation });
  body.setSpatialGrid(initializeSpatialGrid(state, config));
  body.setParticles(state.particles);
  body.setLightField(new Float32Array(256).fill(1));
  body.setNutrientField(new Float32Array(256).fill(1));
  config.LEARNING_RATE = rate;
  config.EYE_DETECTION_RADIUS = sight ? setup.EYE_DETECTION_RADIUS : 0;
  const inlet = mulberry32(seed), actions = mulberry32(seed ^ 0x783ea529);
  // The inlet and action streams are independent. Keep the counter-based
  // action key fixed within a pair and distinct on the held-out stream.
  config.EXPLORATION_SEED = actions.getSeed();
  const start = body.creatureEnergy = 0.5 * body.currentMaxEnergy;
  let next = 0, offered = 0, sightings = 0, exertion = 0;
  for (let tick = 0; tick < ticks; tick++) {
    // A constant external flow is imposed, not re-solved from scratch.
    fluidField.Vx.fill(1.2);
    fluidField.Vy.fill(0);
    if (tick === next) {
      // Each particle owns its noise stream. Different capture times must
      // not shift later arrivals, other particles' motion or action noise.
      const noise = mulberry32(Math.floor(inlet() * 2 ** 32));
      const y = 32 - (4 + inlet() * 3.5);
      const p = withRandomSource(noise, () => new Particle(4, y, fluidField));
      p.noise = noise;
      p.vel.x = 1.2;
      p.vel.y = 0;
      state.particles.push(p);
      offered++;
      next += 10 + Math.floor(13 * inlet());
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      if (p.isEaten || p.pos.x >= 60) state.particles.splice(i, 1);
      else withRandomSource(p.noise, () => p.update(dt));
    }
    rebuildSpatialGrid(state, config);
    withRandomSource(actions, () => body.updateSelf(dt, fluidField));
    sightings += Number(body.massPoints[1].seesTarget);
    exertion += body.massPoints[2].currentExertionLevel;
    assert.ok(!body.isUnstable && body.creatureEnergy > 0 && body.creatureEnergy < body.currentMaxEnergy,
      'assay reached a physiological bound, shorten the interval');
  }
  return { net: body.creatureEnergy - start, eaten: body.energyGainedFromEating / setup.ENERGY_PER_PARTICLE,
    offered, sightings, exertion: exertion / ticks, updates: policy(body).learningUpdates };
}

function paired(seed, training, evaluation, rate) {
  const frozen = founder(seed), learner = founder(seed);
  assert.deepEqual(policy(frozen).innatePolicy, policy(learner).innatePolicy);
  const trainingSeed = seed ^ 0xf44aa3d1, testSeed = seed ^ 0x4ce8f023;
  const without = run(frozen, trainingSeed, training, 0);
  const withLearning = run(learner, trainingSeed, training, rate);
  const inherited = child(seed, learner), innate = child(seed, frozen);
  const blindInherited = child(seed, learner), blindInnate = child(seed, frozen);
  assert.deepEqual(policy(inherited).innatePolicy, policy(innate).innatePolicy);
  assert.equal(policy(innate).inheritedLearning, 0);
  assert.equal(policy(inherited).memoryStrength, 0);
  return {
    seed, training: { frozen: without, learner: withLearning },
    adult: run(freshAdult(seed, learner), testSeed, evaluation, 0),
    frozen: run(freshAdult(seed, frozen), testSeed, evaluation, 0),
    inherited: run(inherited, testSeed, evaluation, 0),
    innate: run(innate, testSeed, evaluation, 0),
    blindAdult: run(freshAdult(seed, learner), testSeed, evaluation, 0, false),
    blindFrozen: run(freshAdult(seed, frozen), testSeed, evaluation, 0, false),
    blindInherited: run(blindInherited, testSeed, evaluation, 0, false),
    blindInnate: run(blindInnate, testSeed, evaluation, 0, false),
    transfer: policy(inherited).inheritedLearning,
  };
}

const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;

// Pair the intervention within each seed before estimating uncertainty.
// The sighted and blind arms share both the training history and test stream.
function effect(differences) {
  const avg = mean(differences);
  const se = Math.sqrt(mean(differences.map(x => (x - avg) ** 2)) / (differences.length - 1));
  return { meanPairedDifference: avg, pairedStandardError: se, moreEnergy: differences.filter(d => d > 0).length };
}

function summarize(rows, first, second) {
  return {
    meanNet: mean(rows.map(r => r[first].net)), controlNet: mean(rows.map(r => r[second].net)),
    ...effect(rows.map(r => r[first].net - r[second].net)),
    extraMeals: mean(rows.map(r => r[first].eaten - r[second].eaten)),
    meanExertionChange: mean(rows.map(r => r[first].exertion - r[second].exertion)),
  };
}

export function runNeuralAssay({ seeds = 64, start = 1001, training = 1200, evaluation = 600, rate = 0.01, rules = 60 } = {}) {
  validateRules(rules);
  if (rules >= 61) throw new Error('This assay requires a motorized mouth (rules 1–60). Newer mouths feed on contact.');
  assert.ok(Number.isSafeInteger(seeds) && seeds >= 2 && Number.isSafeInteger(start));
  assert.ok([training, evaluation].every(v => Number.isSafeInteger(v) && v > 0));
  assert.ok(Number.isFinite(rate) && rate >= 0);
  const original = { ...config }, runtime = { ...runtimeState };
  try {
    Object.assign(config, setup, { EVOLUTION_RULES: rules, DISCOUNT_FACTOR_GAMMA: learningDiscount(rules) });
    syncRuntimeState({ mutationStats: {} });
    const rows = Array.from({ length: seeds }, (_, i) => paired(start + i, training, evaluation, rate));
    return { settings: { seeds, start, training, evaluation, rate, rules },
      learning: summarize(rows, 'adult', 'frozen'), transmission: summarize(rows, 'inherited', 'innate'),
      learningWithoutSightAtTest: summarize(rows, 'blindAdult', 'blindFrozen'),
      transmissionWithoutSightAtTest: summarize(rows, 'blindInherited', 'blindInnate'),
      sightInteraction: {
        adult: effect(rows.map(r => (r.adult.net - r.frozen.net) - (r.blindAdult.net - r.blindFrozen.net))),
        offspring: effect(rows.map(r => (r.inherited.net - r.innate.net) - (r.blindInherited.net - r.blindInnate.net))),
      }, rows };
  } finally {
    for (const key of Object.keys(config)) if (!(key in original)) delete config[key];
    Object.assign(config, original);
    syncRuntimeState(runtime);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    seeds: {type:'string'}, start: {type:'string'}, training: {type:'string'}, evaluation: {type:'string'},
    rate: {type:'string'}, rules: {type:'string'}, json: {type:'boolean'},
  } });
  const { json, ...args } = values;
  const { rows, ...report } = runNeuralAssay(Object.fromEntries(Object.entries(args).map(([k, v]) => [k, Number(v)])));
  console.log(JSON.stringify(json ? { ...report, rows } : report, null, 2));
}
