#!/usr/bin/env node
// Branch a complete ocean at a saved tick. Manipulate one animal's new
// receptor readings only. Keep earlier observations and training intact.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { POLARITY_RULES, TRACE_LABEL, TRACE_RULES, TRACE_SLOT, traceAt, traceResponse } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { SECTOR_ANGLE, SECTORS } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { SITE_SECTORS } from '../sim-server/public/full-sim/js/classes/traceSites.mjs';
import { localPower } from '../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { admission } from './replay-learning.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const modes = ['ordinary', 'muted', 'mean'];
const thrust = key => /\/(JET|SWIMMER)\/0$/.test(key);

// Independent scalar reconstruction for replay audits. Find this cell's
// neighbors directly and intersect the arc with every sector. Never trust
// the transient observation buffer we are trying to verify.
export function checkTraceReading(w, b, p, value) {
  const {chemoreception:density,tracePolarity} = b.surfaceGenes;
  const center = traceResponse(traceAt(w.fluid,p.pos.x,p.pos.y),density,p.shell ?? 0);
  if (w.rules < POLARITY_RULES) return assert.equal(value,center);
  let x=0, y=0;
  for (const link of b.springs) {
    const q = link.p1===p ? link.p2 : link.p2===p ? link.p1 : null;
    if (!q || link.detached || q.detached || p.detached) continue;
    const dx=p.pos.x-q.pos.x, dy=p.pos.y-q.pos.y, r=Math.sqrt(dx*dx+dy*dy);
    if (r>1e-8) { x+=dx/r; y+=dy/r; }
  }
  const n=Math.sqrt(x*x+y*y), bias=tracePolarity*2-1;
  if (n<=1e-8 || !bias) return assert.equal(value,center * localPower(p));
  const share=Math.abs(bias)*Math.min(n,1);
  x*=Math.sign(bias)/n; y*=Math.sign(bias)/n;
  let coat=p.shell ?? 0;
  if (p.ring?.arcs) {
    // Integrate each interval against three periodic copies of the
    // receptor arc. This never uses the solver's interval lookup.
    const a=p.ring.arcs;
    const center=(Math.atan2(y,x)-p.ring.angle)/SECTOR_ANGLE+.5;
    const lo=((center%SECTORS)+SECTORS)%SECTORS-SITE_SECTORS/2;
    coat=0;
    for (let i=0;i<a.length;i+=2) for (const shift of [-SECTORS,0,SECTORS]) {
      const start=Math.max(lo+shift,i?a[i-2]:0), end=Math.min(lo+shift+SITE_SECTORS,a[i]);
      coat+=Math.max(0,end-start)*a[i+1]/SITE_SECTORS;
    }
  } else if (p.ring) {
    coat=0;
    const angle=Math.atan2(y,x)-p.ring.angle;
    for (const [i,thickness] of p.ring.thickness.entries()) {
      const a=angle-i*SECTOR_ANGLE;
      const d=Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))/SECTOR_ANGLE;
      coat+=thickness*Math.min(1,Math.max(0,(SITE_SECTORS+1)/2-d))/SITE_SECTORS;
    }
  }
  const rim=traceAt(w.fluid,p.pos.x+p.radius*x,p.pos.y+p.radius*y);
  assert.ok(Math.abs(value-localPower(p)*((1-share)*center+share*traceResponse(rim,density,coat))) < 1e-10,
    'Local trace signal disagrees with the measured pose and coating');
}

// Average the actual receptor responses, after binding and coating. A
// spatially uniform signal must survive the mean control exactly, even
// when repeated floating-point additions would slightly change its value.
export function traceSample(body, out, start, stride, mode) {
  assert.ok(modes.includes(mode), 'Unknown food trace control');
  const points = body.massPoints;
  assert.ok(stride === ORGAN_INPUTS && start >= 0 && start + points.length * stride <= out.length);
  let min = Infinity, max = -Infinity, sum = 0, sites = 0;
  for (let i = 0; i < points.length; i++) {
    if (points[i].nodeType === N.EYE) continue; // The same slot carries target color.
    const value = out[start + i * stride + TRACE_SLOT];
    assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, 'Invalid food trace response');
    min = Math.min(min, value);
    max = Math.max(max, value);
    sum += value;
    sites++;
  }
  assert.ok(sites, 'No non-visual tissue');
  const mean = min === max ? min : sum / sites;
  const changed = mode === 'mean' ? max > min : mode === 'muted' && max > 0;
  if (changed) for (let i = 0; i < points.length; i++) {
    if (points[i].nodeType !== N.EYE) out[start + i * stride + TRACE_SLOT] = mode === 'mean' ? mean : 0;
  }
  return { sites, mean, span: max - min, changed };
}

