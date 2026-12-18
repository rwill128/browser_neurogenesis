import { observeGrowthDecisions } from '../developmentEffects.mjs';
import { sampleStandardNormal, captureRngSnapshot } from '../../sim-server/public/full-sim/js/engine/rngState.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import {
  snapshotPolicy,
  unpackPolicy,
  policyTable,
} from '../../sim-server/public/observatory/pollen-policy.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const run = (seed, work) => withRandomSource(mulberry32(seed), work);
const policy = (b) => b.brain.brainNode.neuronData;
const restore = (b) => decodeBody(encodeBody(b), {});

function start(seed) {
  const p = run(seed, () => new Founder(65, 300, 215));
  p.growthGenome.growthProgram[0].site.fidelity = 1;
  const first = grow(p, seed + 3277);
  function conceive(grain, id = 77) {
    const child = run(seed + 2308, () => new SoftBody(-1, 300, 215, p, false, unpackPolicy(grain)));
    child.id = id;
    setOrganLoci(child, true);
    return child;
  }
  return { p, first, conceive };
}

test('pollen shares an immutable template but each child receives its own release weights once', () => {
  withDevelopmentFamily(() => {
    const { p, first, conceive } = start(13);
    assert.equal(first.nodeType, NodeType.SWIMMER);
    const src = policy(p),
      i = src.policyLayout.inputs.findIndex((k) => k.startsWith('organ/dev/')),
      j = src.policyLayout.outputs.findIndex((k) => k.startsWith('dev/'));
    assert.ok(i >= 0 && j >= 0);
    const key = src.policyLayout.inputs[i],
      out = src.policyLayout.outputs[j];
    const x = src.innatePolicy.weightsIH[0][i],
      y = src.innatePolicy.biasesO[j];
    const release = (offset) => {
      src.weightsIH[0][i] = x + offset;
      src.biasesO[j] = y - offset;
      return snapshotPolicy(src);
    };
    const a = release(0.008),
      b = release(0.032),
      c = snapshotPolicy(policy(restore(p)));
    assert.equal(a.template, b.template);
    assert.notEqual(a.live, b.live);
    assert.notEqual(c.template, b.template);
    const grains = [a, b, c];
    const donor = { record: { id: p.id } };
    assert.equal(policyTable(grains.map((policy) => ({ policy, donor }))).rows.length, 1);
    const copy = structuredClone(a.template);
    const children = grains.map((g, index) => conceive(g, 77 + index));
    assert.notEqual(
      policy(children[0]).pendingGrowth.inputs.get(key),
      policy(children[1]).pendingGrowth.inputs.get(key),
    );
    release(0.7);
    for (const [index, born] of children.entries()) {
      const child = index === 1 ? restore(born) : born;
      const nd = policy(child),
        offset = index === 0 ? 0.008 : 0.032;
      assert.ok(nd.pendingGrowth.inputs.has(key));
      assert.equal(grow(child, 433).policyOrigin, first.policyOrigin);
      const u = nd.policyLayout.inputs.indexOf(key),
        v = nd.policyLayout.outputs.indexOf(out);
      assert.equal(nd.weightsIH[0][u], x + 0.25 * (x + offset - x));
      assert.equal(nd.biasesO[v], y + 0.25 * (y - offset - y));
      assert.equal(nd.deferredChanges, 2);
      assert.equal(nd.deferredMotorChanges, 1);
      const updated = (nd.weightsIH[0][u] += 0.125);
      run(4, () => child.initializeBrain());
      assert.equal(nd.weightsIH[0][u], updated);
      assert.equal(nd.deferredChanges, 2);
      assert.ok(!nd.pendingGrowth?.inputs.has(key));
    }
    assert.deepEqual(a.template, copy);
  });
});

function nextBud(body) {
  return run(308, () => {
    const count = body.massPoints.length;
    for (let i = 0; i < 150 && body.maturation; i++)
      if (body._attemptGrowthStep(1 / 60, null)) return body.massPoints[count];
    assert.fail('Expected another cell in the same paid event');
  });
}

