import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import {
  snapshotPolicy,
  unpackPolicy,
  policySize,
} from '../../sim-server/public/observatory/pollen-policy.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { retentionKeys, varyRetention } from '../../sim-server/public/full-sim/js/classes/retention.mjs';
import {
  checkedTemporalGene,
  createTemporal,
  varyGene,
  LIGHT,
} from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

const run = (seed, f) => withRandomSource(mulberry32(seed), f);
const policy = (b) => b.brain.brainNode?.neuronData;
const example = {
  mask: LIGHT,
  halfLife: 3,
  rate: 0.18,
  mix: 17938,
  keepCore: 0.5,
  keepLocal: 0.75,
  keepDirect: 0.125,
  keepMixed: 0.9,
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' ≠ ' + b);

test('fractions mutate independently, stay bounded and require a complete gene', () => {
  for (const key of retentionKeys) {
    for (const invalid of [NaN, null, Infinity, -0.01, 1.01, '0.25', undefined])
      assert.throws(() => checkedTemporalGene({ ...example, [key]: invalid }), /retention/);
    const gene = { ...example };
    const draws = retentionKeys.flatMap((k) => (k === key ? [0, 0.99] : [0.99]));
    varyRetention(gene, 0.5, () => draws.shift());
    for (const k of retentionKeys)
      assert.equal(gene[k], k === key ? Math.min(1, example[k] + 0.196) : example[k]);
    assert.equal(draws.length, 0);
  }
  const same = varyGene(example, 0, () => assert.fail('unexpected draw'), 43);
  assert.deepEqual(same, example);
  assert.notEqual(same, example);
  assert.equal(varyGene(example, 1, () => 0, 43).keepDirect, 0);
});

test('founding rates vary without touching the seeded bodies, initial weights or subsequent world stream', async () => {
  async function draw(rules) {
    const w = await createBasin({ scale: 1, seed: 1321, rules, gpu: false });
    try {
      const shape = w.population.map((b) => {
        const nd = policy(b);
        if (nd) assert.deepEqual(nd.temporal.gene, b.temporalGene);
        const gene = { ...b.temporalGene };
        for (const key of retentionKeys) delete gene[key];
        return [gene, b.blueprintPoints, b.massPoints.map((p) => [p.pos.x, p.pos.y]), nd?.innatePolicy];
      });
      return {
        shape,
        rates: w.population.map((b) => inspectDevelopment(b).retention),
        cursor: w.checkpoint.rng.getSeed(),
      };
    } finally {
      w.dispose();
    }
  }
  const a = await draw(42),
    b = await draw(43);
  assert.ok(a.rates.every((r) => r === undefined));
  assert.deepEqual(b.shape, a.shape);
  assert.equal(b.cursor, a.cursor);
  for (let j = 0; j < 4; j++) assert.ok(new Set(b.rates.map((row) => row[j])).size > b.rates.length / 2);
  assert.deepEqual(b.rates, (await draw(43)).rates);
});

function family(seed, fractions, work) {
  return withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 43;
    const parent = run(seed, () => new Founder(65, 300, 215));
    parent.growthGenome.growthProgram[0].site.fidelity = 1;
    const organ = grow(parent, seed + 3277);
    const donor = policy(parent);
    parent.temporalGene = { ...example, ...fractions };
    donor.temporal = createTemporal(donor.policyLayout, parent.temporalGene);
    const child = (pollen) => {
      const b = run(seed + 2308, () => new SoftBody(-1, 300, 215, parent, false, pollen));
      b.id = 77;
      setOrganLoci(b, true);
      return decodeBody(encodeBody(b), {});
    };
    work(parent, donor, organ, child);
  });
}

test('a developing neuron receives its own fraction once, independent of the core, via a parent or pollen', () =>
  family(1, {}, (parent, donor, organ, conceive) => {
    const row = donor.localMemory.rows[0];
    row.theta[0] += 0.12;
    donor.localMemory.now[0] = 0.5;
    donor.weightsHH[0][0] += 0.2;
    donor.hiddenState[0] = 0.8;
    const grain = snapshotPolicy(donor);
    const direct = conceive();
    donor.temporal.gene.keepLocal = parent.temporalGene.keepLocal = 0;
    assert.notEqual(grain.template, snapshotPolicy(donor).template);
    row.theta[0] += 0.4;
    assert.throws(
      () => policySize({ ...grain.template, temporal: { ...example, keepCore: 2 } }),
      /retention/,
    );
    for (const b of [direct, conceive(unpackPolicy(grain))]) {
      const nd = policy(b);
      assert.deepEqual(b.temporalGene, example);
      assert.deepEqual(nd.temporal.gene, example);
      close(nd.weightsHH[0][0] - nd.innatePolicy.weightsHH[0][0], 0.1);
      assert.ok(nd.hiddenState.every((v) => !v));
      assert.equal(grow(b, 421).policyOrigin, organ.policyOrigin);
      const local = nd.localMemory.rows[0];
      close(local.theta[0] - local.innate[0], 0.09);
      assert.ok(nd.localMemory.now.every((v) => !v));
      run(99, () => b.initializeBrain());
      close(nd.localMemory.rows[0].theta[0] - local.innate[0], 0.09);
      close(nd.weightsHH[0][0] - nd.innatePolicy.weightsHH[0][0], 0.1);
    }
  }));

