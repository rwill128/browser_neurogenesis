#!/usr/bin/env node
// A roster chosen from the opening save, held fixed across independent
// continuations. All members in a branch receive the same intervention.
// They can affect each other, so their outcomes are not independent trials.
// node scripts/replay-trace-cohort.mjs --resume WORLD.ngz --ids 16,33 --ticks 600 --pulse-sign both
// Use --eligible instead of --ids for all opening mobile recurrent mouths
// with receptors. Add --placement for distributed and opposite-rim readings.
// In R134 these and the original mean/muted arms affect only the absolute
// channel. Use --adaptation to isolate level, change and their combination.
// All arms keep updating local exposure from the actual pre-intervention
// reading. They leave learned weights, stored baselines and eyes intact.
//
// Every arm starts with the same remembered experiences. Average or mute
// only new readings. Training, receptor upkeep and all other inputs remain
// live. Apply the optional water pulse once per copy, before the first tick.
// Within each flow pair the sampled commands only through joint survival.
//
// distinctPaid counts first payments per animal and object in this window.
// uniqueParticles counts a shared grain once for the whole roster. Sighting
// history is left-censored. Closure sums are for first payments with a
// prior sight before contact and a known mouth pose. They include drift and
// condition on successful meals, so they cannot demonstrate pursuit.
// looseMinusMotion omits other income and expenses. reserveDelta uses the
// actual terminal reserve even on death. Path length includes passive motion.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { POLARITY_RULES, TRACE_RULES, TRACE_SLOT, traceAt, traceResponse } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { CHANGE_RULES, CHANGE_SLOT, changeSignal } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { MEMBRANE } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { siteCoat, traceSite } from '../sim-server/public/full-sim/js/classes/traceSites.mjs';
import { localPower } from '../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { approach } from '../sim-server/public/observatory/foodHistory.mjs';
import { newMeter, countThrust, touch, seeAgain, pay, phases } from '../sim-server/public/observatory/mealWindow.mjs';
import { currentPulse } from './current-pulse.mjs';
import { matchesDiet } from './audit-acquisition.mjs';
import { recordAdmission } from './expectation-cohort.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { traceSample } from './replay-food-trace.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const modes = ['ordinary', 'mean', 'muted'];
const placements = ['distributed', 'flipped'];
const adaptationArms = ['levelOnly', 'changeOnly', 'neither'];

// Remove a sensory channel after sampling and before neural propagation.
// Never take a second sample, advance a baseline twice, or zero an eye's
// view of a blue object. 'changed' counts decisions with different inputs.
export function restrictTrace(b, input, offset, stride, mode) {
  assert.ok(adaptationArms.includes(mode));
  const sample = traceSample(b, input, offset, stride, 'ordinary');
  for (const [i,p] of b.massPoints.entries()) {
    if (p.nodeType === N.EYE) continue;
    const j=offset + i*stride;
    const response=input[j+TRACE_SLOT], change=input[j+CHANGE_SLOT];
    const power = localPower(p);
    const expected = power ? changeSignal(response / power, traceSite(p).baseline) * power : 0;
    if (power === 1) assert.equal(change, expected, 'Mismatched adaptation sample');
    else assert.ok(Math.abs(change - expected) < 1e-12, 'Mismatched attenuated adaptation sample');
    if (mode !== 'levelOnly' && response !== 0) {
      input[j+TRACE_SLOT]=0;
      sample.changed=true;
    }
    if (mode !== 'changeOnly' && change !== 0) {
      input[j+CHANGE_SLOT]=0;
      sample.changed=true;
    }
  }
  return sample;
}

// Enrollment never uses later behavior, current signal or food availability.
// Diet and eye flags describe the roster but are not selection criteria.
export function eligibleRoster(w) {
  const mobile = p => !p.isFixed && !p.detached && p.invMass > 0;
  const rows = [];
  for (const b of w.population) {
    const nd = b.brain?.brainNode?.neuronData;
    if (!nd?.weightsHH || !nd.outputVectorSize || b.isUnstable || !(b.surfaceGenes.chemoreception > 0)) continue;
    const points = b.massPoints;
    if (!points.some(p => mobile(p) && p.nodeType === N.EATER) ||
        !points.some(p => mobile(p) && (p.nodeType === N.JET || p.nodeType === N.SWIMMER))) continue;
    rows.push({ id: b.id, age: b.absoluteAgeTicks, history: !!(nd.temporal?.gene.mask & MEMBRANE),
      exclusive: matchesDiet(b, 'exclusive'), majority: matchesDiet(b, 'majority'),
      eye: points.some(p => !p.detached && p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.PARTICLE) });
  }
  return rows;
}

