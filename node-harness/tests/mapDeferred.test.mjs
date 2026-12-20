import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { mapColumns } from '../../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { validPendingTemporal } from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { productNames } from '../../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import { createTemporal, IMAGE, POSE, SIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const data = body => body.brain.brainNode.neuronData;
const child = (parent, policy) => withRandomSource(mulberry32(2314),
  () => new SoftBody(-1, 300, 215, parent, false, policy));
const products = d => productNames(d.temporal.products, d.temporal.slots, d.policyLayout);
const channels = d => d.temporal.slots.map(i => d.policyLayout.inputs[i]);

// The scaffold and paid growth are real. Put diagnostic weights on a
// particular eye's map channels and one projection that uses that eye.
function family(rules = 114) {
  config.EVOLUTION_RULES = rules;
  const parent = withRandomSource(mulberry32(9), () => new Founder(65, 300, 215));
  const eye = grow(parent, 3286);
  assert.equal(eye.nodeType, NodeType.EYE);
  const keys = mapColumns([eye]), d = data(parent);
  Object.assign(parent.temporalGene, { mask: rules === 113 ? SIGHT : IMAGE | POSE,
    mix: 4, keepDirect: 0.25, keepMixed: 0.5 });
  const s = d.temporal = createTemporal(d.policyLayout, parent.temporalGene, { recordReceipt: true });
  if (rules === 113) return { parent, keys };
  for (const [i, key] of keys.entries()) {
    const j = channels(d).indexOf(key);
    assert.ok(j >= 0);
    s.weights[j] = 0.125 + i / 2;
  }
  const product = products(d).findIndex(row => row.some(k => keys.includes(k)));
  assert.ok(product >= 0);
  s.weights[d.policyLayout.outputs.length / 2 * s.slots.length + product] = 1.5;
  return { parent, keys, product };
}

test('a developing eye receives its direct and mixed map links once after direct or pollen inheritance', () =>
  withDevelopmentFamily(() => {
    const { parent, keys, product } = family();
    const donor = data(parent);
    for (const source of [undefined, unpackPolicy(snapshotPolicy(donor))]) {
      const embryo = child(parent, source);
      const nd = data(embryo);
      assert.ok(validPendingTemporal(nd));
      assert.equal(nd.pendingGrowth.temporal.links.length, 5 * 3);
      assert.equal(nd.temporal.received, null);
      assert.ok(keys.every(k => nd.pendingGrowth.inputs.has(k) && !nd.policyLayout.inputs.includes(k)));
      const restored = decodeBody(encodeBody(embryo), {});
      for (const body of [embryo, restored]) {
        assert.ok(validPendingTemporal(data(body)));
        body.id = 77;
        setOrganLoci(body, true);
        assert.deepEqual(mapColumns([grow(body, 3286)]), keys);
        const d = data(body), s = d.temporal;
        assert.equal(d.deferredTemporalChanges, 5);
        assert.equal(d.pendingGrowth?.temporal, undefined);
        assert.equal(d.policyLayout.outputs[0], donor.policyLayout.outputs[0]);
        assert.deepEqual(products(d)[product], products(donor)[product]);
        const expected = new Float64Array(s.weights.length);
        for (const [i, key] of keys.entries()) expected[channels(d).indexOf(key)] = (0.125 + i / 2) / 4;
        expected[d.policyLayout.outputs.length / 2 * s.slots.length + product] = 0.75;
        assert.deepEqual(s.weights, expected);
        assert.deepEqual(s.received, expected);
        assert.ok(s.trace.every(x => x === 0) && s.gradient.every(x => x === 0));
      }
      assert.deepEqual(encodeBody(restored), encodeBody(embryo));
    }
  }));

test('an unexpressed map can relay innate core rows but no learned temporal links, and a spent visit retires both', () =>
  withDevelopmentFamily(() => {
    const { parent, keys } = family();
    const carrier = child(parent);
    carrier.id = 77;
    setOrganLoci(carrier, true);
    const nd = data(carrier);
    const descendant = child(carrier, unpackPolicy(snapshotPolicy(nd)));
    descendant.id = 83;
    setOrganLoci(descendant, true);
    const d = data(descendant);
    assert.ok(keys.every(k => d.dormantCore.inputs.has(k)));
    assert.deepEqual(mapColumns([grow(descendant, 3286)]), keys);
    assert.ok(d.dormantTransfers > 0);
    assert.ok(d.temporal.weights.every(x => x === 0));
    assert.equal(d.deferredTemporalChanges, undefined);

    // The carrier builds something else at this visit. Keep the pending
    // links while buds are still maturing, then retire this eye's rows.
    assert.notEqual(grow(carrier, 7).nodeType, NodeType.EYE);
    assert.ok(carrier.maturation && validPendingTemporal(nd) && nd.pendingGrowth.temporal);
    withRandomSource(mulberry32(100), () => {
      for (let i = 0; i < 440 && carrier.maturation; i++) carrier._attemptGrowthStep(1 / 60, null);
    });
    assert.equal(carrier.maturation, null);
    assert.equal(nd.deferredTemporalChanges, undefined);
    assert.equal(nd.pendingGrowth?.temporal, undefined);
    const dormant = snapshotPolicy(nd).template.dormant;
    assert.ok(keys.every(k => !nd.pendingGrowth?.inputs.has(k) && !dormant?.inputs.includes(k)));
  }));

test('R113 map columns remain ordinary core inputs, even with temporal sight enabled', () =>
  withDevelopmentFamily(() => {
    const { parent, keys } = family(113);
    const d = data(parent);
    const i = channels(d).findIndex(k => k.startsWith('organ/dev/') && k.endsWith('/Eye forward'));
    assert.ok(i >= 0);
    d.temporal.weights[i] = 1;
    const nd = data(child(parent));
    assert.ok(validPendingTemporal(nd));
    assert.deepEqual(nd.pendingGrowth.temporal.inputs, [channels(d)[i]]);
    assert.ok(keys.every(k => nd.pendingGrowth.inputs.has(k)));
    for (const key of keys) {
      nd.pendingGrowth.temporal.inputs[0] = key;
      assert.equal(validPendingTemporal(nd), false);
    }
  }));

test('a map receptor cannot claim a visit named only in an ancestor', () =>
  withDevelopmentFamily(() => {
    const { parent, keys } = family();
    const nd = data(child(parent)), pending = nd.pendingGrowth;
    const t = pending.temporal, key = keys[2];
    // Keep just this direct edge so projection order cannot trigger rejection.
    t.links = [0, 0, 0.25];
    t.inputs = [key];
    delete t.groups;
    assert.ok(validPendingTemporal(nd));
    const disguised = key.replace('image/dev/', 'image/locus/1/2/dev/');
    pending.inputs.set(disguised, pending.inputs.get(key));
    pending.inputs.delete(key);
    t.inputs[0] = disguised;
    assert.equal(validPendingTemporal(nd), false);
  }));
