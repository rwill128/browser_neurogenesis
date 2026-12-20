// Replay an intact ocean three times. Bypass only the correction to the
// focal learner's immediate score at settlement. Prior scored rows, future
// predictions, delayed returns, exploratory draws and descendants stay live.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { RLRewardStrategy } from '../sim-server/public/full-sim/js/classes/constants.js';
import { blendForecast, EXPECTATION_RULES } from '../sim-server/public/full-sim/js/classes/expectation.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { admission } from './replay-learning.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const controller = b => b.brain?.brainNode?.neuronData;
const hash = a => createHash('sha256').update(Float64Array.from(a)).digest('hex');

function subject(w, id, ticks) {
  assert.ok(w.rules >= EXPECTATION_RULES, 'Requires a save with the learned energy forecast');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const b = w.living.get(id);
  assert.ok(b && Number.isSafeInteger(id), 'Select a living animal');
  const nd = controller(b);
  assert.ok(nd?.weightsHH && nd.outputVectorSize && b.rewardStrategy === RLRewardStrategy.ENERGY_CHANGE,
    'Select a recurrent energy-change learner with motor outputs');
  return b;
}

function counters(b) {
  const seeds = b.observation.seedIntake ?? 0;
  return {
    loose: b.energyGainedFromEating - seeds, seeds, prey: b.energyGainedFromPredation,
    light: b.energyGainedFromPhotosynthesis, transfer: b.energyTransferredToOffspring ?? 0,
    // Growth is also included in investment. Organ costs include their upkeep.
    investment: b.autonomousInvestment ?? 0, growth: b.totalGrowthEnergySpent ?? 0,
    jetCost: b.energyCostFromJetNodes, swimmerCost: b.energyCostFromSwimmerNodes,
    muscleCost: (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    path: b.observation.path.length,
  };
}

function opening(b) {
  const nd = controller(b);
  return {
    age: b.absoluteAgeTicks, reserve: b.creatureEnergy, buffered: nd.experienceBuffer.length,
    anticipation: b.temporalGene.anticipation ?? 1,
    expectation: nd.expectation ? { ...nd.expectation } : null,
    pending: nd.pendingState ? {
      base: nd.pendingForecast, prediction: nd.expectation.pending,
      samples: nd.currentFrameActionDetails.map(d => [nd.policyLayout.outputs[d.outputIndex], d.sampledAction]),
    } : null,
  };
}

// Observe actual resolved commands. The direction of idle thrust and the
// latent draw of a binary grip can change without changing motor output.
function sampled(w, b, nd, frame, activity) {
  const outputs = nd.policyLayout.outputs, keys = motorKeys(outputs);
  const draws = [], samples = [], commands = [], thrust = [];
  for (const d of nd.currentFrameActionDetails) {
    const i = d.outputIndex / 2, key = keys[i];
    const z = motorNoise(w.seed, b.id, b.absoluteAgeTicks, key);
    assert.equal(d.sampledAction, z * d.stdDev + d.mean, 'Unexpected exploration draw');
    draws.push(key, z);
    samples.push(key, d.sampledAction);
    commands.push(key, nd.commandFeedback[i]);
    const port = outputs[d.outputIndex];
    if (port.endsWith('/JET/0') || port.endsWith('/SWIMMER/0'))
      thrust.push(key, nd.commandFeedback[i], nd.commandFeedback[i + 1]);
  }
  activity.draws += nd.currentFrameActionDetails.length;
  if (draws.length) activity.choiceTicks++;
  if (thrust.length) {
    activity.thrustTicks++;
    if (frame.sightCount) activity.thrustWithSight++;
  }
  Object.assign(frame, { outputs: hash(nd.rawOutputs), draws: hash(draws), samples: hash(samples),
    commands: hash(commands), thrust: hash(thrust) });
}

export async function followExpectation(w, { id, ticks, bypass = false }) {
  const b = subject(w, id, ticks), start = w.tick, grid = w.state.spatialGrid;
  const initial = counters(b), children = [], frames = [];
  const activity = { decisions: 0, draws: 0, choiceTicks: 0, thrustTicks: 0, thrustWithSight: 0,
    updates: 0, temporalUpdates: 0, firstUpdate: null };
  const forecast = { count: 0, fresh: 0, correctedFresh: 0, error2: 0, weighted2: 0, base2: 0, first: null };
  const food = { sightTicks: 0, seen: 0, bites: 0, distinctPaid: 0, seenEarlier: 0,
    seenSameTick: 0, unseen: 0, plankton: 0, detritus: 0, firstBite: null };
  const seen = new WeakMap(), paid = new WeakSet();
  let death = null, births = w.births, taken = 0, frame, settlement;
  const hooks = {
    useExpectation(body) {
      if (body !== b) return;
      // This is the PREVIOUS choice, including a pending one in the save.
      // No measurement, score, outcome or other arm informs the switch.
      const nd = controller(b);
      assert.equal(nd.expectation.last, nd.expectation.pending, 'Settlement replaced the issued forecast');
      settlement = { nd, fresh: nd.currentFrameActionDetails.length > 0,
        updates: nd.learningUpdates, temporal: nd.temporalUpdates ?? 0 };
      return !bypass;
    },
    observeExchange(attacker, prey, amount) {
      if (prey === b) taken += amount;
    },
    observeFood: {
      sight(body, eye, p) {
        if (body !== b) return;
        if (!frame.sightCount) food.sightTicks++;
        frame.sightCount++;
        if (!seen.has(p)) {
          seen.set(p, w.tick);
          food.seen++;
        }
      },
      bite(body, mouth, p, amount) {
        if (body !== b) return;
        const kind = p.detritusEnergy === undefined ? 'plankton' : 'detritus';
        food[kind] += amount;
        food.bites++;
        if (paid.has(p)) return;
        paid.add(p);
        food.distinctPaid++;
        const firstSeen = seen.get(p) ?? null;
        if (firstSeen === null) food.unseen++;
        else if (firstSeen === w.tick) food.seenSameTick++;
        else food.seenEarlier++;
        food.firstBite ??= { tick: w.tick, kind, amount, firstSeen };
      },
      decision(brain, input) {
        if (brain.softBody !== b) return;
        activity.decisions++;
        const nd = brain.brainNode.neuronData;
        frame.inputs = hash(input);
        if (settlement) {
          assert.equal(nd, settlement.nd);
          const { fresh, updates, temporal } = settlement;
          const reward = nd.lastReward, prediction = nd.expectation.last, base = nd.lastForecast;
          assert.ok([reward, prediction, base].every(Number.isFinite));
          const weighted = blendForecast(base, prediction, b.temporalGene.anticipation ?? 1);
          forecast.count++;
          forecast.error2 += (reward - prediction) ** 2;
          forecast.weighted2 += (reward - weighted) ** 2;
          forecast.base2 += (reward - base) ** 2;
          if (fresh) forecast.fresh++;
          if (fresh && base !== weighted) forecast.correctedFresh++;
          forecast.first ??= { tick: w.tick, fresh, reward, prediction, weighted, base };
          frame.forecast = hash([reward, prediction, base]);
          const row = nd.experienceBuffer.at(-1);
          if (row) assert.equal(row.immediateForecast, bypass ? base : weighted);
          activity.updates += nd.learningUpdates - updates;
          activity.temporalUpdates += (nd.temporalUpdates ?? 0) - temporal;
          if (activity.updates || activity.temporalUpdates) activity.firstUpdate ??= w.tick;
          settlement = undefined;
        }
        return () => sampled(w, b, nd, frame, activity);
      },
    },
  };
  const names = Object.keys(hooks);
  assert.ok(names.every(k => !(k in grid)), 'Use a dedicated replay world without other observers');
  for (const k of names) Object.defineProperty(grid, k, { value: hooks[k], configurable: true });
  try {
    while (w.tick < start + ticks) {
      if (death === null) {
        frame = { tick: w.tick + 1, sightCount: 0, reserve: b.creatureEnergy,
          pose: hash(b.massPoints.flatMap(p => [p.pos.x, p.pos.y, p.radius])) };
        frames.push(frame);
      }
      await advance(w, !!w.fluid.solver);
      assert.ok(!settlement, 'Missing post-training decision');
      if (death === null) {
        frame.loose = food.plankton + food.detritus;
        if (!w.living.has(id)) death = w.tick;
      }
      if (births !== w.births) {
        births = w.births;
        // Either parent can have a posthumous admission from an earlier seed.
        for (const c of w.population) if (c.observation.tick === w.tick) {
          const child = admission(c, id, w.tick);
          if (child) children.push(child);
        }
      }
    }
  } finally {
    for (const k of names) delete grid[k];
  }
  for (const c of children) c.aliveAtEnd = w.living.has(c.id);
  const delta = counters(b);
  for (const k of Object.keys(delta)) delta[k] -= initial[k];
  assert.ok(Math.abs(delta.loose - food.plankton - food.detritus) < 1e-8 * Math.max(1, delta.loose),
    'Unreconciled loose-food receipts');
  return { frames, arm: { activity, forecast, food, ...delta, taken, children, death,
    cause: death === null ? null : b.unstableReason ?? null, finalReserve: death === null ? b.creatureEnergy : null,
    end: await digest(w) } };
}

function compare(a, b, update) {
  const first = {};
  const before = ['pose', 'reserve', 'sightCount', 'inputs', 'forecast', 'draws'];
  for (const key of [...before, 'outputs', 'samples', 'commands', 'thrust', 'loose']) {
    const i = a.findIndex((x, j) => j < b.length && x[key] !== b[j][key]);
    first[key] = i < 0 ? null : a[i].tick;
    if (i < 0) continue;
    // Same-tick learning precedes motor sampling. Pose and reserve here
    // are at tick opening, and the input was gathered before training.
    assert.ok(update !== null && (before.includes(key) ? a[i].tick > update : a[i].tick >= update),
      'Unexpected pre-update divergence in ' + key);
  }
  return first;
}

export async function replayExpectation({ source, id, ticks = 600, gpu = false, expect }) {
  const report = { id, ticks, arms: {} };
  let organic;
  for (const mode of ['reference', 'organic', 'bypass']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      const b = subject(w, id, ticks), initial = await digest(w);
      if (mode === 'reference') {
        Object.assign(report, { initial, seed: w.seed, scale: w.scale, rules: w.rules,
          start: w.tick, until: w.tick + ticks, opening: opening(b) });
        while (w.tick < report.until) await advance(w, gpu);
        report.reference = await digest(w);
        if (expect) assert.equal(report.reference, expect, 'Unexpected reference digest');
      } else {
        assert.equal(initial, report.initial, 'Different starting checkpoint');
        const { arm, frames } = await followExpectation(w, { id, ticks, bypass: mode === 'bypass' });
        report.arms[mode] = arm;
        if (mode === 'organic') {
          assert.equal(arm.end, report.reference, 'Observed continuation diverged');
          organic = frames;
        } else {
          const update = report.arms.organic.activity.firstUpdate;
          assert.equal(arm.activity.firstUpdate, update, 'Inconsistent first learning update');
          if (update === null) assert.equal(arm.death, report.arms.organic.death);
          report.comparedThrough = w.tick - ticks + Math.min(organic.length, frames.length);
          report.firstDifference = compare(organic, frames, update);
        }
      }
    } finally { w.dispose(); }
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'ticks', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id) {
    console.error('node scripts/replay-expectation.mjs --resume WORLD.ngz --id ID [--ticks 600] [--native-gpu] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayExpectation({ source: v.resume, id: Number(v.id),
      ticks: Number(v.ticks ?? 600), expect: v.expect, gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
