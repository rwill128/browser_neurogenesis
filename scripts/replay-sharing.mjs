// Two identical opening markets, except that one cell loses its stored
// material in the second. Only the first draw is a same-pose comparison.
// Later energy and death follow the entire evolving world in each arm.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { collectionRate, EXCHANGE_RULES, machineryCost, reclaimCapacity } from '../sim-server/public/full-sim/js/classes/recycling.mjs';
import { RENEWAL_RULES } from '../sim-server/public/full-sim/js/classes/renewal.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const sum = (rows, name) => rows.reduce((s, r) => s + r[name], 0);
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b)),
  'Unreconciled draw or cellular balance');

function select(w, id, cell, ticks) {
  assert.ok(w.rules >= EXCHANGE_RULES, 'The save predates shared nutrient draws');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Use a positive tick count');
  const b = w.living.get(id);
  assert.ok(Number.isSafeInteger(id) && b, 'Select a living animal');
  const p = b.massPoints[cell - 1];
  assert.ok(Number.isSafeInteger(cell) && cell >= 1 && p, 'Select a one-based cell');
  assert.ok(p.reclaim > 0, 'The chosen cell has no opening stock');
  return p;
}

function market(w, subject) {
  const f = w.fluid, grid = w.state.spatialGrid;
  const index = p => f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
  const tile = index(subject), perUnit = grid.nutrientExchange.perUnit;
  const rows = new Map(), owners = new Map();
  const opening = new Map(w.population.map(b => [b.id, b.creatureEnergy]));
  let draw;
  const listeners = {
    quoteMaintenance(b, p, depth, pricingNutrient, price) {
      if (index(p) !== tile) return;
      // The metabolism price has a floor. Capture the actual concentration
      // now, before any intervening birth debits and the final shared draw.
      const nutrient = b.nutrientField[tile];
      if (!owners.has(b)) owners.set(b, {
        id: b.id, pose: b.massPoints.map(q => [q.pos.x, q.pos.y, q.radius]),
        energy: [opening.get(b.id)], death: null, cause: null,
      });
      assert.ok(!rows.has(p), 'Duplicate cell bill');
      rows.set(p, { id: b.id, cell: b.massPoints.indexOf(p) + 1, x: p.pos.x, y: p.pos.y,
        type: p.nodeType, depth, nutrient, pricingNutrient, price, trait: b.surfaceGenes.recycling, before: p.reclaim ?? 0 });
    },
    observeDraw(i, available, remaining, demand, share, shared) {
      if (i !== tile) return;
      draw = { tile, perUnit, available, remaining, demand, share, shared };
    },
    observeRecycling(b, p, trait, before, after, dt, fraction, price, charged, raw, share, i,
      renewalMaterial = 0, renewalWork = 0) {
      if (i !== tile) return;
      const r = rows.get(p);
      assert.ok(r && r.id === b.id && r.before === before && r.price === price && r.trait === trait &&
        r.after === undefined && share === draw?.share, 'Delivery did not match the original bill');
      const requested = dt * (1 - fraction), reused = dt * fraction, delivered = requested * share;
      const captured = collectionRate(trait) * (reused + delivered);
      // The fresh request covers basal turnover only. A renewing cell
      // spends extra opening stock and has already paid for that work.
      const available = before - renewalMaterial;
      assert.ok(available + 1e-12 >= reused && renewalMaterial >= 0 && renewalWork >= 0);
      const overflow = Math.max(0, available - reused + captured - reclaimCapacity(trait));
      near(after, available - reused + captured - overflow);
      near(charged, raw / price * ((1 - fraction) * price + fraction + machineryCost(trait)) + renewalWork);
      Object.assign(r, { requested, reused, delivered, unmet: requested - delivered, captured, overflow, after,
        charged: dt * charged, raw: dt * raw,
        ...(w.rules >= RENEWAL_RULES && { renewalMaterial, renewalWork: dt * renewalWork }) });
    },
  };
  const keys = Object.keys(listeners);
  assert.ok(!('expressRecycling' in grid) && keys.every(k => !(k in grid)), 'Use a dedicated replay world');
  async function settle() {
    for (const key of keys) Object.defineProperty(grid, key, { configurable: true, value: listeners[key] });
    try {
      await advance(w, !!f.solver);
    } finally {
      for (const key of keys) delete grid[key];
    }
    assert.ok(draw?.shared && rows.has(subject) && owners.size > 1, 'Choose a tile shared with a different animal');
    const cells = [...rows.values()].sort((a, b) => a.id - b.id || a.cell - b.cell);
    draw.delivered = sum(cells, 'delivered');
    draw.unmet = sum(cells, 'unmet');
    near(draw.demand, sum(cells, 'requested'));
    near(draw.demand, draw.unmet + draw.delivered);
    near(draw.delivered, Math.min(draw.demand, draw.available / perUnit));
    // The plane stores concentration as Float32. Only the final write rounds.
    const left = Math.max(0, draw.available - draw.demand * perUnit);
    assert.equal(draw.remaining, w.state.nutrientField instanceof Float32Array ? Math.fround(left) : left);
    // Whole-body receipts include the other tiles occupied by this animal.
    for (const [b, animal] of owners) animal.firstReceipt = { ...b.lastExchange };
    rows.clear();
    opening.clear();
    return { cells, draw, owners };
  }
  return settle;
}

