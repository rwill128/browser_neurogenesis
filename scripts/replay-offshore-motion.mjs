// Replay one animal's first ticks. Withhold or turn its jet and swimmer
// wakes before they enter the water or recoil against the animal. Leave
// neural commands, the effort bill and passive coupling alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import config from '../sim-server/public/full-sim/js/config.js';
import { WAKE } from '../sim-server/public/full-sim/js/classes/firstMeals.mjs';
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

// SoftBody sends an accepted stroke to addVelocity, then passes the same
// capped vector to recoil, synchronously. Only intercept that one call.
// Fail closed on any unmatched pair rather than suppressing passive drag.
function splitStroke(w, b, mode, row) {
  const fluid = w.fluid, send = fluid.addVelocity, recoil = Propulsion.prototype.recoil;
  const own = Object.getOwnPropertyDescriptor(fluid, 'addVelocity');
  const epsilon = Math.max(0, Number(config.BODY_FLUID_MIN_IMPULSE_EPSILON) || 1e-4);
  const restore = () => {
    if (own) Object.defineProperty(fluid, 'addVelocity', own);
    else delete fluid.addVelocity;
  };
  let pending;
  Object.assign(row, { discharges: 0, wakes: 0, firstDischarge: null });
  Propulsion.prototype.recoil = function (p, out, dt) {
    if (this.body !== b) return recoil.call(this, p, out, dt);
    assert.ok(pending?.p === p && pending.x === out.x && pending.y === out.y, 'Unpaired wake');
    pending = null;
    row.discharges++;
    row.firstDischarge ??= { tick: w.tick, cell: b.massPoints.indexOf(p) + 1, x: out.x, y: out.y };
    if (mode !== 'wakeOnly') recoil.call(this, p, out, dt);
    if (mode === 'recoilOnly') {
      // These two records describe writes to water, not the internal request.
      out.x = out.y = 0;
      const log = b.observation.firstMeals;
      if (log?.current != null) log.current &= ~WAKE;
    }
  };
  return {
    arm(p, stroke) {
      assert.ok(!pending, 'Previous wake did not reach recoil');
      // The component and vector caps are much larger than the cutoff.
      // A subthreshold request must leave the next passive write alone.
      if (Math.abs(stroke.wx) + Math.abs(stroke.wy) < epsilon) return;
      pending = { p };
      fluid.addVelocity = function (gx, gy, x, y) {
        restore();
        assert.ok(this === fluid && Math.floor(p.pos.x / stroke.sx) === gx &&
          Math.floor(p.pos.y / stroke.sy) === gy, 'Unexpected motor cell');
        pending.x = x;
        pending.y = y;
        if (mode !== 'recoilOnly') {
          row.wakes++;
          return send.call(this, gx, gy, x, y);
        }
      };
    },
    check() { assert.ok(!pending, 'Missing recoil after motor flow'); },
    close() {
      restore();
      Propulsion.prototype.recoil = recoil;
    },
  };
}

async function follow(w, b, until, gpu, mode, split) {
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
  const probe = split && splitStroke(w, b, mode, row);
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
    if (probe) probe.arm(p, this);
  };
  try {
    while (w.tick < until) {
      await advance(w, gpu);
      if (probe) probe.check();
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
    if (probe) probe.close();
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

export async function replayOffshoreMotion({ source, id, born, ticks = 600, gpu = false, expect, rotate = false, split = false }) {
  assert.ok(Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(ticks) && ticks > 0, 'Invalid ID or ticks');
  const result = { id, ticks };
  const modes = ['live', 'noThrust'];
  if (!expect) modes.unshift('reference');
  if (split) modes.push('recoilOnly', 'wakeOnly');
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
        const row = result[mode] = await follow(w, b, until, gpu, mode, split);
        if (mode === 'live') assert.equal(row.end, expect, 'Ordinary replay diverged');
        else assert.deepEqual(row.firstRequest, result.live.firstRequest, 'Diverged before first request');
      }
    } finally { w.dispose(); }
  }
  assert.equal(result.noThrust.pushes, 0, 'Unexpected propulsion in control');
  if (split) {
    assert.equal(result.noThrust.discharges, 0);
    assert.equal(result.recoilOnly.wakes, 0);
    assert.equal(result.wakeOnly.pushes, 0);
    for (const r of [result.recoilOnly, result.wakeOnly]) {
      assert.deepEqual(r.firstDischarge, result.live.firstDischarge, 'Different first accepted stroke');
      if (!result.live.discharges) assert.equal(r.end, result.live.end);
    }
  }
  if (!result.live.requests) assert.equal(result.noThrust.end, result.live.end);
  return result;
}

