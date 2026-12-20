// Independent whole-world replays, one fixed opening cohort. All animals
// still forecast and learn. Only enrolled animals change credit at their
// next settlement. They can affect one another and their descendants.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { EyeTargetType, NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { blendForecast, EXPECTATION_RULES } from '../sim-server/public/full-sim/js/classes/expectation.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { FRINGE_RULES } from '../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { OUTLOOK_RULES } from '../sim-server/public/full-sim/js/classes/mouthOutlook.mjs';
import { admission } from './replay-learning.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const controller = b => b.brain?.brainNode?.neuronData;

function requireOriginal(w) {
  assert.equal(w.rules, OUTLOOK_RULES, 'Carry comparison requires an R136 checkpoint');
  assert.ok(!w.population.some(b => controller(b)?.expectation?.outlook?.boundary),
    'Start the carry comparison from an unmodified R136 checkpoint');
}

export function enroll(w) {
  assert.ok(w.rules >= EXPECTATION_RULES, 'Requires a save with the learned energy forecast');
  const opening = [];
  for (const b of w.population) {
    const e = controller(b)?.expectation, room = b.currentMaxEnergy - b.creatureEnergy;
    if (!(e?.count >= 60 && room >= 10)) continue;
    let eye = false, mouth = false, motor = false;
    for (const p of b.massPoints) {
      if (p.detached) continue;
      if (p.nodeType === N.EATER) mouth = true;
      if (p.nodeType === N.JET || p.nodeType === N.SWIMMER) motor = true;
      if (p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.PARTICLE) eye = true;
    }
    // The room at the last forecast can precede a meal. Use the actual
    // opening reserve, with no condition on any future contact or outcome.
    if (eye && mouth && motor) opening.push({ id: b.id, age: b.absoluteAgeTicks,
      count: e.count, reserve: b.creatureEnergy, room, issuedRoom: e.room ?? null,
      anticipation: b.temporalGene?.anticipation ?? 1 });
  }
  return opening.sort((a, b) => a.id - b.id);
}

function counters(b) {
  const { seedIntake = 0, experience, path } = b.observation;
  return {
    loose: b.energyGainedFromEating - seedIntake, seeds: seedIntake,
    light: b.energyGainedFromPhotosynthesis, prey: b.energyGainedFromPredation,
    transfer: b.energyTransferredToOffspring ?? 0,
    jetCost: b.energyCostFromJetNodes, swimmerCost: b.energyCostFromSwimmerNodes,
    muscleCost: (b.energyCostFromMuscleWork ?? 0) + (b.energyCostFromMuscleTension ?? 0),
    path: path.length, choices: experience.choices, updates: experience.updates,
  };
}

function subject(b, carry) {
  return { b, before: counters(b), paid: new WeakSet(), row: {
    id: b.id, settlements: 0, fresh: 0, correctedFresh: 0,
    ...(carry && { advanced: 0 }),
    bites: 0, distinctPaid: 0, loose: 0, plankton: 0, detritus: 0, taken: 0,
    firstBite: null, children: [], death: null,
  } };
}

function finish(r, tick, start, alive) {
  const { b, row } = r, delta = counters(b);
  // Sum payments in event order. Subtracting lifetime seed income can
  // otherwise turn no particle intake into a tiny apparent arm difference.
  for (const k of Object.keys(delta)) if (k !== 'loose') row[k] = delta[k] - r.before[k];
  assert.ok(Math.abs(row.loose - (delta.loose - r.before.loose)) < 1e-8 * Math.max(1, row.loose),
    'Unreconciled particle payments for #' + b.id);
  row.reserve = alive ? b.creatureEnergy : null;
  row.followed = tick - start; // includes the terminal tick
  if (!alive) {
    row.death = tick;
    row.cause = b.unstableReason ?? null;
  }
}

// A pollination can yield two links in this cohort but only one admission.
// Use the pollen release or fertilization time for that parent's commitment.
export function recordAdmission(records, c, start, tick) {
  for (const id of [c.parentBodyId, c.pollenParentId]) {
    const row = records.get(id);
    if (!row) continue;
    const child = admission(c, id, tick);
    child.afterStart = child.committed > start;
    child.posthumous = row.death !== null && row.death < tick;
    row.children.push(child);
  }
}

