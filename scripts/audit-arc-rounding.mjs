#!/usr/bin/env node
// R132, one contact at a time. No alternate wear, funding or movement is
// propagated. A sum of shadow draws is not a realizable alternate diet.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { FangPass } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { SECTORS, SECTOR_ANGLE } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/audit-arc-rounding.mjs --resume R132.ngz --ticks N [--native-gpu] [--expect SHA]
At each real pressure contact compare the old whole sections with the
integrated near arc. "sameWidth" holds the tooth's full cutting price,
"physical" bills at most half the circumference. Both keep actual past
wear, local reserve, opening law and tooth width for the exposed draw.
Clearance requires work > layer cost. Payment also requires funding.`;

// Integrate piecewise constant material along the near half of the rim.
// Sector zero is centered on ring.angle. Visiting unwrapped intervals
// handles the last-to-first join and arbitrary rotations of that frame.
export function arcMean(radius, width, angle, ring, uniform) {
  if (!ring) return uniform;
  const center = (angle - ring.angle) / SECTOR_ANGLE;
  const half = Math.min(Math.PI, width / radius) / (2 * SECTOR_ANGLE);
  const lo = center - half, hi = center + half;
  let sum = 0, length = 0;
  for (let i = Math.floor(lo + .5); i - .5 < hi; i++) {
    const overlap = Math.min(hi, i + .5) - Math.max(lo, i - .5);
    sum += overlap * ring.thickness[(i % SECTORS + SECTORS) % SECTORS];
    length += overlap;
  }
  assert.ok(length > 0 && Math.abs(length - 2 * half) < 1e-12);
  return sum / length;
}

const alternative = () => ({ cheaper: 0, dearer: 0, absoluteCostDifference: 0,
  cleared: 0, lostClearance: 0, gainedClearance: 0, paid: 0, lostPayments: 0, gainedPayments: 0,
  gross: 0, grossLost: 0, grossGained: 0 });
const group = () => ({ loads: 0, funded: 0, cleared: 0, paid: 0, gross: 0,
  sameWidth: alternative(), physical: alternative() });

function tally(g, work, cost, paid, funded, variants) {
  g.loads++;
  if (funded) g.funded++;
  if (work > cost) g.cleared++;
  if (paid > 0) g.paid++;
  g.gross += paid;
  for (const [key, next] of Object.entries(variants)) {
    const alt = g[key], change = next.cost - cost;
    if (change < -1e-12) alt.cheaper++;
    if (change > 1e-12) alt.dearer++;
    alt.absoluteCostDifference += Math.abs(change);
    if (work > next.cost) alt.cleared++;
    if (work > cost && work <= next.cost) alt.lostClearance++;
    if (work <= cost && work > next.cost) alt.gainedClearance++;
    if (next.paid > 0) alt.paid++;
    if (paid > 0 && !next.paid) alt.lostPayments++;
    if (!paid && next.paid > 0) alt.gainedPayments++;
    alt.gross += next.paid;
    alt.grossLost += Math.max(0, paid - next.paid);
    alt.grossGained += Math.max(0, next.paid - paid);
  }
}

// Independent R132 budget calculation, checked against every actual payment.
// The pass cannot recycle a same-instant gain or loss into stock or room.
function payment(config, a, fang, tooth, load, receiver, source) {
  const base = config.ENERGY_SAPPED_PER_PREDATION_BASE, bonus = config.ENERGY_SAPPED_PER_PREDATION_MAX_BONUS;
  const dye = a._resolveDyeEffectScale(a.lastDyeEcologyState, {
    affinityKey: 'PREDATOR', weight: Math.max(0, Number(config.DYE_PREDATOR_EFFECT_WEIGHT) || .65),
  });
  const intake = base + bonus > 0 ? (base + bonus * tooth.strength) * dye / (base + bonus) : 0;
  const rate = intake * (1 - .3 * (fang.shell ?? 0));
  const flow = load.available * Math.min(1, rate);
  const cap = Math.min(receiver.room, source.stock, a.currentMaxEnergy - receiver.energy, source.energy);
  const draw = work => Math.min(cap, flow * -Math.expm1(-work / (.00025 * load.width)));
  const potential = draw(load.work);
  const funded = potential > 0 && receiver.energy + potential > receiver.energy;
  function pay(cost) {
    const x = funded && load.work > cost ? draw(load.work - cost) : 0;
    return receiver.energy + x > receiver.energy && source.energy - x < source.energy ? x : 0;
  }
  return { funded, pay };
}

export function arcObserver() {
  let config, tick, noLoad = 0;
  const budgets = new Map(), rings = new Map(), seen = new Set();
  const groups = { all: group(), uniform: group(), ring: group(), bareCell: group(), barePatch: group(),
    capped: group(), repeat: group() };
  const examples = {};
  function remember(p) {
    if (p.ring) rings.set(p, { frame: p.ring, thickness: p.ring.thickness.slice() });
    else rings.delete(p);
  }
  function begin(population, cfg, t) {
    config = cfg;
    tick = t;
    budgets.clear();
    rings.clear();
    seen.clear();
    for (const body of population) {
      const energy = body.creatureEnergy;
      budgets.set(body, { energy, stock: energy, room: body.currentMaxEnergy - energy });
      for (const p of body.massPoints) if (p.ring) remember(p);
    }
  }
  function observeLoad(a, b, fang, p, tooth, load, before, after, paid) {
    if (!load) { assert.equal(paid, 0); noLoad++; return; }
    // The solver rotates the original frame in place *after* begin, but
    // the observer sees wear only after it has happened. Retain the frame
    // (even if now collapsed) and use a private pre-hit material copy.
    const old = rings.get(p);
    const ring = old && { angle: old.frame.angle, thickness: old.thickness };
    const angle = Math.atan2(-load.ny, -load.nx), { width, work, patch } = load;
    const count = Math.max(1, Math.min(SECTORS / 2, Math.round(width / (p.radius * SECTOR_ANGLE))));
    const start = ring ? Math.round((angle - ring.angle) / SECTOR_ANGLE - (count - 1) / 2) & (SECTORS - 1) : 0;
    assert.equal(count, patch.count);
    assert.equal(start, patch.start);
    let sum = 0;
    if (ring) for (let j = 0; j < count; j++) sum += ring.thickness[(start + j) % SECTORS];
    assert.equal(ring ? sum / count : patch.meanBefore, before);
    const mean = arcMean(p.radius, width, angle, ring, before);
    const hardness = b.surfaceGenes.hardness;
    const price = length => length * .015 * (1 + 3 * hardness);
    const cost = before * price(width);
    const receiver = budgets.get(a), source = budgets.get(b);
    const { funded, pay } = payment(config, a, fang, tooth, load, receiver, source);
    assert.equal(pay(cost), paid, 'Actual R132 draw disagrees with reconstructed budget');
    const variant = cost => ({ cost, paid: pay(cost) });
    const variants = { sameWidth: variant(mean * price(width)), physical: variant(mean * price(Math.min(width, Math.PI * p.radius))) };
    const add = g => tally(g, work, cost, paid, funded, variants);
    add(groups.all);
    add(ring ? groups.ring : groups.uniform);
    if (!patch.meanBefore) add(groups.bareCell);
    if (!before) add(groups.barePatch);
    if (width > Math.PI * p.radius) add(groups.capped);
    if (seen.has(p)) add(groups.repeat);
    const delta = variants.sameWidth.paid - paid;
    if (delta && (!paid || !variants.sameWidth.paid)) {
      const k = delta > 0 ? 'gained' : 'lost';
      if (!examples[k] || Math.abs(delta) > Math.abs(examples[k].delta)) {
        examples[k] = { tick, attacker: a.id, victim: b.id, fang: a.massPoints.indexOf(fang) + 1,
          cell: b.massPoints.indexOf(p) + 1, radius: p.radius, width, angle, hardness, work, start, count,
          before, after, mean, cost, paid, delta, ...variants, ring, repeat: seen.has(p) };
      }
    }
    receiver.room -= paid;
    source.stock -= paid;
    receiver.energy = a.creatureEnergy;
    source.energy = b.creatureEnergy;
    seen.add(p);
    remember(p);
  }
  return { begin, observeLoad, summary: () => ({ noLoad, groups, examples }) };
}

export async function auditArcRounding(w, { ticks, expect }) {
  assert.equal(w.rules, 132, 'Requires R132 whole-section mechanics');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const start = w.tick, gpu = !!w.fluid.solver, grid = w.state.spatialGrid;
  assert.ok(!('observeLoad' in grid), 'Use a dedicated world');
  const audit = arcObserver(), initial = await digest(w);
  Object.defineProperty(grid, 'observeLoad', { value: audit.observeLoad, configurable: true });
  const finish = FangPass.prototype.finish;
  let passes = 0;
  // There is no before-wear hook. Snapshot at the synchronous pass boundary
  // only in this world. Restore before awaiting any device work.
  function boundary(population, config, g, ...rest) {
    if (g === grid) { audit.begin(population, config, g.surfaceTick); passes++; }
    return finish.call(this, population, config, g, ...rest);
  }
  try {
    for (let i = 0; i < ticks; i++) {
      let pending;
      FangPass.prototype.finish = boundary;
      try { pending = advance(w, gpu); }
      finally { FangPass.prototype.finish = finish; }
      await pending;
    }
    assert.equal(passes, ticks);
  } finally { delete grid.observeLoad; }
  const end = await digest(w);
  if (expect !== undefined) assert.equal(end, expect, 'Unexpected final digest');
  return { seed: w.seed, rules: w.rules, scale: w.scale, backend: gpu ? 'native-gpu' : 'cpu',
    start, end: w.tick, initial, digest: end, ...audit.summary() };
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
    const w = await readWorld(v.resume, undefined, { gpu });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      console.log(JSON.stringify(await auditArcRounding(w, { ticks: Number(v.ticks), expect: v.expect })));
    } finally { w.dispose(); }
  }
}
