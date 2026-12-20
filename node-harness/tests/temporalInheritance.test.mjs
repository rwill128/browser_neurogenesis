import { pruneDeferred } from '../../sim-server/public/full-sim/js/classes/pruneDeferred.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import {
  policySize,
  policyTable,
  snapshotPolicy,
  unpackPolicy,
} from '../../sim-server/public/observatory/pollen-policy.mjs';
import { createTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import {
  inheritedSites,
  storeGrowthPolicy,
  applyGrowthPolicy,
  validPendingTemporal,
} from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';

const A = 'organ/locus/1/0/1/Forward flow';
const D = 'organ/dev/site-1-0/0/locus/1/0/5/Forward flow';
const E = 'organ/dev/site-1-1/0/locus/1/0/5/Lateral flow';
const X = ['locus/1/0/1/EATER/0', 'locus/1/0/1/EATER/1'];
const Y = ['dev/site-1-0/0/locus/1/0/5/SWIMMER/0', 'dev/site-1-0/0/locus/1/0/5/SWIMMER/1'];
const Z = ['mean', 'scale'].map((k) => 'muscle/dev/site-1-1/0/locus/1/0/5:locus/1/0/1/' + k);
const gene = { mask: 8, halfLife: 3, rate: 0.18 };
const eligible = inheritedSites({
  growthGenome: { growthProgram: [0, 1].map((i) => ({ site: { id: 'site-1-' + i } })) },
  blueprintPoints: [{ policyLocus: 'locus/1/0' }],
});

// Give every feature and motor a stable channel name. The core starts
// untrained so the only nonzero learned changes are temporal synapses.
function policy(inputs = [A, D, E], outputs = [...X, ...Y, ...Z], g = gene) {
  const policyLayout = { inputs, outputs };
  const core = {
    weightsIH: [inputs.map(() => 1), inputs.map(() => 2)],
    biasesH: [3, 4],
    weightsHH: [
      [5, 6],
      [7, 8],
    ],
    weightsHO: outputs.map(() => [9, 10]),
    biasesO: outputs.map(() => 11),
  };
  return {
    ...core,
    innatePolicy: structuredClone(core),
    hiddenLayerSize: 2,
    policyLayout,
    temporal: createTemporal(policyLayout, g),
  };
}

test('pollen carries exact zero, sparse and dense changes, with one shared allele and no history', () => {
  const d = policy();
  const local = {
    origin: 'locus/1/0/unit/0',
    innate: new Float64Array(15).fill(-7),
    theta: new Float64Array(15).fill(11),
  };
  d.localMemory = { rows: [local] };
  for (const key of ['senses', 'trace', 'gradient']) d.temporal[key].fill(0.3);
  const silent = snapshotPolicy(d),
    prefix = policySize(silent.template);
  assert.equal(silent.live.length, prefix);
  assert.deepEqual(unpackPolicy(silent).temporal, { gene, weights: new Float64Array(9) });
  const weights = Float64Array.of(-0, 0, 0, 0.125, 0, 0, 0, 0, Number.MIN_VALUE);
  d.temporal.weights.set(weights);
  const sparse = snapshotPolicy(d);
  d.temporal.weights.fill(0.7);
  const dense = snapshotPolicy(d);
  assert.equal(sparse.live.length, prefix + 6);
  assert.equal(dense.live.length, prefix + 9);
  assert.equal(silent.template, dense.template);
  assert.deepEqual(unpackPolicy(sparse).temporal, { gene, weights });
  assert.deepEqual(unpackPolicy(dense).temporal, { gene, weights: new Float64Array(9).fill(0.7) });
  assert.deepEqual(unpackPolicy(sparse).localMemory.rows, [local]);
  const grain = (policy) => ({ policy, donor: { record: { id: 7 } } });
  const emitted = [grain(silent), grain(structuredClone(dense)), grain(sparse)];
  assert.equal(policyTable(emitted).rows.length, 1);
  d.temporal.gene.halfLife++;
  const changed = snapshotPolicy(d);
  assert.deepEqual(dense.template.temporal, gene);
  assert.equal(policyTable([...emitted, grain(changed)]).rows.length, 2);
  const dormant = policy([A], X, { ...gene, mask: 0 });
  assert.deepEqual(unpackPolicy(snapshotPolicy(dormant)).temporal, {
    gene: dormant.temporal.gene,
    weights: new Float64Array(),
  });
});

test('alleles, total dimensions, sparse indices and dense weights are bounded before expansion', () => {
  const { template, live } = snapshotPolicy(policy());
  for (const extra of [{ mask: 512 }, { halfLife: 0 }, { rate: Infinity }, { senses: [] }])
    assert.throws(() => policySize({ ...template, temporal: { ...gene, ...extra } }));
  assert.throws(() => policySize({ ...template, outputs: X.slice(1) }));
  assert.throws(() =>
    policySize({ ...template, inputs: Array(2100).fill(A), outputs: Array(1000).fill(X[0]) }),
  );
  for (const tail of [
    [1],
    [1, 0],
    [1, NaN],
    [1, 4],
    [-0, 1],
    [-1, 1],
    [1.5, 1],
    [9, 1],
    [1, 1, 1, 2],
    [2, 1, 1, 1],
    Array(10).fill(1),
    Array(9).fill(0),
    Array(9).fill(-4),
    Array(9).fill(Infinity),
  ]) {
    assert.throws(() => unpackPolicy({ template, live: Float64Array.from([...live, ...tail]) }), /temporal/);
  }
  assert.throws(() => unpackPolicy({ template, live: live.slice(1) }));
  const d = policy();
  d.temporal.weights[0] = NaN;
  assert.throws(() => snapshotPolicy(d));
});

function conceive(donor, g = gene, recordReceipt = false) {
  const source = unpackPolicy(snapshotPolicy(donor)),
    child = policy([A], X, g);
  child.temporal = createTemporal(child.policyLayout, g, {
    source: source.temporal,
    previous: source.policyLayout,
    recordReceipt,
    transfer: 0.25,
  });
  storeGrowthPolicy(source, child, eligible, 0.25);
  return child;
}

function grow(child, inputs, outputs) {
  const { policyLayout: previous, temporal: source } = child;
  Object.assign(child, policy(inputs, outputs, source.gene));
  child.temporal = createTemporal(child.policyLayout, source.gene, {
    previous,
    source,
    living: true,
    keepWindow: true,
  });
  return applyGrowthPolicy(child, previous);
}

test('received values follow organs through reordering and dormant growth without copying subsequent updates', () => {
  const donor = policy();
  donor.temporal.weights.set(Array.from({ length: 9 }, (_, i) => (i + 1) / 8));
  const child = conceive(donor, gene, true);
  assert.equal(child.temporal.received[0], 1 / 32);
  child.temporal.weights[0] = 1.78;
  grow(child, [D, A], X);
  grow(child, [D, A], [...Z, ...X]);
  grow(child, [E, D, A], [...Z, ...Y, ...X]);
  assert.equal(child.temporal.weights[8], 1.78);
  assert.deepEqual(child.temporal.received, Float64Array.from([9, 8, 7, 6, 5, 4, 3, 2, 1], x => x / 32));
  grow(child, [E], Y);
  assert.deepEqual(child.temporal.received, Float64Array.of(6 / 32));
  const late = policy();
  late.temporal.weights[4] = 0.48;
  const next = conceive(late, gene, true);
  assert.equal(next.temporal.received, null);
  next.temporal.weights[0] = -1;
  grow(next, [A, D], [...X, ...Y]);
  assert.deepEqual(next.temporal.received, Float64Array.of(0, 0, 0, 0.12));
});

test('exact matches activate once when both endpoints arrive in either order, including muscle pairs', () => {
  const donor = policy();
  donor.temporal.weights.set(Array.from({ length: 9 }, (_, i) => (i + 1) / 8));
  const child = conceive(donor);
  assert.equal(child.temporal.weights[0], 1 / 32);
  assert.equal(child.pendingGrowth.temporal.links.length, 3 * 8);
  assert.ok(validPendingTemporal(child));
  child.temporal.weights[0] = 1.78; // The recipient's own update survives.
  assert.equal(grow(child, [D, A], X), 2 + 1);
  assert.ok(validPendingTemporal(child));
  assert.equal(grow(child, [D, A], [...Z, ...X]), 6 + 2);
  assert.ok(validPendingTemporal(child));
  const last = structuredClone(child);
  assert.equal(grow(last, [E, D, A], [...Z, ...Y, ...X]), 2 + 6 + 5);
  assert.deepEqual(
    last.temporal.weights,
    Float64Array.from([9, 8, 7, 6, 5, 4, 3, 2, 1].map((x, i) => (i === 8 ? 1.78 : x / 32))),
  );
  assert.equal(last.deferredTemporalChanges, 8);
  assert.equal(last.deferredChanges, 8);
  assert.equal(last.deferredTransfers, 24);
  assert.equal(last.deferredMotorChanges, 0);
  assert.equal(last.pendingGrowth, undefined);
  assert.equal(grow(last, [E, D, A], [...Z, ...Y, ...X]), 0);
  assert.equal(last.deferredTemporalChanges, 8);
});

test('missing, disallowed, duplicated and lost endpoints cannot claim a pending connection', () => {
  const donor = policy([A, D], [...X, ...Y]);
  donor.temporal.weights[3] = 1;
  assert.equal(conceive(donor, { ...gene, mask: 1 }).pendingGrowth.temporal, undefined);
  const foreign = policy([A, D.replace('locus/1', 'locus/2')], [...X, ...Y]);
  foreign.temporal.weights[3] = 1;
  assert.equal(conceive(foreign).pendingGrowth.temporal, undefined);
  for (const [inputs, outputs] of [
    [[A, D, D], X],
    [[A], [...X, ...Y, ...Y]],
    [[A], [...X, Y[0], X[1]]],
  ]) {
    const child = conceive(donor);
    grow(child, inputs, outputs);
    assert.equal(child.pendingGrowth?.temporal, undefined);
    grow(child, [A, D], [...X, ...Y]);
    assert.equal(child.deferredTemporalChanges, undefined);
  }
  const child = conceive(donor);
  grow(child, [A, D], X);
  grow(child, [A], X);
  assert.equal(child.pendingGrowth?.temporal, undefined);
  grow(child, [A, D], [...X, ...Y]);
  assert.equal(child.temporal.weights[3], 0);
});

test('an eye needs the right target, and two transmissions attenuate twice without carrying experience', () => {
  const sight = { ...gene, mask: 32 };
  const keys = (target) => {
    const eye = 'dev/site-1-0/0/locus/1/0/3/' + target;
    return ['seen/' + eye, 'organ/' + eye + '/Eye lateral'];
  };
  const donor = policy(keys('food'), X, sight);
  donor.temporal.weights[0] = -0.8;
  donor.temporal.trace.fill(1);
  const child = conceive(donor, sight);
  assert.ok(validPendingTemporal(child));
  grow(child, [A, ...keys('body')], X);
  assert.equal(child.deferredTemporalChanges, undefined);
  assert.equal(child.temporal.weights[0], 0);
  grow(child, [A, ...keys('food'), ...keys('body')], X);
  assert.deepEqual(child.temporal.weights, Float64Array.of(-0.2, 0));
  assert.equal(child.deferredTemporalChanges, 1);
  assert.ok(child.temporal.trace.every((v) => !v));
  const grandchild = conceive(child, sight);
  grow(grandchild, [A, ...keys('food')], X);
  assert.deepEqual(grandchild.temporal.weights, Float64Array.of(-0.05));
  assert.equal(grandchild.deferredTemporalChanges, 1);
});

test('dormant links reject broken, duplicate, non-physical and unbounded references', () => {
  const donor = policy([A, D], [...X, ...Y]);
  donor.temporal.weights[3] = 1;
  const child = conceive(donor);
  for (const links of [
    [0, 0],
    [0, 0, 1, 0, 0, 2],
    [1, 0, 1],
    [0, 0.25, 1],
    [0, -1, 1],
    [0, 1, 1],
    [0, 0, 0],
    [0, 0, NaN],
    [0, 0, 3.1],
  ]) {
    const saved = structuredClone(child);
    saved.pendingGrowth.temporal.links = links;
    assert.equal(validPendingTemporal(saved), false);
  }
  child.pendingGrowth.temporal.inputs[0] = D.replace('Forward flow', 'Local R');
  child.pendingGrowth.inputs.set(child.pendingGrowth.temporal.inputs[0], child.pendingGrowth.inputs.get(D));
  assert.equal(validPendingTemporal(child), false);
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const part of checkpointFrames(w)) h.update(part);
  return h.digest('hex');
}

test(
  'checkpoint restores both formats and a dormant link, and rejects corrupted grains or links',
  async (t) => {
    const w = await createBasin({ scale: 1, seed: 1321, rules: 33, gpu: false });
    t.after(() => w.dispose());
    for (let i = 0; i < 300 && w.dispersal.motes.filter((m) => m.policy).length < 2; i++) w.step();
    const releases = (world) => world.dispersal.motes.filter((m) => m.policy).slice(0, 2);
    const [a, b] = releases(w);
    assert.ok(a && b);
    // Substitute controlled releases so this checks both wire formats even
    // when the first two naturally dispersed grains have the same density.
    const donor = policy();
    donor.temporal.weights[4] = -0.5;
    a.policy = snapshotPolicy(donor);
    donor.temporal.weights.fill(1 / 3);
    b.policy = snapshotPolicy(donor);
    const body = w.population.find((b) => b.brain.brainNode?.neuronData?.policyLayout);
    const nd = body.brain.brainNode.neuronData;
    body.temporalGene = { ...gene };
    nd.temporal = createTemporal(nd.policyLayout, gene);
    const later = policy([A, D], [...X, ...Y]);
    later.temporal.weights[3] = 0.125;
    nd.pendingGrowth = conceive(later).pendingGrowth;
    assert.ok(validPendingTemporal(nd));
    const before = await digest(w);
    const restored = await loadStream(saveStream(w));
    t.after(() => restored.dispose());
    assert.equal(await digest(restored), before);
    const [x, y] = releases(restored);
    assert.equal(x.policy.template, y.policy.template);
    assert.deepEqual(x.policy, a.policy);
    assert.deepEqual(y.policy, b.policy);
    const read = restored.living.get(body.id).brain.brainNode.neuronData;
    assert.deepEqual(read.pendingGrowth.temporal, nd.pendingGrowth.temporal);
    assert.ok(validPendingTemporal(read));
    a.policy.live[a.policy.live.length - 2] = 9;
    await assert.rejects(loadStream(saveStream(w)), /temporal/);
    a.policy = x.policy;
    b.policy.live[b.policy.live.length - 1] = 3.1;
    await assert.rejects(loadStream(saveStream(w)), /temporal/);
    b.policy = y.policy;
    const stripped = policy();
    delete stripped.temporal;
    a.policy = snapshotPolicy(stripped);
    await assert.rejects(loadStream(saveStream(w)), /checkpoint/);
    a.policy = x.policy;
    const state = nd.temporal;
    delete nd.temporal;
    await assert.rejects(loadStream(saveStream(w)), /checkpoint/);
    nd.temporal = state;
    nd.pendingGrowth.temporal.links[0] = -1;
    await assert.rejects(loadStream(saveStream(w)), /checkpoint/);
  },
);

test('legacy rules never accept a temporal pollen record', async (t) => {
  const w = await createBasin({ scale: 1, seed: 1321, rules: 32, gpu: false });
  t.after(() => w.dispose());
  let grain;
  for (let i = 0; i < 300 && !grain; i++) {
    w.step();
    grain = w.dispersal.motes.find((m) => m.policy);
  }
  assert.ok(grain);
  grain.policy = snapshotPolicy(policy());
  await assert.rejects(loadStream(saveStream(w)), /checkpoint/);
});

test('products arrive through pollen in either growth order, and reject a missing or altered source', () => {
  const g = { ...gene, mix: 0 };
  const donor = policy([A, D, E], [...X, ...Y], g);
  const s = donor.temporal;
  assert.equal(s.products.length, 3);
  s.weights.set([0.8, -0.4, 1.2, -1.6, 0.24, 2.4], 6);
  const rows = Array.from(s.weights.slice(6), (v) => v / 4);
  assert.deepEqual(unpackPolicy(snapshotPolicy(donor)).temporal.weights, s.weights);
  const fresh = () => conceive(donor, g);
  for (const first of ['motor', 'sensors']) {
    const c = fresh(),
      t = c.pendingGrowth.temporal;
    assert.equal(t.groups.length, 3);
    assert.ok(validPendingTemporal(c));
    assert.equal(c.temporal.weights.length, 1);
    if (first === 'motor') grow(c, [A], [...X, ...Y]);
    else grow(c, [E, A, D], X);
    assert.ok(validPendingTemporal(c));
    grow(c, [D, E, A], [...X, ...Y]);
    assert.equal(c.deferredTemporalChanges, 6);
    assert.deepEqual(Array.from(c.temporal.weights.slice(6)), rows);
    assert.ok(c.temporal.trace.every((v) => !v));
    assert.ok(c.temporal.gradient.every((v) => !v));
    c.temporal.weights[7] = 0.6;
    grow(c, [E, D, A], [...X, ...Y]);
    assert.equal(c.temporal.weights[7], 0.6);
    assert.equal(c.deferredTemporalChanges, 6);
  }
  const afterLoss = fresh();
  grow(afterLoss, [A, E, D], X);
  grow(afterLoss, [E, A], X);
  grow(afterLoss, [A, D, E], [...X, ...Y]);
  assert.equal(afterLoss.deferredTemporalChanges, 4);
  assert.equal(afterLoss.temporal.weights.slice(9).filter(Boolean).length, 1);
  const mutant = conceive(donor, { ...g, mix: 42 });
  assert.equal(mutant.pendingGrowth.temporal, undefined);
  grow(mutant, [A, D, E], [...X, ...Y]);
  assert.ok(mutant.temporal.weights.every((v) => !v));
  for (const replace of [
    [-1, 0, 0],
    [-1, 2, 3],
    [-1, 0.5, 2],
    [0, 0, 1],
    [-1, 0],
    ['-1', 0, 1],
  ]) {
    const c = fresh();
    c.pendingGrowth.temporal.groups[0] = replace;
    assert.equal(validPendingTemporal(c), false);
  }
});

test('a six-input projection waits for its last exact source and cannot follow a reused ordinal', () => {
  const g = { ...gene, mix: 0xffff_ffff };
  const names = [A, D, E, ...[2, 3, 4].map((i) => D.replace('/0/locus/', '/' + i + '/locus/'))];
  const donor = policy(names, [...X, ...Y], g);
  donor.temporal.weights.fill(0.84, 12);
  const c = conceive(donor, g);
  assert.equal(c.pendingGrowth.temporal.groups.length, 8);
  assert.ok(validPendingTemporal(c));
  grow(c, names.slice(0, 5), [...X, ...Y]);
  assert.ok(validPendingTemporal(c));
  assert.ok(c.temporal.weights.every((v) => !v));
  grow(c, names.slice().reverse(), [...Y, ...X]);
  assert.equal(c.deferredTemporalChanges, 16);
  assert.ok(c.temporal.weights.slice(12).every((v) => v === 0.21));
  const altered = conceive(donor, g);
  grow(altered, names.slice(0, 5), [...X, ...Y]);
  grow(altered, names.slice(1), [...X, ...Y]);
  grow(altered, names, [...X, ...Y]);
  assert.ok(altered.temporal.weights.every((v) => !v));
  const malformed = conceive(donor, g);
  const row = malformed.pendingGrowth.temporal.groups[0];
  [row[1], row[2]] = [row[2], row[1]];
  assert.equal(validPendingTemporal(malformed), false);
});

test('expired material is removed without stealing a valid mixed donation or its new dictionary index', () => {
  const g = { ...gene, mix: 34 };
  const donor = policy([A, D, E], [...X, ...Y, ...Z], g);
  donor.temporal.weights.fill(0.4);
  const child = conceive(donor, g);
  const original = structuredClone(child.pendingGrowth.temporal);
  const body = {
    growthProgramState: { siteUses: new Map([['site-1-0', 1]]) },
    massPoints: [{ policyOrigin: 'locus/1/0', nodeType: 1 }],
  };
  pruneDeferred(body, child);
  const t = child.pendingGrowth.temporal;
  assert.equal(t.groups.length, 1);
  assert.equal(t.inputs.length, 2);
  assert.ok(!t.inputs.includes(D) && !t.outputs.includes(Y[0]));
  assert.ok(validPendingTemporal(child));
  assert.deepEqual(conceive(donor, g).pendingGrowth.temporal, original);
  const after = structuredClone(child.pendingGrowth);
  pruneDeferred(body, child);
  assert.deepEqual(child.pendingGrowth, after);
  grow(child, [E, A], [...X, ...Z]);
  assert.deepEqual(child.temporal.weights, new Float64Array(6).fill(0.1));
  assert.equal(child.deferredTemporalChanges, 5);
  assert.equal(child.pendingGrowth, undefined);
});
