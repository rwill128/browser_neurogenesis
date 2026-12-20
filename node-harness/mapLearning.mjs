#!/usr/bin/env node
// Detached controller diagnostic. Run node node-harness/mapLearning.mjs --rays --json
// Reward is the component of a normalized swimmer command along the
// lateral offset from mouth to target. Idle gives zero. No forces, water,
// eating or actual travel are simulated. --rays retains the older optical
// channels, including the existing SIGHT family of temporal connections.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import config from '../sim-server/public/full-sim/js/config.js';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { SoftBody } from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import { EyeTargetType, NodeType as N, RLRewardStrategy } from '../sim-server/public/full-sim/js/classes/constants.js';
import { IMAGE, POSE, SIGHT, MAP_HISTORY_RULES, createTemporal } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { STANDARD_DISCOUNT } from '../sim-server/public/full-sim/js/classes/creditTime.mjs';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { EYE_REACH } from '../sim-server/public/observatory/dimensions.mjs';
import { previewOutputs } from '../sim-server/public/observatory/foodBearing.mjs';

const stream = (id, lane) => mulberry32(Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(lane, 0x85ebca6b));
const choose = rng => rng() < .5 ? -1 : 1;
const kinds = [N.SWIMMER, N.NEURON, N.EYE, N.EATER, N.PHOTOSYNTHETIC];
const probes = ['image', 'pose', 'order'];
const priorRay = key => /^(seen|distance|angle)\//.test(key) || /\/(Eye forward|Eye lateral|Transmittance|Eye proximity)$/.test(key);

function controller(id, mask, parent) {
  const points = kinds.map((nodeType, i) => ({
    nodeType, policyOrigin: 'locus/1/' + i, radius: 1.5, mass: 1, ageTicks: 1,
    pos: {}, prevPos: {}, sensedFluidVelocity: { x: 0, y: 0 },
  }));
  points[1].neuronData = { hiddenLayerSize: 12 };
  points[2].eyeTargetType = EyeTargetType.PARTICLE;
  const body = Object.assign(Object.create(SoftBody.prototype), {
    id, absoluteAgeTicks: 0, creatureEnergy: 1e6, currentMaxEnergy: 2e6,
    rewardStrategy: RLRewardStrategy.ENERGY_CHANGE, massPoints: points,
    springs: points.filter(p => p !== points[2]).map(p => ({ p1: points[2], p2: p })),
    numSwimmerNodes: 1, numEyeNodes: 1, numEaterNodes: 1, numJetNodes: 0, numEmitterNodes: 0,
    numPredatorNodes: 0, numAttractorNodes: 0, numRepulsorNodes: 0, numPotentialGrabberNodes: 0,
    temporalGene: { mask, halfLife: 4, rate: .12, creditDecay: STANDARD_DISCOUNT },
    _shouldEvaluatePointActuation() { return this.enabled; },
  });
  const brain = body.brain = withRandomSource(stream(id, 1), () => new Brain(body, parent));
  const d = brain.brainNode.neuronData;
  assert.equal(d.outputVectorSize, 4);
  assert.ok(!d.localMemory && !d.eligibility && d.hiddenState.every(x => x === 0));
  if (parent) assert.deepEqual(d.temporal.weights, parent.temporal.weights.map(x => x * .25));
  return { body, brain, d };
}

// Independent static exposures. Only the first cell defines the material
// direction here. The eye sits off center. The ballast opposite the mouth
// moves with it, keeping the centroid, projected target and heading fixed.
// Held-out headings fall between training sectors, with stronger flow noise.
function scene(rng, held, order = false) {
  return {
    angle: (Math.floor(4 * rng()) + (held ? .5 : 0)) * Math.PI / 2 + .4 * (rng() - .5),
    flow: { x: (rng() - .5) * (held ? 1 : .3), y: (rng() - .5) * (held ? 1 : .3) },
    distance: 15 + 10 * rng(), strength: .65 + .35 * rng(),
    far: order ? 10 + 2 * rng() : 12 + 6 * rng(),
    near: order ? 7 + 2 * rng() : 4 + 3 * rng(), side: choose(rng),
  };
}