// Read the scratch geometry from this exact gathering pass, leaving it
// intact. Only the new trace inputs change. Each cell retains its own
// center signal, including its mean coating and inherited receptor density.
function placeReceptors(w, b, input, offset, stride, mode) {
  const sample = traceSample(b, input, offset, stride, 'ordinary');
  const density = b.surfaceGenes.chemoreception;
  for (let i = 0; i < b.massPoints.length; i++) {
    const p = b.massPoints[i];
    if (p.nodeType === N.EYE) continue;
    const { x, y, share, distributed, patch } = traceSite(p);
    const slot = offset + i * stride + TRACE_SLOT;
    const mix = value => share === 1 ? value : distributed + share * (value - distributed);
    assert.equal(input[slot], mix(patch) * localPower(p), 'Trace site out of sync with control input');
    if (!share) continue;
    let value = distributed;
    if (mode === 'flipped') {
      const trace = traceAt(w.fluid, p.pos.x - p.radius * x, p.pos.y - p.radius * y);
      value = mix(traceResponse(trace, density, siteCoat(p, -x, -y)));
    }
    value *= localPower(p);
    if (value !== input[slot]) sample.changed = true;
    input[slot] = value;
  }
  return sample;
}

function roster(w, ids) {
  assert.ok(w.rules >= TRACE_RULES, 'Requires food trace sensing');
  assert.ok(ids?.length && new Set(ids).size === ids.length, 'Supply distinct opening IDs');
  return ids.map(id => {
    const b = w.living.get(id);
    assert.ok(b?.brain?.brainNode?.neuronData?.weightsHH, 'Expected a living recurrent controller on #' + id);
    const { x, y } = b.observation.path, f = w.fluid;
    const count = kind => b.massPoints.filter(p => p.nodeType === kind).length;
    return { id, age: b.absoluteAgeTicks, reserve: b.creatureEnergy, room: b.currentMaxEnergy - b.creatureEnergy,
      depth: f.depthField[f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY))],
      density: b.surfaceGenes.chemoreception, mouths: count(N.EATER), motors: count(N.JET) + count(N.SWIMMER),
      foodEyes: b.massPoints.filter(p => p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.PARTICLE).length };
  });
}

function counters(b) {
  const { seedIntake = 0, experience, path } = b.observation;
  return { loose: b.energyGainedFromEating - seedIntake, seeds: seedIntake,
    prey: b.energyGainedFromPredation, light: b.energyGainedFromPhotosynthesis,
    transfer: b.energyTransferredToOffspring ?? 0, investment: b.autonomousInvestment ?? 0,
    basal: b.energyCostFromBaseNodes, path: path.length, updates: experience.updates,
    motion: b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes +
      (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0) };
}

const closure = () => ({ n: 0, missing: 0, initial: 0, final: 0, mouthClosure: 0, foodClosure: 0,
  mouthTravel: 0, foodTravel: 0, leadTicks: 0, withChoice: 0, withStroke: 0 });

// Only the first observed sight stores positions. Like the inspector,
// "advance" requires sight before first physical contact. Count each food
// once per animal, even across partial bites, repeated sightings or mouths.
export function mealObserver(w, active) {
  const paid = new WeakSet();
  let unique = 0;
  return {
    get unique() { return unique; },
    sight(b, eye, q) {
      const r = active.get(b);
      if (!r) return;
      const entry = r.particles.get(q) ?? {};
      if (typeof entry === 'number') return;
      if (entry.tick != null) return seeAgain(entry, w.tick);
      const mouths = new WeakMap();
      for (const p of b.massPoints) if (p.nodeType === N.EATER && !p.detached)
        mouths.set(p, { x: p.pos.x, y: p.pos.y });
      Object.assign(entry, { tick: w.tick, x: q.pos.x, y: q.pos.y, mouths,
        choices: r.meter.choices, strokes: r.meter.strokes, lastView: w.tick, views: 1 });
      r.particles.set(q, entry);
      r.row.seen++;
    },
    contact(b, mouth, q) {
      const r = active.get(b);
      if (!r) return;
      const entry = r.particles.get(q) ?? {};
      if (typeof entry === 'number' || entry.contact) return;
      touch(entry, r.meter, w.tick, b.massPoints.indexOf(mouth) + 1);
      r.particles.set(q, entry);
      r.row.contacted++;
    },
    bite(b, mouth, q, amount) {
      const r = active.get(b);
      if (!r) return;
      const { row, meter } = r, entry = r.particles.get(q);
      assert.ok(amount > 0 && (entry?.contact || typeof entry === 'number'), 'Bite without observed contact');
      row.firstBite ??= w.tick;
      row.bites++;
      row.loose += amount;
      row[q.detritusEnergy === undefined ? 'plankton' : 'detritus'] += amount;
      const group = pay(meter, entry, w.tick, amount);
      if (typeof entry === 'number') return;
      r.particles.set(q, group); // Release first sight geometry.
      row.distinctPaid++;
      if (!paid.has(q)) { paid.add(q); unique++; }
      if (phases[group] !== 'advance') return;
      const origin = entry.mouths.get(mouth), c = row.closure;
      if (!origin) { c.missing++; return; } // The paying mouth may have grown since sight.
      const movement = approach(w, origin, entry, mouth.pos, q.pos);
      for (const key of Object.keys(movement)) c[key] += movement[key];
      c.n++;
      c.leadTicks += entry.contact.tick - entry.tick;
      if (entry.contact.choices) c.withChoice++;
      if (entry.contact.strokes) c.withStroke++;
    },
  };
}

