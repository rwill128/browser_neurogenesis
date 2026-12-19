// Compare further motor learning in a saved ocean. All interventions live
// here, in a sequential offline process. The source save is never written.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readWorld } from './run-world.mjs';
import { openReviewWriter } from './review-writer.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { Propulsion } from '../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';

async function digest(w) {
  const hash = createHash('sha256');
  for await (const block of checkpointBlocks(w)) hash.update(block);
  return hash.digest('hex');
}

function parameters(nd) {
  return [nd.biasesH, nd.biasesO, ...nd.weightsIH, ...nd.weightsHH, ...nd.weightsHO,
    ...(nd.localMemory?.rows ?? []).map(r => r.theta), ...(nd.temporal ? [nd.temporal.weights] : [])];
}

// Execute the same training pass, including eligibility, normalization,
// forecasts and recurrent state. Revert only the parameter writes and
// their counters, before the very next action or inheritance can see them.
export function trainBatch(nd, train, freeze) {
  const rows = parameters(nd), copies = rows.map(r => r.slice());
  const updates = nd.learningUpdates, temporal = nd.temporalUpdates;
  train();
  const after = parameters(nd);
  assert.equal(after.length, rows.length);
  let changed = false;
  for (let i = 0; i < after.length; i++) {
    const row = after[i], prior = copies[i];
    assert.equal(row, rows[i]);
    assert.equal(row.length, prior.length);
    const target = freeze ? prior : row.slice();
    for (let j = 0; j < row.length; j++) {
      if (!Object.is(row[j], prior[j])) changed = true;
      row[j] = target[j];
    }
  }
  // Rounding or clipping can leave all coefficients unchanged even when
  // the trainer counted a pass. In that case preserve the exact control.
  if (freeze && changed) {
    nd.learningUpdates = updates;
    if (nd.temporal) nd.temporalUpdates = temporal;
  }
  return changed;
}

function totals(b) {
  const { path, experience, seedIntake } = b.observation;
  return {
    eating: b.energyGainedFromEating, seedsWithinEating: seedIntake ?? 0,
    light: b.energyGainedFromPhotosynthesis, predation: b.energyGainedFromPredation,
    path: path.length, choices: experience.choices, updates: experience.updates,
    transfer: b.energyTransferredToOffspring ?? 0,
  };
}

function observer(body, start) {
  const prior = totals(body), origin = body.observation.path;
  const record = {
    id: body.id, age: body.absoluteAgeTicks, initialReserve: body.creatureEnergy,
    birthDiameter: origin.size, firstBatch: null, firstChangeAfterBatch: null,
    changedBatchesAfterFirst: 0, mealTicks: 0, recoilTicks: 0, kicks: 0, summedImpulse: 0,
    death: null, children: [],
  };
  const frames = [];
  let eating = prior.eating;
  const draws = [], samples = [], impulses = [];
  function afterStep(w) {
    for (const c of record.children) {
      if (c.death == null && !w.living.has(c.id)) c.death = w.tick;
    }
    if (record.death !== null) return;
    const { x, y } = body.observation.path;
    const alive = w.living.get(body.id) === body;
    if (!alive) record.death = w.tick;
    if (body.energyGainedFromEating > eating) record.mealTicks++;
    eating = body.energyGainedFromEating;
    if (impulses.length) record.recoilTicks++;
    frames.push({
      draws: JSON.stringify(draws), samples: JSON.stringify(samples), recoil: JSON.stringify(impulses),
      position: alive ? JSON.stringify([x, y]) : null, eating, reserve: body.creatureEnergy,
    });
    draws.length = samples.length = impulses.length = 0;
  }
  function finish(w) {
    const delta = totals(body);
    for (const k of Object.keys(delta)) delta[k] -= prior[k];
    const live = record.children.filter(c => c.committed > start && w.living.has(c.id));
    // Germination and pollen release can precede the neural update within
    // a tick. Only count strictly later commitments in this narrower window.
    const later = live.filter(c => record.firstChangeAfterBatch !== null && c.committed > record.firstChangeAfterBatch);
    return { ...record, ...delta, livingFromCommitmentsAfterStart: live.length,
      livingFromCommitmentsAfterFirstChange: later.length,
      finalReserve: record.death === null ? body.creatureEnergy : null };
  }
  return { record, frames, afterStep, finish, draws, samples, impulses };
}