// Use the ordinary gather, including sampleBodyMap, on a separate sensor
// fixture. No previous payoff, efference copy or earlier movement can identify
// the trial. The ray is prescribed at the eye, without simulating detection.
function sampler(reader, rays) {
  const { body, brain, d } = reader, [swimmer, neuron, eye, mouth, ballast] = body.massPoints;
  const muted = rays ? [] : d.policyLayout.inputs.flatMap((key, j) => priorRay(key) ? [j] : []);
  return (s, type, sign) => {
    const c = Math.cos(s.angle), t = Math.sin(s.angle);
    function place(p, x, y) {
      p.prevPos = p.pos = { x: x*c-y*t, y: x*t+y*c };
    }
    // Both offsets in the order probe occupy the gap between training
    // ranges, on the same side. Switching their order reverses the answer.
    const targetY = type === 'image' ? sign*s.far :
      s.side * (type === 'order' && sign === s.side ? s.far : s.near);
    const mouthY = type === 'pose' ? -sign*s.far :
      s.side * (type === 'order' && sign !== s.side ? s.far : s.near);
    assert.equal(Math.sign(targetY - mouthY), sign);
    place(swimmer, 8, 0);
    place(neuron, -12, 0);
    place(eye, 4, 0);
    place(mouth, 0, mouthY);
    place(ballast, 0, -mouthY);
    swimmer.sensedFluidVelocity = s.flow;
    eye.seesTarget = true;
    eye.eyeTransmission = s.strength;
    eye.nearestTargetMagnitude = Math.hypot(s.distance, targetY) / EYE_REACH;
    eye.nearestTargetDirection = Math.atan2(s.distance*t + targetY*c, s.distance*c - targetY*t);
    for (const spring of body.springs) {
      const dx = eye.pos.x - spring.p2.pos.x, dy = eye.pos.y - spring.p2.pos.y;
      spring.restLength = Math.sqrt(dx*dx + dy*dy);
    }
    const input = brain._gatherBrainInputs(null, null, null);
    for (const i of muted) input[i] = 0;
    return { input, heading: brain.heading };
  };
}

function balanced(count, rng) {
  const deck = Array.from({length: count}, (_, i) => ({ type: i % 4 < 2 ? 'image' : 'pose', sign: i % 2 ? -1 : 1 }));
  for (let i = count - 1; i; i--) {
    const j = Math.floor(rng() * (i+1));
    [deck[i],deck[j]] = [deck[j],deck[i]];
  }
  return deck;
}

function train(actor, sample, { ticks, delay }, sham) {
  const { body, brain, d } = actor;
  const deck = balanced(ticks, stream(body.id, 2)), shuffled = balanced(ticks, stream(body.id, 3));
  const rng = stream(body.id, 4);
  const window = d.maxExperienceBufferSize;
  const end = Math.ceil((ticks + delay - 1) / window) * window;
  const payouts = new Float64Array(end + 1);
  let current;
  brain._gatherBrainInputs = () => current.input;
  for (let t = 0; t <= end; t++) {
    body.absoluteAgeTicks = t;
    body.enabled = t < ticks;
    if (body.enabled) current = sample(scene(rng, false), deck[t].type, deck[t].sign);
    else current = { input: Array(d.inputVectorSize).fill(0), heading: 0 };
    brain.heading = current.heading;
    const old = body.creatureEnergy;
    body.creatureEnergy += payouts[t];
    brain.process(1/60, null, null, null);
    if (t) assert.equal(d.lastReward, body.creatureEnergy - old);
    if (body.enabled) {
      const motor = body.massPoints[0].swimmerActuation;
      const lateral = motor.magnitude / config.MAX_SWIMMER_OUTPUT_MAGNITUDE * Math.sin(motor.angle - brain.heading);
      assert.ok(Math.abs(lateral - d.commandFeedback[1]) < 1e-12);
      payouts[t + delay] = (sham ? shuffled : deck)[t].sign * d.commandFeedback[1];
    }
  }
  assert.equal(d.experienceBuffer.length, 0);
  return d;
}

// Evaluate both signs from exactly one pre-decision state and one pair
// of Gaussian draws. Only the randomly chosen exposure advances history.
// The held-out noise ages never overlap training. For the acute controls
// silence only the learned direct readout. Adaptation and its common gain
// still process every channel, and the recurrent pathway remains intact.
function score(policy, id, sample, held, silence) {
  const rng = stream(id, 5);
  const temporal = createTemporal(policy.policyLayout, policy.temporal.gene);
  temporal.weights.set(policy.temporal.weights);
  if (silence) {
    assert.ok(!temporal.products);
    const { slots, weights } = temporal;
    for (let i = 0; i < weights.length; i++)
      if (policy.policyLayout.inputs[slots[i % slots.length]].startsWith(silence)) weights[i] = 0;
  }
  const d = { ...policy, temporal, hiddenState: Array(policy.hiddenLayerSize).fill(0), commandFeedback: [0, 0] };
  const body = { id, massPoints: [{ nodeType: N.SWIMMER }] };
  const proxy = { brainNode: { neuronData: d }, softBody: body };
  const result = { image: 0, pose: 0, order: 0 };
  function command(input) {
    d.rawOutputs = previewOutputs(d, input);
    Brain.prototype._applyBrainActionsToPoints.call(proxy, 1/60);
    return d.commandFeedback[1];
  }
  body.absoluteAgeTicks = 2 ** 31;
  for (let j = 0; j < held; j++) for (const type of probes) {
    const s = scene(rng, true, type === 'order');
    const { input: a, heading } = sample(s, type, 1);
    const b = sample(s, type, -1).input;
    proxy.heading = heading;
    if (j === 0 && type !== 'order') {
      const changed = policy.policyLayout.inputs.filter((_, i) => Math.abs(a[i]-b[i]) > 1e-12);
      assert.ok(changed.length && changed.every(k => k.startsWith(type+'/') || (type === 'image' && priorRay(k))));
    }
    result[type] += (command(a) - command(b)) / (2 * held);
    Brain.prototype._propagateBrainOutputs.call(proxy, rng() < .5 ? a : b);
    body.absoluteAgeTicks++;
  }
  return { ...result, mean: (result.image + result.pose) / 2 };
}

