import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { atAdmission, experiment, firstSeeds, lifeEvents, outcome } from '../newbornField.mjs';

function newborn() {
  const n = {
    hiddenState: [0],
    inheritedParameters: 7,
    outputVectorSize: 2,
    weightsIH: [Float64Array.of(1, 2)],
    weightsHH: [[0.5]],
    weightsHO: [[0.4], [0.5]],
    biasesH: [0.2],
    biasesO: [0.7, 0.6],
    innatePolicy: {
      weightsIH: [Float64Array.of(1, 1)],
      weightsHH: [[0.45]],
      weightsHO: [[0.4], [0.25]],
      biasesH: [0],
      biasesO: [0.7, 0],
    },
    localMemory: { now: [0], rows: [{ theta: [0.4, 0.5], innate: [0.2, 0.5] }] },
    temporal: {
      slots: [0],
      senses: [0, -1, 0],
      trace: [0, 0],
      gradient: [0, 0],
      weights: Float64Array.of(0.5, 0),
      received: Float64Array.of(0.5, 0),
    },
    pendingGrowth: { inputs: new Map([['key', [1, 2]]]) },
    pendingLocal: new Map([['cell', { theta: [0.75], innate: [0.25] }]]),
    dormantCore: { inputs: new Map([['key', [0.3]]]) },
  };
  return { absoluteAgeTicks: 0, brain: { brainNode: { neuronData: n } } };
}

test('a single intervention preserves inactive channels, innates and unrelated live parameters', () => {
  for (const arm of ['all', 'sham', 'core', 'local', 'sensory']) {
    const body = newborn(),
      expected = newborn();
    const n = expected.brain.brainNode.neuronData;
    if (arm === 'core' || arm === 'all') Object.assign(n, structuredClone(n.innatePolicy));
    if (arm === 'local' || arm === 'all') n.localMemory.rows[0].theta = [0.2, 0.5];
    if (arm === 'sensory' || arm === 'all') n.temporal.weights.fill(0);
    const trial = atAdmission(body);
    assert.deepEqual(trial.changes, { core: 5, local: 1, sensory: 1 });
    trial.apply(arm);
    assert.deepEqual(body, expected);
  }
});

test('admission guards reject prior learning and flag an inconsistent receipt', () => {
  const b = newborn(),
    n = b.brain.brainNode.neuronData;
  b.absoluteAgeTicks++;
  assert.throws(() => atAdmission(b), /newly admitted/);
  b.absoluteAgeTicks = 0;
  n.pendingState = Float64Array.of(2);
  assert.throws(() => atAdmission(b), /newly admitted/);
  n.pendingState = null;
  n.temporal.senses[1] = 0;
  assert.throws(() => atAdmission(b), /sensory history/);
  n.temporal.senses[1] = -1;
  n.inheritedParameters = 0;
  assert.throws(() => atAdmission(b), /inheritance record/);
  n.inheritedParameters = 7;
  assert.throws(
    () => atAdmission({ ...b, parentBodyId: 2, pollenParentId: 8, policyParentId: 3 }),
    /controller parent/,
  );
  n.temporal.received[0] = 0;
  assert.throws(() => atAdmission(b), /sensory/);
  delete n.temporal.received; // Pre-ledger checkpoints
  atAdmission(b).apply('all');
  assert.equal(atAdmission(b).skip, 'unchanged');
  n.outputVectorSize = 0;
  assert.equal(atAdmission(b).skip, 'noMotor');
  assert.equal(atAdmission({}).skip, 'noController');
});

test('use zero reserve after death and retain only new offspring allocations', () => {
  const b = {
    creatureEnergy: 8,
    energyTransferredToOffspring: 3,
    reproductionEventsCompleted: 1,
    energyGainedFromPhotosynthesis: 6,
    energyGainedFromEating: 2,
    energyGainedFromPredation: 1,
    totalGrowthEnergySpent: 0,
  };
  const before = {
    allocation: 1,
    reproductionEvents: 0,
    grossLight: 0,
    grossFood: 0,
    grossPrey: 0,
    growthCost: 0,
  };
  const row = outcome(b, false, 5, before);
  assert.deepEqual(
    [row.alive, row.reserve, row.allocation, row.adjustedGain, row.center],
    [false, 0, 2, -3, null],
  );
});

