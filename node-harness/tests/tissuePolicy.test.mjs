import assert from 'node:assert/strict';
import test from 'node:test';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';
import { observeGrowthDecisions } from '../developmentEffects.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { localUnits, configureTissue } from '../../sim-server/public/full-sim/js/classes/tissuePolicy.mjs';
import { localWidth } from '../../sim-server/public/full-sim/js/classes/localMemory.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

const run = (seed, f) => withRandomSource(mulberry32(seed), f);
const policy = (b) => b.brain.brainNode.neuronData;
const copy = (b) => decodeBody(encodeBody(b), {});
function example(fn) {
  return withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 25;
    const parent = run(1, () => new Founder(65, 300, 215));
    parent.growthGenome.growthProgram[0].site.fidelity = 1;
    const neuron = grow(parent, 3278);
    assert.equal(neuron.nodeType, NodeType.NEURON);
    assert.equal(neuron.neuronData.isBrain, false);
    const child = (policy) => {
      const b = run(2309, () => new SoftBody(-1, 300, 215, parent, false, policy));
      b.id = 77;
      setOrganLoci(b, true);
      return b;
    };
    fn(parent, neuron, child);
  });
}

test('a matching neuron can express learned local links from either source without inheriting memory', () =>
  example((parent, neuron, conceive) => {
    const src = policy(parent).localMemory;
    assert.equal(src.rows.length, 3);
    src.now[0] = 0.63;
    src.rows[0].theta[0] += 0.12;
    const release = snapshotPolicy(policy(parent));
    const direct = conceive(),
      crossed = conceive(unpackPolicy(release));
    src.rows[0].theta[0] += 0.2;
    const observer = observeGrowthDecisions();
    try {
      for (const baby of [direct, crossed]) {
        const b = copy(baby),
          nd = policy(b);
        assert.equal(nd.pendingLocal.size, 3);
        assert.equal(nd.localMemory, undefined);
        assert.equal(nd.learningUpdates, 0);
        const grown = grow(b, 421);
        assert.equal(grown.policyOrigin, neuron.policyOrigin);
        assert.equal(grown.neuronData.hiddenLayerSize, neuron.neuronData.hiddenLayerSize);
        const local = nd.localMemory;
        assert.ok(local.now.every((x) => !x));
        assert.equal(nd.pendingLocal, undefined);
        assert.equal(nd.deferredLocalChanges, 1);
        assert.equal(nd.deferredChanges, 1);
        const row = local.rows[0];
        assert.equal(row.origin, src.rows[0].origin);
        assert.equal(row.innate[0], src.rows[0].innate[0]);
        assert.ok(Math.abs(row.theta[0] - row.innate[0] - 0.03) < 1e-12);
        b.brain.heading = 0;
        run(77, () => {
          b.brain._propagateBrainOutputs(new Array(nd.inputVectorSize).fill(0.1));
          b.brain._applyBrainActionsToPoints(1 / 60);
        });
        const [event] = observer.drain();
        assert.equal(event.localUnits, 1);
        assert.equal(event.inputs + event.outputs, 0);
        assert.ok(event.physical.length > 0);
        assert.deepEqual(copy(b).brain.brainNode.neuronData.localMemory, local);
        const previous = (row.theta[0] += 0.4);
        run(8, () => b.initializeBrain());
        assert.equal(nd.localMemory.rows[0].theta[0], previous);
        assert.equal(nd.deferredLocalChanges, 1);
      }
    } finally {
      observer.close();
    }
  }));

