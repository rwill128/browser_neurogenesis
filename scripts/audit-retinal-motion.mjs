#!/usr/bin/env node
// Observe the controller's real input at issuance. Only this private
// observer knows which two sightings were of the same loose particle.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { RETINAL_RULES, writeRetinalChange } from '../sim-server/public/full-sim/js/classes/retinalMotion.mjs';
import { EYE_REACH, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/audit-retinal-motion.mjs --resume WORLD.ngz --ticks N [--native-gpu] [--expect SHA]

Sample every particle eye at each controller decision, including newborns.
R123 gets an offline calculation. R124 and later must match the actual
approach and clockwise inputs exactly, even at a blank or seed reading.

Compare consecutive loose sightings only when the same physical eye and
controller retained the prior reading. Identity starts unknown at restore.
Ungated omits only the retinal overlap factor. Power is the sum of both
squared channels. Switch share is the fraction of power from substitutions
among these pairs. Strong denotes magnitude >= .05 as a reporting cutoff.
Body turns also move images. These measures alone cannot show steering.`;

// The same optical projection without overlap suppression. Dividing the
// final signal by its gate would lose all of the underflowed jumps.
function ungated(out, previous, current, i) {
  const s = previous[i], t = current[i];
  const a = previous[i + 1] / s * EYE_REACH, b = current[i + 1] / t * EYE_REACH;
  let turn = current[i + 2] / t - previous[i + 2] / s;
  if (turn > 1) turn -= 2;
  else if (turn < -1) turn += 2;
  const radial = a - b, half = Math.sin(Math.PI * turn / 2);
  const d2 = radial * radial + 4 * a * b * half * half;
  const gain = Math.min(s, t) / Math.sqrt(.25 + d2);
  out[0] = radial * gain;
  out[1] = a + b === 0 || Math.abs(turn) === 1 ? 0 : 2 * a * b * Math.sin(Math.PI * turn) / (a + b) * gain;
  return Math.sqrt(d2);
}

const signal = () => ({ power: 0, approach: 0, clockwise: 0, strong: 0 });
const group = () => ({ count: 0, ungated: signal(), gated: signal(), droppedBelow: 0, suppressed90: 0 });
const ratio = (n, d) => d ? n / d : null;
const cutoff = .05;
function add(s, [x, y]) {
  const power = x * x + y * y;
  s.power += power;
  s.approach += Math.abs(x);
  s.clockwise += Math.abs(y);
  if (power >= cutoff * cutoff) s.strong++;
  return power;
}
function describe(g) {
  const stats = s => ({ power: s.power, rms: g.count ? Math.sqrt(s.power / g.count) : null,
    meanAbsApproach: ratio(s.approach, g.count), meanAbsClockwise: ratio(s.clockwise, g.count), strong: s.strong });
  return { count: g.count, ungated: stats(g.ungated), gated: stats(g.gated),
    suppressed90: g.suppressed90, droppedBelow: g.droppedBelow,
    retainedPower: ratio(g.gated.power, g.ungated.power) };
}

function columns(inputs, eye, rules) {
  const key = eye.policyOrigin + '/' + eye.nodeType + '/' + eye.eyeTargetType;
  const i = inputs.indexOf('seen/' + key);
  assert.ok(i >= 0 && inputs[i + 1] === 'distance/' + key && inputs[i + 2] === 'angle/' + key,
    'Missing retinal triplet');
  const j = inputs.indexOf('slip/' + key + '/approach');
  if (rules >= RETINAL_RULES)
    assert.ok(j >= 0 && inputs[j + 1] === 'slip/' + key + '/clockwise', 'Missing motion inputs');
  else assert.equal(j, -1, 'Unexpected motion inputs on an older controller');
  return { inputs, i, j };
}

export function retinalAudit(w) {
  assert.ok(w.rules >= 123, 'Expected rules 123 or later');
  const animals = new WeakSet(), history = new WeakMap();
  function state(eye) {
    let h = history.get(eye);
    if (!h) history.set(eye, h = {});
    return h;
  }
  const same = group(), switches = group(), raw = [0, 0], gated = [0, 0];
  const counts = { bodies: 0, eyes: 0, samples: 0, checked: 0, loose: 0, seed: 0, blank: 0,
    unpairedLoose: 0, looseToBlank: 0, looseToSeed: 0 };
  let largestSwitch = null, largestResidual = null;
  const observer = {
    bite() {},
    sight(body, eye, p) {
      const h = state(eye);
      h.reading = p;
      h.readAt = w.tick;
      h.readBy = body;
    },
    decision(brain, input) {
      const b = brain.softBody, nd = brain.brainNode.neuronData;
      const inputs = nd.policyLayout.inputs, previous = nd.pendingState;
      for (let cell = 0; cell < b.massPoints.length; cell++) {
        const eye = b.massPoints[cell];
        if (eye.nodeType !== N.EYE || eye.eyeTargetType !== EyeTargetType.PARTICLE || eye.detached) continue;
        const h = state(eye);
        if (h.tick === undefined) {
          counts.eyes++;
          if (!animals.has(b)) { animals.add(b); counts.bodies++; }
        }
        if (h.inputs !== inputs) Object.assign(h, columns(inputs, eye, w.rules));
        const { i, j } = h;
        const p = h.readAt === w.tick && h.readBy === b ? h.reading : null;
        h.reading = null;
        const reading = input[i] > 0;
        assert.equal(!!p, reading && eye.eyeSeedCoat === -1, 'Loose sight and controller disagree');
        counts.samples++;
        if (p) counts.loose++;
        else if (reading) counts.seed++;
        else counts.blank++;
        writeRetinalChange(gated, 0, previous, input, i, EYE_REACH);
        if (j >= 0) {
          assert.ok(input[j] === gated[0] && input[j + 1] === gated[1], 'Retinal channels disagree with the controller');
          counts.checked++;
        }
        // A layout remap can move the triplet into a new array. Check its
        // actual saved values at the new address, never the array identity.
        const pair = h.tick === w.tick - 1 && h.nd === nd && h.p && previous &&
          previous[i] === h.signal && previous[i + 1] === h.range && previous[i + 2] === h.angle;
        if (pair && p) {
          const g = p === h.p ? same : switches;
          const shift = ungated(raw, previous, input, i);
          const before = add(g.ungated, raw), after = add(g.gated, gated);
          g.count++;
          if (before > 0 && after <= before * .01) g.suppressed90++;
          if (before >= cutoff * cutoff && after < cutoff * cutoff) g.droppedBelow++;
          if (g === switches) {
            const biggest = !largestSwitch || before > largestSwitch.ungatedPower;
            const residual = !largestResidual || after > largestResidual.gatedPower;
            if (biggest || residual) {
              const example = { tick: w.tick, id: b.id, cell: cell + 1, shift,
                ungatedPower: before, gatedPower: after, ungated: raw.slice(), gated: gated.slice() };
              if (biggest) largestSwitch = example;
              if (residual) largestResidual = example;
            }
          }
        } else if (p) counts.unpairedLoose++;
        else if (pair && reading) counts.looseToSeed++;
        else if (pair) counts.looseToBlank++;
        h.tick = w.tick;
        h.nd = nd;
        h.p = p;
        h.signal = input[i];
        h.range = input[i + 1];
        h.angle = input[i + 2];
      }
    },
  };
  function summary() {
    const pairs = same.count + switches.count;
    const share = key => ratio(switches[key].power, switches[key].power + same[key].power);
    return { counts: { ...counts }, pairs, continuity: ratio(same.count, pairs),
      same: describe(same), switches: describe(switches),
      ungatedSwitchShare: share('ungated'), gatedSwitchShare: share('gated'), largestSwitch, largestResidual };
  }
  return { observer, summary };
}

export async function auditRetinalMotion(w, { ticks, expect }) {
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const grid = w.state.spatialGrid, start = w.tick, gpu = !!w.fluid.solver;
  assert.ok(!('observeFood' in grid), 'Use a dedicated world without another food observer');
  const audit = retinalAudit(w);
  Object.defineProperty(grid, 'observeFood', { configurable: true, value: audit.observer });
  try {
    for (let i = 0; i < ticks; i++) await advance(w, gpu);
  } finally { delete grid.observeFood; }
  const end = await digest(w);
  if (expect !== undefined) assert.equal(end, expect, 'Unexpected final digest');
  return { seed: w.seed, rules: w.rules, habitat: w.habitat, scale: w.scale, backend: gpu ? 'native-gpu' : 'cpu',
    start, ticks, end: w.tick, ...audit.summary(), digest: end };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, ticks: { type: 'string' }, expect: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (v.help) console.log(usage);
  else {
    if (!v.resume || !v.ticks) throw new Error(usage);
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      console.log(JSON.stringify(await auditRetinalMotion(w, { ticks: Number(v.ticks), expect: v.expect })));
    } finally { w.dispose(); }
  }
}
