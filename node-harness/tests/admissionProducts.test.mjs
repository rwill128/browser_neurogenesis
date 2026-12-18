import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import {
  createTemporal,
  restoreTemporal,
  FLOW,
} from '../../sim-server/public/full-sim/js/classes/temporal.mjs';

const tissue = (b) => b.brain.brainNode.neuronData;
const nonzero = (values) => values?.filter(Boolean).length ?? 0;

test('provisional wiring followed by admission equals direct transfer to each permanent layout', () => {
  const rng = mulberry32(2743);
  let dropped = 0,
    retained = 0;
  for (const n of [2, 3, 4, 5, 6, 7, 12, 32]) {
    for (let i = 0; i < 32; i++) {
      const gene = { mask: FLOW, halfLife: 6, rate: 0.02, mix: Math.floor(rng() * 2 ** 32) };
      const sensor = (key) => 'organ/' + key + '/5/Forward flow';
      const previous = {
        inputs: Array.from({ length: n }, (_, j) => sensor('locus/14/' + j)),
        outputs: ['old/0', 'old/1', 'same/0', 'same/1', 'lost/0', 'lost/1'],
      };
      const source = createTemporal(previous, gene);
      source.weights.set(source.weights.map((_, k) => (k % 4 ? rng() - 0.5 : 0)));
      const extras = Array.from({ length: 1 + (i % 4) }, (_, k) => sensor('embryo/' + (n + k)));
      const embryo = {
        inputs: [...extras, ...previous.inputs.slice(i % 2).reverse()],
        outputs: ['same/0', 'same/1', 'embryo/8/0', 'embryo/8/1', 'old/0', 'old/1'],
      };
      const permanent = (name) => name.replace('embryo/', 'locus/' + (37 + i) + '/');
      const actual = { inputs: embryo.inputs.map(permanent), outputs: embryo.outputs.map(permanent) };
      const options = { source, previous, recordReceipt: true };
      const pending = createTemporal(embryo, gene, { ...options, awaitLoci: true });
      const thawed = restoreTemporal(embryo, pending);
      assert.deepEqual(thawed.products, pending.products);
      const born = createTemporal(actual, gene, {
        source: thawed,
        previous: embryo,
        living: true,
        keepWindow: true,
      });
      const expected = createTemporal(actual, gene, options);
      assert.deepEqual(born, expected);
      assert.deepEqual(born.products, expected.products);
      if (pending.admission) {
        const first = born.slots.length * 3;
        const final = nonzero(born.weights.slice(first));
        dropped += nonzero(pending.weights.slice(first)) - final;
        retained += final;
      }
    }
  }
  assert.ok(dropped > 0 && retained > 0);
});

async function fixture(t, rules) {
  const w = await createBasin({ gpu: false, seed: 1321, rules, scale: 1 });
  t.after(() => w.dispose());
  for (let i = 0; i < 28; i++) w.step();
  const parent = w.living.get(5);
  assert.equal(tissue(parent).temporalUpdates, 2);
  function conceive(id, policy) {
    return withRandomSource(mulberry32(115), () => new SoftBody(id, 300, 210, parent, false, policy));
  }
  const admit = (child, id) => {
    child.id = id;
    setOrganLoci(child, true);
    return tissue(child);
  };
  return { w, parent, conceive, admit };
}

test('a duplicated arm keeps matching acquired connections across pollen, dormant storage and admission', async (t) => {
  const { w, parent, conceive, admit } = await fixture(t, 91);
  const pollen = snapshotPolicy(tissue(parent));
  const embryo = conceive(-1, unpackPolicy(pollen));
  assert.deepEqual(embryo.planChange.duplication, { mirrored: true, copies: 2, rows: 2 });
  assert.ok(tissue(embryo).temporal.admission);
  const mote = restSeed({}, embryo, 91);
  assert.ok(Object.getOwnPropertyDescriptor(mote, 'embryo').get);
  const bytes = seedFrame(mote, encodeBody);
  const saved = decodeBody(bytes, {}, 91);
  assert.deepEqual(encodeBody(saved), bytes);
  assert.throws(() => decodeBody(bytes, {}, 90));
  const id = w.state.nextSoftBodyId;
  assert.equal(id, 48);
  const born = admit(conceive(-1), id);
  assert.equal(nonzero(born.temporal.weights), 88);
  assert.equal(born.inheritedTemporalChanges, 88);
  const compare = (a, b) => {
    assert.deepEqual(a.policyLayout, b.policyLayout);
    assert.equal(a.temporal.admission, undefined);
    assert.deepEqual(a.temporal, b.temporal);
    assert.deepEqual(a.temporal.products, b.temporal.products);
    assert.equal(a.inheritedTemporalChanges, nonzero(a.temporal.received));
    assert.equal(a.inheritedParameters, b.inheritedParameters);
    assert.equal(a.inheritedLearning, b.inheritedLearning);
    assert.equal(a.learningUpdates, 0);
    assert.equal(a.temporalUpdates, 0);
  };
  compare(born, tissue(conceive(id)));
  compare(admit(mote.embryo, id), born);
  compare(admit(saved, id), born);
  compare(tissue(decodeBody(encodeBody(saved), w.state, 91)), born);
  // The same dormant embryo can still be born much later under another
  // ID. In both cases only the final products determine its receipt.
  for (const later of [49, 100, 1481, 29513])
    compare(admit(decodeBody(bytes, {}, 91), later), tissue(conceive(later)));
  tissue(parent).temporal.weights.fill(0);
  compare(admit(decodeBody(bytes, {}, 91), id), born);
});

