#!/usr/bin/env node
// Reconstruct admission and every intervening remap. Then branch from
// the saved ocean. Only the expression of named trace links changes.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { TRACE_LABEL, TRACE_RULES, TRACE_SLOT } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { localFields } from '../sim-server/public/full-sim/js/classes/localMemory.mjs';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { followFoodTrace } from './replay-food-trace.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const isCue = key => key.startsWith('organ/') && key.endsWith('/' + TRACE_LABEL);
const controller = b => b?.brain?.brainNode?.neuronData;
const modes = ['ordinary', 'adult', 'received', 'innate'];

// Core input columns, the direct temporal projection, then temporal
// products. Each entry addresses one scalar. Keep both motor names and
// the full ordered, signed product membership to reject accidental remaps.
export function traceLinks(nd) {
  assert.ok(!localFields.includes(TRACE_SLOT), 'Account for the new local trace route');
  const { inputs, outputs } = nd.policyLayout;
  const links = new Map();
  function link(kind, names, row, i, innate, extra) {
    const key = JSON.stringify([kind, ...names]);
    assert.ok(!links.has(key) && Number.isFinite(row[i]) && Number.isFinite(innate), 'Ambiguous or missing trace link');
    links.set(key, { kind, row, i, innate, ...extra });
  }
  for (const [i, name] of inputs.entries()) if (isCue(name)) {
    for (const [h, row] of nd.weightsIH.entries())
      link('core', [name, h], row, i, nd.innatePolicy?.weightsIH?.[h]?.[i]);
  }
  const t = nd.temporal;
  if (!t) return links;
  const n = t.slots.length, products = t.products ?? [], motors = outputs.length / 2;
  const names = t.slots.map(i => inputs[i]);
  function projection(kind, key, index, dimension, start, mixed) {
    for (let m = 0; m < motors; m++) {
      const i = start + m * dimension + index;
      // The temporal circuit has a zero genetic baseline. Its separate
      // receipt is null for a verified zero and undefined if unavailable.
      const receipt = t.received === null ? 0 : t.received?.[i];
      assert.ok(Number.isFinite(receipt), 'Missing temporal receipt');
      link(kind, [key, outputs[m * 2], outputs[m * 2 + 1]], t.weights, i, 0,
        { receipt, ...(mixed && { product: index, output: m * 2 }) });
    }
  }
  for (const [j, name] of names.entries()) if (isCue(name))
    projection('direct', name, j, n, 0, false);
  for (const [k, [id, ...indices]] of products.entries()) {
    const labels = indices.map(p => [Math.sign(p), names[Math.abs(p) - 1]]);
    if (labels.some(([, key]) => isCue(key)))
      projection('mixed', [t.gene.mix, id, labels], k, products.length, n * motors, true);
  }
  return links;
}

// Capture actual first expression. A new cell may express a deferred
// parental column. Never fill a missing arrival value with genetic zero.
export function traceReference(nd, tick, prior) {
  const map = new Map();
  for (const [key, r] of traceLinks(nd)) {
    const old = prior?.get(key);
    if (old) assert.equal(r.innate, old.innate, 'Changed genetic reference');
    const received = old ? old.received : r.row[r.i];
    assert.ok(Number.isFinite(received), 'Missing first expression');
    if (r.kind !== 'core') assert.equal(received, r.receipt, 'Inconsistent temporal receipt');
    map.set(key, { kind: r.kind, first: old?.first ?? tick, innate: r.innate,
      received, adult: r.row[r.i] });
  }
  return map;
}

