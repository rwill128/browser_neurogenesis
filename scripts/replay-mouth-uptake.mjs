#!/usr/bin/env node
// Compare one ordinary run with separate whole-world forks. Each fork
// blocks loose-food transfer at a single physical mouth after contact.
// All descendants, other mouths and seed feeding remain unmodified.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { looseStock, PLANKTON_RULES } from '../sim-server/public/full-sim/js/classes/plankton.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { admission } from './replay-learning.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

function counters(b) {
  const seeds = b.observation.seedIntake ?? 0;
  const organs = (...names) => names.reduce((s, name) => s + b['energyCostFrom' + name + 'Nodes'], 0);
  return { loose: b.energyGainedFromEating - seeds, seeds, light: b.energyGainedFromPhotosynthesis,
    prey: b.energyGainedFromPredation, transfer: b.energyTransferredToOffspring ?? 0,
    investment: b.autonomousInvestment ?? 0, growth: b.totalGrowthEnergySpent ?? 0,
    base: b.energyCostFromBaseNodes, sensing: organs('Neuron', 'Eye'),
    motion: organs('Jet', 'Swimmer') + (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    otherOrgans: organs('Eater', 'Predator', 'Grabbing', 'Attractor', 'Repulsor', 'Photosynthetic', 'Emitter'),
    path: b.observation.path.length };
}

function pose(b) {
  const { x, y } = b.observation.path;
  return { x, y, energy: b.creatureEnergy, eating: b.energyGainedFromEating, held: b.provisions.held };
}

// Follow actual admissions even after parental death. Descendant IDs are
// local to an arm. Include both links if known parents meet in this family.
function pedigree(w, b) {
  const active = new Map([[b, { id: b.id, death: null }]]);
  const known = new Map([[b.id, active.get(b)]]);
  return {
    step(births) {
      if (births !== w.births) for (const child of w.population) {
        if (child.observation.tick !== w.tick) continue;
        const parents = [...new Set([child.parentBodyId, child.pollenParentId])].filter(id => known.has(id));
        if (!parents.length) continue;
        const row = { id: child.id, born: w.tick, death: null,
          links: parents.map(id => ({ parent: id, ...admission(child, id, w.tick) })) };
        active.set(child, row);
        known.set(child.id, row);
      }
      for (const [member, row] of active) if (!w.living.has(member.id)) {
        row.death = w.tick;
        row.cause = member.unstableReason ?? 'unknown';
        active.delete(member);
      }
    },
    finish() { return [...known.values()]; },
  };
}

function opening(w, id, cells) {
  assert.ok(w.rules >= PLANKTON_RULES, 'Requires measured loose-food stock');
  const b = w.living.get(id);
  assert.ok(b && Number.isSafeInteger(id), 'Choose a living body');
  const mouths = b.massPoints.flatMap((p, i) => p.nodeType === N.EATER ? [i + 1] : []);
  const selected = cells ?? mouths;
  assert.ok(selected.length && selected.length === new Set(selected).size && selected.every(i => mouths.includes(i)),
    'Choose distinct opening mouths by one-based cell number');
  return { ...pose(b), mouths, selected, age: b.absoluteAgeTicks };
}

async function branch(w, id, cell, until, ordinary) {
  const b = w.living.get(id), grid = w.state.spatialGrid;
  const blocked = cell === null ? null : b.massPoints[cell - 1];
  const before = counters(b), family = pedigree(w, b), events = new Map();
  // Assign stable labels to the opening points by object identity. A lost
  // point never passes its treatment to a same-index replacement.
  const rows = [], mouths = new Map();
  function mouth(p) {
    let row = mouths.get(p);
    if (!row) {
      row = { cell: w.tick === start ? b.massPoints.indexOf(p) + 1 : null, origin: p.policyOrigin,
        contacts: 0, bites: 0, paid: 0, first: null, last: null };
      mouths.set(p, row);
      rows.push(row);
    }
    return row;
  }
  const start = w.tick;
  for (const p of b.massPoints) if (p.nodeType === N.EATER) mouth(p);
  // Count a second chance only when the exact rejected object later pays.
  // An opportunity includes contact at full reserve, even if it paid nothing.
  const rejected = new WeakSet(), consumed = new WeakSet(), recaptured = new WeakSet();
  const intake = { unique: 0, plankton: 0, detritus: 0, lost: 0 };
  const withheld = { contacts: 0, unique: 0, recaptured: 0, self: 0, others: 0, first: null };
  const expected = ordinary?.arm.mouths.find(r => r.cell === cell).first;
  let contact, firstDifference = null, matched = false;
  const hooks = {
    observeFood: {
      sight() {},
      contact(body, p, food) {
        if (body !== b) return;
        const r = mouth(p);
        r.contacts++;
        contact = { tick: w.tick, cell: r.cell, kind: food.detritusEnergy === undefined ? 'plankton' : 'detritus',
          x: food.pos.x, y: food.pos.y, stock: looseStock(food), reserve: b.creatureEnergy, capacity: b.currentMaxEnergy };
      },
      bite(body, p, food, gain) {
        if (rejected.has(food)) {
          if (body === b) {
            if (!recaptured.has(food)) withheld.recaptured++;
            recaptured.add(food);
            withheld.self += gain;
          } else withheld.others += gain;
        }
        if (body !== b) return;
        assert.notEqual(p, blocked);
        const r = mouth(p);
        r.bites++;
        r.paid += gain;
        r.first ??= { contact, gain };
        r.last = w.tick;
        intake[contact.kind] += gain;
        if (!consumed.has(food)) intake.unique++;
        consumed.add(food);
      },
    },
    blockLooseUptake(body, p, food) {
      if (body !== b || p !== blocked) return false;
      assert.ok(p.feedingContact);
      withheld.first ??= contact;
      withheld.contacts++;
      if (!rejected.has(food)) withheld.unique++;
      rejected.add(food);
      if (expected && w.tick === expected.contact.tick && isDeepStrictEqual(contact, expected.contact)) matched = true;
      return true;
    },
    observeExchange(attacker, prey, paid) { if (prey === b) intake.lost += paid; },
  };
  const names = Object.keys(hooks);
  assert.ok(names.every(k => !(k in grid)), 'Use a private replay');
  for (const key of names) Object.defineProperty(grid, key, { value: hooks[key], configurable: true });
  try {
    while (w.tick < until) {
      const living = w.living.has(id), births = w.births;
      await advance(w, !!w.fluid.solver);
      family.step(births);
      if (!living || firstDifference) continue;
      const now = { ...pose(b), alive: w.living.has(id) };
      if (!ordinary) events.set(w.tick, now);
      else {
        const control = ordinary.events.get(w.tick);
        if (Object.keys(now).some(k => now[k] !== control[k])) {
          assert.ok(matched && w.tick >= expected.contact.tick, 'Change before first paid contact');
          firstDifference = { tick: w.tick, ordinary: control, blocked: now };
        }
      }
    }
  } finally { for (const key of names) delete grid[key]; }
  if (expected) assert.ok(matched, 'Missing matched pre-transfer state');
  const delta = counters(b);
  for (const key of Object.keys(delta)) delta[key] -= before[key];
  assert.ok(Math.abs(delta.loose - intake.plankton - intake.detritus) < 1e-8 * Math.max(1, delta.loose));
  const [subject, ...descendants] = family.finish();
  const end = await digest(w);
  if (ordinary && !expected) assert.equal(end, ordinary.arm.end, 'Blocking an unpaid mouth changed the world');
  return { events, arm: { cell, ...subject, ...delta, ...intake, mouths: rows,
    ...(blocked && { withheld, matched, firstDifference }), last: pose(b), descendants, end } };
}

export async function replayMouthUptake({ source, id, cells, ticks, gpu = false, expect, report }) {
  const open = () => readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  const initial = await open();
  let info, ordinary;
  try {
    assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(initial.tick + ticks), 'Invalid horizon');
    assert.equal(!!initial.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    info = { seed: initial.seed, rules: initial.rules, scale: initial.scale, id, start: initial.tick, until: initial.tick + ticks,
      opening: opening(initial, id, cells), initial: await digest(initial) };
    // An independently recorded end hash avoids another full continuation.
    if (!expect) {
      while (initial.tick < info.until) await advance(initial, !!gpu);
      expect = await digest(initial);
    }
  } finally { initial.dispose(); }
  const result = { ...info, reference: expect, arms: [] };
  for (const cell of [null, ...info.opening.selected]) {
    const w = await open();
    try {
      assert.equal(await digest(w), info.initial, 'Opening save changed');
      const row = await branch(w, id, cell, info.until, ordinary);
      if (cell === null) {
        assert.equal(row.arm.end, expect, 'Ordinary continuation diverged');
        ordinary = row;
      }
      result.arms.push(row.arm);
      report?.(row.arm, info);
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'cells', 'ticks', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.ticks) {
    console.error('node scripts/replay-mouth-uptake.mjs --resume WORLD.ngz --id ID --ticks N [--cells 10,5,7,1] [--expect END_DIGEST] [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    const result = await replayMouthUptake({ source: v.resume, id: Number(v.id), cells: v.cells?.split(',').map(Number),
      ticks: Number(v.ticks), gpu: v['native-gpu'] ? await nativeFlowProvider() : false, expect: v.expect,
      report: arm => console.error('Completed', arm.cell === null ? 'ordinary' : 'mouth ' + arm.cell, arm.end) });
    console.log(JSON.stringify(result));
  }
}
