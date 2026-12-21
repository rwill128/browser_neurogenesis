import assert from 'node:assert/strict';
import { SoftBody } from '../../../js/classes/SoftBody.js';
import config from '../../../js/config.js';
import { NodeType as N } from '../../../sim-server/public/full-sim/js/classes/constants.js';
import { mulberry32 } from '../../../sim-server/public/full-sim/js/engine/random.mjs';
import { applyGeneticMotion } from '../../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { seedModulation } from '../../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { seedEyeResponses } from '../../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { DT } from '../../../sim-server/public/observatory/world.mjs';

// Same anatomy, clocks, energy, exploration and relative bearing. Unless
// explicitly enabled the only plastic path is the eye's own readout.
export function fixture(t, brain = true, same = false, rules = 148) {
  const old = config.EVOLUTION_RULES;
  config.EVOLUTION_RULES = rules;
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

export function issue(b, first, second) {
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
