import assert from 'node:assert/strict';
import test from 'node:test';
import { productHistory } from '../productHistory.mjs';
import { observeGrowthDecisions } from '../developmentEffects.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { validPendingTemporal } from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { productNames } from '../../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import { createTemporal, LIGHT, RAY_DYE } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { captureRngSnapshot } from '../../sim-server/public/full-sim/js/engine/rngState.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const run = (seed, f) => withRandomSource(mulberry32(seed), f);
const policy = (b) => b.brain.brainNode.neuronData;
const names = (nd) => productNames(nd.temporal.products, nd.temporal.slots, nd.policyLayout);
const mixedIndex = (nd, motor, j) =>
  (nd.outputVectorSize / 2) * nd.temporal.slots.length + (motor / 2) * nd.temporal.products.length + j;

// Controlled donor coefficients. Growth, pollen delivery, sensory history,
// command application and the observer's detached replay use the live code.
function experiment(mode, rules) {
  config.EVOLUTION_RULES = rules;
  const pair = mode === 'pair', replace = mode === 'replace';
  const seed = pair ? 13 : 202;
  const parent = run(seed, () => new Founder(65, 300, 215));
  parent.growthGenome.growthProgram[0].site.fidelity = 1;
  const organ = grow(parent, seed + 3277);
  const donor = policy(parent), layout = donor.policyLayout;
  parent.temporalGene = { mask: pair ? RAY_DYE : LIGHT, rate: 0.18, halfLife: 3, mix: 17938 };
  const t = donor.temporal = createTemporal(layout, parent.temporalGene);
  const m = layout.outputs.findIndex((k) => k.startsWith('dev/') && k.endsWith('/SWIMMER/0'));
  assert.ok(m > 0);
  if (pair) {
    // Three target colors at one eye generate three distinct pairs, all ID −1.
    assert.deepEqual(names(donor).map(([id]) => id), [-1, -1, -1]);
    t.weights[mixedIndex(donor, m, 2)] = 1.2;
  } else {
    // Two projections use identical ordered names with different IDs and signs.
    const groups = names(donor);
    assert.deepEqual(groups[4].slice(1), groups[5].slice(1));
    assert.notEqual(groups[4][0], groups[5][0]);
    assert.ok(groups[4].slice(1).some((k) => k.startsWith('organ/dev/')));
    t.weights[mixedIndex(donor, 0, 0)] = 0.88; // Already inherited before any growth.
    t.weights[mixedIndex(donor, 0, 4)] = 0.65; // New sensor feeding a pre-existing motor.
    t.weights[mixedIndex(donor, m, 4)] = 1.2;
    t.weights[mixedIndex(donor, m, 5)] = -0.8;
    t.weights[(m / 2) * t.slots.length] = -0.7;
  }
  const pollen = unpackPolicy(snapshotPolicy(donor));
  const child = run(seed + 2308, () => new SoftBody(-1, 300, 215, parent, false, pollen));
  child.id = 77;
  setOrganLoci(child, true);
  assert.ok(policy(child).pendingGrowth.temporal.groups.length);
  assert.ok(validPendingTemporal(policy(child)));
  const bytes = encodeBody(child);

  function decide(observer) {
    const b = decodeBody(bytes, {}), nd = policy(b), rng = mulberry32(719);
    const field = new FluidField(96, 0, 0, 1 / 60, 600 / 96, 440 / 96);
    const light = new Float32Array(96 ** 2);
    const step = () => withRandomSource(rng, () => b.brain.process(1 / 60, field, null, light));
    step();
    assert.equal(grow(b, seed + 420).policyOrigin, organ.policyOrigin);
    assert.equal(nd.deferredTemporalChanges, pair ? 1 : 4);
    b.massPoints.reverse();
    if (replace) b.massPoints.find((p) => p.policyOrigin === 'locus/65/2').eyeTargetType ^= 1;
    run(11, () => b.initializeBrain());
    const motor = nd.policyLayout.outputs.indexOf(layout.outputs[m]);
    assert.ok(motor >= 0 && motor !== m);
    if (replace) {
      // A different receptor now occupies the same projection number. Even
      // an identical coefficient there must stay outside the counterfactual.
      assert.notDeepEqual(names(nd)[4], names(donor)[4]);
      const at = mixedIndex(nd, motor, 4);
      assert.equal(nd.temporal.weights[at], 0);
      nd.temporal.weights[at] = 0.3;
    }
    if (pair) {
      const eye = b.massPoints.find((p) => p.nodeType === NodeType.EYE);
      Object.assign(eye, { seesTarget: true, eyeTransmission: 1, eyeDyeIndex: 0 });
      field.densityR[0] = field.densityG[0] = field.densityB[0] = 255;
    }
    if (mode !== 'dark') light.fill(1);
    step();
    const { slots, senses } = nd.temporal;
    const response = (j) => senses[3 * slots.length + j];
    const direct = slots.findIndex((i) => nd.policyLayout.inputs[i] === layout.inputs[t.slots[0]]);
    const expected = pair ? 0.3 * response(2) :
      -0.175 * senses[2 * slots.length + direct] + (replace ? 0 : 0.3 * response(4) - 0.2 * response(5));
    const mixedEffect = pair ? expected : replace ? 0 : 0.3 * response(4) - 0.2 * response(5);
    const events = observer?.drain();
    for (let i = 0; i < 12; i++) step();
    if (observer) assert.deepEqual(observer.drain(), []);
    return { events, expected, mixedEffect, motor, bytes: encodeBody(b), rng: captureRngSnapshot(rng) };
  }

  const control = decide();
  const history = productHistory(13);
  const observer = observeGrowthDecisions(history);
  try {
    const { events, expected, mixedEffect, motor, bytes, rng } = decide(observer);
    assert.deepEqual(bytes, control.bytes);
    assert.deepEqual(rng, control.rng);
    assert.equal(events.length, 1);
    const [e] = events;
    const reports = history.drain(new Map());
    assert.equal(reports.length,replace ? 0 : 1);
    if (!replace) {
      const [r] = reports;
      assert.equal(r.reason, 'window');
      assert.equal(r.links, e.mixedLinks);
      assert.equal(r.remaining, r.links);
      assert.equal(r.steps, 13);
      assert.ok(r.exposed > 0);
      assert.ok(r.peak.change >= r.first);
      assert.ok(r.peak.terms.length);
      assert.deepEqual(history.drain(new Map()), []);
    }
    assert.equal(e.temporalLinks, pair || replace ? 1 : 4);
    assert.equal(e.mixedLinks, replace ? undefined : pair ? 1 : 3);
    if (replace) assert.equal(e.muteProducts,undefined);
    else if (!mixedEffect) assert.deepEqual(e.muteProducts, { actions: [], physical: [] });
    else {
      const mixed = e.muteProducts.actions.find(a=>a.output===motor);
      assert.ok(Math.abs(mixed.inheritedShift-mixedEffect)<1e-12);
      assert.ok(Math.abs(mixed.actual-mixed.control-mixedEffect)<1e-12);
    }
    if (mode === 'dark') {
      assert.equal(e.respondingLinks, 0);
      assert.equal(e.respondingMixedLinks, 0);
      assert.deepEqual(e.muteTemporal, { actions: [], physical: [] });
      return;
    }
    assert.equal(e.respondingLinks, e.temporalLinks);
    assert.equal(e.respondingMixedLinks, e.mixedLinks);
    const action = e.muteTemporal.actions.find((a) => a.output === motor);
    assert.ok(action.newMotor && Math.abs(expected) > 0.01);
    assert.ok(Math.abs(action.inheritedShift - expected) < 1e-12);
    assert.ok(Math.abs(action.actual - action.control - expected) < 1e-12);
    assert.ok(e.muteTemporal.physical.some(({ command }) => command.endsWith('swim magnitude')));
  } finally {
    observer.close();
  }
}

for (const rules of [39, 40])
  for (const mode of ['pair', 'projection', 'replace', 'dark'])
    test('detached growth audit keeps exact mixed signals through remodel, ' + mode + ', rules ' + rules, () =>
      withDevelopmentFamily(() => experiment(mode, rules)));
