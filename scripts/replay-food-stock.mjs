// Reprice one intact plankton grain at the nutrient level of the actual
// encounter. Both continuations retain normal digestion, physics and learning.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { PLANKTON_RULES } from '../sim-server/public/full-sim/js/classes/plankton.mjs';
import { FOOD_YIELD } from '../sim-server/public/full-sim/js/classes/provisions.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

function intact(w, key) {
  const matches = w.state.particles.filter(p => p.walkKey === key);
  assert.equal(matches.length, 1, 'Expected one unique grain with this walkKey');
  const [p] = matches;
  assert.ok(!p.isEaten && p.life > 0 && p.foodFraction === undefined &&
    p.detritusEnergy === undefined && Number.isFinite(p.planktonEnergy), 'Expected intact plankton');
  return p;
}

// Include both parents of admitted seedlings, even after a parent's death.
// Later generations count only along chains of births inside this window.
function admissions(w, family, descendants) {
  for (const b of w.population) {
    if (b.observation.tick !== w.tick) continue;
    const mother = b.parentBodyId, donor = b.pollenParentId ?? null;
    const distance = Math.min(family.get(mother) ?? Infinity, family.get(donor) ?? Infinity) + 1;
    if (!Number.isFinite(distance)) continue;
    family.set(b.id, distance);
    descendants.push({ id: b.id, tick: w.tick, mother, donor, distance });
  }
}

async function follow(w, { id, key, at, until, cell, gpu }, ordinary) {
  assert.ok(w.rules >= PLANKTON_RULES, 'The save predates plankton stock');
  assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
  assert.ok(w.tick < at && at <= until, 'Choose a contact after the save and within the replay');
  const b = w.living.get(id), grain = intact(w, key);
  assert.ok(b, 'Subject must be alive at the save');
  const f = w.fluid, grid = w.state.spatialGrid;
  const index = pos => f.IX(Math.floor(pos.x / f.scaleX), Math.floor(pos.y / f.scaleY));
  const family = new Map([[id, 0]]);
  const row = { initial: await digest(w), born: b.observation.tick, death: null, meals: [], descendants: [] };
  if (ordinary) assert.equal(row.initial, ordinary.initial, 'Different starting checkpoint');
  const opening = { eating: b.energyGainedFromEating, seeds: b.observation.seedIntake ?? 0,
    prey: b.energyGainedFromPredation, light: b.energyGainedFromPhotosynthesis };
  let births = w.births, loose = 0;
  function bite(body, mouth, p, amount) {
    if (p !== grain && body !== b) return;
    const slot = body.massPoints.indexOf(mouth) + 1;
    if (p === grain) {
      assert.ok(!row.contact && body === b && w.tick === at && slot > 0, 'Unexpected grain recipient or tick');
      if (cell !== undefined) assert.equal(slot, cell, 'Different mouth than requested');
      assert.ok(p.isEaten && p.life === 0, 'The intended mouth must finish the untouched grain');
      const { x, y } = p.pos;
      row.contact = { tick: w.tick, id: body.id, key: p.walkKey, cell: slot, x, y,
        nutrient: w.state.nutrientField[index(p.pos)], depth: f.depthField[index(mouth.pos)] };
      if (ordinary) assert.deepEqual(row.contact, ordinary.contact, 'The physical contact changed');
      row.paid = amount;
    }
    loose += amount;
    row.meals.push({ tick: w.tick, cell: slot, key: p.walkKey, amount, gone: p.isEaten });
  }
  assert.ok(!('observeFood' in grid), 'Food observer already active');
  Object.defineProperty(grid, 'observeFood', { configurable: true, value: { sight() {}, bite } });
  try {
    while (w.tick < until) {
      if (w.tick === at - 1) {
        assert.ok(intact(w, key) === grain, 'The original grain disappeared');
        row.before = await digest(w);
        if (ordinary) {
          assert.equal(row.before, ordinary.before, 'Divergence before contact');
          // A terrain refresh can occur within this tick. Use the ordinary
          // bite's measured value and verify it again at the matched bite.
          grain.planktonEnergy = FOOD_YIELD * Math.max(.1, Math.min(2, ordinary.contact.nutrient));
        }
        row.stock = grain.planktonEnergy;
      }
      await advance(w, gpu);
      if (w.tick === at) assert.ok(row.contact && !w.state.particles.includes(grain), 'No complete bite at the requested tick');
      if (!w.living.has(id)) row.death ??= w.tick;
      if (w.births !== births) admissions(w, family, row.descendants);
      births = w.births;
    }
  } finally { delete grid.observeFood; }
  const seeds = (b.observation.seedIntake ?? 0) - opening.seeds;
  const eating = b.energyGainedFromEating - opening.eating;
  assert.ok(Math.abs(eating - seeds - loose) <= 1e-8 * Math.max(1, eating), 'Unreconciled meal receipts');
  row.gross = { loose, seeds, prey: b.energyGainedFromPredation - opening.prey,
    light: b.energyGainedFromPhotosynthesis - opening.light };
  row.observedAge = (row.death ?? until) - row.born;
  row.finalReserve = row.death === null ? b.creatureEnergy : null;
  row.end = await digest(w);
  return row;
}

export async function replayFoodStock(options) {
  const { source, id, key, at, until, cell, gpu = false, expect } = options;
  assert.ok([id, key, at, until].every(n => Number.isSafeInteger(n) && n >= 0) &&
    (cell === undefined || (Number.isSafeInteger(cell) && cell > 0)), 'Use valid integer IDs, key, ticks and one-based cell');
  const result = { id, key, at, until, arms: {} };
  for (const arm of ['asBorn', 'local']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      Object.assign(result, { seed: w.seed, scale: w.scale, rules: w.rules, start: w.tick });
      const row = result.arms[arm] = await follow(w, options, result.arms.asBorn);
      if (arm === 'asBorn' && expect) assert.equal(row.end, expect, 'Ordinary replay disagrees with expected digest');
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'key', 'at', 'until', 'cell', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.key || !v.at || !v.until) {
    console.error('node scripts/replay-food-stock.mjs --resume BEFORE.ngz --id BODY --key WALK_KEY --at BITE_TICK --until END_TICK [--cell ONE_BASED --expect NORMAL_DIGEST --native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayFoodStock({ source: v.resume, id: Number(v.id), key: Number(v.key),
      at: Number(v.at), until: Number(v.until), cell: v.cell === undefined ? undefined : Number(v.cell),
      expect: v.expect, gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