// Draw the exact payment steps. Keep the independent vertical scales and
// endpoint totals explicit even where two trajectories nearly coincide.
export function motionChart(runs) {
  assert.ok(runs.length && runs.every(r => r.ticks === runs[0].ticks && Number.isSafeInteger(r.id) &&
    Number.isSafeInteger(r.born) && Number.isSafeInteger(r.ticks) && r.ticks > 0), 'Expected matched windows');
  const series = [
    ['live', 'Ordinary', '#89e7cb', 'none'],
    ['recoilOnly', 'Recoil only', '#ffd087', '9 4'],
    ['wakeOnly', 'Wake only', '#79baff', 'none'],
    ['noThrust', 'Blocked', '#f3f2ec', '2 6'],
  ];
  const height = 124 + runs.length * 202;
  const svg = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 744 ${height}" width="744" height="${height}" font-family="system-ui,sans-serif" font-size="18" fill="#c6dce2" role="img" aria-labelledby="title">
<title id="title">Cumulative energy received from plankton by age in ticks. Each panel has its own vertical scale.</title>
<rect width="100%" height="100%" rx="14" fill="#081e2a"/>
<text x="24" y="36" fill="white" font-size="24" font-weight="600">Plankton energy by age</text>
<text x="720" y="35" text-anchor="end">Separate vertical scales</text>`];
  const mark = (x, y, color, dash) =>
    `<path d="M${x} ${y}h30" stroke="${color}" stroke-width="3" stroke-dasharray="${dash}" stroke-linecap="round"/>`;
  series.forEach(([, label, color, dash], j) => {
    const x = 25 + j * 181;
    svg.push(mark(x, 70, color, dash), `<text x="${x + 40}" y="76">${label}</text>`);
  });
  for (const [index, r] of runs.entries()) {
    const arms = series.map(([k]) => r[k]);
    assert.ok(arms.every(a => a && Number.isFinite(a.plankton) && a.death === null),
      'Chart needs complete --split trials without deaths');
    const top = 130 + 202 * index, bottom = top + 126;
    const max = Math.max(1, ...arms.map(a => a.plankton));
    const unit = 10 ** Math.floor(Math.log10(max / 5)), cap = Math.ceil(max / unit) * unit;
    svg.push(`<text x="25" y="${top-15}" fill="white" font-weight="650">#${r.id}</text>`);
    for (const v of [0, cap / 2, cap]) {
      const y = bottom - v / cap * 126;
      svg.push(`<path d="M80 ${y}H566" stroke="#345160"/><text x="69" y="${y+6}" text-anchor="end">${v}</text>`);
    }
    for (const age of [0, r.ticks/2, r.ticks]) {
      svg.push(`<text x="${80+age/r.ticks*486}" y="${bottom+25}" text-anchor="middle">${age}</text>`);
    }
    arms.forEach((arm, j) => {
      const [, , color, dash] = series[j], y = top + 10 + j * 35;
      let sum = 0, last = 0, path = `M80 ${bottom}`;
      for (const entry of arm.receipts) {
        const age = entry.tick - r.born;
        assert.ok(Number.isSafeInteger(age) && age > 0 && age >= last && age <= r.ticks, 'Invalid receipt time');
        last = age;
        if (entry.kind !== 'plankton') continue;
        sum += entry.amount;
        path += `H${(80 + 486 * age / r.ticks).toFixed(2)}V${(bottom - 126 * sum / cap).toFixed(2)}`;
      }
      assert.equal(sum, arm.plankton, 'Invalid plankton total');
      svg.push(`<path d="${path}H566" fill="none" stroke="${color}" stroke-width="3" stroke-dasharray="${dash}" stroke-linecap="round"/>`,
        mark(595, y, color, dash), `<text x="722" y="${y+6}" fill="${color}" text-anchor="end">${sum.toFixed(2)}</text>`);
    });
  }
  svg.push(`<text x="324" y="${height-14}" text-anchor="middle">Age in ticks</text></svg>`);
  return svg.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: {
    ...Object.fromEntries(['resume', 'id', 'born', 'ticks', 'expect'].map(k => [k, { type: 'string' }])),
    ...Object.fromEntries(['native-gpu','rotate','split','chart','help'].map(k => [k, { type: 'boolean' }])),
  } });
  if (v.chart && !v.help) {
    assert.equal(Object.keys(v).length, 1, 'Use --chart with JSON files only');
    console.log(motionChart(positionals.map(p => JSON.parse(readFileSync(p, 'utf8')))));
  } else if (v.help || !v.resume || !v.id || positionals.length) {
    console.error('node scripts/replay-offshore-motion.mjs --resume BEFORE.ngz --id BODY [--born TICK --ticks 600 --rotate --split --expect ORDINARY_DIGEST --native-gpu]');
    console.error('node scripts/replay-offshore-motion.mjs --chart FIRST.motion.json SECOND.motion.json > chart.svg');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayOffshoreMotion({ source: v.resume, id: Number(v.id),
      born: v.born === undefined ? undefined : Number(v.born), ticks: v.ticks === undefined ? 600 : Number(v.ticks),
      expect: v.expect, rotate: v.rotate, split: v.split, gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