// The body remains the subject across cell loss and controller handovers.
// No intervention on its children. No global change to the learning rate.
function instrument(w, subjects, freezeId) {
  const train = Brain.prototype._trainRecurrentPolicy;
  const act = Brain.prototype._applyBrainActionsToPoints;
  const kick = Propulsion.prototype.recoil;
  Brain.prototype._trainRecurrentPolicy = function (nd) {
    const obs = subjects.get(this.softBody);
    if (!obs) return train.call(this, nd);
    const r = obs.record;
    // Finish any batch containing pre-enrollment decisions in both arms.
    if (r.firstBatch === null) {
      r.firstBatch = w.tick;
      return train.call(this, nd);
    }
    if (trainBatch(nd, () => train.call(this, nd), r.id === freezeId)) {
      r.firstChangeAfterBatch ??= w.tick;
      r.changedBatchesAfterFirst++;
    }
  };
  Brain.prototype._applyBrainActionsToPoints = function (dt) {
    const result = act.call(this, dt);
    const b = this.softBody, obs = subjects.get(b);
    if (obs) {
      const nd = this.brainNode.neuronData;
      const keys = motorKeys(nd.policyLayout.outputs);
      for (const d of nd.currentFrameActionDetails) {
        const key = keys[d.outputIndex >>> 1], noise = motorNoise(w.seed, b.id, b.absoluteAgeTicks, key);
        assert.equal(d.sampledAction, noise * d.stdDev + d.mean);
        obs.draws.push(key, noise);
        obs.samples.push(key, d.sampledAction);
      }
    }
    return result;
  };
  Propulsion.prototype.recoil = function (point, out, dt) {
    if (!point.isFixed && point.invMass > 0) {
      for (const [b, obs] of subjects) if (this.points === b.massPoints) {
        const x = -out.x * this.sx / this.water, y = -out.y * this.sy / this.water;
        obs.impulses.push(point.policyOrigin, x, y);
        obs.record.kicks++;
        obs.record.summedImpulse += Math.hypot(x, y);
      }
    }
    return kick.call(this, point, out, dt);
  };
  return () => {
    Brain.prototype._trainRecurrentPolicy = train;
    Brain.prototype._applyBrainActionsToPoints = act;
    Propulsion.prototype.recoil = kick;
  };
}

export function admission(child, id, tick) {
  const donor = child.pollenParentId;
  if (child.parentBodyId !== id && donor !== id) return null;
  const role = donor == null ? 'direct' : donor === id ? 'donor' : 'recipient';
  const journey = child.observation.journey;
  const committed = role === 'direct' ? tick : journey?.[role === 'donor' ? 0 : 3];
  assert.ok(Number.isSafeInteger(committed) && committed <= tick, 'Missing parental commitment date');
  return { id: child.id, role, committed, admitted: tick };
}

async function run(source, gpu, ids, ticks, mode, expectedStart, recording) {
  const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  let restore, movie;
  try {
    assert.ok(w.rules >= 99, 'Requires a world with lifetime paths (rules 99 or later)');
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the solver used by the save');
    const start = w.tick, end = start + ticks, initial = await digest(w);
    assert.ok(Number.isSafeInteger(end));
    if (expectedStart) assert.equal(initial, expectedStart, 'Save changed between runs');
    const subjects = new Map();
    for (const id of ids) {
      const b = w.living.get(id), nd = b?.brain?.brainNode?.neuronData;
      assert.ok(nd?.weightsHH && nd.outputVectorSize > 0, 'Expected a living recurrent controller with outputs on #' + id);
      if (mode !== 'ordinary') subjects.set(b, observer(b, start));
    }
    if (subjects.size) restore = instrument(w, subjects, mode);
    if (recording) {
      movie = await openReviewWriter(join(recording.dir, mode === 'sham' ? 'active.ngv' : 'frozen-' + mode + '.ngv'));
      await movie.capture(w);
    }
    while (w.tick < end) {
      const next = w.state.nextSoftBodyId;
      w.step();
      if (gpu) {
        await w.fluid.settled();
        if (!w.fluid.solver) throw w.fluid.failure ?? new Error('Lost WebGPU device');
      }
      for (const o of subjects.values()) o.afterStep(w);
      if (subjects.size && w.state.nextSoftBodyId !== next) {
        for (const child of w.population) if (child.id >= next) {
          for (const o of subjects.values()) {
            const c = admission(child, o.record.id, w.tick);
            if (c) o.record.children.push(c);
          }
        }
      }
      if (movie && (w.tick === end || (w.tick - start) % recording.every === 0)) await movie.capture(w);
    }
    const records = new Map();
    for (const [b, o] of subjects) records.set(b.id, { stats: o.finish(w), frames: o.frames });
    const hash = await digest(w);
    const video = await movie?.finish();
    return { start, end, seed: w.seed, rules: w.rules, initial, digest: hash, records, video };
  } finally {
    restore?.();
    w.dispose();
    await movie?.abort();
  }
}

