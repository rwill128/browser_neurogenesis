// node node-harness/newbornField.mjs CPU.ngz --enroll 32 --count 6 --ticks 30 [--mechanisms]
// A separate, disposable world for each recipient and each intervention.
// The full source is replayed up to admission. No edits to the archive.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parentPort, workerData, Worker } from 'node:worker_threads';
import { createGunzip } from 'node:zlib';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { checkpointBlocks, loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { JOURNEY_RULES } from '../sim-server/public/observatory/seedJourney.mjs';
import { seedState } from '../sim-server/public/observatory/seed-state.mjs';
import { encodeBody } from '../sim-server/public/observatory/specimens.mjs';

const usage = `Usage: node node-harness/newbornField.mjs CPU.ngz [--enroll 32] [--count 6 | --ids 10,11] [--ticks 30] [--mechanisms]
Use a CPU save under rules 43 or later. Enroll the first eligible recipients
after the save. --enroll sets the admission window in ticks and --count caps
the number followed individually. Alternatively, --ids requires the listed
recipients to be eligible in this window. --ticks follows each from birth.
--mechanisms also removes each changed group separately. One world at a time.
JSON reports ordinary minus alternate reserve, including allocations to offspring.
A death has zero remaining reserve. First-turn samples are raw motor values.
Event ages are ticks since admission. Count offspring only after live admission.`;

const groups = ['core', 'local', 'sensory'];
const brain = (b) => b.brain?.brainNode?.neuronData;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const position = (b) => {
  const { x, y } = b.getAveragePosition();
  return [x, y];
};

// Only measured live minus innate differences on already active channels.
// This leaves mutations (applied to both sides), receipt labels, future
// growth transfers, dormant alleles, costs and the ability to learn intact.
export function atAdmission(b) {
  const n = brain(b);
  if (!n?.weightsHH) return { skip: 'noController' };
  if (!n.outputVectorSize) return { skip: 'noMotor' };
  assert(
    b.absoluteAgeTicks === 0 &&
      !n.learningUpdates &&
      !n.temporalUpdates &&
      !n.pendingState &&
      !n.experienceBuffer?.length &&
      !n.currentFrameActionDetails?.length &&
      !n.commandFeedback?.some(Boolean) &&
      !n.eligibility &&
      !n.hiddenState.some(Boolean) &&
      !n.localMemory?.now?.some(Boolean),
    'Expected a newly admitted controller before its first action.',
  );
  const rows = [],
    changes = { core: 0, local: 0, sensory: 0 };
  function add(type, live, base) {
    assert(type === 'sensory' || (base !== live && base.length === live.length));
    for (let i = 0; i < live.length; i++) {
      const d = live[i] - (base?.[i] ?? 0);
      assert(Number.isFinite(d));
      if (d !== 0) changes[type]++;
    }
    rows.push({ type, live, base });
  }
  for (const name of ['weightsIH', 'weightsHH', 'weightsHO'])
    n[name].forEach((v, i) => add('core', v, n.innatePolicy[name][i]));
  for (const name of ['biasesH', 'biasesO']) add('core', n[name], n.innatePolicy[name]);
  for (const row of n.localMemory?.rows ?? []) add('local', row.theta, row.innate);
  const s = n.temporal;
  if (s) {
    const width = s.slots.length;
    assert(
      s.senses.every((x, i) => x === (i >= width && i < 2 * width ? -1 : 0)) &&
        s.trace.every((x) => x === 0) &&
        s.gradient.every((x) => x === 0),
      'Unexpected prior sensory history at admission.',
    );
    if (s.received !== undefined)
      assert(
        s.weights.every((v, i) => v === (s.received?.[i] ?? 0)),
        'Noninitial sensory weights.',
      );
    add('sensory', s.weights);
  }
  if (!groups.some((g) => changes[g])) return { skip: 'unchanged' };
  assert(n.inheritedParameters > 0, 'Missing inheritance record for changed controller.');
  if (b.pollenParentId != null) {
    assert(
      b.policyParentId === b.parentBodyId || b.policyParentId === b.pollenParentId,
      'Unexpected controller parent.',
    );
  }
  return {
    changes,
    apply(arm) {
      assert(['sham', 'all', ...groups].includes(arm));
      for (const { type, live, base } of rows) {
        if (arm !== 'all' && arm !== 'sham' && arm !== type) continue;
        for (let i = 0; i < live.length; i++) {
          const innate = base?.[i] ?? 0;
          live[i] = arm === 'sham' || live[i] === innate ? live[i] : innate;
        }
      }
    },
  };
}

function accounts(b) {
  return {
    allocation: b.energyTransferredToOffspring ?? 0,
    reproductionEvents: b.reproductionEventsCompleted,
    grossLight: b.energyGainedFromPhotosynthesis,
    grossFood: b.energyGainedFromEating,
    grossPrey: b.energyGainedFromPredation,
    growthCost: b.totalGrowthEnergySpent,
  };
}

export function outcome(b, alive, opening, before) {
  const reserve = alive ? b.creatureEnergy : 0;
  const net = accounts(b);
  for (const k of Object.keys(net)) {
    net[k] -= before[k];
    assert(Number.isFinite(net[k]), k);
  }
  return {
    alive,
    reserve,
    ...net,
    adjustedGain: reserve - opening + net.allocation,
    center: alive ? position(b) : null,
  };
}

// No simulation hooks. Check observations immediately after the first
// turn. A lost or remodeled controller can leave no comparable record.
// Keep these recipients in all energy and survival denominators.
function firstTurn(w, r) {
  const n = brain(r.body);
  if (!n?.pendingState || n.policyLayout !== r.layout) return null;
  const outputs = n.policyLayout.outputs,
    keys = motorKeys(outputs);
  const samples = n.currentFrameActionDetails.map(({ outputIndex: i, mean, stdDev, sampledAction }) => {
    const z = motorNoise(w.seed, r.body.id, 0, keys[i / 2]);
    assert.equal(mean + z * stdDev, sampledAction, 'Unmatched first motor draw.');
    return [outputs[i], z, sampledAction];
  });
  return { inputs: sha(Buffer.from(Float64Array.from(n.pendingState).buffer)), samples };
}

function observe(w, body, trial) {
  const n = brain(body);
  const admitted = {
    id: body.id,
    tick: w.tick,
    parent: body.parentBodyId,
    pollen: body.pollenParentId ?? null,
    controllerParent: body.pollenParentId == null ? body.parentBodyId : (body.policyParentId ?? null),
    journey: body.observation.journey ?? null,
    generation: body.generation,
    center: position(body),
    opening: body.creatureEnergy,
    changes: trial.changes,
    specimen: sha(encodeBody(body)),
  };
  return {
    body,
    admitted,
    layout: n.policyLayout,
    before: accounts(body),
    first: null,
    events: lifeEvents(body),
    seeds: w.rules >= JOURNEY_RULES ? firstSeeds(body.id) : null,
  };
}

// Each initial grain has one release tick and donor. Follow the first
// fertilization on each side, including attempts after the parent's death.
// Read dormant geometry directly, without waking or editing the embryo.
export function firstSeeds(id) {
  const watching = new Map(),
    results = {};
  return {
    sample(tick, formed) {
      for (const m of formed) {
        const { parentBodyId: seed, pollenParentId: pollen } = seedState(m);
        if (id !== seed && id !== pollen) continue;
        const side = id === pollen ? 'pollen' : 'seed';
        if (results[side]) continue;
        results[side] = { seed, pollen, released: m.journey[0], formed: tick };
        watching.set(m, results[side]);
      }
      for (const [m, result] of watching) {
        const j = m.journey;
        result.landed = j[8] ?? null;
        result.attempts = j[11] ?? 0;
        result.status = j.length === 15 ? 'sprouted' : m.consumed ? 'eaten' : m.life != null && m.life <= 0 ? 'expired' : 'pending';
        if (result.status !== 'pending') {
          result.resolved = tick;
          watching.delete(m);
        }
      }
    },
    results,
  };
}

// A parent's reserve allocation and the admission of its offspring can
// happen hundreds of ticks apart. Continue counting after parental death.
export function lifeEvents(body) {
  const start = accounts(body);
  const firstAge = {
    food: null,
    prey: null,
    growth: null,
    allocation: null,
    reproduction: null,
    death: null,
  };
  const children = { direct: 0, seed: 0, pollen: 0, firstByRoute: {} };
  return {
    firstAge,
    children,
    sample(age, alive, arrivals) {
      if (firstAge.death === null) {
        if (body.energyGainedFromEating > start.grossFood) firstAge.food ??= age;
        if (body.energyGainedFromPredation > start.grossPrey) firstAge.prey ??= age;
        if (body.totalGrowthEnergySpent > start.growthCost) firstAge.growth ??= age;
        if (body.energyTransferredToOffspring > start.allocation) firstAge.allocation ??= age;
        if (body.reproductionEventsCompleted > start.reproductionEvents) firstAge.reproduction ??= age;
        if (!alive) firstAge.death = age;
      }
      for (const child of arrivals) {
        if (child.parentBodyId !== body.id && child.pollenParentId !== body.id) continue;
        const route =
          child.pollenParentId === body.id ? 'pollen' : child.pollenParentId != null ? 'seed' : 'direct';
        children[route]++;
        children.firstByRoute[route] ??= {
          age,
          id: child.id,
          otherParent: route === 'pollen' ? child.parentBodyId : (child.pollenParentId ?? null),
          journey: child.observation?.journey ?? null,
        };
      }
    },
  };
}

async function arm({ path, enroll, ticks, count, ids, mode, target }) {
  const sourceHash = createHash('sha256');
  async function* frames() {
    for await (const block of createReadStream(path).compose(createGunzip())) {
      sourceHash.update(block);
      yield block;
    }
  }
  const w = await loadFrames(ReadableStream.from(frames()), undefined, { gpu: false });
  try {
    assert(w.rules >= 43 && w.fluid.backend === 'CPU', 'Use a CPU checkpoint under rules 43 or later.');
    const source = {
      sha256: sourceHash.digest('hex'),
      seed: w.seed,
      scale: w.scale,
      rules: w.rules,
      habitat: w.habitat,
      tick: w.tick,
      receiptLedger: w.rules >= 45,
    };
    const end = source.tick + enroll;
    assert(Number.isSafeInteger(end + ticks));
    const finish = target ? target.tick + ticks : end + ticks;
    const counts = { admissions: 0, noController: 0, noMotor: 0, unchanged: 0, eligible: 0 };
    const roster = [];
    while (w.tick < finish) {
      const before = w.births,
        pollinated = w.dispersal.stats.pollinated;
      w.step();
      const arrivals =
        w.births === before
          ? []
          : w.population.filter((b) => b.observation.tick === w.tick).sort((a, b) => a.id - b.id);
      assert.equal(arrivals.length, w.births - before, 'Lost a birth in the observation window.');
      const formed =
        w.rules >= JOURNEY_RULES && w.dispersal.stats.pollinated !== pollinated
          ? w.dispersal.motes.filter((m) => m.kind === 'seed' && m.journey?.[3] === w.tick)
          : [];
      for (const r of roster) {
        const age = w.tick - r.admitted.tick;
        if (age > ticks) continue;
        const alive = w.living.get(r.body.id) === r.body;
        r.events.sample(age, alive, arrivals);
        r.seeds?.sample(w.tick, formed);
        if (age === 1 && alive) r.first = firstTurn(w, r);
        if (age === ticks) {
          const { firstAge, children } = r.events;
          r.result = {
            ...outcome(r.body, alive, r.admitted.opening, r.before),
            firstAge,
            children,
            firstSeeds: r.seeds?.results ?? null,
          };
        }
      }
      if (w.tick > end || (target && w.tick !== target.tick)) continue;
      for (const b of arrivals) {
        if (target && b.id !== target.id) continue;
        counts.admissions++;
        if (source.receiptLedger && brain(b)?.temporal)
          assert(brain(b).temporal.received !== undefined, 'Missing receipt ledger.');
        const trial = atAdmission(b);
        if (trial.skip) {
          counts[trial.skip]++;
          continue;
        }
        counts.eligible++;
        if (roster.length >= count || (ids && !ids.includes(b.id))) continue;
        const r = observe(w, b, trial);
        if (target) assert.deepEqual(r.admitted, target, 'Recipient differs before treatment.');
        if (mode !== 'ordinary') trial.apply(mode);
        if (mode === 'sham') assert.equal(sha(encodeBody(b)), r.admitted.specimen);
        else if (target)
          assert.notEqual(
            sha(encodeBody(b)),
            r.admitted.specimen,
            'Intervention had no effect on the recipient.',
          );
        roster.push(r);
      }
    }
    if (target) assert.equal(roster.length, 1, 'Recipient missing from replay.');
    else if (ids) {
      const missing = ids.filter((id) => !roster.some((r) => r.body.id === id));
      if (missing.length)
        throw new Error('Missing or ineligible recipients in this window: ' + missing.join(', '));
    }
    const recipients = roster.map(({ admitted, first, result }) => ({ admitted, first, result }));
    if (target) return { source, ...recipients[0] };
    const digest = createHash('sha256');
    for await (const block of checkpointBlocks(w)) digest.update(block);
    return { source, counts, recipients, finish, endpoint: digest.digest('hex') };
  } finally {
    w.dispose();
  }
}

// Each worker owns exactly one world. Wait for release of its heap first.
function run(settings) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { newbornField: settings } });
    let response;
    worker.once('message', (result) => {
      response = result;
    });
    worker.once('error', reject);
    worker.once('exit', (code) =>
      code || !response ? reject(new Error('Incomplete replay.')) : resolve(response),
    );
  });
}