function totals(rows, uniqueParticles) {
  const children = new Set(), surviving = new Set();
  const t = { subjects: rows.length, survived: 0, parents: 0, parentLinks: 0,
    committedAfterStart: 0, posthumous: 0, uniqueParticles };
  for (const r of rows) {
    if (r.death === null) t.survived++;
    if (r.children.length) t.parents++;
    if (r.advanced !== undefined) t.advanced = (t.advanced ?? 0) + r.advanced;
    for (const c of r.children) {
      t.parentLinks++;
      if (c.afterStart) t.committedAfterStart++;
      if (c.posthumous) t.posthumous++;
      children.add(c.id);
      if (c.aliveAtEnd) surviving.add(c.id);
    }
    for (const k of ['followed', 'settlements', 'fresh', 'correctedFresh', 'choices', 'updates',
      'bites', 'distinctPaid', 'loose', 'plankton', 'detritus', 'seeds', 'light', 'prey', 'taken',
      'jetCost', 'swimmerCost', 'muscleCost', 'path', 'transfer'])
      t[k] = (t[k] ?? 0) + r[k];
  }
  return { ...t, admissions: children.size, livingChildren: surviving.size };
}

export async function followCohort(w, { ticks, bypass = false, fringeOnly = false, outlookOnly = false, carry = false }) {
  assert.ok(!(carry && bypass), 'Carry and bypass are separate arms');
  if (carry) {
    requireOriginal(w);
    outlookOnly = true;
  }
  assert.ok(!(fringeOnly && outlookOnly), 'Choose either --fringe-only or --outlook-only');
  if (fringeOnly) assert.ok(w.rules >= FRINGE_RULES, 'Requires a mouth forecast');
  if (outlookOnly) assert.ok(w.rules >= OUTLOOK_RULES, 'Requires a mouth outlook');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const opening = enroll(w);
  assert.ok(opening.length, 'No eligible opening residents');
  const start = w.tick, grid = w.state.spatialGrid;
  const active = new Map(opening.map(({ id }) => {
    const b = w.living.get(id);
    return [b, subject(b, carry)];
  }));
  // Retain only the record, never the dead parent's object graph.
  const records = new Map(Array.from(active.values(), r => [r.row.id, r.row]));
  const paid = new WeakSet();
  let uniqueParticles = 0, births = w.births;
  const hooks = {
    useExpectation(b) {
      const r = active.get(b);
      if (!r) return;
      const nd = controller(b);
      r.row.settlements++;
      // The saved pending sample settles here too. Older, already-scored
      // rows retain their original credit in every arm.
      if (nd.currentFrameActionDetails.length) {
        r.row.fresh++;
        // Count the components that differ from the requested control,
        // even in the bypass arm. The outlook already includes its weight.
        const e = nd.expectation, weight = b.temporalGene.anticipation ?? 1;
        const weighted = blendForecast(nd.pendingForecast, e.last, weight);
        const reference = fringeOnly ? blendForecast(nd.pendingForecast, e.fringe.before, weight) : nd.pendingForecast;
        const outlook = w.rules >= OUTLOOK_RULES && e.outlook.lastCredit !== 0;
        if ((!outlookOnly && weighted !== reference) || (!fringeOnly && outlook)) r.row.correctedFresh++;
      }
      // The sensors, upkeep and private fits run in every arm.
      if (carry) return 'carry';
      if (!bypass) return true;
      if (outlookOnly) return 'no-outlook';
      return fringeOnly ? 'history' : false;
    },
    observeExchange(attacker, prey, amount) {
      const r = active.get(prey);
      if (r) r.row.taken += amount;
    },
    observeFood: {
      sight() {},
      bite(b, mouth, p, amount) {
        const r = active.get(b);
        if (!r) return;
        r.row.firstBite ??= w.tick;
        r.row.bites++;
        r.row.loose += amount;
        if (p.detritusEnergy === undefined) r.row.plankton += amount;
        else r.row.detritus += amount;
        if (!r.paid.has(p)) {
          r.paid.add(p);
          r.row.distinctPaid++;
        }
        if (!paid.has(p)) {
          paid.add(p);
          uniqueParticles++;
        }
      },
    },
  };
  if (carry) {
    // The update happens after useExpectation. Read it before the new
    // action, even if this animal dies later in the same tick. A controller
    // can retain a receipt for several ticks or be replaced entirely.
    const counted = new WeakMap();
    hooks.observeFood.decision = brain => {
      const r = active.get(brain.softBody);
      if (!r) return;
      const e = brain.brainNode.neuronData.expectation, boundary = e?.outlook?.boundary;
      if (boundary && boundary.at === e.count && boundary.advance !== 0 && counted.get(e) !== e.count) {
        r.row.advanced++;
        counted.set(e, e.count);
      }
    };
  }
  const keys = Object.keys(hooks);
  assert.ok(keys.every(k => !(k in grid)), 'Use a dedicated world without existing observers');
  for (const k of keys) Object.defineProperty(grid, k, { configurable: true, value: hooks[k] });
  try {
    while (w.tick < start + ticks) {
      await advance(w, !!w.fluid.solver);
      for (const [b, r] of active) if (w.living.get(b.id) !== b) {
        finish(r, w.tick, start, false);
        active.delete(b);
      }
      if (w.births === births) continue;
      births = w.births;
      for (const c of w.population)
        if (c.observation.tick === w.tick) recordAdmission(records, c, start, w.tick);
    }
  } finally {
    for (const k of keys) delete grid[k];
  }
  for (const r of active.values()) finish(r, w.tick, start, true);
  const rows = Array.from(records.values());
  for (const r of rows) for (const child of r.children) child.aliveAtEnd = w.living.has(child.id);
  return { opening, arm: { rows, totals: totals(rows, uniqueParticles), end: await digest(w) } };
}

