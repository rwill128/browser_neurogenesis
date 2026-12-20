import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { validCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { validPendingTemporal } from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { createTemporal, SIGHT, temporalUnits } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const start = rules => createBasin({ rules, seed: 7319, habitat: 'basin', scale: 1, gpu: false });
const data = b => b.brain.brainNode.neuronData;
const eyes = b => b.massPoints.filter(p => p.nodeType === NodeType.EYE);
const slip = key => key.startsWith('slip/');
const keys = p => ['approach', 'clockwise'].map(
  axis => `slip/${p.policyOrigin}/${p.nodeType}/${p.eyeTargetType}/${axis}`);
const child = (b, policy) => withRandomSource(mulberry32(2314), () => new SoftBody(-1, 300, 215, b, false, policy));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);

async function opening(rules) {
  const w = await start(rules);
  try {
    const rng = w.checkpoint.rng.getState();
    const prices = new Map();
    w.state.spatialGrid.quoteMaintenance = (b, p, depth, nutrient, price) => {
      if (p === b.brain.brainNode) prices.set(b.id, price);
    };
    await w.step();
    const rows = w.population.map(b => {
      const d = data(b), { inputs, outputs } = d.policyLayout;
      const extra = rules === 124 ? eyes(b).flatMap(keys) : [];
      const end = d.motionStart - d.bodyMapWidth;
      assert.equal(validCommands(b, rules), true);
      assert.equal(d.retinalWidth, extra.length || undefined);
      assert.deepEqual(inputs.filter(slip), extra);
      assert.deepEqual(inputs.slice(end - extra.length, end), extra);
      const s = d.temporal;
      const direct = s.slots.map(i => inputs[i]).filter(slip);
      assert.deepEqual(direct, s.gene.mask & SIGHT ? extra : []);
      assert.ok(s.weights.every(x => x === 0));
      for (let j = end - extra.length; j < end; j++) {
        assert.equal(d.pendingState[j], 0);
        for (const policy of [d, d.innatePolicy]) assert.ok(policy.weightsIH.every(row => row[j] === 0));
      }
      const keep = (_, i) => !slip(inputs[i]);
      const weights = d.weightsIH.map(row => Array.from(row).filter(keep));
      const feedback = d.commandFeedback.length + d.bodyMapWidth + extra.length + 3;
      return {
        initial: [b.id, inputs.filter(keep), outputs, weights, d.weightsHH, d.weightsHO, d.biasesH,
          d.biasesO, d.rawOutputs, d.currentFrameActionDetails],
        units: temporalUnits(d), cost: b.energyCostFromNeuronNodes,
        unitPrice: prices.get(b.id) * DT * config.NEURON_NODE_ENERGY_COST * 0.1,
        reference: 1 + inputs.length - feedback + 2 * d.hiddenLayerSize + outputs.length,
        core: extra.length * (1 + d.hiddenLayerSize), direct: direct.length * (2 + outputs.length / 2),
        mixed: (s.products?.length ?? 0) * (1 + outputs.length / 2),
      };
    });
    return { rng, rows };
  } finally { w.dispose(); }
}

test('R124 opens with identical founder draws and commands, charging for core and expressed sight links', async () => {
  const old = await opening(123), current = await opening(124);
  assert.deepEqual(current.rng, old.rng);
  assert.equal(current.rows.length, old.rows.length);
  assert.ok(current.rows.some(r => r.direct > 0));
  assert.ok(current.rows.some(r => r.core > 0 && r.direct === 0));
  for (const [i, now] of current.rows.entries()) {
    const before = old.rows[i];
    assert.deepEqual(now.initial, before.initial);
    assert.equal(now.reference, before.reference);
    const added = (now.core + now.direct + now.mixed - before.mixed) / before.reference;
    near(now.units - before.units, added);
    near(now.cost - before.cost, now.unitPrice * added);
  }
});

// This founder has two particle eyes and a swimmer. Let actual optical
// samples and energy outcomes drive a complete update before conception.
test('learned retinal links pass through direct and pollen policies only for the same tissue and target', async t => {
  const w = await start(124);
  t.after(() => w.dispose());
  const parent = w.population.find(b => b.id === 28), d = data(parent);
  const [first, second] = eyes(parent);
  assert.equal(first.eyeTargetType, EyeTargetType.PARTICLE);
  assert.equal(second.eyeTargetType, EyeTargetType.PARTICLE);
  assert.ok(d.temporal.gene.mask & SIGHT);
  for (let i = 0; i < 13; i++) await w.step();
  assert.ok(d.learningUpdates > 0 && d.temporalUpdates > 0);
  const motor = d.policyLayout.outputs.find(k => k.endsWith('/SWIMMER/0'));
  assert.ok(motor);
  const read = (n, key) => {
    const j = n.policyLayout.inputs.indexOf(key), m = n.policyLayout.outputs.indexOf(motor);
    const s = n.temporal, slot = s.slots.indexOf(j);
    assert.ok(j >= 0 && m >= 0 && slot >= 0);
    assert.equal(n.innatePolicy.weightsIH[0][j], 0);
    const index = m / 2 * s.slots.length + slot;
    return { core: n.weightsIH[0][j], direct: s.weights[index], received: s.received?.[index] };
  };
  const pollen = unpackPolicy(snapshotPolicy(d));
  const bp = parent.blueprintPoints.find(p => p.policyLocus === first.policyOrigin);
  const rate = config.GLOBAL_MUTATION_RATE_MODIFIER;
  try {
    config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
    // Vary only the inherited address or the receptor's target class.
    // A second, unchanged eye in the same controller is a positive control.
    for (const change of [{}, { policyLocus: 'locus/999/1' }, { eyeTargetType: EyeTargetType.FOREIGN_BODY_POINT }]) {
      bp.policyLocus = change.policyLocus ?? first.policyOrigin;
      bp.eyeTargetType = change.eyeTargetType ?? first.eyeTargetType;
      for (const source of [undefined, pollen]) {
        const b = child(parent, source), n = data(b);
        assert.equal(eyes(b).length, 2);
        assert.equal(n.pendingState, null);
        assert.equal(n.learningUpdates, 0);
        assert.ok(n.temporal.trace.every(x => x === 0) && n.temporal.gradient.every(x => x === 0));
        for (const [i, eye] of eyes(b).entries()) {
          const match = i === 1 || !Object.keys(change).length;
          for (const [axis, key] of keys(eye).entries()) {
            const original = keys(i === 0 ? first : second)[axis];
            assert.equal(key === original, match);
            const learned = read(d, original), inherited = read(n, key);
            assert.ok(learned.core && learned.direct);
            assert.equal(inherited.core, match ? learned.core * b.temporalGene.keepCore : 0);
            assert.equal(inherited.direct, match ? learned.direct * b.temporalGene.keepDirect : 0);
            assert.equal(inherited.received, inherited.direct);
          }
        }
      }
    }
  } finally {
    bp.policyLocus = first.policyOrigin;
    bp.eyeTargetType = first.eyeTargetType;
    config.GLOBAL_MUTATION_RATE_MODIFIER = rate;
  }
});