// Reconstruct every exploration draw. Keep only the untreated schedule in
// memory, indexed by individual and tick, never a reference to the controller.
function issue(w, b, r) {
  const nd = b.brain.brainNode.neuronData, ports = nd.policyLayout.outputs;
  const keys = motorKeys(ports), draws = [];
  countThrust(r.meter, nd, w.tick);
  for (const action of nd.currentFrameActionDetails) {
    const i = action.outputIndex / 2, name = ports[action.outputIndex];
    const z = motorNoise(w.seed, b.id, b.absoluteAgeTicks, keys[i]);
    assert.equal(action.mean + action.stdDev * z, action.sampledAction, 'Unexpected exploration draw');
    const thrust = /\/(JET|SWIMMER)\/0$/.test(name);
    draws.push(name, z, nd.commandFeedback[i], thrust ? nd.commandFeedback[i + 1] : undefined);
    r.row.draws++;
  }
  r.draws = draws;
}

function compare(tick, ordinary, actual, pair) {
  pair.through = tick;
  pair.unmatched += (ordinary.length + actual.length) / 4;
  for (let i = 0; i < ordinary.length; i += 4) {
    const j = actual.indexOf(ordinary[i]);
    if (j < 0) continue;
    assert.equal(ordinary[i + 1], actual[j + 1], 'Uncoupled actuator draws');
    pair.matched++;
    pair.unmatched -= 2;
    if (ordinary[i + 2] !== actual[j + 2]) pair.firstCommand ??= tick;
    if (ordinary[i + 3] === undefined) continue;
    pair.thrustPairs++;
    const shift = Math.hypot(ordinary[i + 2] - actual[j + 2], ordinary[i + 3] - actual[j + 3]);
    if (shift > 0) pair.firstThrust ??= tick;
    if (shift >= .05) pair.over05++;
  }
}

function subject(b, baseline) {
  const row = { id: b.id, death: null, children: [], decisions: 0, signal: 0, contrast: 0,
    changed: 0, firstChange: null, draws: 0, seen: 0, contacted: 0, distinctPaid: 0, bites: 0,
    firstBite: null, loose: 0, plankton: 0, detritus: 0, taken: 0, closure: closure() };
  if (baseline) row.pair = { matched: 0, unmatched: 0, thrustPairs: 0, over05: 0,
    firstCommand: null, firstThrust: null };
  return { row, meter: newMeter(), before: counters(b), reserve: b.creatureEnergy,
    particles: new WeakMap(), draws: null, schedule: baseline ?? [] };
}

function finish(b, r, start, tick, alive) {
  const { row, before, meter } = r, now = counters(b);
  for (const k of Object.keys(now)) if (k !== 'loose') row[k] = now[k] - before[k];
  assert.ok(Math.abs(row.loose - (now.loose - before.loose)) < 1e-8 * Math.max(row.loose, 1),
    'Unreconciled loose intake for #' + b.id);
  for (const phase of phases) row[phase] = meter[phase];
  assert.equal(row.advance, row.closure.n + row.closure.missing);
  assert.equal(row.distinctPaid, phases.reduce((n, key) => n + row[key], 0));
  row.advanceEnergy = meter.energy[phases.indexOf('advance')];
  row.freshTicks = meter.choices;
  row.activeTicks = meter.strokes;
  row.looseMinusMotion = row.loose - row.motion;
  row.gross = row.loose + row.light + row.prey + row.seeds;
  row.followed = tick - start;
  row.reserve = alive ? b.creatureEnergy : null;
  row.reserveDelta = b.creatureEnergy - r.reserve;
  if (!alive) { row.death = tick; row.cause = b.unstableReason ?? 'unknown'; }
}

