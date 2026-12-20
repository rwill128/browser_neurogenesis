// Replay one animal's first ticks. Withhold or turn its jet and swimmer
// wakes before they enter the water or recoil against the animal. Leave
// neural commands, the effort bill and passive coupling alone.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { Propulsion } from '../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { ENERGY_TRAIL_RULES, motionCharge, otherCharge } from '../sim-server/public/observatory/energyTrail.mjs';
import { depthBand } from './audit-depth.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

function location(w, b) {
  const { x, y } = b.observation.path, f = w.fluid;
  return { x, y, depth: w.state.depthField[f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY))] };
}

function meter(b) {
  const seeds = b.observation.seedIntake ?? 0;
  return {
    loose: b.energyGainedFromEating - seeds, seeds, prey: b.energyGainedFromPredation,
    light: b.energyGainedFromPhotosynthesis,
    upkeep: b.energyCostFromBaseNodes + b.energyCostFromNeuronNodes + b.energyCostFromEyeNodes +
      motionCharge(b) + otherCharge(b),
    jets: b.energyCostFromJetNodes, swimmers: b.energyCostFromSwimmerNodes,
    muscle: (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    investment: b.autonomousInvestment ?? 0, transfers: b.energyTransferredToOffspring ?? 0,
  };
}

async function follow(w, b, until, gpu, mode) {
  const grid = w.state.spatialGrid, prepare = Propulsion.prototype.prepare;
  const start = location(w, b), opening = meter(b), objects = new WeakMap();
  const turn = ({ turn90: 1, turn180: 2, turn270: 3 }[mode] ?? 0) * Math.PI / 2;
  const original = new Map(), physical = b._performPhysicalUpdates;
  const row = { requests: 0, firstRequest: null, pushes: 0, firstPush: null, impulse: 0,
    particles: 0, plankton: 0, detritus: 0, receipts: [], deepTicks: 0,
    firstOutside: null, death: null, last: start };
  assert.ok(!('observeRecoil' in grid) && !('onParticleBite' in b), 'Observer in use');
  // Change the nozzle direction *before* Propulsion calculates leverage.
  // The command and its neural copy keep their sampled angle. Changing
  // the direction can alter real impulse size at equal chemical effort.
  if (turn) b._performPhysicalUpdates = function (...args) {
    try {
      for (const p of this.massPoints) {
        const jet = p.nodeType === N.JET;
        if (!jet && p.nodeType !== N.SWIMMER) continue;
        const motor = jet ? p.jetData : p.swimmerActuation, key = jet ? 'currentAngle' : 'angle';
        if (!Number.isFinite(motor?.[key])) continue;
        original.set(p, { motor, key, angle: motor[key] });
        motor[key] += turn;
      }
      return physical.apply(this, args);
    } finally {
      for (const { motor, key, angle } of original.values()) motor[key] = angle;
      original.clear();
    }
  };
  grid.observeRecoil = (body, p, x, y) => {
    if (body !== b) return;
    row.pushes++;
    row.firstPush ??= { tick: w.tick, cell: b.massPoints.indexOf(p) + 1, x, y };
    row.impulse += Math.hypot(x, y);
  };
  b.onParticleBite = (p, grain, amount) => {
    const kind = grain.detritusEnergy === undefined ? 'plankton' : 'detritus';
    if (!objects.has(grain)) objects.set(grain, ++row.particles);
    row[kind] += amount;
    row.receipts.push({ tick: w.tick, cell: b.massPoints.indexOf(p) + 1, kind, amount, particle: objects.get(grain) });
  };
  // prepare runs after availability gates. A requested wake can still be
  // below the cutoff, so count real pushes separately, at the recoil hook.
  Propulsion.prototype.prepare = function (p, amount, angle, jet) {
    prepare.call(this, p, amount, angle, jet);
    if (this.body !== b) return;
    row.requests++;
    const sampled = turn ? original.get(p).angle : angle;
    if (turn) assert.equal(angle, sampled + turn);
    row.firstRequest ??= { tick: w.tick, cell: b.massPoints.indexOf(p) + 1, jet, amount, angle: sampled,
      x: p.pos.x, y: p.pos.y, reserve: b.creatureEnergy,
      charge: b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes };
    if (mode === 'noThrust') this.wx = this.wy = 0;
  };
  try {
    while (w.tick < until) {
      await advance(w, gpu);
      if (w.living.get(b.id) !== b) {
        row.death ??= w.tick;
        continue;
      }
      row.last = location(w, b);
      if (depthBand(row.last.depth) === 'offshore') row.deepTicks++;
      else row.firstOutside ??= w.tick;
    }
  } finally {
    Propulsion.prototype.prepare = prepare;
    if (turn) delete b._performPhysicalUpdates;
    delete grid.observeRecoil;
    delete b.onParticleBite;
  }
  row.energy = meter(b);
  for (const k of Object.keys(opening)) row.energy[k] -= opening[k];
  assert.ok(Math.abs(row.energy.loose - row.plankton - row.detritus) < 1e-6, 'Unaccounted loose intake');
  row.reserve = row.death === null ? b.creatureEnergy : null;
  row.length = b.observation.path.length;
  row.displacement = Math.hypot(wrapDelta(row.last.x - start.x, w.width), wrapDelta(row.last.y - start.y, w.height));
  row.end = await digest(w);
  return row;
}

export async function replayOffshoreMotion({ source, id, born, ticks = 600, gpu = false, expect, rotate = false }) {
  assert.ok(Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(ticks) && ticks > 0, 'Invalid ID or ticks');
  const result = { id, ticks };
  const modes = ['live', 'noThrust'];
  if (!expect) modes.unshift('reference');
  if (rotate) modes.push('turn90', 'turn180', 'turn270');
  for (const mode of modes) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.ok(w.rules >= ENERGY_TRAIL_RULES && !!w.fluid.solver === !!gpu, 'Check the rules and solver');
      born ??= w.tick;
      const until = born + ticks;
      assert.ok(Number.isSafeInteger(until) && born >= w.tick, 'Choose a birth at or after the checkpoint');
      while (w.tick < born) await advance(w, gpu);
      const b = w.living.get(id);
      assert.ok(b && b.observation.tick === born && b.observation.path.age === 0, 'Expected the subject at admission');
      const initial = await digest(w);
      if (result.initial) assert.equal(initial, result.initial, 'Different starting worlds');
      else Object.assign(result, { seed: w.seed, scale: w.scale, rules: w.rules, born, initial,
        start: { ...location(w, b), reserve: b.creatureEnergy,
          jets: b.massPoints.filter(p => p.nodeType === N.JET).length,
          swimmers: b.massPoints.filter(p => p.nodeType === N.SWIMMER).length } });
      if (mode === 'reference') {
        while (w.tick < until) await advance(w, gpu);
        expect = await digest(w);
      } else {
        const row = result[mode] = await follow(w, b, until, gpu, mode);
        if (mode === 'live') assert.equal(row.end, expect, 'Ordinary replay diverged');
        else assert.deepEqual(row.firstRequest, result.live.firstRequest, 'Diverged before first request');
      }
    } finally { w.dispose(); }
  }
  assert.equal(result.noThrust.pushes, 0, 'Unexpected propulsion in control');
  if (!result.live.requests) assert.equal(result.noThrust.end, result.live.end);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'born', 'ticks', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, rotate: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id) {
    console.error('node scripts/replay-offshore-motion.mjs --resume BEFORE.ngz --id BODY [--born TICK --ticks 600 --rotate --expect ORDINARY_DIGEST --native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayOffshoreMotion({ source: v.resume, id: Number(v.id),
      born: v.born === undefined ? undefined : Number(v.born), ticks: v.ticks === undefined ? 600 : Number(v.ticks),
      expect: v.expect, rotate: v.rotate, gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