test('growth keeps existing eye history private and a developing offspring receives deferred links on expression', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 124;
    const parent = withRandomSource(mulberry32(9), () => new Founder(65, 300, 215));
    const d = data(parent), old = d.policyLayout.inputs;
    Object.assign(parent.temporalGene, { mask: SIGHT, keepDirect: 0.25, keepCore: 0.5 });
    delete parent.temporalGene.mix;
    d.temporal = createTemporal(d.policyLayout, parent.temporalGene, { recordReceipt: true });
    const seen = old.find(k => k.startsWith('seen/'));
    d.previousHiddenState = d.hiddenState.slice();
    d.pendingState = Array(d.inputVectorSize).fill(0);
    d.pendingState.splice(old.indexOf(seen), 3, 0.8, 0.4, -0.2);
    const eye = grow(parent, 3286);
    assert.equal(eye.nodeType, NodeType.EYE);
    const inputs = d.policyLayout.inputs, i = inputs.indexOf(seen);
    assert.notEqual(i, old.indexOf(seen));
    assert.deepEqual(d.pendingState.slice(i, i + 3), [0.8, 0.4, -0.2]);
    const fresh = inputs.indexOf(`seen/${eye.policyOrigin}/${eye.nodeType}/${eye.eyeTargetType}`);
    assert.ok(fresh >= 0);
    assert.deepEqual(d.pendingState.slice(fresh, fresh + 3), [0, 0, 0]);
    // Mark the new eye with distinct diagnostic values on each axis.
    for (const [axis, key] of keys(eye).entries()) {
      const j = inputs.indexOf(key), slot = d.temporal.slots.indexOf(j);
      assert.ok(slot >= 0 && d.weightsIH.every(row => row[j] === 0));
      assert.equal(d.pendingState[j], 0);
      assert.equal(d.temporal.weights[slot], 0);
      d.weightsIH[0][j] = 0.25 + axis * 0.25;
      d.temporal.weights[slot] = 0.125 + axis * 0.5;
    }
    const embryo = child(parent, unpackPolicy(snapshotPolicy(d)));
    const n = data(embryo);
    assert.ok(validPendingTemporal(n));
    assert.deepEqual(n.pendingGrowth.temporal.inputs, keys(eye));
    assert.ok(keys(eye).every(k => n.pendingGrowth.inputs.has(k) && !n.policyLayout.inputs.includes(k)));
    const bytes = encodeBody(embryo);
    const restored = decodeBody(bytes, {});
    restored.id = 77;
    setOrganLoci(restored, true);
    assert.deepEqual(keys(grow(restored, 3286)), keys(eye));
    const after = data(restored);
    assert.equal(after.pendingState, null);
    assert.equal(after.deferredTemporalChanges, 2);
    assert.equal(after.pendingGrowth?.temporal, undefined);
    for (const [axis, key] of keys(eye).entries()) {
      const j = after.policyLayout.inputs.indexOf(key), slot = after.temporal.slots.indexOf(j);
      assert.equal(after.innatePolicy.weightsIH[0][j], 0);
      assert.equal(after.weightsIH[0][j], (0.25 + axis * 0.25) / 2);
      assert.equal(after.temporal.weights[slot], (0.125 + axis * 0.5) / 4);
      assert.equal(after.temporal.received[slot], after.temporal.weights[slot]);
    }

    // An alternative expression of the same visit must retire the unused
    // eye after its buds finish maturing, including any attempted relay.
    const other = decodeBody(bytes, {});
    other.id = 78;
    setOrganLoci(other, true);
    assert.notEqual(grow(other, 7).nodeType, NodeType.EYE);
    assert.ok(other.maturation && data(other).pendingGrowth.temporal);
    withRandomSource(mulberry32(100), () => {
      for (let i = 0; i < 440 && other.maturation; i++) other._attemptGrowthStep(1 / 60, null);
    });
    assert.equal(other.maturation, null);
    const skipped = data(other);
    assert.equal(skipped.deferredTemporalChanges, undefined);
    assert.equal(skipped.pendingGrowth?.temporal, undefined);
    const dormant = snapshotPolicy(skipped).template.dormant;
    assert.ok(keys(eye).every(k => !skipped.pendingGrowth?.inputs.has(k) && !dormant?.inputs.includes(k)));
  }));
