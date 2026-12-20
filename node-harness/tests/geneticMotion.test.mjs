import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N } from '../../js/classes/constants.js';
import config from '../../js/config.js';
import { applyGeneticMotion, motionPhenotype } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { GRIP_SWITCHED, LATCH_RULES } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';

// Use live channel clocks, flags and material rotation, with no brain.
function fixture(t, types, gene) {
  const rules = config.EVOLUTION_RULES, muscles = config.CONTRACTILE_SPRINGS;
  config.EVOLUTION_RULES = LATCH_RULES;
  config.CONTRACTILE_SPRINGS = true;
  t.after(() => {
    config.EVOLUTION_RULES = rules;
    config.CONTRACTILE_SPRINGS = muscles;
  });
  const massPoints = types.map((nodeType, i) => ({
    nodeType, pos: { x: i, y: 0 }, policyOrigin: 'locus/20/' + i,
    activationIntervalGene: 1, predatorRadiusGene: 0.5, jetData: {}, dyeColor: [],
  }));
  return Object.assign(Object.create(SoftBody.prototype), {
    massPoints, restAxis: 0,
    blueprintPoints: massPoints.map(p => ({ relX: p.pos.x, relY: 0, policyLocus: p.policyOrigin })),
    motionGene: { pace: 1, phase: 0, drive: .5, pulse: 0, lag: .5, bearing: .5,
      sweep: 0, touch: .5, sight: .5, steer: .5, tint: 0, ...gene },
    actuationIntervalSamples: 0, actuationIntervalTotal: 0, actuationEvaluations: 0, actuationSkips: 0,
    actuationEvaluationsByNodeType: {}, actuationSkipsByNodeType: {},
  });
}

function issue(body, age = 0) {
  body.absoluteAgeTicks = age;
  body._prepareActuationStateForTick();
  return applyGeneticMotion(body, 1 / 60, null);
}

test('a rhythm survives reproduction, rotates with the mesh and leaves feeding passive', t => {
  const b = fixture(t, [N.SWIMMER, N.JET, N.EATER, N.PREDATOR], { pulse: 1 });
  const [s, jet, mouth, tooth] = b.massPoints;
  assert.equal(motionPhenotype(b.motionGene).period, 16);
  assert.equal(issue(b, 4), 2);
  assert.equal(s.swimmerActuation.magnitude, Math.tanh(1) * config.MAX_SWIMMER_OUTPUT_MAGNITUDE);
  assert.equal(jet.jetData.currentMagnitude, Math.tanh(1) * config.MAX_JET_OUTPUT_MAGNITUDE);
  assert.equal(jet.jetData.currentAngle, 0);
  assert.equal(mouth.__actuationEvaluatedThisTick, false);
  assert.equal(tooth.__actuationEvaluatedThisTick, false);
  b.ticksSinceBirth = 0;
  issue(b, 12);
  assert.equal(s.swimmerActuation.magnitude, 0);
  for (const p of b.massPoints) p.pos = { x: 0, y: p.pos.x };
  issue(b, 20);
  assert.equal(s.swimmerActuation.angle, Math.PI / 2);
  assert.equal(jet.jetData.currentAngle, Math.PI / 2);
});

test('locus lag survives an unrelated loss and reversed muscle endpoints', t => {
  const b = fixture(t, [N.PHOTOSYNTHETIC, N.SWIMMER, N.SWIMMER], { lag: 1, drive: 1, pulse: .5, sweep: .5 });
  const [, p1, p2] = b.massPoints;
  const spring = { p1, p2, activationIntervalGene: 1 };
  b.muscles = [spring];
  assert.equal(issue(b), 3);
  const first = { ...p1.swimmerActuation }, tension = spring.excitation;
  assert.ok(tension > 0);
  assert.notDeepEqual(first, p2.swimmerActuation);
  b.massPoints.shift();
  Object.assign(spring, { p1: p2, p2: p1 });
  assert.equal(issue(b), 3);
  assert.deepEqual(first, p1.swimmerActuation);
  assert.equal(spring.excitation, tension);
});

test('a fully cooling tick preserves dye, field and muscle commands without a new decision', t => {
  const b = fixture(t, [N.EMITTER, N.ATTRACTOR, N.REPULSOR], { pulse: 1 });
  const [p1, p2] = b.massPoints;
  const s = { p1, p2, activationIntervalGene: 2 };
  b.muscles = [s];
  assert.equal(issue(b, 4), 4);
  const dye = [...p1.dyeColor], drive = p1.currentExertionLevel;
  assert.ok(dye[0] > dye[1] && drive > .5);
  b.motionGene.tint = .5;
  assert.equal(issue(b, 12), 0);
  assert.equal(b.actuationEvaluations, 4);
  assert.equal(b.actuationSkips, 4);
  assert.deepEqual(p1.dyeColor, dye);
  for (const p of b.massPoints) assert.equal(p.currentExertionLevel, drive);
  assert.equal(s.excitation, Math.tanh(1));
  assert.equal(s.__actuationEvaluatedThisTick, false);
  assert.equal(issue(b, 13), 4);
  assert.notDeepEqual(p1.dyeColor, dye);
  assert.equal(s.excitation, 0);
});

test('cooling grips hold, only transitions get flagged, and local touch can change the next command', t => {
  const b = fixture(t, [N.SWIMMER], { touch: 1 });
  const p = b.massPoints[0];
  p.canBeGrabber = true;
  p.reefContact = {};
  assert.equal(issue(b), 2);
  assert.ok(p.isGrabbing && (p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
  delete p.reefContact;
  assert.equal(issue(b), 1);
  assert.ok(p.isGrabbing && !(p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
  assert.equal(p.currentExertionLevel, 0);
  assert.equal(issue(b), 2);
  assert.ok(p.isGrabbing && !(p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
  b.motionGene.drive = 0;
  issue(b);
  issue(b);
  assert.ok(!p.isGrabbing && (p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
});

test('eye proximity and transmission can raise or suppress a pulse and turn the commanded bearing', t => {
  const b = fixture(t, [N.EYE, N.SWIMMER], { sight: 1, steer: 1 });
  const [eye, p] = b.massPoints;
  Object.assign(eye, { seesTarget: true, nearestTargetDirection: Math.PI / 2, nearestTargetMagnitude: .5, eyeTransmission: .5 });
  issue(b);
  assert.equal(p.currentExertionLevel, Math.tanh(.25));
  assert.equal(p.swimmerActuation.angle, Math.PI / 4);
  b.motionGene.sight = b.motionGene.steer = 0;
  issue(b);
  assert.equal(p.currentExertionLevel, 0);
  assert.equal(p.swimmerActuation.angle, -Math.PI / 4);
  eye.seesTarget = false;
  issue(b);
  assert.equal(p.swimmerActuation.angle, 0);
});
