#!/usr/bin/env node
// Observe whole paid builds, including buds that never enter the mesh.
// The world owns the living tissue. This ledger keeps only scalar data and
// weak references, so a long run can release dead bodies and their brains.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { inspectArms } from '../sim-server/public/observatory/frameArms.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

export function observeBuilds(w, select = () => true) {
  const grid = w.state.spatialGrid,
    byItem = new WeakMap(),
    byProgram = new WeakMap(),
    rows = [];
  const callbacks = {
    observeBud(b, item, active, program, index) {
      if (!select(b)) return;
      let row = byProgram.get(program);
      if (!row) {
        // At first placement the whole proposal is present, in paid order.
        // Do not enroll a partly built program already running at a restore.
        if (b.maturation === program) return;
        assert.equal(index, 0);
        row = {
          id: b.id,
          tick: w.tick,
          born: b.observation.tick,
          parent: b.parentBodyId,
          perCell: program.perCell,
          cells: program.pending.map((bud, slot) => {
            const cell = { slot, role: bud.point.nodeType, origin: bud.point.policyOrigin };
            byItem.set(bud, cell);
            return cell;
          }),
        };
        rows.push(row);
        byProgram.set(program, row);
      }
      const cell = byItem.get(item);
      assert.ok(cell && !cell.end);
      cell.end = 'emerged';
      cell.tick = w.tick;
      if (index) cell.passed = byItem.get(program.pending[0]).slot;
    },
    observeBudWait(b, item, state) {
      const cell = byItem.get(item);
      if (!cell) return;
      assert.ok(!cell.end);
      if (state === 'blocked') cell.blocked ??= w.tick;
      else {
        cell.end = state;
        cell.tick = w.tick;
      }
    },
  };
  for (const [name, value] of Object.entries(callbacks)) {
    assert.ok(!(name in grid));
    Object.defineProperty(grid, name, { value, configurable: true });
  }
  return {
    rows,
    close() {
      for (const name of Object.keys(callbacks)) delete grid[name];
      for (const row of rows)
        for (const c of row.cells)
          if (!c.end) {
            const b = w.living.get(row.id);
            if (b) assert.ok(b.maturation?.pending.some((item) => byItem.get(item) === c));
            c.end = b ? 'pending' : 'death';
          }
    },
  };
}

export function summarizeBuilds(rows) {
  const totals = {
    builds: rows.length,
    ordered: 0,
    emerged: 0,
    expired: 0,
    unsupported: 0,
    death: 0,
    pending: 0,
    passed: 0,
    blocked: 0,
    returned: 0,
    allPlaced: 0,
  };
  for (const row of rows) {
    totals.ordered += row.cells.length;
    if (row.cells.every((c) => c.end === 'emerged')) totals.allPlaced++;
    const passed = new Set();
    for (const c of row.cells) {
      assert.ok(['emerged', 'expired', 'unsupported', 'death', 'pending'].includes(c.end));
      totals[c.end]++;
      if (c.blocked !== undefined) totals.blocked++;
      if (c.passed !== undefined) passed.add(c.passed);
    }
    totals.passed += passed.size;
    totals.returned += [...passed].filter((slot) => row.cells[slot].end === 'emerged').length;
  }
  return totals;
}
async function main() {
  const { values: v } = parseArgs({
    options: {
      seed: { type: 'string' },
      scale: { type: 'string' },
      ticks: { type: 'string' },
      rules: { type: 'string' },
      'native-gpu': { type: 'boolean' },
      events: { type: 'boolean' },
      expect: { type: 'string' },
    },
  });
  const seed = Number(v.seed ?? 1321),
    scale = Number(v.scale ?? 4),
    ticks = Number(v.ticks ?? 6500),
    rules = Number(v.rules ?? CURRENT_RULES),
    native = !!v['native-gpu'];
  assert.ok(
    Number.isSafeInteger(ticks) &&
      ticks > 0 &&
      Number.isSafeInteger(seed) &&
      seed >= 0 &&
      seed <= 0xffffffff &&
      rules >= 143,
  );
  const w = await createBasin({
    seed,
    scale,
    rules,
    habitat: 'archipelago',
    gpu: native ? await nativeFlowProvider() : false,
  });
  try {
    const observer = observeBuilds(w);
    while (w.tick < ticks) await advance(w, native);
    observer.close();
    const hash = await digest(w);
    if (v.expect) assert.equal(hash, v.expect);
    const grown = w.population.reduce(
      (n, b) => n + b.massPoints.filter((p) => p.policyOrigin?.startsWith('dev/')).length,
      0,
    );
    const summary = {
      seed,
      scale,
      rules,
      ticks,
      living: w.population.length,
      births: w.births,
      grown,
      linked: w.population.filter((b) => (inspectArms(b)?.linked ?? 0) >= 2).length,
      matches: w.population.filter((b) =>
        b.massPoints.some((p) => !p.detached && p.deferredRole !== undefined),
      ).length,
      ...summarizeBuilds(observer.rows),
      hash,
    };
    console.log(JSON.stringify(v.events ? { ...summary, rows: observer.rows } : summary));
  } finally {
    w.dispose();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
