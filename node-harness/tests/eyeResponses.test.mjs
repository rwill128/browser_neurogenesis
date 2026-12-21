import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../js/classes/SoftBody.js';
import config from '../../js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { seedModulation, rebindModulation, inspectModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { eyeRow, seedEyeResponses, inheritEyes, eyePlan, releaseEyes, inspectEyeResponses,
  validEyeResponses, validEyeRelease, validEyePlan } from '../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

// Same anatomy, clocks, energy, exploration and relative bearing. Unless
// explicitly enabled the only plastic path is the eye's own readout.
function fixture(t, brain = true, same = false) {
  const old = config.EVOLUTION_RULES;
  config.EVOLUTION_RULES = 148;
  t.after(() => { config.EVOLUTION_RULES = old; });
  const types = [N.EYE, N.EYE, N.SWIMMER];
  if (brain) types.push(N.NEURON);
  const massPoints = types.map((nodeType, i) => ({
    nodeType, pos: { x: i, y: 0 }, policyOrigin: 'locus/20/' + i, eyeTargetType: same ? 0 : i % 2,
    seesTarget: false, nearestTargetDirection: Math.PI / 2, nearestTargetMagnitude: 0, eyeTransmission: 1,
    activationIntervalGene: 1, predatorRadiusGene: .5, swimmerActuation: {}, jetData: {}, dyeColor: [],
  }));
  const b = Object.assign(Object.create(SoftBody.prototype), {
    id: 20, massPoints, restAxis: 0, absoluteAgeTicks: 0, creatureEnergy: 50, currentMaxEnergy: 100,
    blueprintPoints: massPoints.map(p => ({ relX: p.pos.x, relY: 0, policyLocus: p.policyOrigin,
      nodeType: p.nodeType, eyeTargetType: p.eyeTargetType })),
    motionGene: { pace: 1, phase: 0, drive: .75, pulse: 0, lag: .5, bearing: .5,
      sweep: 0, touch: .5, sight: .5, steer: .5, tint: 0 },
    actuationIntervalSamples: 0, actuationIntervalTotal: 0, actuationIntervalSkips: 0,
    actuationEvaluations: 0, actuationSkips: 0, actuationEvaluationsByNodeType: {}, actuationSkipsByNodeType: {},
  });
  if (brain) {
    b.modulation = seedModulation(mulberry32(1));
    Object.assign(b.modulation.gene, { enabled: true, reliance: 1, plasticity: 1, retention: .5 });
    b.modulation.gene.network.fill(0);
  }
  seedEyeResponses(b, mulberry32(2));
  for (const r of b.eyeResponses) { r.drive = r.steer = 0; r.inputs.fill(0); }
  return b;
}

function issue(b, first, second) {
  const [a, c, motor] = b.massPoints;
  a.seesTarget = !!first;
  a.eyeTransmission = first;
  c.seesTarget = !!second;
  c.eyeTransmission = second;
  b._prepareActuationStateForTick();
  assert.equal(applyGeneticMotion(b, DT, null), 1);
  b.absoluteAgeTicks++;
  return motor.swimmerActuation.angle;
}

test('a brainless swimmer combines opposing eyes, retaining the weaker signal and bounding total effort', t => {
  const b = fixture(t, false);
  Object.assign(b.eyeResponses[0], { drive: .25, steer: .5 });
  Object.assign(b.eyeResponses[1], { drive: -.25, steer: -.5 });
  assert.equal(issue(b, 1, 0), Math.PI / 2);
  assert.equal(b.massPoints[2].currentExertionLevel, Math.tanh(.75));
  assert.equal(issue(b, 0, 1), -Math.PI / 2);
  assert.equal(b.massPoints[2].currentExertionLevel, Math.tanh(.25));
  assert.equal(issue(b, 1, 1), 0);
  assert.equal(issue(b, .75, .25), Math.PI / 4);
  b.massPoints[1].nearestTargetDirection = -Math.PI / 2;
  assert.equal(issue(b, 1, 1), Math.PI / 2);
  assert.equal(issue(b, 0, 0), 0);
  assert.equal(inspectEyeResponses(b)[0].learned, null);
});