function compare(active, frozen, start) {
  const first = {}, a = active.frames, b = frozen.frames;
  for (const k of ['draws', 'samples', 'recoil', 'position', 'eating', 'reserve']) {
    first[k] = null;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (k === 'position' && (a[i].position === null || b[i].position === null)) break;
      if (a[i][k] !== b[i][k]) {
        first[k] = start + i + 1;
        break;
      }
    }
    if (first[k] !== null) assert.ok(first[k] >= active.stats.firstChangeAfterBatch &&
      active.stats.firstChangeAfterBatch !== null, 'Difference before first intervention');
  }
  assert.equal(active.stats.firstBatch, frozen.stats.firstBatch);
  assert.equal(active.stats.firstChangeAfterBatch, frozen.stats.firstChangeAfterBatch);
  return { firstDifferenceWhileBothObserved: first, active: active.stats, frozen: frozen.stats };
}

export async function replayLearning({ source, ids, ticks, gpu = false, recording, progress = () => {} }) {
  assert.ok(ids.length && ids.every(id => Number.isSafeInteger(id) && id >= 0) && new Set(ids).size === ids.length);
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0);
  if (recording) {
    assert.ok(Number.isSafeInteger(recording.every) && recording.every > 0);
    await mkdir(recording.dir);
  }
  const { records, video, ...ordinary } = await run(source, gpu, ids, ticks, 'ordinary');
  progress('ordinary', ordinary.digest);
  const sham = await run(source, gpu, ids, ticks, 'sham', ordinary.initial, recording);
  assert.equal(sham.digest, ordinary.digest, 'Instrumented control changed the world');
  progress('sham', sham.digest);
  const pairs = [];
  for (const id of ids) {
    const frozen = await run(source, gpu, [id], ticks, id, ordinary.initial, recording);
    const pair = compare(sham.records.get(id), frozen.records.get(id), ordinary.start);
    if (pair.frozen.changedBatchesAfterFirst === 0) assert.equal(frozen.digest, ordinary.digest);
    pairs.push({ id, frozenDigest: frozen.digest, frozenRecording: frozen.video, ...pair });
    progress('freeze #' + id, frozen.digest);
  }
  return { ...ordinary, shamDigest: sham.digest, activeRecording: sham.video, pairs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string', multiple: true }, ticks: { type: 'string' },
    'record-dir': { type: 'string' }, every: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id?.length) {
    console.error('node scripts/replay-learning.mjs --resume WORLD.ngz --id 966 [--id 1354] [--ticks 1200] [--native-gpu] [--record-dir NEW_DIR [--every 60]]');
    if (!v.help) process.exitCode = 1;
  } else {
    if (v.every && !v['record-dir']) throw new Error('--every requires --record-dir');
    const report = await replayLearning({ source: v.resume, ids: v.id.map(s => /^\d+$/.test(s) ? Number(s) : NaN),
      ticks: Number(v.ticks ?? 1200), gpu: v['native-gpu'] ? await nativeFlowProvider() : false,
      recording: v['record-dir'] ? { dir: v['record-dir'], every: Number(v.every ?? 60) } : undefined,
      progress: (...args) => console.error(...args) });
    console.log(JSON.stringify(report, null, 2));
  }
}