// These paired outcomes describe a joint policy change. They are neither
// independent replicates nor isolated effects of treating one individual.
function paired(arms, a, b) {
  const left = arms[a].rows, right = arms[b].rows;
  assert.deepEqual(left.map(r => r.id), right.map(r => r.id), 'Different paired subjects');
  const leftHigher = a + 'Higher', rightHigher = b + 'Higher', result = {};
  for (const key of ['loose', 'distinctPaid', 'path', 'transfer', 'children', 'survived']) {
    const value = r => key === 'children' ? r.children.length : key === 'survived' ? Number(r.death === null) : r[key];
    const counts = result[key] = { [leftHigher]: 0, [rightHigher]: 0, equal: 0 };
    for (let i = 0; i < left.length; i++) {
      const x = value(left[i]), y = value(right[i]);
      if (x === y) counts.equal++;
      else counts[x > y ? leftHigher : rightHigher]++;
    }
  }
  return result;
}

export async function expectationCohort({ source, ticks = 1200, gpu = false, expect, expectBypass,
  fringeOnly = false, outlookOnly = false, carry = false }) {
  if (carry) outlookOnly = true;
  const report = { ticks, arms: {}, ...(fringeOnly && { fringeOnly }), ...(outlookOnly && { outlookOnly }),
    ...(carry && { carry }) };
  for (const mode of carry ? ['organic', 'bypass', 'carry'] : ['organic', 'bypass']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      if (mode === 'organic') {
        if (carry) requireOriginal(w);
        Object.assign(report, { seed: w.seed, scale: w.scale, rules: w.rules, start: w.tick,
          until: w.tick + ticks, initial: await digest(w), opening: enroll(w) });
      } else {
        assert.equal(await digest(w), report.initial, 'Different starting checkpoint');
        assert.deepEqual(enroll(w), report.opening, 'Different opening cohort');
      }
      const { arm } = await followCohort(w, { ticks, fringeOnly, outlookOnly,
        bypass: mode === 'bypass', carry: mode === 'carry' });
      report.arms[mode] = arm;
      if (mode === 'organic' && expect) assert.equal(arm.end, expect, 'Unexpected organic digest');
      if (mode === 'bypass' && expectBypass) assert.equal(arm.end, expectBypass, 'Unexpected bypass digest');
    } finally { w.dispose(); }
  }
  report.paired = paired(report.arms, 'organic', 'bypass');
  if (carry) {
    report.carryVsOrganic = paired(report.arms, 'carry', 'organic');
    report.carryVsBypass = paired(report.arms, 'carry', 'bypass');
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'ticks', 'expect', 'expect-bypass'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, 'fringe-only': { type: 'boolean' }, 'outlook-only': { type: 'boolean' },
    carry: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume) {
    console.error('node scripts/expectation-cohort.mjs --resume WORLD.ngz [--ticks 1200] [--fringe-only | --outlook-only | --carry] [--native-gpu] [--expect END_DIGEST] [--expect-bypass END_DIGEST]');
    console.error('--carry compares R136 with outlook disabled and with value carried across training batches.');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await expectationCohort({ source: v.resume, ticks: Number(v.ticks ?? 1200),
      expect: v.expect, expectBypass: v['expect-bypass'], fringeOnly: v['fringe-only'],
      outlookOnly: v['outlook-only'], carry: v.carry,
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