test('mixed changes can arrive at birth and after growth even when direct and core retention are both zero', () =>
  family(202, { keepCore: 0, keepDirect: 0 }, (parent, donor, organ, conceive) => {
    const t = donor.temporal;
    const index = (nd, m, j) =>
      (nd.outputVectorSize / 2) * nd.temporal.slots.length + (m / 2) * nd.temporal.products.length + j;
    const m = donor.policyLayout.outputs.findIndex((k) => k.startsWith('dev/') && k.endsWith('/SWIMMER/0'));
    assert.ok(m > 0);
    t.weights[index(donor, 0, 0)] = 0.88;
    t.weights[index(donor, m, 4)] = 1.2;
    t.weights[0] = t.weights[(m / 2) * t.slots.length] = -0.7;
    donor.biasesO[m] += 0.36;
    donor.weightsHH[0][0] += 0.8;
    for (const b of [conceive(), conceive(unpackPolicy(snapshotPolicy(donor)))]) {
      const nd = policy(b);
      assert.equal(nd.weightsHH[0][0], nd.innatePolicy.weightsHH[0][0]);
      assert.equal(nd.temporal.weights[0], 0);
      close(nd.temporal.weights[index(nd, 0, 0)], 0.88 * 0.9);
      assert.equal(grow(b, 622).policyOrigin, organ.policyOrigin);
      const motor = nd.policyLayout.outputs.indexOf(donor.policyLayout.outputs[m]);
      assert.ok(motor >= 0);
      assert.equal(nd.biasesO[motor], nd.innatePolicy.biasesO[motor]);
      assert.equal(nd.temporal.weights[(motor / 2) * nd.temporal.slots.length], 0);
      close(nd.temporal.weights[index(nd, motor, 4)], 1.2 * 0.9);
      assert.equal(nd.deferredTemporalChanges, 1);
      assert.ok(nd.temporal.gradient.every((v) => !v));
    }
  }));

async function digest(w) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(w)) hash.update(frame);
  return hash.digest('hex');
}

test('offspring, seeds and pollen replay exactly and a conflicting brain or germline is rejected', async (t) => {
  const w = await createBasin({ scale: 1, seed: 1321, rules: 43, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 420; i++) {
    w.step();
    if (
      w.births &&
      w.dispersal.motes.some((m) => m.policy) &&
      w.dispersal.motes.some((m) => m.kind === 'seed')
    )
      break;
  }
  assert.ok(w.births > 0);
  const release = w.dispersal.motes.find((m) => m.policy);
  assert.ok(release?.policy.template.temporal.keepCore >= 0);
  assert.ok(w.dispersal.motes.some((m) => m.kind === 'seed'));
  const before = await digest(w);
  const bytes = await new Response(saveStream(w)).arrayBuffer();
  const read = () => loadStream(new Response(bytes).body);
  for (let i = 0; i < 40; i++) w.step();
  const uninterrupted = await digest(w);
  const saved = await read();
  t.after(() => saved.dispose());
  assert.equal(await digest(saved), before);
  for (let i = 0; i < 40; i++) saved.step();
  assert.equal(await digest(saved), uninterrupted);
  const b = saved.population.find((b) => policy(b)?.temporal);
  b.temporalGene.keepCore = b.temporalGene.keepCore === 0 ? 1 : 0;
  await assert.rejects(loadStream(saveStream(saved)), /checkpoint/);
});

test('a received reference stays with its owner across save and resume, including dormant seeds', async (t) => {
  const w = await createBasin({ scale: 1, seed: 1321, rules: 45, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 600; i++) w.step();
  const carriers = w.population.filter(b => policy(b)?.temporal?.received);
  assert.ok(carriers.length);
  assert.ok(w.dispersal.motes.some(m => m.kind === 'seed'));
  const b = carriers[0], s = policy(b).temporal;
  const original = s.received.slice();
  const a = await digest(w);
  const stream = saveStream(w);
  const bytes = await new Response(stream).arrayBuffer();
  for (let i = 0; i < 30; i++) w.step();
  const continued = await digest(w);
  const copy = await loadStream(new Blob([bytes]).stream());
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), a);
  const nd = policy(copy.living.get(b.id));
  assert.deepEqual(nd.temporal.received, original);
  assert.notEqual(nd.temporal.received, nd.temporal.weights);
  for (let i = 0; i < 30; i++) copy.step();
  assert.equal(await digest(copy), continued);
});
