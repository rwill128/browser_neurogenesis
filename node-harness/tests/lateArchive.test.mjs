import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

function sleepingEmbryo(w) {
  const m = w.dispersal.motes.find(m => m.kind === 'seed' && seedState(m).parentBodyId === 29);
  assert.equal(typeof Object.getOwnPropertyDescriptor(m, 'embryo').get, 'function');
  const bytes = seedFrame(m, encodeBody);
  // Internal wakes have no world header.
  const b = decodeBody(bytes, {});
  assert.deepEqual(encodeBody(b), bytes);
  assert.equal(b.id, -1);
  assert.equal(b.pollenParentId, 25);
  assert.equal(b.policyParentId, 29);
  assert.equal(b.brain.brainNode, null);
  assert.ok(b.latePolicy.live instanceof Float64Array);
  assert.ok(b.latePolicy.template.innate instanceof Float64Array);
  return b;
}

function reject(bytes, change) {
  const b = decodeBody(bytes, {}, 146);
  change(b, b.latePolicy, b.latePolicy?.template);
  const invalid = encodeBody(b);
  assert.throws(() => decodeBody(invalid, {}, 146), /Invalid|Inconsistent|Noncanonical/);
}

// This basin produces a dormant cross with a dense temporal tail, then a
// direct birth with a sparse one. Neither child has a controller at birth.
test('late inheritance survives a restart before growth or germination', async t => {
  const w = await createBasin({ gpu: false, habitat: 'basin', scale: 1, seed: 6113, rules: 146 });
  t.after(() => w.dispose());
  while (w.tick < 596) w.step();
  const a = w.living.get(45), child = sleepingEmbryo(w);
  assert.equal(a.policyParentId, 22);
  assert.equal(a.brain.brainNode, null);
  const bytes = encodeBody(a);

  await t.test('checkpoints leave cold seeds asleep and preserve exact continuation', async () => {
    const copy = await loadStream(saveStream(w), undefined, { gpu: false });
    t.after(() => copy.dispose());
    assert.equal(await digest(copy), await digest(w));
    assert.deepEqual(sleepingEmbryo(copy).latePolicy, child.latePolicy);
    const restored = copy.living.get(45);
    assert.deepEqual(restored.latePolicy, a.latePolicy);
    assert.notEqual(restored.latePolicy.live.buffer, a.latePolicy.live.buffer);
    while (w.tick < 748) { w.step(); copy.step(); }
    assert.equal(copy.living.get(52).policyParentId, child.policyParentId);
    assert.deepEqual(copy.living.get(52).latePolicy, child.latePolicy);
    assert.equal(await digest(copy), await digest(w));
  });

  await t.test('pending copies reject malformed weights, layouts, donor IDs and activity', () => {
    assert.throws(() => decodeBody(bytes, {}, 145), /Invalid/);
    for (const change of [
      b => b.policyParentId = 0,
      b => b.brain.brainNode = b.massPoints[0],
      b => b.blueprintPoints[0].latePolicy = {},
      b => b.blueprintPoints[0].latePolicyAge = 1,
      (b, p) => b.latePolicy = Object.assign(Object.create(Object.getPrototypeOf(b.brain)), p),
      (b, p) => p.reward = 1,
      (b, p, t) => p.live = t.innate,
      (b, p, t) => t.hiddenState = [1],
      (b, p, t) => t.temporal.hidden = 1,
      (b, p, t) => delete t.temporal.keepCore,
      (b, p) => p.live = p.live.slice(1),
      (b, p, t) => t.innate = t.innate.slice(1),
      (b, p) => p.live[0] = Infinity,
      (b, p, t) => t.innate[0] = NaN,
      (b, p) => { p.live = Array.from(p.live); p.live[0] = '1'; },
      (b, p, t) => p.live[t.innate.length] = -1,
      (b, p, t) => t.outputs[1] = 'bogus',
      (b, p, t) => t.inputs[t.inputs.findIndex(key => key.startsWith('cmd/'))] = 'cmd/missing',
    ]) reject(bytes, change);
    reject(encodeBody(child), (b, p, t) => p.live[t.innate.length] = 4);
  });

  await t.test('dormant links in the donor remain exact and bounded', () => {
    const b = decodeBody(bytes, {}, 146);
    const template = b.latePolicy.template;
    template.dormant = {
      width: template.hidden, origin: template.controllerOrigin,
      inputs: ['organ/dev/site-22-1/0/locus/22/1/5/Signal'], outputs: [],
      values: new Float64Array(template.hidden),
    };
    template.dormant.values[0] = -0;
    template.dormant.values[1] = Number.MIN_VALUE;
    const frame = encodeBody(b);
    assert.deepEqual(decodeBody(frame, {}, 146).latePolicy, b.latePolicy);
    reject(frame, (b, p, t) => t.dormant.reward = 1);
    reject(frame, (b, p, t) => t.dormant.values = []);
  });

  await t.test('the first neuron replaces the pending copy with a bounded age of expression', () => {
    const b = decodeBody(bytes, {}, 146);
    b.creatureEnergy = b.currentMaxEnergy;
    b.growthCooldownRemaining = 0;
    Object.assign(b.growthGenome, {
      growthChancePerTick: 1, growthStages: [], growthProgram: [{ op: 'GROW' }],
      growthPlan: { branchDepthCap: 8, symmetryMode: 'none' },
      nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
      newNodeTypeWeights: [{ nodeType: N.NEURON, weight: 1 }],
      distanceRangeWeights: [{ key: 'near', min: 1, max: 10, weight: 1 }],
    });
    assert.ok(withRandomSource(mulberry32(1), () => b._attemptGrowthStep(DT)));
    assert.equal(b.latePolicy, undefined);
    const frame = encodeBody(b);
    const expressed = decodeBody(frame, {}, 146);
    const nd = expressed.brain.brainNode.neuronData;
    assert.equal(nd.latePolicyAge, b.absoluteAgeTicks);
    assert.ok(nd.inheritedParameters > 0);
    assert.equal(expressed.policyParentId, 22);
    assert.deepEqual(encodeBody(expressed), frame);
    assert.throws(() => decodeBody(frame, {}, 145), /Invalid/);
    for (const age of [-1, 0.5, '0', b.absoluteAgeTicks + 1])
      reject(frame, c => c.brain.brainNode.neuronData.latePolicyAge = age);
    reject(frame, c => c.policyParentId = undefined);
    reject(frame, c => c.latePolicy = decodeBody(bytes, {}, 146).latePolicy);
  });
});