// A signed product can also contain terms with no food trace. Change
// only the trace-dependent terms, holding the full realized sensory
// normalization fixed. Check agreement with the engine's actual features.
function productTerms(nd) {
  const { temporal: t, policyLayout } = nd, n = t.slots.length;
  const active = t.slots.map(i => isCue(policyLayout.inputs[i]));
  let norm = 0;
  const terms = t.products.map(([id, ...indices]) => {
    let a = 0, b = 0, otherA = 0, otherB = 0;
    for (const [i, p] of indices.entries()) {
      const j = Math.abs(p) - 1, value = Math.sign(p) * t.senses[2 * n + j];
      if (i % 2) { b += value; if (!active[j]) otherB += value; }
      else { a += value; if (!active[j]) otherA += value; }
    }
    const factor = id < 0 ? 1 : Math.sqrt(15 / 72);
    const full = a * b * factor;
    norm += full * full;
    return [full, otherA * otherB * factor];
  });
  const divisor = Math.max(1, Math.sqrt(norm));
  return terms.map(([full, other], k) => {
    assert.equal(full / divisor, t.senses[3 * n + k], 'Temporal product projection changed');
    return (full - other) / divisor;
  });
}

// The first forward runs after settlement of the previous action. Restore
// coefficients before motor sampling, future training, growth or inheritance.
// Hidden state and sensory memory advance exactly once on the chosen path.
export function expressTrace(nd, bindings, mode, forward) {
  assert.ok(modes.includes(mode), 'Unknown expression control');
  let changed = 0;
  for (const r of bindings) {
    r.live = r.row[r.i];
    r.value = mode === 'ordinary' ? r.live : r.reference[mode];
    assert.ok(Number.isFinite(r.value), 'Missing trace expression');
  }
  try {
    for (const r of bindings) {
      if (r.value === r.live) continue;
      changed++;
      if (r.kind !== 'mixed') r.row[r.i] = r.value;
    }
    forward();
    let terms;
    for (const r of bindings) if (r.kind === 'mixed' && r.value !== r.live) {
      terms ??= productTerms(nd);
      nd.rawOutputs[r.output] += (r.value - r.live) * terms[r.product];
    }
    return changed;
  } finally {
    for (const r of bindings) if (r.kind !== 'mixed') r.row[r.i] = r.live;
  }
}

function description(record) {
  const links = {};
  for (const l of record.ref.values()) {
    const r = links[l.kind] ??= { count: 0, grown: 0, innateNonzero: 0, receivedChanges: 0, laterChanges: 0,
      innateNorm: 0, receivedNorm: 0, adultNorm: 0, transferNorm: 0, lifetimeNorm: 0 };
    r.count++;
    if (l.first > record.born) r.grown++;
    if (l.innate !== 0) r.innateNonzero++;
    if (l.received !== l.innate) r.receivedChanges++;
    if (l.adult !== l.received) r.laterChanges++;
    r.innateNorm += l.innate ** 2;
    r.receivedNorm += l.received ** 2;
    r.adultNorm += l.adult ** 2;
    r.transferNorm += (l.received - l.innate) ** 2;
    r.lifetimeNorm += (l.adult - l.received) ** 2;
  }
  for (const r of Object.values(links)) for (const k of Object.keys(r))
    if (k.endsWith('Norm')) r[k] = Math.sqrt(r[k]);
  return links;
}

