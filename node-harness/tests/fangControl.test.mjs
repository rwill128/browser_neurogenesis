import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FANG_CONTROL_RULES, fangProjection, fangTarget, moveFang } from '../../sim-server/public/full-sim/js/classes/fangControl.mjs';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { seedModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';

function fixture(t, brain = false) {
  const before = config.EVOLUTION_RULES;
  config.EVOLUTION_RULES = FANG_CONTROL_RULES;
  t.after(() => { config.EVOLUTION_RULES = before; });
  const point = (nodeType, x) => ({ nodeType, pos: { x, y: 0 }, radius: 1, policyOrigin: 'locus/' + x,
    activationIntervalGene: 1, predatorRadiusGene: 1 });
  const eye = Object.assign(point(N.EYE, 0), { eyeTargetType: 1, seesTarget: true,
    nearestTargetMagnitude: 0, nearestTargetDirection: 0, eyeTransmission: 1 });
  const body = Object.assign(Object.create(SoftBody.prototype), {
    id: 7, currentMaxEnergy: 40, creatureEnergy: 20, numEyeNodes: 1,
    massPoints: [point(N.PREDATOR, -5), point(N.PREDATOR, 5), eye],
    surfaceGenes: { retraction: .5 },
    motionGene: { pace: 1, phase: 0, drive: .5, pulse: 0, lag: .5, bearing: .5,
      sweep: 0, touch: .5, sight: 1, steer: .5, tint: 0 },
    eyeResponses: [{ policyOrigin: eye.policyOrigin, target: 1, steer: 1, drive: 0, inputs: Array(8).fill(0) }],
    actuationIntervalSamples: 0, actuationIntervalTotal: 0, actuationEvaluations: 0, actuationSkips: 0,
    actuationEvaluationsByNodeType: {}, actuationSkipsByNodeType: {},
  });
  if (brain) {
    body.massPoints.push(point(N.NEURON, 0));
    body.modulation = seedModulation(mulberry32(42));
    Object.assign(body.modulation.gene, { enabled: true, reliance: 1, plasticity: 1 });
    body.modulation.gene.network.fill(0);
    body.eyeResponses[0].steer = 0;
  }
  return body;
}

function sample(b, age) {
  b.absoluteAgeTicks = age;
  b._prepareActuationStateForTick();
  applyGeneticMotion(b, 1 / 60);
  return b.massPoints.slice(0, 2).map(p => p.currentExertionLevel);
}

test('opposing fangs read a reversible visual gradient, individual touch and independent clocks', t => {
  const b = fixture(t), [left, right, eye] = b.massPoints;
  assert.deepEqual(sample(b, 0), [0, 1]);
  left.actuationCooldownByChannel.node = 1;
  right.actuationCooldownByChannel.node = 0;
  eye.nearestTargetDirection = Math.PI;
  assert.deepEqual(sample(b, 1), [0, 0]);
  assert.deepEqual(sample(b, 2), [1, 0]);
  for (const p of [left, right]) p.actuationCooldownByChannel.node = 0;
  b.eyeResponses[0].steer *= -1;
  assert.deepEqual(sample(b, 3), [0, 1]);
  eye.seesTarget = false;
  b.motionGene.touch = 0;
  right.feedingContact = true;
  for (const p of [left, right]) p.actuationCooldownByChannel.node = 0;
  assert.deepEqual(sample(b, 4), [.5, 0]);
  b.motionGene.touch = .5;
  b.motionGene.pulse = 1;
  b.motionGene.lag = 1;
  for (const p of [left, right]) p.actuationCooldownByChannel.node = 0;
  const [a, c] = sample(b, 5);
  assert.notEqual(a, c);
});

test('R190 sockets vary independently of locomotion and still sense touch, rhythm and sight', t => {
  const b=fixture(t), [left,right,eye]=b.massPoints;
  const set=(age)=>{
    for (const p of [left,right]) if(p.actuationCooldownByChannel) p.actuationCooldownByChannel.node=0;
    return sample(b,age);
  };
  left.fangBias=-.25;
  right.fangBias=.25;
  b.motionGene.drive=0;
  eye.seesTarget=false;
  config.EVOLUTION_RULES=189;
  assert.deepEqual(set(0),[0,0]);
  config.EVOLUTION_RULES=190;
  assert.deepEqual(set(0),[.25,.75]);
  b.motionGene.drive=1;
  assert.deepEqual(set(0),[.25,.75]);
  left.touchBias=.5;
  left.feedingContact=true;
  assert.deepEqual(set(0),[1,.75]);
  left.feedingContact=false;
  b.motionGene.pulse=.25;
  assert.deepEqual(set(4),[.5,1]);
  b.motionGene.pulse=0;
  eye.seesTarget=true;
  eye.nearestTargetDirection=Math.PI;
  assert.deepEqual(set(0),[1,0]);
  b.surfaceGenes.retraction=1;
  eye.seesTarget=false;
  assert.deepEqual(set(0),[0,0]);
});

test('a fang-only motor system can learn an eye response from delayed energy feedback', t => {
  const gain = fixture(t, true), loss = fixture(t, true), frozen = fixture(t, true);
  frozen[TRIAL] = { freezeModulation: true };
  const first = sample(gain, 0);
  assert.deepEqual(first, sample(loss, 0));
  assert.deepEqual(first, sample(frozen, 0));
  for (const b of [gain, loss, frozen]) {
    b.creatureEnergy += b === loss ? -1 : 1;
    for (const p of b.massPoints) p.actuationCooldownByChannel.node = 0;
    sample(b, 1);
    b.modulation.gene.plasticity = 0;
    for (const p of b.massPoints) p.actuationCooldownByChannel.node = 0;
  }
  const a = sample(gain, 2)[0], b = sample(loss, 2)[0];
  assert.ok(Math.abs(a - b) > 1e-6);
  assert.ok(Math.abs(a + b - 1) < 1e-12);
  assert.equal(sample(frozen, 2)[0], .5);
  assert.equal(frozen.modulation.updates, 0);
  gain.massPoints[2].seesTarget = false;
  for (const p of gain.massPoints) p.actuationCooldownByChannel.node = 0;
  assert.equal(sample(gain, 3)[0], .5);
});

test('holding either stop is free and local supply limits actual motion in both directions', () => {
  const p = { currentExertionLevel: 1 };
  assert.equal(fangProjection(p), 1);
  assert.equal(moveFang(p, 1, 2, 2), 0);
  p.currentExertionLevel = 0;
  assert.equal(moveFang(p, 1, 2, .5), .5);
  assert.equal(fangProjection(p), .75);
  assert.equal(moveFang(p, 0, 2, 2), 0);
  assert.equal(fangProjection(p), .75);
  assert.equal(moveFang(p, 1, 2, 2), 1.5);
  assert.equal(fangProjection(p), 0);
  assert.equal(moveFang(p, 1, 2, 2), 0);
  p.currentExertionLevel = 1;
  assert.equal(moveFang(p, .5, 2, 2), 1);
  assert.equal(fangProjection(p), .5);
});

test('a closed fang cannot process a seed, while partial extension scales work without changing the coat', () => {
  function bite(fangExtension, rules = FANG_CONTROL_RULES) {
    const seed = { kind: 'seed', x: 10, y: 10, coat: .35, embryo: { creatureEnergy: 40 } };
    const stats = {}, meals = seedMeals([seed], stats, { EVOLUTION_RULES: rules, WORLD_WIDTH: 24,
      WORLD_HEIGHT: 24, GRID_CELL_SIZE: 24, GRID_COLS: 1, GRID_ROWS: 1, ENERGY_PER_PARTICLE: 2, PREDATOR_RADIUS_GENE_MAX: 1 });
    const p = { nodeType: N.PREDATOR, pos: { x: 10, y: 10 }, radius: 1, fangExtension, predatorRadiusGene: 1 };
    const b = { id: 0, creatureEnergy: 1, currentMaxEnergy: 101, energyGainedFromEating: 0, massPoints: [p],
      dispersalGenes: { digestion: .35, breadth: 0 }, _getDyeEcologyStateAtBodyCenter() {},
      _resolveDyeEffectScale: () => 1, _sanitizePredatorRadiusGene: x => x };
    meals.reset(1 / 60, 1, 1);
    meals.index(0, seed, 10, 10);
    meals.touch(b, p, 10, 10);
    assert.ok(Math.abs(seed.embryo.creatureEnergy + b.creatureEnergy - 41) < 1e-12);
    return stats.fangSeedIntake;
  }
  const full = bite(1);
  assert.ok(full > 0);
  assert.equal(bite(0), 0);
  assert.equal(bite(.25), full / 4);
  assert.equal(bite(0, 152), full);
});

async function basin(t, controller, rules = FANG_CONTROL_RULES) {
  const w = await createBasin({ seed: 11, scale: 1, habitat: 'archipelago', gpu: false, controller, rules });
  t.after(() => w.dispose());
  return w;
}

test('one stroke spends local reserves once, with no further cost at rest', async t => {
  const open = await basin(t, 'genetic'), closed = await basin(t, 'genetic');
  // One fang. Keep the rhythm and the rest of the body identical.
  for (const w of [open, closed]) {
    const b = w.living.get(2);
    b.surfaceGenes.retraction = Number(w === closed);
    Object.assign(b.motionGene, { drive: .5, pulse: 0, touch: .5, sight: .5 });
    for (const e of b.eyeResponses) e.drive = e.steer = 0;
    w.step();
  }
  const a = open.living.get(2), b = closed.living.get(2), cost = b.energyCostFromPredatorNodes;
  assert.equal(fangProjection(a.massPoints[1]), 1);
  assert.equal(fangProjection(b.massPoints[1]), 0);
  assert.ok(cost > 0 && a.massPoints[1].localReserve > b.massPoints[1].localReserve);
  assert.ok(Math.abs(a.creatureEnergy - b.creatureEnergy - cost) < 1e-10);
  for (let i = 0; i < 8; i++) { open.step(); closed.step(); }
  assert.equal(a.energyCostFromPredatorNodes, 0);
  assert.equal(b.energyCostFromPredatorNodes, cost);
});

test('neural readouts are distinct per fang without perturbing earlier founder anatomy or channels', async t => {
  const old = await basin(t, 'neural', 152), w = await basin(t, 'neural');
  assert.equal(old.checkpoint.rng.getState(), w.checkpoint.rng.getState());
  let issued = 0;
  for (const b of w.population) {
    const a = old.living.get(b.id);
    assert.deepEqual(b.massPoints.map(p => p.nodeType), a.massPoints.map(p => p.nodeType));
    const prior = a.brain.brainNode.neuronData, nd = b.brain.brainNode.neuronData;
    const next = nd.policyLayout.outputs, prev = prior.policyLayout.outputs;
    assert.deepEqual(next.filter(s => !s.includes('/PREDATOR/')), prev);
    assert.ok(next.every(s => !s.includes('/EATER/')));
    assert.equal(next.length - prev.length, 2 * b.numPredatorNodes);
    assert.deepEqual(nd.weightsHO.filter((_, i) => !next[i].includes('/PREDATOR/')), prior.weightsHO);
  }
  w.step();
  for (const b of w.population) {
    if (!b.numPredatorNodes) continue;
    const nd = b.brain.brainNode.neuronData;
    for (const p of b.massPoints) if (p.nodeType === N.PREDATOR) {
      const key = p.policyOrigin + '/' + N.PREDATOR + '/PREDATOR/0';
      const i = nd.policyLayout.outputs.indexOf(key);
      const a = nd.currentFrameActionDetails.find(x => x.outputIndex === i);
      assert.ok(a && i % 2 === 0);
      const command = fangTarget(b.surfaceGenes.retraction, a.sampledAction);
      assert.equal(nd.commandFeedback[i/2], command);
      assert.equal(fangProjection(p), command);
      issued++;
    }
    decodeBody(encodeBody(b), w.state);
  }
  assert.ok(issued >= 2);
});

test('R190 neural action feedback records the socket offset after saturation', async t => {
  const w=await basin(t,'neural',190);
  let checked=0;
  w.step();
  for(const b of w.population) {
    const nd=b.brain?.brainNode?.neuronData;
    if(!nd?.currentFrameActionDetails)continue;
    for(const p of b.massPoints)if(p.nodeType===N.PREDATOR&&!p.thorn) {
      const key=p.policyOrigin+'/'+N.PREDATOR+'/PREDATOR/0';
      const i=nd.policyLayout.outputs.indexOf(key);
      const action=nd.currentFrameActionDetails.find(a=>a.outputIndex===i);
      if(!action)continue;
      const command=fangTarget(b.surfaceGenes.retraction,action.sampledAction+p.fangBias);
      assert.equal(nd.commandFeedback[i/2],command);
      if(command!==fangTarget(b.surfaceGenes.retraction,action.sampledAction))checked++;
    }
  }
  assert.ok(checked>0);
});

for (const controller of ['genetic', 'adaptive', 'neural']) {
  test(controller + ' fang positions, local energy and held commands resume exactly', async t => {
    const w = await basin(t, controller);
    for (let i = 0; i < 25; i++) w.step();
    const fangs = w.population.flatMap(b => b.massPoints.filter(p => p.nodeType === N.PREDATOR));
    assert.ok(fangs.some(p => p.fangExtension < 1));
    assert.ok(w.population.some(b => b.energyCostFromPredatorNodes > 0));
    const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
    t.after(() => copy.dispose());
    for (let i = 0; i < 10; i++) { w.step(); copy.step(); }
    assert.equal(await digest(w), await digest(copy));
  });
}
