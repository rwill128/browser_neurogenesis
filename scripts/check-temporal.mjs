// Standalone diagnostic. Run in a fresh Node process from the repository root.
// One stationary receptor samples an upstream current on three ticks. The
// pulse ends before the decision. The controller cannot see the particle.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    carry: { type: 'boolean', default: false },
    flow: { type: 'boolean', default: false },
    first: { type: 'string', default: '2800' },
    count: { type: 'string', default: '12' },
    held: { type: 'string', default: '16' },
    trials: { type: 'string', default: '120' },
  },
});
const [first, count, held, trials] = ['first', 'count', 'held', 'trials'].map((k) => Number(values[k]));
assert([first, count, held, trials].every((x) => Number.isSafeInteger(x) && x > 0));

const root = new URL('../sim-server/public/', import.meta.url);
const js = (p) => import(new URL('full-sim/js/' + p, root));
const { default: config } = await js('config.js');
const { createBasin, DT } = await import(new URL('observatory/world.mjs', root));
const { FluidField } = await js('classes/FluidField.js');
const { Particle } = await js('classes/Particle.js');
const { SoftBody } = await js('classes/SoftBody.js');
const { NodeType: N, MovementType: M, EyeTargetType, RLRewardStrategy } = await js('classes/constants.js');
const { syncRuntimeState } = await js('engine/runtimeState.js');
const { initializeSpatialGrid } = await js('engine/initWorld.mjs');
const { rebuildSpatialGrid } = await js('engine/stepWorld.mjs');
const { withRandomSource } = await js('engine/randomScope.mjs');
const { mulberry32 } = await js('engine/random.mjs');
const { createTemporal, clearTemporalCredit, ALL_RECEPTORS, FLOW } = await js('classes/temporal.mjs');

// Pin the controller, physics and energy accounting to the rules under test.
const source = await createBasin({ scale: 1, rules: 33, gpu: false, seed: 1321 });
source.dispose();
const n = 16,
  sx = 600 / 96,
  sy = 440 / 96,
  x0 = 8 * sx + 0.16,
  y0 = 8 * sy;
const rate = config.LEARNING_RATE,
  cue = 3,
  warm = 8,
  horizon = 10;
Object.assign(config, {
  WORLD_WIDTH: n * sx,
  WORLD_HEIGHT: n * sy,
  FLUID_GRID_SIZE_CONTROL: n,
  GRID_COLS: Math.ceil((n * sx) / config.GRID_CELL_SIZE),
  GRID_ROWS: Math.ceil((n * sy) / config.GRID_CELL_SIZE),
  GLOBAL_MUTATION_RATE_MODIFIER: 0,
  BODY_SCALE_MUTATION_CHANCE: 0,
  GROWTH_ENABLED: false,
  VARY_ANATOMY: false,
});
syncRuntimeState({ mutationStats: {} });
const stream = (seed, k) => mulberry32((Math.imul(seed + 41, 0x713ca529) ^ Math.imul(k, 0x9e3779b1)) >>> 0);
const nextSeed = (random) => Math.floor(random() * 2 ** 32);

class Collector extends SoftBody {
  createShape(x, y) {
    this.blueprintPoints = [
      [N.NEURON, 8.3, 1.4 - 12],
      [N.EYE, -2.1, 0],
      [N.EATER, 8.3, 1.4],
    ].map(([nodeType, relX, relY], i) => ({
      nodeType,
      relX,
      relY,
      mass: 0.5,
      radius: 1,
      movementType: i === 2 ? M.NEUTRAL : M.FIXED,
      canBeGrabber: false,
      dyeColor: [0, 0, 0],
      neuronDataBlueprint: i === 0 ? { hiddenLayerSize: 10 } : null,
      activationIntervalGene: 8,
      predatorRadiusGene: 2,
      eyeTargetType: EyeTargetType.FOREIGN_BODY_POINT,
    }));
    this.blueprintSprings = [1, 2].map((i) => {
      const a = this.blueprintPoints[0],
        b = this.blueprintPoints[i];
      return {
        p1Index: 0,
        p2Index: i,
        restLength: Math.hypot(a.relX - b.relX, a.relY - b.relY),
        isRigid: i === 1,
        contractility: i === 1 ? 0 : 0.3,
        stiffness: 185,
        damping: 22,
        activationIntervalGene: 8,
      };
    });
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
    this.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
  }
}

