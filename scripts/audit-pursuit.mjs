#!/usr/bin/env node
// One encounter per animal, chosen before seeing a command, touch or meal.
// Observe everyone in a single unaltered continuation. Optionally replay
// each individual separately. --hide removes images of its selected particle.
// --trace tests all four combinations with or without the particle image
// and with or without variation in current absolute trace readings.
// node scripts/audit-pursuit.mjs --resume WORLD.ngz --trace --native-gpu
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_RULES } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { approach } from '../sim-server/public/observatory/foodHistory.mjs';
import { countThrust, newMeter } from '../sim-server/public/observatory/mealWindow.mjs';
import { followSight, pose, recruit } from './first-sight.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { issued } from './replay-bearing.mjs';
import { traceSample } from './replay-food-trace.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { createSightTrack } from './sight-track.mjs';

const position = p => ({ x: p.pos.x, y: p.pos.y });

// Stop the distance calculation on first touch, including an unpaid touch.
// Always use the mouth nearest the grain at first sight. A different mouth
// can do the catching. Never select a helpful endpoint or switch tissue.
export function trackApproach(w, b, grain, cell) {
  const mouth = b.massPoints[cell - 1];
  assert.ok(mouth?.nodeType === N.EATER && !mouth.detached);
  const start = w.tick, m = position(mouth), q = position(grain);
  const track = createSightTrack(w, b, grain), meter = newMeter();
  let stop, contact, firstChoice, firstMotor, lastSeen, views = 0;
  let last = { tick: start, ...approach(w, m, q, mouth.pos, grain.pos) };
  function sample(reason) {
    if (stop) return;
    if (w.living.get(b.id) !== b) reason = 'death';
    else if (mouth.detached || mouth.nodeType !== N.EATER || !b.massPoints.includes(mouth)) reason = 'mouthLost';
    else if (reason !== 'expired') last = { tick: w.tick, ...approach(w, m, q, mouth.pos, grain.pos) };
    // With loss the last jointly observed pose can precede the event.
    if (reason) stop = { reason, tick: w.tick, pose: last };
  }
  return {
    grain,
    seen() {
      if (lastSeen !== w.tick) views++;
      lastSeen = w.tick;
    },
    command(brain) {
      const sample = issued(brain, w.seed);
      if (sample.noise.length && w.tick === start) firstChoice = sample;
      countThrust(meter, brain.brainNode.neuronData, w.tick);
      if (meter.choiceTick === w.tick) firstMotor ??= w.tick;
    },
    touch(p) {
      if (contact) return;
      contact = { tick: w.tick, cell: b.massPoints.indexOf(p) + 1, original: p === mouth,
        choices: meter.choices - (meter.choiceTick === w.tick), strokes: meter.strokes - (meter.strokeTick === w.tick) };
      sample('touch');
    },
    bite(who, p, food, amount) {
      track.bite(w, who, p, food, amount);
      if (food === grain && who !== b && food.isEaten) sample('otherConsumer');
    },
    step(end) {
      track.step(w);
      sample(grain.isEaten || grain.life <= 0 ? 'expired' : end ? 'horizon' : null);
      if (!end) return;
      const r = track.summary();
      if (r.caught !== null) assert.ok(contact && contact.tick <= r.caught, 'Payment before contact');
      return { ...r, stop, contact: contact ?? null, firstChoice: firstChoice ?? null,
        firstMotor: firstMotor ?? null, freshThrust: meter.choices, activeThrust: meter.strokes, views };
    },
  };
}

// Keep the actual mean after binding and coating. Start on the very first
// sighting, including that decision, even if a previous command is held.
export function equalizeTrace(w, { id, sight }) {
  const grid = w.state.spatialGrid, subject = w.living.get(id);
  assert.ok(subject && !('observeTraceInputs' in grid));
  const stats = { opening:null, samples:0, changed:0, firstChange:null, maxSpan:0 };
  function sample(body, out, start, stride) {
    if (body !== subject || w.tick < sight.tick) return;
    const { sites, mean, span, changed } = traceSample(body, out, start, stride, 'mean');
    stats.opening ??= { tick:w.tick, sites, mean, span };
    stats.samples++;
    stats.maxSpan = Math.max(stats.maxSpan, span);
    if (changed) {
      stats.changed++;
      stats.firstChange ??= w.tick;
    }
  }
  Object.defineProperty(grid, 'observeTraceInputs', { value:sample, configurable:true });
  return { stats, close() { delete grid.observeTraceInputs; } };
}

