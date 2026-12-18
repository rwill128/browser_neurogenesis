import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { policySize, policyTable, snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { checkpointFrames, saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { censusStream } from '../ecosystemCensus.mjs';

async function digest(world) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(world)) hash.update(frame);
  return hash.digest('hex');
}

// A small recurrent core with distinguishable rows and non-inheritable state.
function examplePolicy() {
  const core = {
    weightsIH: [[1], [2]], biasesH: [3, 4], weightsHH: [[5, 6], [7, 8]],
    weightsHO: [[9, 10]], biasesO: [11],
  };
  const rows = ['locus/8/1', 'dev/site-8-0/0'].map((origin, i) => ({
    origin, offset: 17 + i, memory: 0.9, history: [11],
    theta: Array.from({ length: 15 }, (_, j) => (i + 1) * 20 + j / 13),
    innate: Float64Array.from({ length: 15 }, (_, j) => -(i + 1) * 20 - j / 13),
  }));
  return {
    ...core, innatePolicy: structuredClone(core), hiddenLayerSize: 2,
    policyLayout: { inputs: ['sense'], outputs: ['action'] },
    localMemory: { rows, previousState: [5, 7], experiences: [19] },
  };
}

test('local neural tissue shares the baseline but only passes origins and independent release weights', () => {
  const d = examplePolicy(), { rows } = d.localMemory;
  const first = snapshotPolicy(d);
  assert.deepEqual(first.template.origins, rows.map(r => r.origin));
  assert.equal(policySize(first.template), 11 + 2 * 15);
  const original = Float64Array.from(rows[0].theta);
  rows[0].theta[0] = -0;
  rows[1].theta[14] = Number.MIN_VALUE;
  const next = snapshotPolicy(d);
  assert.equal(first.template, next.template);
  assert.notEqual(first.live.buffer, next.live.buffer);
  assert.deepEqual(unpackPolicy(first).localMemory.rows[0].theta, original);
  const { localMemory } = unpackPolicy(next);
  assert.deepEqual(localMemory, {
    rows: rows.map(({ origin, theta, innate }) => ({ origin, theta: Float64Array.from(theta), innate })),
  });
  assert.deepEqual(Object.keys(next.template).sort(), ['hidden', 'innate', 'inputs', 'origins', 'outputs']);
  rows[1].innate[0] = rows[1].theta[0] = 12345;
  assert.equal(localMemory.rows[1].innate[0], -40);
  assert.equal(localMemory.rows[1].theta[0], 40);
  const grain = policy => ({ policy, donor: { record: { id: 8 } } });
  const clone = structuredClone(next);
  assert.equal(policyTable([grain(first), grain(clone)]).rows.length, 1);
  clone.template.origins.reverse();
  assert.equal(policyTable([grain(first), grain(clone)]).rows.length, 2);
});

test('an absent or empty local layer retains the original core layout and parameter order', () => {
  const expected = {
    inputs: ['sense'], outputs: ['action'], hidden: 2,
    innate: Float64Array.from({ length: 11 }, (_, j) => j + 1),
  };
  for (const localMemory of [undefined, { rows: [] }]) {
    const grain = snapshotPolicy({ ...examplePolicy(), localMemory });
    assert.deepEqual(grain.template, expected);
    assert.deepEqual(grain.live, expected.innate);
    assert.ok(!Object.hasOwn(unpackPolicy(grain), 'localMemory'));
  }
});

test('the local layer cannot introduce duplicate origins, nonfinite weights or oversized layouts', () => {
  const { policyLayout } = examplePolicy();
  const layout = { ...policyLayout, hidden: 2 };
  const origins = Array.from({ length: 512 }, (_, i) => String(i));
  origins[0] = 'x'.repeat(256);
  assert.equal(policySize({ ...layout, origins }), 11 + 512 * 15);
  for (const invalid of [null, 'row', [''], [123], ['x', 'x'], ['x'.repeat(257)], [...origins, 'extra']])
    assert.throws(() => policySize({ ...layout, origins: invalid }), /origin/);
  const large = { inputs: Array(7500).fill('x'), outputs: [], hidden: 128 };
  assert.ok(policySize(large) < 1000000);
  assert.throws(() => policySize({ ...large, origins }), /layout/);
  const grain = snapshotPolicy(examplePolicy());
  assert.throws(() => unpackPolicy({ ...grain, live: grain.live.slice(1) }), /dimensions/);
  for (const field of ['innate', 'theta']) {
    const d = examplePolicy();
    d.localMemory.rows[0][field] = Array(14).fill(0);
    assert.throws(() => snapshotPolicy(d), /local policy row/);
    d.localMemory.rows[0][field].push(NaN);
    assert.throws(() => snapshotPolicy(d), /local policy weight/);
  }
});

