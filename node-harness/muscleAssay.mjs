#!/usr/bin/env node
// Reduced fixtures. The first tests free articulation and bidirectional fluid
// coupling. The second tests net energy as a function of real muscle movement
// at a light boundary. No target movements or additional rewards are supplied.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import config from '../js/config.js';
import { createBasin, DT } from '../sim-server/public/observatory/world.mjs';
import { FluidField } from '../js/classes/FluidField.js';
import { SoftBody } from '../js/classes/SoftBody.js';
import { NodeType as N, MovementType as M, RLRewardStrategy } from '../js/classes/constants.js';
import { syncRuntimeState } from '../js/engine/runtimeState.js';
import { initializeSpatialGrid } from '../js/engine/initWorld.mjs';
import { rebuildSpatialGrid } from '../js/engine/stepWorld.mjs';
import { withRandomSource } from '../js/engine/randomScope.mjs';
import { mulberry32 } from '../js/engine/random.mjs';

const sx = 600 / 96,
  sy = 440 / 96;
const n = 12,
  mid = (n * sx) / 2;
export const data = (body) => body.brain.brainNode.neuronData;
const length = (e) => Math.hypot(e.p1.pos.x - e.p2.pos.x, e.p1.pos.y - e.p2.pos.y);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const edge = (p1Index, p2Index, restLength, isRigid = false, contractility = 0) => ({
  p1Index,
  p2Index,
  restLength,
  isRigid,
  contractility,
  activationIntervalGene: 1,
  stiffness: 220,
  damping: 24,
});
const cell = (nodeType, relX, relY, movementType = M.FLOATING) => ({
  nodeType,
  relX,
  relY,
  movementType,
  mass: 0.5,
  radius: 1,
  dyeColor: [0, 0, 0],
  canBeGrabber: false,
  neuronDataBlueprint: nodeType === N.NEURON ? { hiddenLayerSize: 8 } : null,
  activationIntervalGene: 1,
  predatorRadiusGene: 2,
});

export async function prepare(rules = 14) {
  const world = await createBasin({ seed: 1321, gpu: false, scale: 1, rules });
  world.dispose();
  // Keep the basin's force, drag, coupling, nutritional and learning constants.
  // Remove confounds of reproduction, growth, old age and energy saturation.
  Object.assign(config, {
    CONTRACTILE_SPRINGS: true,
    WORLD_WIDTH: n * sx,
    WORLD_HEIGHT: n * sy,
    FLUID_GRID_SIZE_CONTROL: n,
    GRID_COLS: Math.ceil((n * sx) / config.GRID_CELL_SIZE),
    GRID_ROWS: Math.ceil((n * sy) / config.GRID_CELL_SIZE),
    GROWTH_ENABLED: false,
    GLOBAL_MUTATION_RATE_MODIFIER: 0,
    BODY_SCALE_MUTATION_CHANCE: 0,
    ENERGY_PER_MASS_POINT_BONUS: 500,
    NODE_MAX_AGE_TICKS_MIN: 30000,
    NODE_MAX_AGE_TICKS_MAX: 30000,
    globalLightMultiplier: 1,
    globalNutrientMultiplier: 1,
  });
  syncRuntimeState({ mutationStats: {} });
}

class FreeHinge extends SoftBody {
  createShape(x, y) {
    this.blueprintPoints = [cell(N.NEURON, 0, -6), cell(N.EYE, -4, 0), cell(N.EYE, 4, 0)];
    this.blueprintSprings = [
      edge(0, 1, Math.sqrt(52), true),
      edge(0, 2, Math.sqrt(52), true),
      edge(1, 2, 8, false, 0.3),
    ];
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
    this.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
  }
}

class LightCollector extends SoftBody {
  createShape(x, y) {
    this.blueprintPoints = [
      cell(N.NEURON, 0, 0, M.FIXED),
      cell(N.EYE, 0, 6, M.FIXED),
      cell(N.PHOTOSYNTHETIC, 8, 0),
    ];
    this.blueprintSprings = [edge(0, 1, 6, true), edge(0, 2, 8, false, 0.3)];
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
    this.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
  }
}