function totals(b) {
  const seeds = b.observation.seedIntake ?? 0;
  return { loose: b.energyGainedFromEating - seeds, seeds, light: b.energyGainedFromPhotosynthesis,
    prey: b.energyGainedFromPredation, transfer: b.energyTransferredToOffspring ?? 0,
    investment: b.autonomousInvestment ?? 0, basal: b.energyCostFromBaseNodes,
    motion: b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes +
      (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    path: b.observation.path.length, updates: b.observation.experience.updates };
}

// Compare issued commands, including any idle/threshold decoding. In
// particular, an idle jet changing its angle makes no physical difference.
function commands(w, body, nd) {
  const ports = nd.policyLayout.outputs, keys = motorKeys(ports);
  return nd.currentFrameActionDetails.map(a => {
    const i = a.outputIndex / 2, port = ports[a.outputIndex];
    const z = motorNoise(w.seed, body.id, body.absoluteAgeTicks, keys[i]);
    assert.equal(a.mean + a.stdDev * z, a.sampledAction, 'Unmatched exploration draw');
    return { port, z, value: nd.commandFeedback[i], ...(thrust(port) && { side: nd.commandFeedback[i + 1] }) };
  });
}

function compare(w, control, f, pair) {
  const { tick } = f;
  assert.equal(control.tick, tick);
  if (pair.firstInput === null) {
    if (!f.sample?.changed) assert.deepEqual(f, control, 'Effect before intervention');
    else {
      assert.deepEqual({ ...f.sample, changed: false }, control.sample);
      pair.firstInput = tick;
    }
  }
  let common = 0;
  for (const a of control.commands) {
    const b = f.commands.find(d => d.port === a.port);
    if (!b) continue;
    assert.equal(a.z, b.z, 'Different exploration on a shared actuator');
    common++;
    if (a.value !== b.value) pair.firstCommand ??= tick;
    if (a.side === undefined) continue;
    pair.thrustPairs++;
    const shift = Math.hypot(a.value - b.value, a.side - b.side);
    if (shift > 0) {
      pair.firstThrust ??= tick;
      pair.changedThrust++;
      if (shift >= .05) {
        pair.firstThrust05 ??= tick;
        pair.over05++;
      }
      if (!pair.peak || shift > pair.peak.shift) pair.peak = { tick, port: a.port, shift };
    }
  }
  pair.draws += common;
  pair.unmatched += control.commands.length + f.commands.length - 2 * common;
  if (f.loose !== control.loose) pair.firstIntake ??= tick;
  if (f.reserve !== control.reserve) pair.firstReserve ??= tick;
  if (f.alive && control.alive) {
    const gap = Math.hypot(wrapDelta(f.x - control.x, w.width), wrapDelta(f.y - control.y, w.height));
    if (gap > 0) pair.firstSeparation ??= tick;
    if (gap >= 1) pair.firstUnit ??= tick;
    pair.maxSeparation = Math.max(pair.maxSeparation, gap);
  }
  pair.through = tick;
}

// Shared with the offline trace-learning comparison. The optional
// checkpoint samples one intermediate world without pausing the trial.
export async function followFoodTrace(w, body, until, mode, control, checkpoint) {
  const grid = w.state.spatialGrid, { id } = body, opening = totals(body);
  const frames = [], children = [], foods = new WeakSet();
  const stats = { decisions: 0, firstSignal: null, firstContrast: null, peak: 0, peakSpan: 0,
    changes: 0, freshThrust: 0, activeThrust: 0 };
  const meals = { bites: 0, distinct: 0, plankton: 0, detritus: 0, first: null, lost: 0 };
  const pair = { firstInput: null, firstCommand: null, firstThrust: null, firstThrust05: null,
    firstIntake: null, firstReserve: null, firstSeparation: null, firstUnit: null, maxSeparation: 0,
    draws: 0, unmatched: 0, thrustPairs: 0, changedThrust: 0, over05: 0, peak: null };
  let f, death = null, index = 0, interim;
  function gains() {
    const delta = totals(body);
    for (const k of Object.keys(delta)) delta[k] -= opening[k];
    return delta;
  }
  const hooks = {
    observeTraceInputs(b, input, start, stride) {
      if (b !== body) return;
      assert.ok(!f.sample, 'Duplicate observation');
      const layout = b.brain.brainNode.neuronData.policyLayout.inputs;
      for (const [i, p] of b.massPoints.entries()) if (p.nodeType !== N.EYE) {
        const j = start + i * stride + TRACE_SLOT;
        assert.ok(layout[j].endsWith('/' + TRACE_LABEL), 'Wrong sensory column');
        checkTraceReading(w, b, p, input[j]);
      }
      const raw = f.sample = traceSample(b, input, start, stride, mode);
      if (raw.mean > 0) stats.firstSignal ??= w.tick;
      if (raw.span > 0) stats.firstContrast ??= w.tick;
      stats.peak = Math.max(stats.peak, raw.mean);
      stats.peakSpan = Math.max(stats.peakSpan, raw.span);
      if (raw.changed) stats.changes++;
    },
    observeFood: {
      sight() {},
      decision(brain) {
        if (brain.softBody !== body) return;
        assert.ok(f.sample, 'Missing receptor observation');
        stats.decisions++;
        return () => {
          f.commands = commands(w, body, brain.brainNode.neuronData);
          for (const d of f.commands) if (d.side !== undefined) {
            stats.freshThrust++;
            if (d.value || d.side) stats.activeThrust++;
          }
        };
      },
      bite(b, p, q, amount) {
        if (b !== body) return;
        meals.bites++;
        if (!foods.has(q)) meals.distinct++;
        foods.add(q);
        const source = q.detritusEnergy === undefined ? 'plankton' : 'detritus';
        meals[source] += amount;
        meals.first ??= { tick: w.tick, cell: b.massPoints.indexOf(p) + 1, source, amount };
      },
    },
    observeExchange(a, b, amount) { if (b === body) meals.lost += amount; },
  };
  const names = Object.keys(hooks);
  assert.ok(names.every(k => !(k in grid)), 'Use a dedicated world');
  for (const k of names) Object.defineProperty(grid, k, { value: hooks[k], configurable: true });
  try {
    while (w.tick < until) {
      const births = w.births;
      if (death === null) f = { tick: w.tick + 1, commands: [] };
      await advance(w, !!w.fluid.solver);
      // A seed can still germinate after its parent has died.
      if (w.births !== births) for (const b of w.population) if (b.observation.tick === w.tick) {
        const child = admission(b, id, w.tick);
        if (child) children.push(child);
      }
      if (w.tick === checkpoint) {
        interim = { tick: w.tick, ...gains(), distinct: meals.distinct, lost: meals.lost,
          reserve: w.living.get(id) === body ? body.creatureEnergy : null, digest: await digest(w) };
      }
      if (death !== null) continue;
      const { x, y } = body.observation.path;
      f.alive = w.living.get(id) === body;
      if (!f.alive) death = w.tick;
      f.x = x;
      f.y = y;
      f.reserve = body.creatureEnergy;
      // Compare actual loose receipts. Subtracting lifetime seed income
      // here can pick up roundoff at a seed meal, even with no loose bite.
      f.loose = meals.plankton + meals.detritus;
      if (!control) frames.push(f);
      else if (index < control.length) compare(w, control[index++], f, pair);
    }
  } finally {
    for (const k of names) delete grid[k];
  }
  const delta = gains();
  assert.ok(Math.abs(delta.loose - meals.plankton - meals.detritus) < 1e-8 * Math.max(delta.loose, 1));
  for (const child of children) child.aliveAtEnd = w.living.has(child.id);
  return { frames, arm: { mode, ...delta, meals, stats, death, cause: death === null ? null : body.unstableReason ?? 'unknown',
    endReserve: death === null ? body.creatureEnergy : null, children, ...(control && { pair }),
    ...(interim && { interim }), end: await digest(w) } };
}

export async function replayFoodTrace({ source, id, ticks = 240, gpu = false, expect }) {
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0, 'Invalid horizon');
  assert.ok(Number.isSafeInteger(id) && id >= 0, 'Invalid individual');
  const open = () => readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  const first = await open();
  let result;
  try {
    assert.ok(first.rules >= TRACE_RULES, 'A food trace world is required');
    assert.equal(!!first.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    const b = first.living.get(id);
    assert.ok(b?.brain?.brainNode?.neuronData?.weightsHH, 'Choose a living individual with an active controller');
    const until = first.tick + ticks;
    assert.ok(Number.isSafeInteger(until), 'Invalid end tick');
    result = { seed: first.seed, rules: first.rules, scale: first.scale, id, start: first.tick, until,
      age: b.absoluteAgeTicks, reserve: b.creatureEnergy, density: b.surfaceGenes.chemoreception,
      mouths: b.massPoints.filter(p => p.nodeType === N.EATER).length,
      foodEyes: b.massPoints.filter(p => p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.PARTICLE).length,
      initial: await digest(first), arms: {} };
    if (expect === undefined) {
      while (first.tick < until) await advance(first, !!gpu);
      expect = await digest(first);
    }
    result.reference = expect;
  } finally { first.dispose(); }
  let control;
  for (const mode of modes) {
    const w = await open();
    try {
      assert.equal(await digest(w), result.initial, 'The source checkpoint changed');
      const { frames, arm } = await followFoodTrace(w, w.living.get(id), result.until, mode, control);
      if (mode === 'ordinary') control = frames;
      if (!arm.stats.changes) assert.equal(arm.end, expect, 'Untreated replay diverged');
      result.arms[mode] = arm;
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'ticks', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id) {
    console.error('node scripts/replay-food-trace.mjs --resume WORLD.ngz --id ID [--ticks 240] [--native-gpu] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    const result = await replayFoodTrace({ source: v.resume, id: Number(v.id), ticks: Number(v.ticks ?? 240),
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false, expect: v.expect });
    console.log(JSON.stringify(result));
  }
}