function make(seed, mode, trained) {
  const child = mode === 'offspring' || mode === 'sibling';
  const b = withRandomSource(stream(seed, 1), () =>
    child ? new SoftBody(2, x0, y0, trained.b) : new Collector(1, x0, y0),
  );
  if (child) {
    assert.deepEqual(b.brain.brainNode.neuronData.policyLayout, trained.d.policyLayout);
    assert.deepEqual(
      b.brain.brainNode.neuronData.temporal.weights,
      trained.s.weights.map((w) => w * 0.25),
    );
  }
  const brain = b.brain,
    d = brain.brainNode.neuronData;
  const f = new FluidField(n, config.FLUID_DIFFUSION, config.FLUID_VISCOSITY, DT, sx, sy);
  const state = { softBodyPopulation: [b], particles: [], fluidField: f };
  b.setSpatialGrid(initializeSpatialGrid(state, config));
  b.setParticles(state.particles);
  b.setLightField(new Float32Array(n * n).fill(0.84));
  b.setNutrientField(new Float32Array(n * n).fill(1));
  const s = child
    ? d.temporal
    : (d.temporal = createTemporal(d.policyLayout, {
        mask: mode === 'original' ? 0 : values.flow ? FLOW : ALL_RECEPTORS,
        rate: values.flow ? 0.12 : 0.18,
        halfLife: 3,
      }));
  if (!child) b.temporalGene = { ...s.gene };
  const c = { b, d, f, s, state, initial: b.massPoints.map((p) => [p.pos.x, p.pos.y]) };
  // Matched children get the same ordinary recurrent inheritance. Remove
  // only the learned projection in the sibling. Keep its metabolic cost.
  if (mode === 'sibling') s.weights.fill(0);
  if (trained && !child) {
    for (const k of ['weightsIH', 'weightsHH', 'weightsHO', 'biasesH', 'biasesO'])
      d[k] = structuredClone(trained.d[k]);
    s.weights.set(trained.s.weights);
  }
  const forward = brain._propagateBrainOutputs;
  brain._propagateBrainOutputs = function (x) {
    if (c.tick === cue) {
      c.raw = x.slice();
      if (mode === 'erase') {
        d.hiddenState.fill(0);
        s.senses.fill(-1, s.slots.length, 2 * s.slots.length);
      }
    }
    forward.call(this, x);
  };
  return c;
}

function reset(c) {
  const { b, d, s, initial } = c;
  syncRuntimeState({ fluidField: c.f, softBodyPopulation: c.state.softBodyPopulation });
  b.creatureEnergy = b.currentMaxEnergy * 0.12;
  b.energyGainedFromEating = b.absoluteAgeTicks = b.ticksSinceBirth = 0;
  b.massPoints.forEach((p, i) => {
    p.pos.x = p.prevPos.x = initial[i][0];
    p.pos.y = p.prevPos.y = initial[i][1];
    p.force.x = p.force.y = p.ageTicks = p.currentExertionLevel = 0;
    p.senescenceScale = 1;
    p.actuationCooldownByChannel.node = cue;
    p.seesTarget = false;
    p.nearestTargetMagnitude = p.nearestTargetDirection = 0;
  });
  const m = b.muscles[0];
  m.activation = m.excitation = m.muscleTension = 0;
  m.actuationCooldownByChannel.edge = cue;
  // Always settle the final action first. For the carry condition do
  // not clear the learner between successive *training* encounters.
  if (!(values.carry && config.LEARNING_RATE > 0)) {
    d.hiddenState = Array(d.hiddenLayerSize).fill(0);
    delete d.eligibility;
    clearTemporalCredit(s);
    s.senses.fill(0);
    s.senses.fill(-1, s.slots.length, 2 * s.slots.length);
  }
  d.previousHiddenState = d.pendingState = null;
  d.previousEnergyChangeForNN = d.framesSinceLastTrain = 0;
  d.previousEnergyForReward = b.creatureEnergy;
  d.currentFrameActionDetails = [];
  d.experienceBuffer = [];
}