export const hinge = (seed) => withRandomSource(mulberry32(seed), () => new FreeHinge(1, mid, 29));
export const leaf = (seed) => withRandomSource(mulberry32(seed), () => new LightCollector(1, mid - 8, 24));
const child = (seed, parent) =>
  withRandomSource(mulberry32(seed), () => new SoftBody(2, mid - 8, 24, parent));
const matrices = ['weightsIH', 'weightsHH', 'weightsHO', 'biasesH', 'biasesO'];
function fresh(seed, source) {
  const b = leaf(seed);
  for (const k of matrices) data(b)[k] = structuredClone(data(source)[k]);
  return b;
}

export function chamber(b, orientation = 0, offset = 0) {
  const fluid = new FluidField(n, config.FLUID_DIFFUSION, config.FLUID_VISCOSITY, DT, sx, sy);
  const state = { softBodyPopulation: [b], particles: [], fluidField: fluid };
  syncRuntimeState({ fluidField: fluid, softBodyPopulation: state.softBodyPopulation });
  const light = new Float32Array(n * n);
  for (let i = 0; i < light.length; i++)
    light[i] = orientation === 0 ? 1 : Number(i % n < n / 2 === (orientation === 1));
  b.setSpatialGrid(initializeSpatialGrid(state, config));
  b.setParticles(state.particles);
  b.setLightField(light);
  b.setNutrientField(new Float32Array(n * n).fill(1));
  if (offset) b.translateBody(offset, 0);
  b.creatureEnergy = b.currentMaxEnergy * 0.5;
  assert.equal(data(b).outputVectorSize, 2 * b.muscles.length);
  assert.ok(b._evaluateBlueprintViability().ok);
  return { state, fluid };
}

function tick(t, b, chamber, rng) {
  chamber.fluid.step(t);
  rebuildSpatialGrid(chamber.state, config);
  withRandomSource(rng, () => b.updateSelf(DT, chamber.fluid));
  assert.ok(
    !b.isUnstable && b.creatureEnergy > 0 && b.creatureEnergy < b.currentMaxEnergy,
    'physiological bound reached at ' + t + ' ' + b.unstableReason,
  );
}

// The ablation retains the same passive stiffness, damping, receptor layout
// and neural sampling. Only the active contribution to axial force is removed.
export function silence(s) {
  const apply = s.applyForce;
  s.applyForce = function () {
    const tension = this.muscleTension;
    this.lengthAtActivation = length(this);
    this.muscleTension = 0;
    apply.call(this);
    this.muscleTension = tension;
  };
}

export function motion(seed = 922, ticks = 360, ablated = false) {
  config.LEARNING_RATE = 0;
  const b = hinge(seed),
    tank = chamber(b),
    edge = b.muscles[0];
  if (ablated) silence(edge);
  const actions = mulberry32(seed ^ 0x88182f03);
  const center = b.getAveragePosition();
  let minLength = Infinity,
    maxLength = 0,
    peakRigidError = 0,
    impulse = 0,
    peakSpeed = 0,
    peakStrain = 0,
    squares = 0;
  const samples = [];
  for (let t = 1; t <= ticks; t++) {
    tick(t, b, tank, actions);
    const l = length(edge);
    minLength = Math.min(minLength, l);
    maxLength = Math.max(maxLength, l);
    for (const s of b.springs)
      if (s.isRigid) peakRigidError = Math.max(peakRigidError, Math.abs(length(s) / s.restLength - 1));
    squares += (l - edge.restLength) ** 2;
    impulse += b.fluidCouplingBodyToFluidImpulse;
    peakStrain = Math.max(peakStrain, Math.abs(data(b).pendingState[config.NEURAL_INPUT_SIZE_BASE + 2]));
    peakSpeed = Math.max(peakSpeed, ...tank.fluid.Vx.map(Math.abs), ...tank.fluid.Vy.map(Math.abs));
    if (t % 6 === 0) samples.push([t, l, edge.activation, edge.muscleTension]);
    assert.equal(b.fluidCouplingSwimToFluidImpulse, 0);
  }
  const end = b.getAveragePosition();
  return {
    seed,
    ticks,
    ablated,
    minLength,
    maxLength,
    rmsDeformation: Math.sqrt(squares / ticks),
    peakRigidError,
    peakSpeed,
    impulse,
    peakStrain,
    drift: Math.hypot(end.x - center.x, end.y - center.y),
    tensionEnergy: b.energyCostFromMuscleTension,
    workEnergy: b.energyCostFromMuscleWork,
    accelerationClamps: b.motionGuardAccelerationClampEvents,
    edgeClamps: b.edgeLengthClampEvents,
    samples,
  };
}