test('each eye can independently activate recurrent memory, including two eyes of the same type', t => {
  const b = fixture(t, true, true);
  b.modulation.gene.plasticity = 0;
  b.modulation.gene.network[11] = 1;
  b.eyeResponses[0].inputs[1] = 1;
  b.eyeResponses[1].inputs[1] = -1;
  const first = issue(b, 1, 0);
  assert.ok(first > 0 && issue(b, 0, 0) > 0);
  b.modulation.state.hidden.fill(0);
  assert.equal(issue(b, 0, 1), -first);
  b.modulation.state.hidden.fill(0);
  assert.equal(issue(b, 1, 1), 0);
});

test('only the previously active eye gets first credit, even if a different eye sees the meal', t => {
  const b = fixture(t);
  issue(b, 1, 0);
  b.creatureEnergy += 2;
  issue(b, 0, 1);
  assert.ok(b.eyeResponses[0].learned.some(Boolean));
  assert.deepEqual(b.eyeResponses[1].learned, Array(6).fill(0));
  const current = inspectEyeResponses(b);
  b.modulation.gene.plasticity = 0;
  assert.equal(issue(b, 0, 1), 0);
  assert.notEqual(issue(b, 1, 0), 0);
  assert.deepEqual(current[0].learned, b.eyeResponses[0].learned);
  b.massPoints.pop();
  rebindModulation(b);
  assert.equal(b.modulation.state, null);
  assert.ok(b.eyeResponses.every(r => !r.trace && !r.learned));
  assert.equal(issue(b, 1, 0), 0);
});

test('opposite energy contingencies teach opposite responses to identical bearings and reverse when swapped', t => {
  // A controlled learning assay only. The actual world provides no such
  // label or bonus, and evaluation is silent with exploration switched off.
  function train(sign, freezeModulation) {
    const b = fixture(t), draw = mulberry32(42);
    b[TRIAL] = { freezeModulation };
    for (let i = 0; i < 600; i++) {
      const left = draw() < .5;
      const turn = issue(b, +left, +!left);
      b.creatureEnergy += sign * (left ? 1 : -1) * Math.sign(turn);
    }
    b.modulation.gene.plasticity = 0;
    return [issue(b, 1, 0), issue(b, 0, 1)];
  }
  const ordinary = train(1, false), reverse = train(-1, false);
  assert.ok(ordinary[0] > .1 && ordinary[1] < -.1, ordinary.join(','));
  assert.ok(reverse[0] < -.1 && reverse[1] > .1, reverse.join(','));
  assert.deepEqual(train(1, true), [0, 0]);
});

test('each locus mutates separately, follows the pollen tract and transmits a detached fraction of learning', t => {
  const a = fixture(t), b = fixture(t), child = fixture(t);
  issue(a, 1, 0);
  a.creatureEnergy++;
  issue(a, 0, 0);
  a.eyeResponses[0].drive = .75;
  b.eyeResponses[1].drive = -.9;
  const donor = { eyeGenes: eyePlan(a), eyeChanges: releaseEyes(a), donorFrame: false, loci: ['locus/20/0'] };
  const atRelease = a.eyeResponses[0].learned.map(v => v * .5);
  a.eyeResponses[0].learned.fill(0);
  assert.ok(validEyePlan({ ...a, eyeGenes: donor.eyeGenes }, a));
  assert.ok(validEyeRelease(donor.eyeChanges, donor.eyeGenes, true));
  inheritEyes(child, b, donor, 0, mulberry32(3));
  const [food, body] = child.eyeResponses;
  assert.equal(food.drive, .75);
  assert.equal(body.drive, -.9);
  assert.equal(body.inherited, null);
  assert.deepEqual(food.inherited, atRelease);
  assert.equal(food.trace, null);
  assert.notEqual(food.inherited, donor.eyeChanges[0].inherited);
  assert.equal(inspectModulation(child).inherited, true);
  assert.ok(validEyeResponses(child));
  child.modulation[TRIAL] = { noTransmission: true };
  assert.deepEqual(releaseEyes(child), []);
  const mutant = fixture(t);
  let i = 0;
  inheritEyes(mutant, b, null, .1, () => [0, .9, .1][i++] ?? .9);
  assert.notEqual(mutant.eyeResponses[0].drive, b.eyeResponses[0].drive);
  assert.deepEqual(mutant.eyeResponses[1], b.eyeResponses[1]);
  assert.notEqual(mutant.eyeResponses[1].inputs, b.eyeResponses[1].inputs);
});