test('a grown neuron replacing a senescent controller cannot claim its predecessor’s dormant weights', () => {
  withDevelopmentFamily(() => {
    const { p, first, conceive } = start(8);
    assert.equal(first.nodeType, NodeType.NEURON);
    const second = nextBud(p),
      src = policy(p);
    const j = src.policyLayout.inputs.findIndex((k) =>
      k.startsWith('organ/' + second.policyOrigin + '/'),
    );
    assert.ok(j >= 0);
    const key = src.policyLayout.inputs[j];
    src.weightsIH[0][j] += 0.056;
    const b = conceive(snapshotPolicy(src));
    const replacement = grow(b, 428);
    assert.equal(replacement.nodeType, NodeType.NEURON);
    const old = b.brain.brainNode;
    assert.notEqual(old, replacement);
    assert.ok(policy(b).pendingGrowth.inputs.has(key));
    const control = restore(b);
    run(83, () => {
      old.maxAgeTicks = 1;
      assert.equal(
        b._applyNodeAgingAndSenescence(() => {}),
        1,
      );
      b._recountNodeTypeCaches();
      b.initializeBrain();
    });
    assert.equal(b.brain.brainNode, replacement);
    const fresh = policy(b);
    assert.equal(fresh.pendingGrowth, undefined);
    assert.equal(fresh.inheritedParameters, 0);
    assert.ok(fresh.hiddenState.every((value) => value === 0));
    for (const body of [b, control]) {
      const organ = nextBud(body);
      assert.equal(organ.policyOrigin, second.policyOrigin);
      assert.ok(policy(body).policyLayout.inputs.includes(key));
    }
    assert.equal(policy(control).deferredChanges, 1);
    assert.equal(fresh.deferredChanges, undefined);
    const k = fresh.policyLayout.inputs.indexOf(key);
    assert.equal(fresh.weightsIH[0][k], fresh.innatePolicy.weightsIH[0][k]);
  });
});

test('detached growth decisions preserve the live controller, RNG and pending Gaussian draw', () => {
  withDevelopmentFamily(() => {
    const { p, conceive } = start(13);
    const src = policy(p);
    const row = src.policyLayout.outputs.findIndex((key) => key.startsWith('dev/'));
    assert.ok(row >= 0);
    src.biasesO[row] += 0.12;
    const born = conceive(snapshotPolicy(src));
    const runDecision = (child) => {
      const rng = mulberry32(1234);
      const tip = grow(child, 433);
      assert.equal(tip.nodeType, NodeType.SWIMMER);
      sampleStandardNormal(rng);
      assert.notEqual(captureRngSnapshot(rng).gaussianSpare, null);
      const nd = policy(child);
      child.brain.heading = 0.32;
      withRandomSource(rng, () => {
        child.brain._propagateBrainOutputs(new Array(nd.inputVectorSize).fill(0.125));
        child.brain._applyBrainActionsToPoints(1 / 60);
      });
      return { rng, snapshot: captureRngSnapshot(rng), bytes: encodeBody(child) };
    };
    const baseline = runDecision(restore(born));
    const init = born.brain.initialize;
    const observer = observeGrowthDecisions();
    try {
      assert.throws(() => observeGrowthDecisions(), /already attached/);
      const child = restore(born);
      const actual = runDecision(child);
      const [event, ...remaining] = observer.drain();
      assert.equal(remaining.length, 0);
      assert.equal(event.id, child.id);
      assert.equal(event.outputs, 1);
      assert.equal(event.inputs, 0);
      assert.ok(event.actions.some((a) => a.newMotor && Math.abs(a.actual - a.control - 0.03) < 1e-12));
      assert.ok(event.physical.some((c) => c.command.endsWith('swim magnitude')));
      assert.deepEqual(observer.drain(), []);
      assert.deepEqual(captureRngSnapshot(actual.rng), baseline.snapshot);
      assert.deepEqual(encodeBody(child), baseline.bytes);
    } finally {
      observer.close();
    }
    assert.equal(born.brain.initialize, init);
  });
});