async function observe(w, info, gpu, focal) {
  if (focal) info = { ...info, selected:[focal], until:focal.sight.tick + info.ticks - 1 };
  const pending = new Map(info.selected.map(x => [x.id, x.sight]));
  const active = new Map(), finished = new Map(), grid = w.state.spatialGrid;
  assert.ok(!('observeFood' in grid));
  assert.equal(await digest(w), info.initial);
  const hooks = {
    sight(b, eye, q) {
      const s = pending.get(b.id);
      if (s?.tick === w.tick && b.massPoints[s.eye - 1] === eye) {
        assert.deepEqual(pose(w, b, eye, q), s, 'First sight changed');
        active.set(b, trackApproach(w, b, q, s.cell));
        pending.delete(b.id);
      }
      const r = active.get(b);
      if (r?.grain === q) r.seen();
    },
    decision(brain) {
      const r = active.get(brain.softBody);
      if (r) return () => r.command(brain);
    },
    contact(b, p, q) {
      const r = active.get(b);
      if (r?.grain === q) r.touch(p);
    },
    bite(b, p, q, amount) {
      // A shared grain can be a target for several enrolled animals.
      for (const [owner, r] of active) if (owner === b || r.grain === q) r.bite(b, p, q, amount);
    },
  };
  const end = new Map(info.selected.map(x => [x.id, x.sight.tick + info.ticks - 1]));
  Object.defineProperty(grid, 'observeFood', { value: hooks, configurable: true });
  try {
    while (w.tick < info.until) {
      await advance(w, gpu);
      for (const [b, r] of active) {
        const result = r.step(w.tick === end.get(b.id));
        if (result) {
          finished.set(b.id, result);
          active.delete(b);
        }
      }
    }
  } finally { delete grid.observeFood; }
  assert.equal(finished.size, info.selected.length, 'Missing enrolled subject');
  if (!focal) assert.equal(await digest(w), info.end, 'Observer changed the world');
  return finished;
}

// The fixed 30-step endpoint keeps the original axis even if another animal
// took the grain. Motion after a catch cannot explain that catch. The
// separate first-contact endpoint above never follows a post-meal path.
export function describePursuit(rows) {
  const t = { subjects: rows.length, contacts: 0, sameTick: 0, freshBeforeTouch: 0, strokeBeforeTouch: 0,
    caught: 0, target: 0, loose: 0, stopped: {}, mouthClosure: 0, foodClosure: 0 };
  if (rows.some(r => r.hidden)) t.paired = { visibleOnly: 0, hiddenOnly: 0, both: 0, neither: 0,
    hiddenTarget: 0, hiddenLoose: 0, n30: 0, visibleAlong: 0, hiddenAlong: 0, fartherAlong: 0, lessAlong: 0 };
  if (rows.some(r => r.mean)) {
    t.trace = {};
    for (const [a,b] of [['ordinary','mean'],['hidden','meanHidden']]) {
      const p = t.trace[b] = { changed:0, originalOnly:0, meanOnly:0, both:0, neither:0, target:0, loose:0 };
      for (const row of rows) {
        const x = row[a], y = row[b];
        assert.ok(x && y?.trace, 'Incomplete trace comparison');
        if (y.trace.changed) p.changed++;
        p[x.caught !== null ? (y.caught !== null ? 'both' : 'originalOnly') :
          (y.caught !== null ? 'meanOnly' : 'neither')]++;
        p.target += y.amount;
        p.loose += y.loose;
      }
    }
  }
  for (const { sight, ordinary: r, hidden: h } of rows) {
    const { reason, pose } = r.stop;
    t.stopped[reason] = (t.stopped[reason] ?? 0) + 1;
    t.mouthClosure += pose.mouthClosure;
    t.foodClosure += pose.foodClosure;
    if (r.contact) {
      t.contacts++;
      if (r.contact.tick === sight.tick) t.sameTick++;
      if (r.contact.choices) t.freshBeforeTouch++;
      if (r.contact.strokes) t.strokeBeforeTouch++;
    }
    if (r.caught !== null) t.caught++;
    t.target += r.amount;
    t.loose += r.loose;
    if (!t.paired) continue;
    assert.ok(h, 'Incomplete comparison');
    const p = t.paired;
    p[r.caught !== null ? (h.caught !== null ? 'both' : 'visibleOnly') :
      (h.caught !== null ? 'hiddenOnly' : 'neither')]++;
    p.hiddenTarget += h.amount;
    p.hiddenLoose += h.loose;
    const a = r.motion[30]?.mouth?.along, b = h.motion[30]?.mouth?.along;
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    p.n30++;
    p.visibleAlong += a;
    p.hiddenAlong += b;
    if (a > b) p.fartherAlong++;
    if (a < b) p.lessAlong++;
  }
  return t;
}

