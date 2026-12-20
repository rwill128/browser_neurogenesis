// Observe every cell that grows ahead of a blocked bud. Track identity
// through compaction and include deaths and cells that never feed or fire.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { nodeNames } from '../sim-server/public/observatory/tissues.mjs';
import { lastCellMeal } from '../sim-server/public/full-sim/js/classes/uptake.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const [keys, ...worlds] = (await readFile(new URL('../docs/data/bud-order.csv', import.meta.url), 'utf8'))
  .trim()
  .split('\n')
  .map((s) => s.split(','));
const gpu = await nativeFlowProvider();
const output = [];
for (const line of worlds) {
  const row = Object.fromEntries(keys.map((k, i) => [k, k === 'hash' ? line[i] : Number(line[i])]));
  const { seed, scale, rules, ticks, hash } = row;
  if (rules !== 145 || (process.argv[2] && process.argv[2] !== '--csv' && seed !== +process.argv[2])) continue;
  const w = await createBasin({ seed, scale, rules, habitat: 'archipelago', gpu });
  try {
    const grid = w.state.spatialGrid;
    const observed = new Map(),
      cells = [];
    for (const key of ['observeBud', 'observeRecoil']) assert.ok(!(key in grid));
    Object.defineProperties(grid, {
      observeBud: {
        value(b, { point: p }, active, program, index) {
          if (!index) return;
          const record = {
            seed,
            scale,
            id: b.id,
            birth: b.observation.tick,
            start: w.tick,
            cell: b.massPoints.indexOf(p) + 1,
            role: nodeNames[p.nodeType],
            waiting: nodeNames[program.pending[0].point.nodeType],
            last: ticks,
            status: 'present',
            firstMeal: 0,
            plankton: 0,
            remains: 0,
            seeds: 0,
            prey: 0,
            firstPush: 0,
            pushes: 0,
            impulse: 0,
            controllerTicks: 0,
            wiredTicks: 0,
            commandedTicks: 0,
          };
          cells.push(record);
          observed.set(p, { b, record });
        },
      },
      observeRecoil: {
        value(body, p, x, y) {
          const observation = observed.get(p);
          if (!observation || !(x || y)) return;
          const { record, b } = observation;
          assert.equal(b, body);
          assert.ok(p.nodeType === N.JET || p.nodeType === N.SWIMMER);
          record.firstPush ||= w.tick;
          record.pushes++;
          record.impulse += Math.hypot(x, y);
        },
      },
    });
    while (w.tick < ticks) {
      await advance(w, true);
      assert.equal(grid.surfaceTick, w.tick);
      for (const [p, { record, b }] of observed) {
        // Separate a missing controller or output from a weak stroke.
        // These are end-of-tick states, including a command held between draws.
        if (p.nodeType === N.JET || p.nodeType === N.SWIMMER) {
          const nd = b.brain?.brainNode?.neuronData;
          const jet = p.nodeType === N.JET;
          const port = p.policyOrigin + '/' + p.nodeType + (jet ? '/JET/0' : '/SWIMMER/0');
          if (nd) record.controllerTicks++;
          if (nd?.policyLayout?.outputs.includes(port)) record.wiredTicks++;
          if ((jet ? p.currentExertionLevel : p.swimmerActuation?.magnitude) > 0) record.commandedTicks++;
        }
        const meal = lastCellMeal(p);
        if (meal?.tick === w.tick) {
          record.firstMeal ||= w.tick;
          for (const k of ['plankton', 'remains', 'seeds', 'prey']) record[k] += meal[k];
        }
        if (w.living.get(b.id) !== b || !b.massPoints.includes(p)) {
          record.status = w.living.get(b.id) === b ? 'shed' : 'death';
          record.last = w.tick;
          observed.delete(p);
        }
      }
    }
    assert.equal(await digest(w), hash);
    assert.equal(new Set([...observed.values()].map((x) => x.b)).size, row.matches);
    if (process.argv[2] === '--csv') output.push(...cells);
    else console.log(JSON.stringify({ seed, hash, cells }));
  } finally {
    w.dispose();
  }
}
if (output.length) {
  console.log(Object.keys(output[0]).join(','));
  for (const row of output) console.log(Object.values(row).join(','));
}