test('two drifting releases retain their shared local template and exact values across a checkpoint', async t => {
  const w = await createBasin({ seed: 42, rules: 25, gpu: false });
  t.after(() => w.dispose());
  // Wait for two real releases from the same living topology. The donor's
  // learned weights can change between releases even without a new cell.
  let pair;
  for (let i = 0; i < 600 && !pair; i++) {
    w.step();
    const seen = new Map();
    for (const [j, m] of w.dispersal.motes.entries()) {
      const template = m.policy?.template;
      if (!template?.origins) continue;
      if (seen.has(template)) {
        pair = [seen.get(template), j];
        break;
      }
      seen.set(template, j);
    }
  }
  assert.ok(pair);
  const releases = world => pair.map(i => world.dispersal.motes[i].policy);
  const [first, second] = releases(w);
  assert.notDeepEqual(unpackPolicy(first).localMemory, unpackPolicy(second).localMemory);
  const before = await digest(w);
  const restored = await loadStream(saveStream(w));
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), before);
  const [a, b] = releases(restored);
  assert.equal(a.template, b.template);
  assert.notEqual(a.live.buffer, b.live.buffer);
  assert.deepEqual(a, first);
  assert.deepEqual(b, second);
});

for (const rules of [32, 33, 43]) test('pollen retains all learned layers and shares only a template, rules ' + rules, async t => {
  const w = await createBasin({ seed: 1321, rules, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const d = body.brain.brainNode.neuronData;
  const before = snapshotPolicy(d);
  for (let i = 0; i < 17; i++) w.step();
  assert.ok(d.learningUpdates >= 1);
  const after = snapshotPolicy(d);
  assert.equal(after.template, before.template);
  assert.notDeepEqual(after.live, before.live);
  assert.notEqual(after.live.buffer, before.live.buffer);
  assert.equal(policySize(after.template), after.template.innate.length);
  if (rules < 33) assert.equal(after.live.length, after.template.innate.length);
  else {
    const t = unpackPolicy(after).temporal;
    assert.deepEqual(t.gene, d.temporal.gene);
    assert.deepEqual(t.weights, d.temporal.weights);
    assert.ok(unpackPolicy(before).temporal.weights.every(v => v === 0));
    assert.ok(after.live.length >= after.template.innate.length);
  }
  assert.equal(snapshotPolicy(null), null);
  assert.equal(unpackPolicy(null), null);
  assert.throws(() => policySize({ ...after.template, hidden: 1000000000 }));
  const recovered = unpackPolicy(after);
  assert.deepEqual(recovered.policyLayout, d.policyLayout);
  for (const key of ['weightsIH', 'weightsHH', 'weightsHO', 'biasesH', 'biasesO']) {
    for (const [source, copy] of [[d, recovered], [d.innatePolicy, recovered.innatePolicy]]) {
      const values = x => key.startsWith('weights') ? x[key].map(row => Array.from(row)) : Array.from(x[key]);
      assert.deepEqual(values(copy), values(source));
    }
  }
  assert.ok(!('hiddenState' in recovered) && !('experienceBuffer' in recovered));
  d.weightsIH[0][0] = 99;
  d.innatePolicy.weightsIH[0][0] = 98;
  assert.notEqual(recovered.weightsIH[0][0], 99);
  assert.notEqual(recovered.innatePolicy.weightsIH[0][0], 98);
  const grain = policy => ({ policy, donor: { record: { id: body.id } } });
  const same = structuredClone(after);
  const table = policyTable([grain(before), grain(same)]);
  assert.equal(table.rows.length, 1);
  same.template.innate[0] += 1;
  assert.equal(policyTable([grain(before), grain(same)]).rows.length, 2);
});

test('an archive preserves each drifting policy, its channel mapping, and later training and fertilization', async t => {
  // At tick 90 this R95 population carries grains with and without a policy.
  const w = await createBasin({ seed: 1321, gpu: false, rules: 95 });
  t.after(() => w.dispose());
  for (let i = 0; i < 90; i++) w.step();
  const grains = w.dispersal.motes.filter(m => m.policy);
  assert.ok(grains.length > 0);
  assert.ok(w.dispersal.motes.some(m => m.kind === 'pollen' && !m.passesPolicy));
  const initial = await digest(w);
  const file = await new Response(saveStream(w)).blob();
  const census = await censusStream(Readable.from([Buffer.from(await file.arrayBuffer())]));
  assert.equal(census.neuralTransfer.inFlight, grains.length);
  const initialPollinations = w.dispersal.stats.pollinated;
  let ticks = 0;
  while (ticks < 600 && (ticks < 50 || w.dispersal.stats.pollinated === initialPollinations)) {
    w.step();
    ticks++;
  }
  assert.ok(w.dispersal.stats.pollinated > initialPollinations);
  const reference = await digest(w);
  const restored = await loadStream(file.stream());
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), initial);
  for (let i = 0; i < ticks; i++) restored.step();
  assert.equal(await digest(restored), reference);
});
