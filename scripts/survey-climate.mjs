#!/usr/bin/env node
// Emit the bank census used in docs/REGIONAL-CLIMATE.md. Chrome owns the
// full world, including off-camera physics. Optionally save the last census
// as a resumable checkpoint for isolated bank replays.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { EPOCH_RULES, REGIONAL_RULES } from '../sim-server/public/observatory/epochs.mjs';
import { browserScales } from '../sim-server/public/observatory/dimensions.mjs';

const { values } = parseArgs({ options: {
  seed: { type: 'string', default: '3396761542' },
  scale: { type: 'string', default: '8' },
  ticks: { type: 'string', default: '26000' },
  synchronized: { type: 'boolean' },
  'save-to': { type: 'string' },
} });
const seed = Number(values.seed), scale = Number(values.scale), ticks = Number(values.ticks);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff ||
    !browserScales('archipelago').includes(scale) || !Number.isSafeInteger(ticks) || ticks <= 0 || ticks % 500)
  throw new Error('Choose an unsigned 32-bit seed, a browser Archipelago scale and a positive multiple of 500 ticks.');

const rules = values.synchronized ? EPOCH_RULES : REGIONAL_RULES;
const host = await startChrome({ rules, seed, scale, controller: 'adaptive', habitat: 'archipelago' }, {
  async intervene(w, steps) {
    const banks = w.referenceBanks;
    const at = b => {
      const { x, y } = b.observation.path;
      return banks.bankAt(x, y);
    };
    if (w.tick === 0 && steps === 0) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw new Error('Three workers required.');
    }
    const counts = Array(banks.count + 1).fill(0), local = counts.slice();
    for (let i = 0; i < steps; i++) {
      const prior = w.births;
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw new Error('WebGPU device lost.');
      if (w.births === prior) continue;
      // Snapshot after admissions. A count here requires the parent to
      // survive this tick. Seed sprouts are excluded, even if both parents
      // are present. The in-app establishment test adds a prior-tick check.
      let found = 0;
      for (const b of w.population) {
        if (b.observation.tick !== w.tick) continue;
        found++;
        const parent = w.living.get(b.parentBodyId);
        if (parent && b.pollenParentId == null && at(parent) === at(b)) local[at(b)]++;
      }
      if (found !== w.births - prior) throw new Error('Missed an admission at tick ' + w.tick);
    }
    let cells = 0;
    for (const b of w.population) {
      counts[at(b)]++;
      cells += b.massPoints.length;
    }
    return [w.rules, w.tick, w.population.length, cells, w.births, w.deaths, ...counts, ...local];
  },
});
try {
  for (let tick = 0; tick <= ticks; tick += 500) {
    const row = await host.intervene(tick ? 500 : 0);
    if (tick === 0) {
      const names = Array.from({ length: (row.length - 6) / 2 }, (_, i) => i ? 'bank' + i : 'outside');
      console.log(['rules', 'tick', 'living', 'live_cells', 'births', 'deaths',
        ...names, ...names.map(name => name + '_local_direct_500t')].join(','));
    }
    console.log(row.join(','));
  }
  if (values['save-to']) {
    const { checkpointWriter } = await import('./run-world.mjs');
    const save = checkpointWriter(values['save-to'], 1, 'browser', host.stream);
    const { file } = await save({ tick: ticks });
    console.error('Saved', file);
  }
} finally {
  await host.dispose();
}
