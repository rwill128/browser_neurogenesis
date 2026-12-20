#!/usr/bin/env node
// Measure complete native worlds with the same starting population and
// aging history. Saving, hashing and restoring are outside the timed region.
import assert from 'node:assert/strict';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { digest, advance } from './replay-world.mjs';
import { RENEWAL_RULES } from '../sim-server/public/full-sim/js/classes/renewal.mjs';

const file = process.argv[2];
if (!file) throw new Error('Use node scripts/bench-renewal.mjs NATIVE-WORLD.ngz');
const gpu = await nativeFlowProvider();
const expected = [], all = [[], []];
const block = 10, warmup = 60, measure = 440;

function stats(samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const n = sorted.length;
  return {
    ticks: n,
    meanMs: sorted.reduce((sum, x) => sum + x, 0) / n,
    medianMs: (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2,
    p95Ms: sorted[Math.ceil(.95 * n) - 1],
  };
}

for (let repeat = 0; repeat < 3; repeat++) {
  const pair = [], times = [[], []];
  try {
    for (let i = 0; i < 2; i++) {
      const w = await readWorld(file, undefined, { gpu });
      pair.push(w);
      assert.ok(w.fluid.solver && w.rules >= RENEWAL_RULES, 'Expected native WebGPU with cell renewal');
    }
    assert.equal(await digest(pair[0]), await digest(pair[1]));
    // Reverse the order for each block and each replicate. Previously
    // paid wear reductions remain in both copies after the warmup.
    for (let t = 0; t < warmup + measure; t += block) {
      if (t === warmup)
        Object.defineProperty(pair[1].state.spatialGrid, 'expressRenewal', { value: () => 0 });
      for (const i of (repeat + t / block) % 2 ? [1, 0] : [0, 1]) {
        for (let n = 0; n < block; n++) {
          const start = performance.now();
          await advance(pair[i], true);
          const elapsed = performance.now() - start;
          if (t >= warmup) {
            times[i].push(elapsed);
            all[i].push(elapsed);
          }
        }
      }
    }
    for (const [i, w] of pair.entries()) {
      const hash = await digest(w);
      expected[i] ??= hash;
      assert.equal(hash, expected[i], 'A repeat had a different outcome');
      console.log(JSON.stringify({ repeat, renewal: i === 0, tick: w.tick, living: w.population.length,
        ...stats(times[i]), hash }));
    }
  } finally {
    for (const w of pair) w.dispose();
  }
}
console.log(JSON.stringify({ enabled: stats(all[0]), disabled: stats(all[1]) }));