function measure(id, mask, options) {
  const sample = sampler(controller(id, mask), options.rays);
  const actor = controller(id, mask);
  const test = (d, silence) => score(d, id, sample, options.held, silence);
  const frozen = test(actor.d);
  assert.deepEqual(test(controller(id, mask, actor.d).d), frozen);
  const d = train(actor, sample, options, false);
  const trained = test(d), inherited = controller(id, mask, d).d;
  const child = test(inherited);
  const sham = test(train(controller(id, mask), sample, options, true));
  const noImage = mask & IMAGE ? test(d, 'image/') : trained;
  const noPose = mask & POSE ? test(d, 'pose/') : trained;
  return { id, mask, frozen, trained, child, sham, noImage, noPose, updates: d.learningUpdates,
    receptors: d.temporal.slots.length, transferred: inherited.inheritedTemporalChanges };
}

function estimate(xs) {
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  return { mean, se: Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (xs.length * (xs.length - 1))) };
}

export function runMapLearning({ rules = 113, start = 400, seeds = 32, ticks = 1200, held = 64, delay = 1,
  rays = false, mask = (rules >= MAP_HISTORY_RULES ? IMAGE | POSE : 0) | (rays ? SIGHT : 0), json = false } = {}) {
  assert.ok([113, MAP_HISTORY_RULES].includes(rules));
  assert.ok([start, seeds, ticks, held, delay, mask].every(Number.isSafeInteger));
  assert.ok(start >= 0 && start + seeds <= 2**32 && seeds >= 2 && ticks > 0 && ticks <= 1e6 &&
    ticks % 4 === 0 && held > 0 && held <= 1e6 && delay > 0 && delay <= ticks);
  const allowed = (rules >= MAP_HISTORY_RULES ? IMAGE | POSE : 0) | (rays ? SIGHT : 0);
  assert.ok(mask >= 0 && mask <= allowed && !(mask & ~allowed), 'Mask must match the selected rules and active sensors');
  const settings = {
    EVOLUTION_RULES: rules, SENSORY_CONTROL: true, RECURRENT_LEARNING: true, TRANSMIT_LEARNING: true,
    NUMERIC_POLICY_INPUTS: true, EYE_DETECTION_RADIUS: EYE_REACH, EXPLORATION_SEED: 1321,
    LEARNING_RATE: .01, GLOBAL_MUTATION_RATE_MODIFIER: 0, MAX_SWIMMER_OUTPUT_MAGNITUDE: 6,
    WORLD_WIDTH: 600, WORLD_HEIGHT: 440, DISCOUNT_FACTOR_GAMMA: STANDARD_DISCOUNT,
  };
  const previous = { ...config };
  try {
    Object.assign(config, settings);
    const rows = Array.from({ length: seeds }, (_, i) => measure(start + i, mask, { ticks, held, delay, rays }));
    const summary = {};
    for (const name of ['mean', 'image', 'pose', 'order']) {
      const means = {};
      for (const key of ['frozen','trained','sham','child']) means[key] = estimate(rows.map(r => r[key][name]));
      for (const [key, a, b] of [['gain','trained','frozen'],['overSham','trained','sham'],['transfer','child','frozen'],
        ['directImage','trained','noImage'],['directPose','trained','noPose']])
        means[key] = estimate(rows.map(r => r[a][name] - r[b][name]));
      summary[name] = means;
    }
    return { rules, start, seeds, ticks, held, delay, rays, mask, summary, ...(json && { rows }) };
  } finally {
    for (const key of Object.keys(settings)) if (!Object.hasOwn(previous, key)) delete config[key];
    Object.assign(config, previous);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const numeric = ['rules', 'start', 'seeds', 'ticks', 'held', 'delay', 'mask'];
  const { values } = parseArgs({ options: {
    ...Object.fromEntries(numeric.map(k => [k, { type: 'string' }])), rays: { type: 'boolean' }, json: { type: 'boolean' },
  } });
  for (const k of numeric) if (values[k] !== undefined) values[k] = Number(values[k]);
  console.log(JSON.stringify(runMapLearning(values), null, 2));
}