test('embryo admission, tissue loss and eye growth preserve identities without reusing other eyes', t => {
  const b = fixture(t);
  const [left, right] = b.massPoints;
  b.id = 22;
  b.blueprintPoints[0].policyLocus = null;
  left.policyOrigin = b.eyeResponses[0].policyOrigin = 'embryo/0';
  setOrganLoci(b, true);
  assert.equal(b.eyeResponses[0].policyOrigin, 'locus/22/0');
  b.eyeResponses[1].drive = -.8;
  b.massPoints.shift();
  rebindModulation(b);
  assert.equal(inspectEyeResponses(b)[0].drive, -.8);
  const grown = { ...right, policyOrigin: 'dev/site-22-0/0/0/0/tip/1/12_locus/20/2.5/12_locus/20/3.4' };
  b.massPoints.push(grown);
  rebindModulation(b);
  assert.ok(validEyeResponses(b));
  const g = b.eyeResponses[2];
  const child = fixture(t);
  child.growthGenome = { growthProgram: [{ site: { id: 'site-22-0' } }] };
  inheritEyes(child, b, null, 0, mulberry32(8));
  child.massPoints.push({ ...grown });
  rebindModulation(child);
  assert.equal(inspectEyeResponses(child).at(-1).drive, g.drive);
  assert.notEqual(child.eyeResponses.at(-1).inputs, g.inputs);
  child.massPoints.at(-1).eyeTargetType = 0;
  rebindModulation(child);
  assert.notEqual(inspectEyeResponses(child).at(-1).drive, g.drive);
});

test('an actual growth event attaches an independent response to the new eye', async t => {
  const w = await createBasin({ seed: 1321, habitat: 'archipelago', scale: 4, gpu: false, controller: 'adaptive' });
  t.after(() => w.dispose());
  const b = w.population.find(b => b.numEyeNodes && !b.massPoints.some(p => p.nodeType === N.NEURON));
  const before = structuredClone(b.eyeResponses);
  b.creatureEnergy = b.currentMaxEnergy;
  b.absoluteAgeTicks = 1;
  b.growthCooldownRemaining = 0;
  Object.assign(b.growthGenome, {
    growthChancePerTick: 1, growthStages: [], growthProgram: [{ op: 'GROW' }],
    growthPlan: { symmetryMode: 'none', branchDepthCap: 8 },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    newNodeTypeWeights: [{ nodeType: N.EYE, weight: 1 }],
  });
  assert.ok(withRandomSource(mulberry32(811), () => b._attemptGrowthStep(DT)));
  assert.equal(b.eyeResponses.length, before.length + 1);
  assert.deepEqual(b.eyeResponses.slice(0, -1), before);
  assert.ok(validEyeResponses(b));
});