test('a real CPU birth matches the pristine trajectory and sham through the same endpoint', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'newborn-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'sample.ngz');
  const w = await createBasin({ gpu: false, scale: 1, rules: 58, seed: 7319 });
  let bytes, id, born, reserve;
  try {
    bytes = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
    await writeFile(path, bytes);
    for (let i = 0; i < 160 && !id; i++) {
      w.step();
      const b = w.population.find((b) => b.observation.tick === w.tick && !atAdmission(b).skip);
      if (b) {
        id = b.id;
        born = w.tick;
      }
    }
    assert(id && born);
    for (let i = 0; i < 3; i++) w.step();
    reserve = w.living.get(id)?.creatureEnergy ?? 0;
  } finally {
    w.dispose();
  }
  assert(born > 1);
  const empty = await experiment(path, { enroll: born - 1, ticks: 1 });
  assert.equal(empty.enrolled, 0);
  assert.equal(empty.meanDifference, null);
  const run = await experiment(path, { enroll: born, ids: [id], ticks: 3, mechanisms: true });
  assert.deepEqual(await readFile(path), bytes);
  assert.equal(run.enrolled, 1);
  assert.equal(run.counts.admissions, 1);
  assert.equal(run.counts.eligible, 1);
  assert.equal(run.source.receiptLedger, true);
  assert.equal(run.endpoint, run.shamEndpoint);
  assert.equal(run.finish, born + 3);
  const [r] = run.recipients;
  assert.deepEqual([r.id, r.tick, r.ordinary.reserve], [id, born, reserve]);
  assert(r.without.all.first.matched > 0);
  assert.equal(r.without.all.difference, r.ordinary.adjustedGain - r.without.all.alternate.adjustedGain);
  for (const name of ['core', 'local', 'sensory']) assert.equal(!!r.without[name], !!r.changes[name]);
  await assert.rejects(experiment(path, { enroll: 0 }), /positive/);
  await assert.rejects(experiment(path, { ids: [id], count: 1 }), /either/);
  await assert.rejects(experiment(path, { ids: [id, id] }), /distinct/);
  await assert.rejects(experiment(path, { enroll: born - 1, ids: [id], ticks: 1 }), /ineligible/);
});

test('event ages separate spending from admitted offspring and include posthumous pollen', () => {
  const b = {
    id: 18,
    energyGainedFromEating: 5,
    energyGainedFromPredation: 0,
    totalGrowthEnergySpent: 0,
    energyTransferredToOffspring: 0,
    reproductionEventsCompleted: 0,
  };
  const events = lifeEvents(b);
  events.sample(1, true, []);
  b.totalGrowthEnergySpent = 2;
  b.energyGainedFromPredation = 3;
  events.sample(2, true, []);
  b.reproductionEventsCompleted++;
  b.energyTransferredToOffspring = 16;
  events.sample(3, true, []);
  assert.deepEqual(events.children.firstByRoute, {});
  events.sample(4, true, [
    { id: 91, parentBodyId: 18 },
    { id: 92, parentBodyId: 2 },
  ]);
  b.energyGainedFromEating++;
  events.sample(5, false, []);
  events.sample(6, false, [
    { id: 94, parentBodyId: 21, pollenParentId: 18 },
    { id: 95, parentBodyId: 18, pollenParentId: 2 },
  ]);
  assert.deepEqual(events.firstAge, {
    food: 5,
    prey: 2,
    growth: 2,
    allocation: 3,
    reproduction: 3,
    death: 5,
  });
  assert.deepEqual(events.children, {
    direct: 1,
    seed: 1,
    pollen: 1,
    firstByRoute: {
      direct: { age: 4, id: 91, otherParent: null, journey: null },
      seed: { age: 6, id: 95, otherParent: 2, journey: null },
      pollen: { age: 6, id: 94, otherParent: 21, journey: null },
    },
  });
});

test('track formation, independent retries, pending seeds, sprouting and expiration after a cross', () => {
  const tracker = firstSeeds(20);
  const make = (seed, pollen) => ({
    life: 1,
    journey: [4, 1, 2, 10, 1, 2, 3, 4],
    embryo: { parentBodyId: seed, pollenParentId: pollen },
  });
  const a = make(20, 21),
    b = make(12, 20);
  a.life = null; // From rules 83 a viable dormant seed has no countdown.
  tracker.sample(10, [make(11, 12), a, b, make(15, 20)]);
  assert.equal(tracker.results.pollen.seed, 12);
  assert.equal(tracker.results.seed.attempts, 0);
  assert.equal(tracker.results.seed.status, 'pending');
  a.journey.push(12, 4, 5, 0);
  b.journey.push(12, 6, 7, 0);
  tracker.sample(12, []);
  assert.equal(tracker.results.pollen.status, 'pending');
  a.journey[11]++;
  b.journey[11]++;
  tracker.sample(15, []);
  a.journey[11]++;
  a.journey.push(20, 4, 5);
  tracker.sample(20, []);
  b.life = -0.01;
  tracker.sample(22, []);
  assert.deepEqual(tracker.results.seed, {
    seed: 20,
    pollen: 21,
    formed: 10,
    released: 4,
    landed: 12,
    attempts: 2,
    status: 'sprouted',
    resolved: 20,
  });
  assert.deepEqual(tracker.results.pollen, {
    seed: 12,
    pollen: 20,
    formed: 10,
    released: 4,
    landed: 12,
    attempts: 1,
    status: 'expired',
    resolved: 22,
  });
});