function compare(ordinary, other) {
  const a = ordinary.first,
    b = other.first;
  let first = null;
  if (a && b) {
    assert.equal(a.inputs, b.inputs, 'Different first observations.');
    assert.equal(a.samples.length, b.samples.length);
    first = { inputs: a.inputs, matched: a.samples.length, changed: 0, largest: null };
    a.samples.forEach(([name, noise, actual], i) => {
      const [key, z, alternate] = b.samples[i];
      assert.equal(name, key);
      assert.equal(noise, z);
      if (actual === alternate) return;
      first.changed++;
      const delta = actual - alternate;
      if (Math.abs(delta) > Math.abs(first.largest?.delta ?? 0))
        first.largest = { name, noise, actual, alternate, delta };
    });
  }
  return {
    alternate: other.result,
    difference: ordinary.result.adjustedGain - other.result.adjustedGain,
    first,
  };
}

export async function experiment(path, { count, ids, enroll = 32, ticks = 30, mechanisms = false } = {}) {
  if (ids !== undefined) {
    if (
      count !== undefined ||
      !Array.isArray(ids) ||
      !ids.length ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => Number.isSafeInteger(id) && id >= 0)
    )
      throw new Error('Use either --count or a list of distinct nonnegative integers with --ids.');
    count = ids.length;
  }
  count ??= 6;
  if (!path || ![count, enroll, ticks].every((n) => Number.isSafeInteger(n) && n > 0))
    throw new Error('Use a CPU archive and positive integers for --count, --enroll and --ticks.');
  const options = { path, count, ids, enroll, ticks };
  const ordinary = await run({ ...options, mode: 'ordinary' });
  const sham = await run({ ...options, mode: 'sham' });
  assert.deepEqual(ordinary, sham, 'Sham changed the world.');
  const { source, counts, finish, endpoint } = ordinary;
  const recipients = [];
  for (const record of ordinary.recipients) {
    const target = record.admitted;
    const without = {};
    const active = groups.filter((g) => target.changes[g]);
    for (const mode of ['all', ...(mechanisms ? active : [])]) {
      // Removing the only changed component is identical to removing all.
      if (mode !== 'all' && active.length === 1) {
        without[mode] = without.all;
        continue;
      }
      const other = await run({ ...options, mode, target });
      assert.deepEqual(other.source, source, 'Archive changed between arms.');
      without[mode] = compare(record, other);
    }
    recipients.push({ ...target, ordinary: record.result, without });
  }
  const n = recipients.length;
  const differences = recipients.map((r) => r.without.all.difference);
  return {
    source,
    design: { count, ids, enroll, ticks, mechanisms },
    counts,
    finish,
    endpoint,
    shamEndpoint: sham.endpoint,
    enrolled: n,
    positive: differences.filter((d) => d > 0).length,
    negative: differences.filter((d) => d < 0).length,
    meanDifference: n ? differences.reduce((x, y) => x + y, 0) / n : null,
    recipients,
  };
}

if (workerData?.newbornField) {
  parentPort.postMessage(await arm(workerData.newbornField));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length === 3 && process.argv[2] === '--help') {
    console.log(usage);
    process.exit(0);
  }
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      enroll: { type: 'string', default: '32' },
      count: { type: 'string' },
      ids: { type: 'string' },
      ticks: { type: 'string', default: '30' },
      mechanisms: { type: 'boolean', default: false },
    },
  });
  if (positionals.length !== 1) throw new Error(usage);
  const result = await experiment(positionals[0], {
    enroll: Number(values.enroll),
    count: values.count === undefined ? undefined : Number(values.count),
    ids: values.ids?.split(',').map((id) => (/^\d+$/.test(id) ? Number(id) : NaN)),
    ticks: Number(values.ticks),
    mechanisms: values.mechanisms,
  });
  console.log(JSON.stringify(result, null, 2));
}
