#!/usr/bin/env node
// Compare two scores on the very same draws, without intervening in training.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { thrustEffort } from '../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { directionScore } from '../sim-server/public/full-sim/js/classes/directionScore.mjs';
import { MOTOR_SCORE_RULES } from '../sim-server/public/full-sim/js/classes/motorScore.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/audit-directions.mjs --resume WORLD.ngz --ticks N [--native-gpu] [--expect END_DIGEST]

Compare fresh positive-effort jet and swimmer directions in a single
continuation. Radians are relative to the body at issuance. A positive
command can occur without displacement or a training update.

Bins use (lower, upper] standard deviations. z2 and q2 sum squared
standardized mean and scale scores before clamping. freeQ2 excludes
clamped scales. mean2 and scale2 sum the squared preconditioned recurrent
scores before reward weighting, with zero scale derivative when clamped.
The largest event maximizes the absolute unwrapped sample minus mean.`;

const edges = [.5, 1, 1.5, 2, 2.5, Infinity];
const squares = () => ({ z2: 0, q2: 0, freeQ2: 0, mean2: 0, scale2: 0 });
const group = () => ({ count: 0, jets: 0, swimmers: 0, clamped: 0, free: 0,
  over1: 0, over2: 0, outsidePi: 0, minStdDev: null, maxStdDev: null, sumStdDev: 0,
  raw: squares(), wrapped: squares() });

// These are the coefficients at unit advantage in recurrentLearning.
// Angular stdDev includes a small offset outside the learned exponential.
function addScores(s, z, q, sd, clamped) {
  s.z2 += z * z;
  s.q2 += q * q;
  s.mean2 += (z * sd) ** 2;
  if (!clamped) {
    s.freeQ2 += q * q;
    s.scale2 += (q * sd / (4 * (sd - 1e-6))) ** 2;
  }
}

function accumulate(g, jet, action, delta, z, q, wrapped) {
  const { stdDev: sd, scaleClamped } = action;
  g.count++;
  if (jet) g.jets++;
  else g.swimmers++;
  if (scaleClamped) g.clamped++;
  else g.free++;
  if (sd > 1) g.over1++;
  if (sd > 2) g.over2++;
  if (Math.abs(delta) > Math.PI) g.outsidePi++;
  g.minStdDev = Math.min(g.minStdDev ?? sd, sd);
  g.maxStdDev = Math.max(g.maxStdDev ?? sd, sd);
  g.sumStdDev += sd;
  addScores(g.raw, z, q, sd, scaleClamped);
  addScores(g.wrapped, wrapped.z, wrapped.q, sd, scaleClamped);
}

function describe(g) {
  const { sumStdDev, ...counts } = g;
  const share = n => g.count ? n / g.count : null;
  return { ...counts, meanStdDev: share(sumStdDev), fractionOver1: share(g.over1),
    fractionOver2: share(g.over2), fractionOutsidePi: share(g.outsidePi) };
}

export function directionAudit() {
  const global = group(), bins = edges.map(group);
  let largest = null, idle = 0;
  function record(brain, tick) {
    const nd = brain.brainNode.neuronData, draws = nd.currentFrameActionDetails;
    // Only newly evaluated effectors append a pair to this compact list.
    // Held commands still have output ports, but no sample in this list.
    for (let i = 0; i < draws.length; i++) {
      const a = draws[i], outputs = nd.policyLayout.outputs, port = outputs[a.outputIndex];
      const jet = port.endsWith('/JET/2');
      if (!jet && !port.endsWith('/SWIMMER/2')) continue;
      const magnitude = draws[i - 1];
      assert.ok(magnitude?.outputIndex === a.outputIndex - 2 &&
        outputs[magnitude.outputIndex] === port.slice(0, -1) + '0', 'Unpaired direction draw');
      const effort = thrustEffort(nd, magnitude.sampledAction);
      if (!(effort > 0)) { idle++; continue; }
      const delta = a.sampledAction - a.mean;
      const z = delta / a.stdDev, q = z * z - 1, wrapped = directionScore(a, port);
      const bin = edges.findIndex(edge => a.stdDev <= edge);
      accumulate(global, jet, a, delta, z, q, wrapped);
      accumulate(bins[bin], jet, a, delta, z, q, wrapped);
      if (!largest || Math.abs(delta) > Math.abs(largest.delta)) {
        const b = brain.softBody, role = jet ? 'JET' : 'SWIMMER';
        const cell = b.massPoints.findIndex(p => p.policyOrigin + '/' + p.nodeType + '/' + role + '/2' === port) + 1;
        assert.ok(cell > 0, 'Missing motor point at issuance');
        largest = { tick, id: b.id, cell, port, effort, mean: a.mean, sampledAction: a.sampledAction,
          stdDev: a.stdDev, scaleClamped: a.scaleClamped, delta, principalDelta: wrapDelta(delta, 2 * Math.PI),
          raw: { z, q }, wrapped };
      }
    }
  }
  function summary() {
    return { global: describe(global), idle, largest, bins: bins.map((g, i) =>
      ({ lower: edges[i - 1] ?? 0, upper: Number.isFinite(edges[i]) ? edges[i] : null, ...describe(g) })) };
  }
  return { record, summary };
}

export async function auditDirections(w, { ticks, expect }) {
  assert.ok(w.rules >= MOTOR_SCORE_RULES, 'Expected a motor-score checkpoint');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const grid = w.state.spatialGrid, start = w.tick, gpu = !!w.fluid.solver;
  assert.ok(!('observeFood' in grid), 'Use a dedicated world without another food observer');
  const audit = directionAudit();
  const observer = {
    sight() {}, bite() {},
    // Brain calls this closure just after sampling and before physics,
    // cell loss or growth can erase the draw or remap the layout.
    decision(brain) { return () => audit.record(brain, w.tick); },
  };
  Object.defineProperty(grid, 'observeFood', { configurable: true, value: observer });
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
      console.log(JSON.stringify(await auditDirections(w, { ticks: Number(v.ticks), expect: v.expect })));
    } finally { w.dispose(); }
  }
}