function totals(rows, uniqueParticles) {
  const children = new Set(), living = new Set();
  const out = { subjects: rows.length, survived: 0, parents: 0, parentLinks: 0,
    committedAfterStart: 0, posthumous: 0, uniqueParticles, closure: closure() };
  for (const r of rows) {
    if (r.death === null) out.survived++;
    if (r.children.length) out.parents++;
    for (const c of r.children) {
      children.add(c.id);
      if (c.aliveAtEnd) living.add(c.id);
      out.parentLinks++;
      if (c.afterStart) out.committedAfterStart++;
      if (c.posthumous) out.posthumous++;
    }
    for (const k of Object.keys(out.closure)) out.closure[k] += r.closure[k];
    for (const k of ['decisions', 'signal', 'contrast', 'changed', 'draws', 'freshTicks', 'activeTicks',
      'followed', 'seen', 'contacted', 'distinctPaid', 'bites', ...phases, 'advanceEnergy',
      'loose', 'plankton', 'detritus', 'taken', 'seeds', 'prey', 'light', 'transfer', 'investment',
      'gross', 'motion', 'looseMinusMotion', 'basal', 'reserveDelta', 'path', 'updates'])
      out[k] = (out[k] ?? 0) + r[k];
  }
  return { ...out, admissions: children.size, livingChildren: living.size };
}

// Keep the comparison schedule internal. It is discarded before the next
// flow condition. The returned report contains no per-tick arrays.
export async function followTraceCohort(w, { ids, ticks, mode = 'ordinary' }, schedules) {
  const place = placements.includes(mode);
  const adapt = adaptationArms.includes(mode);
  if (adapt) assert.ok(w.rules >= CHANGE_RULES,'Trace change requires rules 134 or later');
  assert.ok(place || adapt || modes.includes(mode), 'Unknown sensory intervention');
  if (place) assert.ok(w.rules >= POLARITY_RULES, 'Placement requires rules 132 or later');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const opening = roster(w, ids);
  const start = w.tick, grid = w.state.spatialGrid;
  const active = new Map(), records = new Map();
  for (const { id } of opening) {
    const b = w.living.get(id), r = subject(b, schedules?.get(id));
    active.set(b, r);
    records.set(id, r.row); // Admission can follow parental death.
    if (mode === 'ordinary') schedules?.set(id, r.schedule);
  }
  const food = mealObserver(w, active);
  food.decision = brain => {
    const b = brain.softBody, r = active.get(b);
    if (!r) return;
    assert.equal(r.sampled, w.tick, 'Missing trace inputs');
    return () => issue(w, b, r);
  };
  const hooks = {
    observeFood: food,
    observeExchange(attacker, prey, amount) {
      const r = active.get(prey);
      if (r) r.row.taken += amount;
    },
    observeTraceInputs(b, input, offset, stride) {
      const r = active.get(b);
      if (!r) return;
      assert.notEqual(r.sampled, w.tick, 'Repeated sensory hook');
      r.sampled = w.tick;
      const s = adapt ? restrictTrace(b, input, offset, stride, mode) :
        place ? placeReceptors(w, b, input, offset, stride, mode) : traceSample(b, input, offset, stride, mode);
      r.row.decisions++;
      if (s.mean > 0) r.row.signal++;
      if (s.span > 0) r.row.contrast++;
      if (s.changed) {
        r.row.firstChange ??= w.tick;
        r.row.changed++;
      }
    },
  };
  const keys = Object.keys(hooks);
  assert.ok(keys.every(k => !(k in grid)), 'Use a dedicated world without existing observers');
  for (const k of keys) Object.defineProperty(grid, k, { configurable: true, value: hooks[k] });
  try {
    while (w.tick < start + ticks) {
      const births = w.births;
      await advance(w, !!w.fluid.solver);
      for (const [b, r] of active) {
        const j = w.tick - start - 1;
        if (schedules && mode === 'ordinary') r.schedule.push(r.draws ?? []);
        else if (schedules && j < r.schedule.length)
          compare(w.tick, r.schedule[j], r.draws ?? [], r.row.pair);
        r.draws = null;
        const alive = w.living.get(b.id) === b;
        if (!alive || w.tick === start + ticks) {
          finish(b, r, start, w.tick, alive);
          active.delete(b);
        }
      }
      if (w.births !== births) for (const c of w.population)
        if (c.observation.tick === w.tick) recordAdmission(records, c, start, w.tick);
    }
  } finally { for (const k of keys) delete grid[k]; }
  const rows = Array.from(records.values());
  for (const r of rows) for (const c of r.children) c.aliveAtEnd = w.living.has(c.id);
  return { rows, totals: totals(rows, food.unique), end: await digest(w) };
}