function encounter(c, seed, history, future) {
  reset(c);
  const { b, d, f, state } = c,
    start = b.creatureEnergy;
  const random = mulberry32(seed);
  const vx = 0.86 * (1 + 0.12 * (random() - 0.5));
  const vy = Math.fround(1.15 * (1 + 0.2 * (random() - 0.5)));
  const x = x0 + 0.12 * (random() - 0.5),
    y = y0 + 0.3 * (random() - 0.5);
  const noise = nextSeed(random),
    actions = mulberry32(nextSeed(random));
  f.Vx.fill(vx);
  f.Vy.fill(0);
  for (let j = 0; j < n; j++) f.Vy.fill(history * vy, j * n, j * n + n / 2);

  // Back-solve only the release position. Current, random initial velocity,
  // and the actual particle integrator determine all its sensed movement.
  const launch = (x, y, rng) => withRandomSource(rng, () => new Particle(x, y, f));
  const rng = mulberry32(noise),
    ticks = warm + cue;
  const p0 = launch(x - ticks * vx * 100 * DT, y - ticks * history * vy * 100 * DT, rng);
  const ax = p0.pos.x,
    ay = p0.pos.y;
  withRandomSource(rng, () => {
    for (let j = 0; j < ticks; j++) p0.update(DT);
  });
  const motion = mulberry32(noise);
  const p = launch(ax + (x - p0.pos.x), ay + (y - p0.pos.y), motion);
  withRandomSource(motion, () => {
    for (let j = 0; j < warm; j++) p.update(DT);
  });
  state.particles.length = 0;
  state.particles.push(p);
  let commands,
    rewards = 0;
  for (let t = 0; t < horizon; t++) {
    c.tick = t;
    f.Vx.fill(vx);
    f.Vy.fill(0);
    if (t < cue) for (let j = 0; j < n; j++) f.Vy.fill(history * vy, j * n, j * n + n / 2);
    if (t === cue) {
      assert(Math.abs(p.pos.x - x) < 1e-10 && Math.abs(p.pos.y - y) < 1e-10);
      p.pos.x = x;
      p.pos.y = y;
    }
    rebuildSpatialGrid(state, config);
    withRandomSource(actions, () => b.updateSelf(DT, f));
    if (t) rewards += d.lastReward;
    assert(
      !b.massPoints[1].seesTarget &&
        !b.isUnstable &&
        b.creatureEnergy > 0 &&
        b.creatureEnergy < b.currentMaxEnergy,
    );
    assert.equal(d.currentFrameActionDetails.length, t === cue ? 2 : 0);
    if (t === cue) {
      assert(!p.isEaten);
      commands = d.currentFrameActionDetails.map((a) => a.sampledAction);
      // Change hidden momentum only after the policy has acted.
      p.vel.y += (future - history) * vy * (1 - (1 - config.PARTICLE_FLUID_INFLUENCE) ** ticks);
    }
    if (!p.isEaten) withRandomSource(motion, () => p.update(DT));
  }
  b.brain._updateBrainTrainingBuffer(d.pendingState, d.previousEnergyChangeForNN);
  b.brain._triggerBrainPolicyUpdateIfNeeded();
  const net = b.creatureEnergy - start;
  assert(Math.abs(rewards + d.lastReward - net) < 1e-9);
  return { net, capture: Number(p.isEaten), observation: c.raw, commands };
}

function train(seed, mode) {
  config.LEARNING_RATE = rate;
  const c = make(seed, mode);
  const geometry = stream(seed, 218),
    side = stream(seed, 72),
    alternate = stream(seed, 89);
  for (let i = 0; i < trials; i++) {
    const h = side() < 0.5 ? -1 : 1;
    encounter(c, nextSeed(geometry), h, mode === 'shuffled' ? (alternate() < 0.5 ? -1 : 1) : h);
  }
  return c;
}

function measure(seed, mode, learned) {
  config.LEARNING_RATE = 0;
  const c = make(seed, mode, learned),
    geometry = stream(seed, 441);
  let meals = 0,
    flipped = 0,
    net = 0;
  for (let i = 0; i < held; i++) {
    const draw = nextSeed(geometry);
    let previous;
    for (const h of [-1, 1]) {
      const a = encounter(c, draw, h, h),
        b = encounter(c, draw, h, -h);
      assert.deepEqual(a.observation, b.observation);
      assert.deepEqual(a.commands, b.commands);
      if (previous) {
        assert.deepEqual(a.observation, previous.observation);
        if (mode === 'erase') assert.deepEqual(a.commands, previous.commands);
      }
      previous = a;
      meals += a.capture;
      flipped += b.capture;
      net += a.net;
    }
  }
  return { capture: meals / (2 * held), history: (meals - flipped) / (4 * held), net: net / (2 * held) };
}

const results = [];
for (let seed = first; seed < first + count; seed++) {
  const learned = train(seed, 'direct');
  const direct = measure(seed, 'direct', learned),
    erased = measure(seed, 'erase', learned);
  assert.equal(erased.history, 0);
  const unreliable = train(seed, 'shuffled');
  results.push({
    seed,
    direct,
    erased,
    original: measure(seed, 'original', train(seed, 'original')),
    shuffled: measure(seed, 'shuffled', unreliable),
    offspring: measure(seed, 'offspring', learned),
    sibling: measure(seed, 'sibling', learned),
    shuffledOffspring: measure(seed, 'offspring', unreliable),
    shuffledSibling: measure(seed, 'sibling', unreliable),
  });
}
const mean = (f) => results.reduce((a, r) => a + f(r), 0) / count;
function contrast(effect) {
  const gain = mean(effect);
  const sum = results.reduce((s, r) => s + (effect(r) - gain) ** 2, 0);
  return { gain, pairedSE: count > 1 ? Math.sqrt(sum / (count * (count - 1))) : null };
}
const learned = contrast((r) => r.direct.history - r.shuffled.history);
const inherited = contrast(
  (r) => r.offspring.history - r.sibling.history - (r.shuffledOffspring.history - r.shuffledSibling.history),
);
const summary = Object.fromEntries(
  [
    'original',
    'direct',
    'shuffled',
    'erased',
    'offspring',
    'sibling',
    'shuffledOffspring',
    'shuffledSibling',
  ].map((mode) => [
    mode,
    {
      capture: mean((r) => r[mode].capture),
      history: mean((r) => r[mode].history),
      net: mean((r) => r[mode].net),
    },
  ]),
);
console.log(
  JSON.stringify(
    { first, count, trials, held, carry: values.carry, flow: values.flow, summary, learned, inherited },
    null,
    2,
  ),
);