// Use a disposable world. No observer or intervention continues past
// the first settlement. Keep each initial participant through death only.
export async function followSharing(w, { id, cell, ticks = 1, drain = false }) {
  const subject = select(w, id, cell, ticks);
  const until = w.tick + ticks, removed = drain ? subject.reclaim : 0;
  const settle = market(w, subject);
  if (drain) subject.reclaim = 0;
  const { cells, draw, owners } = await settle();
  const animals = [...owners.values()].sort((a,b) => a.id - b.id);
  for (;;) {
    for (const [b, r] of owners) {
      if (w.living.has(b.id)) r.energy.push(b.creatureEnergy);
      else {
        r.death = w.tick;
        r.cause = b.unstableReason ?? null;
        r.energy.push(null);
        owners.delete(b);
      }
    }
    if (w.tick === until) break;
    await advance(w, !!w.fluid.solver);
  }
  return { removed, draw, cells, animals, end: await digest(w) };
}

function compare({ id, cell, arms: { organic: a, drained: b } }) {
  const poses = arm => arm.animals.map(r => [r.id, r.pose, r.energy[0]]);
  assert.deepEqual(poses(b), poses(a), 'Different participants, opening energies or poses');
  assert.equal(a.draw.tile, b.draw.tile);
  assert.equal(a.draw.available, b.draw.available, 'Different supply at settlement');
  assert.equal(a.cells.length, b.cells.length);
  let neighborDelivery = 0, sameBodyDelivery = 0, focalDelivery = 0, requestIncrease = 0;
  const neighbors = new Map();
  for (let i = 0; i < a.cells.length; i++) {
    const x = a.cells[i], y = b.cells[i];
    for (const k of ['id','cell','type','x','y','depth','nutrient','pricingNutrient','price','trait','raw'])
      assert.equal(x[k], y[k], 'Different opening cell or exposure');
    const delta = x.delivered - y.delivered;
    if (x.id === id && x.cell === cell) {
      assert.equal(x.before, b.removed);
      assert.equal(y.before, 0);
      focalDelivery = delta;
      requestIncrease = y.requested - x.requested;
    } else {
      for (const k of ['before','requested','reused','charged','renewalMaterial','renewalWork'])
        assert.equal(x[k], y[k], 'A nonfocal request changed');
      if (x.id === id) sameBodyDelivery += delta;
      else {
        neighborDelivery += delta;
        neighbors.set(x.id, (neighbors.get(x.id) ?? 0) + delta);
      }
    }
  }
  near(requestIncrease, b.draw.demand - a.draw.demand);
  near(a.draw.delivered - b.draw.delivered, neighborDelivery + sameBodyDelivery + focalDelivery);
  // Delivery differences are intact minus drained. Request increase is
  // the extra fresh demand caused by taking the chosen cell's stock.
  return { requestIncrease, neighborDelivery, sameBodyDelivery, focalDelivery,
    neighbors: Array.from(neighbors, ([id, delivery]) => ({ id, delivery })) };
}

export async function replaySharing({ source, id, cell, ticks = 1, gpu = false, expect }) {
  const report = { id, cell, ticks, arms: {} };
  for (const mode of ['reference', 'organic', 'drained']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      select(w, id, cell, ticks);
      const initial = await digest(w);
      if (mode === 'reference') {
        Object.assign(report, { initial, seed: w.seed, scale: w.scale, rules: w.rules, start: w.tick, until: w.tick + ticks });
        while (w.tick < report.until) await advance(w, gpu);
        report.reference = await digest(w);
        if (expect) assert.equal(report.reference, expect, 'Unexpected reference digest');
      } else {
        assert.equal(initial, report.initial, 'Different starting checkpoint');
        const arm = report.arms[mode] = await followSharing(w, { id, cell, ticks, drain: mode === 'drained' });
        if (mode === 'organic') assert.equal(arm.end, report.reference, 'Observed continuation diverged');
      }
    } finally { w.dispose(); }
  }
  report.effect = compare(report);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'cell', 'ticks', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.cell) {
    console.error('node scripts/replay-sharing.mjs --resume BEFORE.ngz --id ID --cell N [--ticks 1] [--native-gpu] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replaySharing({ source: v.resume, id: Number(v.id), cell: Number(v.cell),
      ticks: Number(v.ticks ?? 1), expect: v.expect, gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