test('earlier worlds keep the original provisional wiring', async (t) => {
  const { w, conceive, admit } = await fixture(t, 90);
  const embryo = conceive(-1);
  assert.equal(tissue(embryo).temporal.admission, undefined);
  const cold = decodeBody(encodeBody(embryo), {}, 90);
  const b = admit(cold, w.state.nextSoftBodyId);
  assert.equal(nonzero(b.temporal.weights), 56);
});

test('save validation rejects impossible provisional counts and squared weight totals', async (t) => {
  const { conceive } = await fixture(t, 91);
  for (const invalidate of [
    (_, a) => (a.pairs[0] = -1),
    (_, a) => (a.pairs[0] = 1.5),
    (_, a) => (a.pairs[0] = 1e6),
    (_, a) => a.pairs.fill(0),
    (_, a) => (a.squareSum = -1),
    (_, a) => (a.squareSum = 1e300),
    (nd) => delete nd.inheritedParameters,
    (nd) => nd.inheritedTemporalChanges++,
    (nd) => nd.temporal.received.fill(0),
    (nd) => delete nd.temporal.admission,
    (nd) => nd.temporal.senses.fill(0),
    (nd) => (nd.temporal.trace[0] = 0.5),
  ]) {
    const b = conceive(-1),
      nd = tissue(b);
    invalidate(nd, nd.temporal.admission);
    assert.throws(() => decodeBody(encodeBody(b), {}, 91));
  }
});

test('a fertilized seed keeps its donor receipt while both worlds advance through germination', async (t) => {
  const { w, parent: donor } = await fixture(t, 91);
  const mother = w.living.get(3);
  // Force a pollen release and contact. The resulting embryo uses the
  // ordinary genetic cross, storage, resource gates and world admission.
  donor.creatureEnergy = donor.currentMaxEnergy;
  donor.dispersalGenes.allocation = 1;
  donor.canReproduce = false;
  donor.ticksSinceBirth = Math.floor(donor.effectiveReproductionCooldown * 0.65);
  const state = { ...w.state, softBodyPopulation: [donor], simulationStep: 27 };
  let draw = () => 0;
  const d = createDispersal({ state, config, rng: () => draw() });
  d.step(DT, 1);
  const grain = d.motes[0];
  assert.ok(grain.passesPolicy && grain.policy);
  const src = unpackPolicy(grain.policy);
  mother.dispersalGenes.affinity = donor.dispersalGenes.affinity;
  mother.dispersalGenes.allocation = 0;
  state.softBodyPopulation = [mother];
  state.simulationStep = 28;
  const { x, y } = mother.massPoints[1].pos;
  draw = mulberry32(2);
  mother.creatureEnergy = mother.currentMaxEnergy;
  mother.ticksSinceBirth = mother.effectiveReproductionCooldown;
  Object.assign(grain, { age: 0, life: 10, x, y, vx: 0, vy: 0 });
  d.step(DT, 1);
  const seed = d.motes[0];
  assert.equal(seed.kind, 'seed');
  assert.ok(tissue(decodeBody(seedFrame(seed, encodeBody), {}, 91)).temporal.admission.pairs.some(Boolean));
  w.dispersal.motes.push(seed);
  w.dispersal.stats.released++;
  w.dispersal.stats.pollinated++;
  const digest = async (world) => {
    const h = createHash('sha256');
    for await (const f of checkpointFrames(world)) h.update(f);
    return h.digest('hex');
  };
  const resumed = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => resumed.dispose());
  const restoredSeed = resumed.dispersal.motes.at(-1);
  assert.equal(await digest(w), await digest(resumed));
  for (let i = 0; i < 12; i++) {
    w.step();
    resumed.step();
  }
  for (const item of [seed, restoredSeed]) {
    Object.assign(item, { x: 300, y: 210, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
  }
  w.step();
  resumed.step();
  assert.equal(await digest(w), await digest(resumed));
  const b = resumed.population.find(
    (b) => b.pollenParentId === 5 && b.parentBodyId === 3 && b.absoluteAgeTicks === 0,
  );
  assert.equal(b.policyParentId, 5);
  const nd = tissue(b);
  const direct = createTemporal(nd.policyLayout, nd.temporal.gene, {
    source: src.temporal,
    previous: src.policyLayout,
    recordReceipt: true,
  });
  assert.deepEqual(nd.temporal, direct);
  assert.equal(nd.inheritedTemporalChanges, 48);
  assert.equal(nonzero(direct.weights.slice((nd.outputVectorSize / 2) * direct.slots.length)), 6);
});