function run(b, orientation, offset, seed, ticks, rate) {
  const tank = chamber(b, orientation, offset),
    actions = mulberry32(seed);
  config.LEARNING_RATE = rate;
  const initial = b.creatureEnergy;
  let active = 0,
    lengthSum = 0;
  for (let t = 1; t <= ticks; t++) {
    tick(t, b, tank, actions);
    active += b.muscles[0].activation;
    lengthSum += length(b.muscles[0]);
  }
  return {
    net: b.creatureEnergy - initial,
    photo: b.energyGainedFromPhotosynthesis,
    hold: b.energyCostFromMuscleTension,
    work: b.energyCostFromMuscleWork,
    activation: active / ticks,
    length: lengthSum / ticks,
    updates: data(b).learningUpdates,
  };
}

function paired(seed, orientation, training, evaluation, rate) {
  const train = seed ^ 0x6fc97f6b,
    test = seed ^ 0xe16fba83;
  const a = leaf(seed),
    f = leaf(seed);
  assert.deepEqual(data(a).innatePolicy, data(f).innatePolicy);
  const study = run(a, orientation, 0.65, train, training, rate);
  const control = run(f, orientation, 0.65, train, training, 0);
  const inherited = child(seed, a),
    innate = child(seed, f);
  assert.deepEqual(data(inherited).innatePolicy, data(innate).innatePolicy);
  assert.equal(data(innate).inheritedLearning, 0);
  assert.equal(data(inherited).pendingState, null);
  const offset = 0.4 + 0.5 * mulberry32(seed ^ 0xd1f593b9)();
  const score = (b) => run(b, orientation, offset, test, evaluation, 0);
  return {
    seed,
    orientation,
    offset,
    study,
    control,
    adult: score(fresh(seed, a)),
    frozen: score(fresh(seed, f)),
    inherited: score(inherited),
    innate: score(innate),
    transfer: data(inherited).inheritedLearning,
  };
}

function effect(rows, a, b) {
  const delta = (key) => rows.map((r) => r[a][key] - r[b][key]);
  const energy = delta('net'),
    avg = mean(energy);
  return {
    net: avg,
    standardError: Math.sqrt(mean(energy.map((x) => (x - avg) ** 2)) / (rows.length - 1)),
    wins: energy.filter((x) => x > 0).length,
    photo: mean(delta('photo')),
    hold: mean(delta('hold')),
    work: mean(delta('work')),
    activation: mean(delta('activation')),
    length: mean(delta('length')),
  };
}
export async function assay({
  rules = 14,
  start = 2001,
  seeds = 32,
  training = 1200,
  evaluation = 360,
  rate = 0.01,
} = {}) {
  await prepare(rules);
  const free = motion(),
    ablated = motion(922, 360, true);
  const rows = [];
  const summary = {};
  for (const orientation of [1, -1]) {
    const trials = Array.from({ length: seeds }, (_, i) =>
      paired(start + i, orientation, training, evaluation, rate),
    );
    summary[orientation === 1 ? 'nearLit' : 'farLit'] = {
      training: effect(trials, 'study', 'control'),
      adult: effect(trials, 'adult', 'frozen'),
      offspring: effect(trials, 'inherited', 'innate'),
      transfer: mean(trials.map((r) => r.transfer)),
    };
    rows.push(...trials);
  }
  return { settings: { start, seeds, training, evaluation, rate, rules }, summary, free, ablated, rows };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: Object.fromEntries(
      ['start', 'seeds', 'training', 'evaluation', 'rate', 'rules'].map((k) => [k, { type: 'string' }]),
    ),
  });
  const opts = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)]));
  console.log(JSON.stringify(await assay(opts)));
}
