#!/usr/bin/env node
// Count one preview per eligible decision, using the largest change among
// freshly sampled thrust vectors. The reversed signal never drives a motor.
// node scripts/audit-pressure-bearing.mjs --resume WORLD.ngz --ticks 4200 --native-gpu
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { BEARING_RULES } from '../sim-server/public/full-sim/js/classes/pressureBearing.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { BEARING_THRESHOLD, startFoodHistory, stopFoodHistory } from '../sim-server/public/observatory/foodHistory.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

function witness(b, reading) {
  const p = b.massPoints[reading.source - 1];
  return { ...reading, id: b.id, age: b.absoluteAgeTicks, generation: b.generation,
    role: p.nodeType, origin: p.policyOrigin, impactLoad: p.impactLoad ?? 0, reefPressure: p.reefContact?.pressure ?? 0 };
}

function checkOptions(ticks, threshold) {
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0, 'Provide a positive whole number of ticks');
  assert.ok(Number.isFinite(threshold) && threshold >= 0 && threshold <= 2, 'Threshold must be between 0 and 2');
}

export async function auditPressureBearing(w, ticks = 4200, threshold = BEARING_THRESHOLD) {
  checkOptions(ticks, threshold);
  assert.ok(w.rules >= BEARING_RULES, 'Choose a world with directional pressure inputs');
  const start = w.tick, gpu = !!w.fluid.solver, tallies = new Map();
  let previews = 0, strong = 0, strongAnimals = 0, firstStrong = null, top = null;
  // Only the numeric ID and one counter row survive a death. Ties keep
  // the first observed preview in simulation order, including within a tick.
  function onPressure(b, reading) {
    const { id } = b, { shift, tick } = reading;
    let row = tallies.get(id);
    if (!row) {
      row = { id, previews: 0, strong: 0, peak: shift, tick };
      tallies.set(id, row);
    }
    previews++;
    row.previews++;
    if (shift > row.peak) {
      row.peak = shift;
      row.tick = tick;
    }
    if (!top || shift > top.shift) top = witness(b, reading);
    if (shift >= threshold) {
      strong++;
      if (!row.strong) strongAnimals++;
      row.strong++;
      firstStrong ??= witness(b, reading);
    }
  }
  assert.ok(startFoodHistory(w, { onPressure }), 'Use a dedicated world without a food observer');
  try {
    for (let i = 0; i < ticks; i++) await advance(w, gpu);
  } finally {
    stopFoodHistory(w);
  }
  return { rules: w.rules, seed: w.seed, scale: w.scale, backend: gpu ? 'native-gpu' : 'cpu',
    start, tick: w.tick, threshold, previews, strong, animals: tallies.size, strongAnimals, firstStrong, top,
    perAnimal: Array.from(tallies.values()).sort((a, b) => a.id - b.id), digest: await digest(w) };
}

export async function main(args) {
  const { values: v } = parseArgs({ args, options: {
    resume: { type: 'string' }, ticks: { type: 'string' }, threshold: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  const usage = 'node scripts/audit-pressure-bearing.mjs --resume WORLD.ngz [--ticks 4200] [--threshold 0.05] [--native-gpu]';
  if (v.help) return console.log(usage);
  if (!v.resume) throw new Error(usage);
  const ticks = Number(v.ticks ?? 4200);
  const threshold = v.threshold === undefined ? BEARING_THRESHOLD : Number(v.threshold.trim() || NaN);
  checkOptions(ticks, threshold);
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Use the solver matching the archive');
    return await auditPressureBearing(w, ticks, threshold);
  } finally {
    w.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await main(process.argv.slice(2));
  if (result) console.log(JSON.stringify(result));
}
