#!/usr/bin/env node
// One decision in a full world. Select the swimmer by its one-based cell
// in the opening save. Nobody is pointed at food or rewarded by this probe.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_RULES, TRACE_LABEL, TRACE_SLOT } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { CHANGE_RULES, CHANGE_SLOT, traceHalfLife } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { traceSite } from '../sim-server/public/full-sim/js/classes/traceSites.mjs';
import { restrictTrace } from './replay-trace-cohort.mjs';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { thrustEffort } from '../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { looseStock } from '../sim-server/public/full-sim/js/classes/plankton.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { coreMean, projectedMean } from '../sim-server/public/observatory/responses.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { checkTraceReading, traceSample } from './replay-food-trace.mjs';
import { currentPulse } from './current-pulse.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/replay-trace-stroke.mjs --resume WORLD.ngz --id ID --cell N --ticks N [--native-gpu] [--expect END_DIGEST] [--particle N] [--pulse-rms=SIGNED_SPEED] [--change] [--film]

Start one tick before a fresh swimmer command. Cell and opening particle numbers
are one-based. Mean equalizes current non-eye trace responses once. Received
uses the original sensory-history weights with the current recurrent core,
once with local responses and once with their mean. Motor substitutes only
the mean arm's physical swimmer command, leaving the issued feedback alone.
A command can be held for several physics steps. All arms continue learning.

With --change (R134+) substitute levelOnly for mean and receivedLevelOnly
for receivedMean. Remove only the signed change channel for one decision.
Keep the individual receptor levels and each cell's baseline update intact.
The motor control now uses the physical command from levelOnly.
Add --film with --change and --particle N for a frame each tick. The sensed
pose and levels precede movement and show inputs after the intervention.
The live points, grain, reserve and cumulative intake follow the step.