test('a save rejects corrupted eye channels in living animals, pollen and dormant seeds', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, controller: 'adaptive' });
  t.after(() => w.dispose());
  for (let i = 0; i < 600; i++) w.step();
  async function reject(obj, key, value) {
    const old = obj[key];
    obj[key] = value;
    try { await assert.rejects(loadFrames(checkpointFrames(w)), /Invalid/); }
    finally { obj[key] = old; }
  }
  const b = w.population.find(b => b.eyeResponses.some(r => r.learned?.some(Boolean)));
  const r = b.eyeResponses.find(r => r.learned);
  await reject(r, 'drive', 1.01);
  await reject(r, 'inputs', Array(7).fill(0));
  await reject(r, 'trace', r.learned);
  await reject(r.learned, 0, NaN);
  await reject(b, 'eyeResponses', []);
  const pollen = w.dispersal.motes.find(m => m.eyeChanges?.some(r => r.inherited && r.policyOrigin.startsWith('locus/')));
  await reject(pollen.donor.genome.eyeGenes[0], 'steer', -2);
  await reject(pollen.eyeChanges.find(r => r.inherited).inherited, 0, 3);
  const seed = w.dispersal.motes.find(m => m.kind === 'seed' && m.embryo.eyeResponses.length);
  await reject(seed.embryo, 'eyeResponses', []);
});

test('rules 147 worlds keep shared motion through reproduction, a save and continuation', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, controller: 'adaptive', rules: 147 });
  t.after(() => w.dispose());
  for (let i = 0; i < 600; i++) w.step();
  assert.ok(w.births && w.dispersal.motes.some(m => m.kind === 'pollen'));
  assert.ok(w.population.every(b => !b.eyeResponses && !inspectEyeResponses(b)));
  const copy = await loadFrames(checkpointFrames(w));
  t.after(() => copy.dispose());
  assert.equal(copy.rules, 147);
  for (let i = 0; i < 15; i++) { w.step(); copy.step(); }
  assert.equal(await digest(w), await digest(copy));
});

test('a wild animal grows neural tissue and each eye’s lifetime learning changes the same real stroke', async t => {
  const w = await createBasin({ seed: 1321, habitat: 'archipelago', scale: 4, controller: 'adaptive',
    rules: 148, gpu: false });
  t.after(() => w.dispose());
  const b = w.living.get(13);
  assert.equal(inspectModulation(b).neurons, 0);
  while (w.tick < 272) w.step();
  assert.equal(b.modulation.samples, 0);
  w.step();
  assert.equal(b.modulation.samples, 1);
  while (w.tick < 381) w.step();
  assert.ok(b.modulation.updates > 0);
  // Take one snapshot immediately after the real optical scan. All copies
  // have the same energy, posture, brain memory, clocks and exploration.
  const gather = b._updateSensoryInputsAndDefaultActivations;
  let snapshot;
  t.mock.method(b, '_updateSensoryInputsAndDefaultActivations', function (...args) {
    const result = gather.apply(this, args);
    snapshot = encodeBody(this);
    return result;
  });
  w.step();
  const motor = b.massPoints[6];
  assert.equal(motor.nodeType, N.SWIMMER);
  assert.ok(motor.swimmerActuation.magnitude > 0);
  function replay(reset) {
    const c = decodeBody(snapshot, w.state, w.rules);
    const eyes = inspectEyeResponses(c);
    assert.ok(eyes.length === 2 && eyes.every(e => e.signal > 0));
    if (reset) {
      const p = c.massPoints[eyes.find(e => e.target === reset).index];
      const r = eyeRow(c.eyeResponses, p);
      r.learned = r.inherited?.slice() ?? Array(6).fill(0);
      r.trace.fill(0); // prevent an outstanding reward from immediately retraining this eye
    }
    applyGeneticMotion(c, DT, w.fluid);
    return c.massPoints[6].swimmerActuation;
  }
  const control = replay();
  assert.deepEqual(control, motor.swimmerActuation);
  for (const target of ['food', 'body']) {
    const muted = replay(target);
    assert.ok(Math.abs(muted.angle - control.angle) > .0001);
    assert.ok(Math.abs(muted.magnitude - control.magnitude) > .0001);
  }
});