export async function auditPursuit({ source, history = 240, search = 241, ticks = 120,
  gpu = false, expect, hide = false, trace = false }) {
  if (trace) hide = true;
  const options = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = await readWorld(source, undefined, options);
  let study;
  try {
    if (trace) assert.ok(w.rules >= TRACE_RULES, 'This world predates food trace');
    study = await recruit(w, { history, search, ticks, gpu, expect, limit: Number.MAX_SAFE_INTEGER });
  } finally { w.dispose(); }
  const { info, blocks, cohort } = study;
  const open = () => loadFrames(ReadableStream.from(blocks), undefined, options);
  const control = await open();
  let observed;
  try { observed = await observe(control, info, gpu); }
  finally { control.dispose(); }
  const modes = trace ? ['hidden','mean','meanHidden'] : hide ? ['hidden'] : [];
  const rows = [];
  for (const item of cohort) {
    const { id, sight } = item, ordinary = observed.get(id);
    const row = { id, sight, ordinary };
    for (const mode of modes) {
      const branch = await open();
      let treatment;
      try {
        if (mode !== 'hidden') treatment = equalizeTrace(branch, item);
        const r = row[mode] = mode === 'mean'
          ? (await observe(branch, info, gpu, item)).get(id)
          : await followSight(branch, item, info, 'hidden', { gpu });
        assert.deepEqual(r.firstChoice?.noise, ordinary.firstChoice?.noise, 'Different opening exploration');
        if (mode !== 'mean') {
          assert.equal(r.blanked, r.samples);
          assert.ok(r.blanked > 0, 'No masked reading');
        }
        if (treatment) {
          assert.equal(treatment.stats.opening?.tick, sight.tick, 'Missed first sample');
          if (!treatment.stats.changed) assert.deepEqual(r, mode === 'mean' ? ordinary : row.hidden);
          r.trace = treatment.stats;
          if (mode === 'meanHidden') assert.deepEqual(r.trace.opening, row.mean.trace.opening);
        }
      } finally { treatment?.close(); branch.dispose(); }
    }
    rows.push(row);
  }
  const { selected, ...protocol } = info;
  return { ...protocol, hide, ...(trace && {trace}), totals: describePursuit(rows), rows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume','history','search','ticks','expect'].map(k => [k,{ type:'string' }])),
    'native-gpu': { type:'boolean' }, hide: { type:'boolean' }, trace: { type:'boolean' }, help: { type:'boolean' },
  } });
  if (v.help || !v.resume) {
    console.error('node scripts/audit-pursuit.mjs --resume WORLD.ngz [--native-gpu] [--hide | --trace] [--history 240 --search 241 --ticks 120] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    const options = { source:v.resume, expect:v.expect, hide:v.hide, trace:v.trace, gpu:v['native-gpu'] ? await nativeFlowProvider() : false };
    for (const k of ['history','search','ticks']) if (v[k] !== undefined) options[k] = Number(v[k]);
    console.log(JSON.stringify(await auditPursuit(options)));
  }
}