test('local states and past observations follow surviving tissue across reordering and injury', () =>
  example((body, organ) => {
    const nd = policy(body);
    const sample = (v) => new Array(nd.inputVectorSize).fill(v);
    const n = nd.localMemory.rows.length;
    const prior = (nd.localMemory.prior = Array(n).fill(0.12));
    const now = (nd.localMemory.now = Array(n).fill(0.45));
    nd.pendingState = sample(0.7);
    nd.previousHiddenState = nd.hiddenState.slice();
    nd.experienceBuffer.push({
      state: sample(0.2),
      hidden: nd.hiddenState.slice(),
      prior: nd.hiddenState.slice(),
      actionDetails: Array(nd.outputVectorSize / 2).fill(null),
      reward: 0,
      local: now,
      before: prior,
    });
    const prevOffset = nd.localMemory.rows[0].offset;
    body.massPoints.reverse();
    run(73, () => body.initializeBrain());
    assert.notEqual(nd.localMemory.rows[0].offset, prevOffset);
    assert.deepEqual(nd.localMemory.now, now);
    assert.deepEqual(nd.experienceBuffer[0].before, prior);
    assert.ok(nd.policyLayout.inputs[nd.localMemory.rows[0].offset].includes(organ.policyOrigin));
    const extra = body.massPoints.find((p) => !p.neuronData);
    extra.nodeType = NodeType.NEURON;
    extra.neuronData = { isBrain: false, hiddenLayerSize: 8 };
    run(75, () => body.initializeBrain());
    const i = nd.localMemory.rows.findIndex((row) => row.origin.startsWith(extra.policyOrigin + '/unit/'));
    assert.ok(i >= 0);
    assert.equal(nd.localMemory.now[i], null);
    assert.equal(nd.localMemory.prior[i], null);
    assert.equal(nd.experienceBuffer[0].local[i], null);
    assert.equal(nd.experienceBuffer[0].before[i], null);
    run(76, () => {
      organ.maxAgeTicks = 1;
      assert.equal(
        body._applyNodeAgingAndSenescence(() => {}),
        1,
      );
      body._recountNodeTypeCaches();
      body.initializeBrain();
    });
    assert.equal(nd.localMemory.rows.length, 1);
    assert.equal(nd.localMemory.rows[0].origin, extra.policyOrigin + '/unit/0');
    assert.deepEqual(nd.experienceBuffer[0].local, [null]);
  }));

test('a wider core keeps the two directions distinct and never invents a learned deviation while bounding feedback', () => {
  const organ = { nodeType: NodeType.NEURON, policyOrigin: 'locus/0/1', neuronData: { hiddenLayerSize: 5 } };
  const body = { massPoints: [organ] };
  const old = 5,
    h = 9;
  const unit = Array(localWidth(old)).fill(0);
  unit[1] = 0.98;
  unit[11 + old] = 0.7;
  const parent = {
    localMemory: { rows: [{ origin: 'locus/0/1/unit/0', theta: unit, innate: unit.slice() }] },
  };
  function matrix() {
    return Array.from({ length: h }, () => Array(h).fill(0.1));
  }
  const nd = {
    hiddenLayerSize: h,
    weightsHH: matrix(),
    innatePolicy: { weightsHH: matrix() },
    policyLayout: { inputs: Array(16) },
  };
  const transfer = (dst, base, i, v, u) => {
    dst[i] = v;
    base[i] = u;
  };
  run(1, () => configureTissue(body, nd, parent, false, false, transfer, 0.25));
  const row = nd.localMemory.rows[0];
  assert.deepEqual(row.theta, row.innate);
  assert.deepEqual(nd.weightsHH, nd.innatePolicy.weightsHH);
  assert.ok(row.theta[11 + h] > 0);
  assert.ok(Math.abs(row.theta[11 + old]) < 0.05);
  assert.ok(
    row.theta.slice(11, 11 + h).reduce((s, v) => s + Math.abs(v), Math.abs(row.theta[1])) <= 0.980000000001,
  );
  for (let j = 0; j < h; j++)
    assert.ok(
      nd.weightsHH[j].reduce((s, v) => s + Math.abs(v), Math.abs(row.theta[11 + h + j])) <= 0.980000000001,
    );
  assert.deepEqual(
    [5, 11, 12, 18, 19, 25, 26, 30].map((hiddenLayerSize) => localUnits({ hiddenLayerSize })),
    [1, 1, 2, 2, 3, 3, 4, 4],
  );
});