async function receipt(info, ids, gpu) {
  const { seed, scale, habitat, rules, start } = info;
  const w = await createBasin({ seed, scale, habitat, rules, gpu });
  const records = new Map();
  function sample(b) {
    const nd = controller(b);
    let r = records.get(b.id);
    if (!r) {
      assert.ok(w.tick === b.observation.tick && b.absoluteAgeTicks === 0 &&
        b.observation.experience.choices === 0 && nd?.weightsHH && nd.learningUpdates === 0,
        'Missing neural admission for #' + b.id);
      r = { born: w.tick, nd, width: nd.hiddenLayerSize, origin: nd.controllerOrigin };
      records.set(b.id, r);
    }
    assert.ok(r.nd === nd && r.origin === nd.controllerOrigin && r.width === nd.hiddenLayerSize,
      'Controller replaced or resized since admission on #' + b.id);
    if (r.layout !== nd.policyLayout) {
      r.ref = traceReference(nd, w.tick, r.ref);
      r.layout = nd.policyLayout;
    }
  }
  // Catch a remap before settlement can update a newly expressed column.
  const grid = w.state.spatialGrid;
  assert.ok(!('observeTraceInputs' in grid));
  Object.defineProperty(grid, 'observeTraceInputs', {
    value(b) { if (ids.includes(b.id)) sample(b); }, configurable: true,
  });
  try {
    for (;;) {
      for (const id of ids) {
        const b = w.living.get(id);
        if (b) sample(b);
      }
      if (w.tick === start) break;
      await advance(w, !!gpu);
    }
    assert.equal(await digest(w), info.initial, 'Natural history does not reproduce this save');
    for (const id of ids) {
      const r = records.get(id);
      assert.ok(r && w.living.has(id), 'Missing opening subject');
      r.ref = traceReference(r.nd, start, r.ref);
      assert.ok(r.ref.size, 'No trace links');
      delete r.nd;
      delete r.layout;
    }
    return records;
  } finally { delete grid.observeTraceInputs; w.dispose(); }
}

function install(w, b, record, mode) {
  const brain = b.brain, nd = controller(b), forward = brain._propagateBrainOutputs;
  assert.ok(nd.controllerOrigin === record.origin && nd.hiddenLayerSize === record.width);
  assert.ok(modes.includes(mode) && !Object.hasOwn(brain, '_propagateBrainOutputs'));
  const stats = { firstSubstitution: null, decisions: 0, changed: 0, remaps: 0, minLinks: record.ref.size };
  let layout, bindings, retained = record.ref;
  function bind() {
    const first = !layout, next = new Map();
    bindings = [];
    // Keep only uninterrupted connections. A new organ after enrollment
    // keeps its unmodified policy, even if it later reuses an old name.
    for (const [key, r] of traceLinks(nd)) {
      const old = retained.get(key);
      if (!old) {
        assert.ok(!first, 'Missing opening coefficient');
        continue;
      }
      assert.equal(r.innate, old.innate);
      if (first) assert.equal(r.row[r.i], old.adult, 'Changed opening policy');
      if (r.kind !== 'core') assert.equal(r.receipt, old.received);
      next.set(key, old);
      bindings.push({ ...r, reference: old });
    }
    if (first) assert.equal(next.size, record.ref.size);
    else stats.remaps++;
    stats.minLinks = Math.min(stats.minLinks, next.size);
    retained = next;
    layout = nd.policyLayout;
  }
  bind();
  Object.defineProperty(brain, '_propagateBrainOutputs', { configurable: true, value(input) {
    assert.ok(this === brain && controller(b) === nd && nd.hiddenLayerSize === record.width,
      'Controller replaced during a trial');
    if (nd.policyLayout !== layout) bind();
    stats.decisions++;
    if (expressTrace(nd, bindings, mode, () => forward.call(this, input))) {
      stats.firstSubstitution ??= w.tick;
      stats.changed++;
    }
  }});
  return { stats, remove() { delete brain._propagateBrainOutputs; } };
}

