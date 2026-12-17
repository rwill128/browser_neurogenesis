// Companion stress test. Freeze the SAME learned parameters across speeds.
import assert from 'node:assert/strict';
import config from '../js/config.js';
import { mulberry32 } from '../js/engine/random.mjs';
import { leaf, prepare } from './muscleAssay.mjs';
import { body, child, paired, reversals, run, stat } from './muscleReversal.mjs';

await prepare();
const start = Number(process.argv[2] ?? 3001),
  count = Number(process.argv[3] ?? 64);
const rate = config.LEARNING_RATE;
const dwells = [180, 60, 30, 15, 10];
const rows = [];
for (let i = 0; i < count; i++) {
  const seed = start + i;
  const a = leaf(seed),
    f = leaf(seed),
    train = reversals(seed ^ 0x268e0c99, 16, 75);
  run(a, train, 0.65, seed ^ 0x6fc97f6b, rate);
  run(f, train, 0.65, seed ^ 0x6fc97f6b, 0);
  const offset = 0.4 + 0.5 * mulberry32(seed ^ 0xd1f593b9)();
  const row = { seed, offset };
  for (const dwell of dwells) {
    const seq = reversals(seed ^ 0xa03658ac, 360 / dwell, dwell);
    function score(make, mode) {
      const measure = (s) => run(make(), s, offset, seed ^ 0xe16fba83, 0, mode);
      const { net, lit, photo, hold, work, response } = paired(
        measure(seq),
        measure(seq.map((x) => -x)),
      );
      return { net, lit, photo, hold, work, response };
    }
    const adult = score(() => body(seed, a));
    const frozen = score(() => body(seed, f));
    const inherited = score(() => child(seed, a));
    const innate = score(() => child(seed, f));
    const blind = score(() => body(seed, a), 'blind');
    assert.equal(blind.lit, 0.5);
    row[dwell] = { adult, frozen, inherited, innate, blind, seq };
  }
  rows.push(row);
}
const summary = {};
for (const dwell of dwells) {
  const trials = rows.map((row) => row[dwell]);
  const stats = (fn) => stat(trials.map(fn));
  summary[dwell] = {
    net: stats((t) => t.adult.net),
    lit: stats((t) => t.adult.lit),
    gain: stats((t) => t.adult.net - t.frozen.net),
    overPassive: stats((t) => t.adult.photo - t.blind.photo - t.adult.hold - t.adult.work),
    response: stats((t) => t.adult.response),
    childGain: stats((t) => t.inherited.net - t.innate.net),
    childLit: stats((t) => t.inherited.lit),
  };
}
console.log(JSON.stringify({ start, count, dwells, summary, rows }));