Angles are radians clockwise from +x. Recoil is the selected cell's first-tick
impulse before integration. Costs cover all swimmers. Receipts follow the
first loose particle to pay the ordinary subject, only if present at opening.
Use --particle to follow a fixed one-based opening particle in every flow,
even if it never pays. The optional signed RMS pulse in world units/s changes
only the water after the first tick, preserving the sampled decision.
This retrospective comparison tests one decision, not a navigation strategy.`;

const disk = (p, r = p.radius) => [p.pos.x, p.pos.y, r];

// Capture contact before takeFood can shrink the grain. A partial meal may
// have other payees, even before the focal animal's first bite.
function followFood(w, b, result, discover) {
  const opening = w.state.particles.slice(), key = result.target;
  let target = key && opening[key.number - 1], last;
  if (key) assert.ok(target && target.walkKey === key.walkKey, 'Different opening particle');
  const history = new WeakMap();
  const food = { loose: 0, first: null, payments: [] };
  function contact(who, m, p) {
    if (p !== target && who !== b && !(discover && !food.first)) return;
    const radius = mouthRadius(w, who, m);
    const gap = Math.hypot(wrapDelta(m.pos.x - p.pos.x, w.width), wrapDelta(m.pos.y - p.pos.y, w.height))
      - radius - p.radius;
    last = { who, m, p, tick: w.tick, gap, mouth: disk(m, radius), grain: disk(p), stock: looseStock(p) };
  }
  function bite(who, m, p, amount) {
    if (p !== target && who !== b && !(discover && !food.first)) return;
    assert.ok(last?.who === who && last.m === m && last.p === p && last.tick === w.tick && last.gap <= 1e-9);
    const { tick, gap, mouth, grain, stock } = last;
    const hit = { tick, id: who.id, cell: who.massPoints.indexOf(m) + 1, mouth, grain, gap, stock, amount,
      kind: p.detritusEnergy === undefined ? 'plankton' : 'detritus', consumed: !!p.isEaten };
    if (who === b) {
      food.loose += amount;
      if (!food.first && discover) {
        const index = opening.indexOf(p);
        if (index >= 0 && Number.isSafeInteger(p.walkKey) && p.walkKey >= 0) {
          result.target = { number: index + 1, walkKey: p.walkKey };
          target = p;
          food.payments = history.get(p) ?? [];
        }
      }
      if (!food.first) {
        food.first = hit;
        food.firstFromTarget = target ? p === target : null;
      }
    }
    if (p === target) food.payments.push(hit);
    else if (discover && !food.first) {
      if (!history.has(p)) history.set(p, []);
      history.get(p).push(hit);
    }
  }
  return { contact, bite, food };
}

// Resolve the actual fresh draw rather than inferring an angle from cell
// movement. Check the recurrent projection, direct and mixed history rows.
function command(w, brain, p) {
  const b = brain.softBody, nd = brain.brainNode.neuronData;
  const ports = nd.policyLayout.outputs, keys = motorKeys(ports);
  const prefix = p.policyOrigin + '/' + N.SWIMMER + '/SWIMMER/';
  const i = ports.indexOf(prefix + '0');
  assert.ok(i >= 0 && ports[i + 2] === prefix + '2', 'Missing swimmer outputs');
  const draw = j => {
    const a = nd.currentFrameActionDetails.find(d => d.outputIndex === j);
    assert.ok(a, 'Selected swimmer did not sample a fresh command');
    const z = motorNoise(w.seed, b.id, b.absoluteAgeTicks, keys[j / 2]);
    const core = coreMean(nd, a);
    assert.equal(a.mean, projectedMean(nd.temporal, a, core, nd.temporal.weights));
    assert.equal(a.sampledAction, z * a.stdDev + a.mean, 'Unmatched exploration draw');
    return { core, mean: a.mean, z, std: a.stdDev, value: a.sampledAction };
  };
  const strength = draw(i), yaw = draw(i + 2);
  const effort = thrustEffort(nd, strength.value), angle = brain.heading + yaw.value;
  assert.equal(p.currentExertionLevel, effort);
  assert.equal(p.swimmerActuation.angle, angle);
  return { strength, yaw, effort, angle, magnitude: p.swimmerActuation.magnitude,
    feedback: [nd.commandFeedback[i / 2], nd.commandFeedback[i / 2 + 1]] };
}

function decide(w, brain, input, p, mode, result, shared, arm) {
  const b = brain.softBody, nd = brain.brainNode.neuronData, s = nd.temporal;
  assert.ok(nd.weightsHH && s?.weights.length && s.received !== undefined, 'Missing sensory-history receipt');
  assert.equal(b.massPoints[result.cell - 1], p, 'Swimmer changed before sampling');
  const start = input.length - b.massPoints.length * ORGAN_INPUTS;
  for (const [i, q] of b.massPoints.entries()) {
    if (q.nodeType === N.EYE) continue;
    const j = start + i * ORGAN_INPUTS + TRACE_SLOT;
    assert.equal(nd.policyLayout.inputs[j], 'organ/' + q.policyOrigin + '/' + q.nodeType + '/' + TRACE_LABEL);
    checkTraceReading(w,b,q,input[j]);
  }
  const opening = { input: input.slice(), heading: brain.heading, age: b.absoluteAgeTicks };
  if (mode === 'ordinary') {
    shared.opening = opening;
    result.history = { receipt: s.received === null ? 'zero' : 'recorded', slots: s.slots.length,
      traceSlots: s.slots.filter(i => nd.policyLayout.inputs[i].endsWith('/' + TRACE_LABEL)).length,
      products: s.products?.length ?? 0 };
  } else assert.deepEqual(opening, shared.opening, 'Different pre-decision inputs');
  if (result.change && mode === 'ordinary') {
    result.change = { halfLife:traceHalfLife(b.surfaceGenes.traceMemory), cells:b.massPoints.map((q,i) => {
      if (q.nodeType === N.EYE) return null;
      const j = start+i*ORGAN_INPUTS;
      return { level:input[j+TRACE_SLOT], baseline:traceSite(q).baseline, signal:input[j+CHANGE_SLOT] };
    }) };
  }
  arm.sample = mode === 'levelOnly' || mode === 'receivedLevelOnly'
    ? restrictTrace(b,input,start,ORGAN_INPUTS,'levelOnly')
    : traceSample(b, input, start, ORGAN_INPUTS, mode === 'mean' || mode === 'receivedMean' ? 'mean' : 'ordinary');
  const weights = s.weights;
  // Null is an explicit all-zero receipt. Undefined would mean unavailable.
  if (mode === 'received' || mode === 'receivedMean' || mode === 'receivedLevelOnly') {
    s.weights = s.received?.slice() ?? new Float64Array(weights.length);
    assert.equal(s.weights.length, weights.length);
  }
  return () => {
    try {
      arm.command = command(w, brain, p);
      const ordinary = result.arms.ordinary?.command;
      if (ordinary) for (const k of ['strength', 'yaw']) assert.equal(arm.command[k].z, ordinary[k].z);
      if (mode === 'motor') {
        assert.deepEqual(arm.command, ordinary);
        // Command feedback, action details and pending experience retain
        // the organic sample. Replace only the selected physical actuator.
        const alt = (result.change ? result.arms.levelOnly : result.arms.mean).command;
        p.currentExertionLevel = alt.effort;
        p.swimmerActuation.angle = alt.angle;
        p.swimmerActuation.magnitude = alt.magnitude;
      }
      arm.physical = { effort: p.currentExertionLevel, ...p.swimmerActuation };
    } finally { s.weights = weights; }
  };
}

function swimmer(w, { id, cell }) {
  const b = w.living.get(id), p = b?.massPoints[cell - 1];
  assert.ok(b?.brain?.brainNode?.neuronData?.weightsHH, 'Select a living recurrent animal');
  assert.ok(p?.nodeType === N.SWIMMER && !p.isFixed && p.invMass > 0, 'Choose a mobile swimmer cell');
  return { b, p };
}

// Capture the actual endpoints in each fork, including the pre-decision
// pose when it differs from the final one. A grain's array index can
// change later. Never follow a replacement at the same address.
function track(w,b,particle,arm) {
  let sample;
  arm.frames=[];
  const points = () => b.massPoints.map(p => [...disk(p,p.nodeType===N.EATER ? mouthRadius(w,b,p) : p.radius),p.nodeType]);
  const pose = () => {
    const index = new Map(b.massPoints.map((p,i)=>[p,i]));
    const links = b.springs.filter(s=>!s.detached && index.has(s.p1) && index.has(s.p2))
      .map(s=>[index.get(s.p1),index.get(s.p2)]);
    return {points:points(),links};
  };
  return {
    sense(input) {
      const start=input.length-b.massPoints.length*ORGAN_INPUTS;
      const levels=b.massPoints.map((p,i)=>{
        if (p.nodeType===N.EYE) return null;
        const j=start+i*ORGAN_INPUTS;
        return [input[j+TRACE_SLOT],traceSite(p).baseline,input[j+CHANGE_SLOT]];
      });
      sample={sensed:pose(),levels};
    },
    capture() {
      const live=w.living.get(b.id)===b;
      const grain=!particle.isEaten && w.state.particles.includes(particle) ? disk(particle) : null;
      let gap=null;
      if (live && grain) for (const p of b.massPoints) if (p.nodeType===N.EATER && !p.detached) {
        const d=Math.hypot(wrapDelta(p.pos.x-grain[0],w.width),wrapDelta(p.pos.y-grain[1],w.height))
          - mouthRadius(w,b,p)-grain[2];
        if (gap===null || d<gap) gap=d;
      }
      arm.frames.push({tick:w.tick,...(live?pose():{points:[],links:[]}),grain,gap,
        reserve:live?b.creatureEnergy:null,intake:arm.food.loose,...(sample??{levels:null,sensed:null})});
      sample=undefined;
    }
  };
}

async function branch(w, result, mode, shared) {
  const { b, p } = swimmer(w, result), grid = w.state.spatialGrid;
  const { contact, bite, food } = followFood(w, b, result, mode === 'ordinary' && !result.target);
  const arm = { food, recoil: null, death: null };
  const film = result.film && track(w,b,w.state.particles[result.target.number-1],arm);
  const swim = b.energyCostFromSwimmerNodes, gpu = !!w.fluid.solver;
  const hooks = {
    observeFood: {
      bite, contact, sight() {},
      decision(brain, input) {
        if (brain.softBody !== b) return;
        let done;
        if (w.tick === result.start + 1) {
          assert.ok(!arm.sample, 'Repeated focal decision');
          done = decide(w, brain, input, p, mode, result, shared, arm);
        }
        if (film) film.sense(input);
        return done;
      },
    },
    observeRecoil(body, point, x, y, angular, cx, cy, inv, invI) {
      if (body !== b || point !== p || w.tick !== result.start + 1) return;
      assert.equal(arm.recoil, null);
      arm.recoil = { tick: w.tick, x, y, angular, cx, cy, dvx: x * inv, dvy: y * inv, spin: angular * invI };
    },
  };
  assert.ok(Object.keys(hooks).every(k => !(k in grid)), 'Use a dedicated world');
  for (const [k, value] of Object.entries(hooks)) {
    Object.defineProperty(grid, k, { value, configurable: true });
  }
  try {
    if (film) film.capture();
    while (w.tick < result.until) {
      await advance(w, gpu);
      if (film) film.capture();
      if (w.living.get(b.id) !== b) arm.death ??= w.tick;
      if (w.tick === result.start + 1) {
        assert.ok(arm.command, 'No decision on the first tick');
        arm.firstSwimmerCost = b.energyCostFromSwimmerNodes - swim;
        if (result.pulseRms) arm.pulse = await pulse(w,result.pulseRms);
      }
    }
    arm.swimmerCost = b.energyCostFromSwimmerNodes - swim;
    arm.reserve = arm.death === null ? b.creatureEnergy : null;
    arm.end = await digest(w);
    return arm;
  } finally {
    for (const k of Object.keys(hooks)) delete grid[k];
  }
}

const pulse = (w,speed) => currentPulse(w,{sign:Math.sign(speed),amplitude:Math.abs(speed)/10});

export async function replayTraceStroke({ source, id, cell, ticks, gpu = false, expect, particle, pulseRms=0, change=false, film=false }) {
  assert.ok(Number.isSafeInteger(id) && id >= 0, 'Invalid individual');
  assert.ok(Number.isSafeInteger(cell) && cell > 0, 'Invalid cell');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0, 'Invalid horizon');
  assert.ok(Number.isFinite(pulseRms) && (!pulseRms || ticks>1), 'Pulse needs a finite speed and a later tick');
  assert.ok(particle===undefined || (Number.isSafeInteger(particle) && particle>0), 'Invalid particle');
  const open = () => readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  const result = { id, cell, ticks, target: null, arms: {} }, shared = {};
  if (film) {
    assert.ok(change && particle,'--film requires --change and an opening particle');
    result.film=true;
  }
  if (change) result.change = true;
  const arms = change ? ['levelOnly','received','receivedLevelOnly'] : ['mean','received','receivedMean'];
  for (const mode of ['reference','ordinary',...arms,'motor']) {
    const w = await open();
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      assert.ok(w.rules >= TRACE_RULES, 'Requires food trace sensing');
      if (change) assert.ok(w.rules >= CHANGE_RULES, 'Trace change requires rules 134 or later');
      const initial = await digest(w);
      if (mode === 'reference') {
        swimmer(w, result);
        if (particle!==undefined) {
          const grain=w.state.particles[particle-1];
          assert.ok(grain && Number.isSafeInteger(grain.walkKey), 'Missing opening particle');
          result.target={number:particle,walkKey:grain.walkKey};
        }
        assert.ok(Number.isSafeInteger(w.tick + ticks), 'Invalid end tick');
        Object.assign(result, { initial, seed: w.seed, rules: w.rules, start: w.tick, until: w.tick + ticks });
        if (pulseRms) {
          result.pulseRms=pulseRms;
          await advance(w, !!gpu);
          result.pulse=await pulse(w,pulseRms);
        }
        while (w.tick < result.until) await advance(w, !!gpu);
        result.reference = await digest(w);
        if (expect !== undefined) assert.equal(result.reference, expect, 'Unexpected end digest');
      } else {
        assert.equal(initial, result.initial, 'The opening save changed');
        const arm = result.arms[mode] = await branch(w, result, mode, shared);
        if (mode === 'ordinary') assert.equal(arm.end, result.reference, 'Observed replay diverged');
      }
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'cell', 'ticks', 'expect', 'particle', 'pulse-rms'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, change: { type: 'boolean' }, film: { type:'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (v.help) console.log(usage);
  else {
    if (!v.resume || !v.id || !v.cell || !v.ticks) throw new Error(usage);
    console.log(JSON.stringify(await replayTraceStroke({ source: v.resume, id: Number(v.id), cell: Number(v.cell),
      particle: v.particle===undefined ? undefined : Number(v.particle), pulseRms: Number(v['pulse-rms'] ?? 0),
      ticks: Number(v.ticks), change:v.change, film:v.film, gpu: v['native-gpu'] ? await nativeFlowProvider() : false, expect: v.expect })));
  }
}