// Adjacent arms test continued updating, pre-opening lifetime changes,
// then inherited displacement above the genetic baseline, respectively.
function contrast(before, after) {
  const result = { versus: before.arm.mode, draws: 0, unmatched: 0, firstCommand: null,
    firstThrust: null, firstThrust05: null, firstLoose: null, ports: {} };
  const first = Math.min(before.arm.expression.firstSubstitution ?? Infinity,
    after.arm.expression.firstSubstitution ?? Infinity);
  for (let t = 0; t < Math.min(before.frames.length, after.frames.length); t++) {
    const a = before.frames[t], b = after.frames[t];
    assert.equal(a.tick, b.tick);
    if (a.tick < first) assert.deepEqual(a, b, 'Diverged before substituting weights');
    if (a.loose !== b.loose) result.firstLoose ??= a.tick;
    result.through = a.tick;
    result.unmatched += a.commands.length + b.commands.length;
    for (const u of a.commands) {
      const v = b.commands.find(d => d.port === u.port);
      if (!v) continue;
      assert.equal(u.z, v.z, 'Mismatched motor draw');
      result.draws++;
      result.unmatched -= 2;
      if (u.value !== v.value) result.firstCommand ??= a.tick;
      if (u.side === undefined) continue;
      const p = result.ports[u.port] ??= { pairs: 0, changed: 0, over05: 0, sumShift: 0, peak: null };
      const shift = Math.hypot(u.value - v.value, u.side - v.side);
      p.pairs++;
      if (!shift) continue;
      p.changed++;
      p.sumShift += shift;
      result.firstThrust ??= a.tick;
      if (shift >= .05) { p.over05++; result.firstThrust05 ??= a.tick; }
      if (!p.peak || p.peak.shift < shift)
        p.peak = { tick: a.tick, shift, before: [u.value, u.side], after: [v.value, v.side] };
    }
  }
  return result;
}

export async function replayTraceLearning({ source, ids, ticks = 600, checkpoint, gpu = false, expect }) {
  assert.ok(ids?.length && new Set(ids).size === ids.length &&
    ids.every(id => Number.isSafeInteger(id) && id >= 0), 'Expected unique animal IDs');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0, 'Invalid horizon');
  const open = () => readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  const original = await open();
  let info;
  try {
    const { seed, scale, habitat, rules, tick: start } = original;
    assert.ok(rules >= TRACE_RULES && !!original.fluid.solver === !!gpu, 'Expected a matching food trace world');
    const until = start + ticks;
    assert.ok(Number.isSafeInteger(until) && (checkpoint === undefined ||
      (Number.isSafeInteger(checkpoint) && start < checkpoint && checkpoint <= until)), 'Invalid checkpoint');
    for (const id of ids) assert.ok(controller(original.living.get(id))?.weightsHH, 'No controller on #' + id);
    info = { seed, scale, habitat, rules, start, until, initial: await digest(original) };
    if (expect === undefined) {
      while (original.tick < until) await advance(original, !!gpu);
      expect = await digest(original);
    }
    info.reference = expect;
  } finally { original.dispose(); }

  const records = await receipt(info, ids, gpu);
  info.subjects = [];
  for (const id of ids) {
    const r = records.get(id), result = { id, born: r.born, controller: r.origin, links: description(r) };
    let previous;
    for (const mode of modes) {
      const w = await open();
      try {
        assert.equal(await digest(w), info.initial, 'Changed opening world');
        const body = w.living.get(id);
        const trial = install(w, body, r, mode);
        let current;
        try {
          current = await followFoodTrace(w, body, info.until, 'ordinary', undefined, checkpoint);
        } finally { trial.remove(); }
        const arm = current.arm;
        assert.equal(trial.stats.decisions, arm.stats.decisions, 'Untracked replacement controller');
        if (!trial.stats.changed) assert.equal(arm.end, expect, 'Untreated replay diverged');
        arm.mode = mode;
        arm.expression = trial.stats;
        if (previous) arm.pair = contrast(previous, current);
        result[mode] = arm;
        previous = current;
      } finally { w.dispose(); }
    }
    info.subjects.push(result);
  }
  return info;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'ids', 'ticks', 'checkpoint', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.ids) {
    console.error('node scripts/replay-trace-learning.mjs --resume WORLD.ngz --ids 736,455 [--ticks 600] [--checkpoint 3368] [--native-gpu] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    assert.ok(/^\d+(,\d+)*$/.test(v.ids), 'Expected comma-separated animal IDs');
    const report = await replayTraceLearning({ source: v.resume, ids: v.ids.split(',').map(Number),
      ticks: Number(v.ticks ?? 600), checkpoint: v.checkpoint === undefined ? undefined : Number(v.checkpoint),
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false, expect: v.expect });
    console.log(JSON.stringify(report));
  }
}