export async function replayTraceCohort({ source, ids, eligible = false, placement = false, adaptation = false,
  ticks = 600, expect, gpu = false, pulseSign = 1 }) {
  assert.ok(!(placement && adaptation),'Choose one set of controls');
  assert.ok(eligible ? ids === undefined : Array.isArray(ids), 'Use either --eligible or --ids');
  assert.ok([1, -1, 'both'].includes(pulseSign), 'Use a pulse sign of 1, -1 or both');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0, 'Invalid horizon');
  const flows = pulseSign === 'both' ? { original: 0, positive: 1, negative: -1 } : { original: 0, pulse: pulseSign };
  const report = { flows: {} };
  for (const [name, sign] of Object.entries(flows)) {
    const flow = report.flows[name] = {}, schedules = new Map();
    // The untreated reference for each flow has no hooks. A separately
    // verified natural end digest can replace only the unpulsed reference.
    const conditions = adaptation ? ['ordinary', ...adaptationArms] : placement ? ['ordinary', ...placements] : modes;
    for (const mode of ['reference', ...conditions]) {
      if (!sign && mode === 'reference' && expect !== undefined) {
        flow.reference = expect;
        continue;
      }
      const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
      try {
        assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
        if (adaptation) assert.ok(w.rules >= CHANGE_RULES,'Trace change requires rules 134 or later');
        if (placement) assert.ok(w.rules >= POLARITY_RULES, 'Placement requires rules 132 or later');
        if (eligible && !report.eligible) {
          report.eligible = eligibleRoster(w);
          ids = report.eligible.map(r => r.id);
          assert.ok(ids.length, 'No eligible animals in opening save');
        }
        const initial = await digest(w), opening = roster(w, ids);
        if (!report.initial) {
          assert.ok(Number.isSafeInteger(w.tick + ticks), 'Invalid end tick');
          Object.assign(report, { seed: w.seed, scale: w.scale, rules: w.rules, start: w.tick,
            until: w.tick + ticks, initial, opening });
        }
        assert.equal(initial, report.initial, 'Opening save changed');
        assert.deepEqual(opening, report.opening, 'Roster changed');
        if (sign) {
          const pulse = await currentPulse(w, { sign });
          flow.pulse ??= pulse;
          assert.deepEqual(pulse, flow.pulse, 'Different flow change');
        }
        const hash = sign ? await digest(w) : initial;
        flow.initial ??= hash;
        assert.equal(hash, flow.initial, 'Unmatched flow opening');
        if (mode === 'reference') {
          while (w.tick < report.until) await advance(w, !!gpu);
          flow.reference = await digest(w);
          continue;
        }
        const arm = flow[mode] = await followTraceCohort(w, { ids, ticks, mode }, schedules);
        if (arm.totals.changed === 0) assert.equal(arm.end, flow.reference, 'Untreated continuation diverged');
      } finally { w.dispose(); }
    }
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const flag = args.indexOf('--pulse-sign');
  if (flag >= 0 && args[flag + 1] === '-1') args.splice(flag, 2, '--pulse-sign=-1');
  const { values: v } = parseArgs({ args, options: {
    ...Object.fromEntries(['resume', 'ids', 'ticks', 'expect', 'pulse-sign'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
    adaptation: { type: 'boolean' }, placement: { type: 'boolean' }, eligible: { type: 'boolean' },
  } });
  if (v.help || !v.resume || (!!v.eligible === (v.ids !== undefined))) {
    console.error('node scripts/replay-trace-cohort.mjs --resume WORLD.ngz (--ids 736,455 | --eligible) [--placement | --adaptation] [--ticks 600] [--pulse-sign 1|-1|both] [--expect UNTREATED_END] [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    if (!v.eligible) assert.ok(/^\d+(,\d+)*$/.test(v.ids), 'Use comma-separated opening IDs');
    const sign = v['pulse-sign'] ?? '1';
    const result = await replayTraceCohort({ source: v.resume, ids: v.ids?.split(',').map(Number),
      eligible: v.eligible, placement: v.placement, adaptation: v.adaptation,
      ticks: Number(v.ticks ?? 600), pulseSign: sign === 'both' ? sign : Number(sign),
      expect: v.expect, gpu: v['native-gpu'] ? await nativeFlowProvider() : false });
    console.log(JSON.stringify(result));
  }
}
