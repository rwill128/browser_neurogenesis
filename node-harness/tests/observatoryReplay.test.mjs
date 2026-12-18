import test from 'node:test';
import assert from 'node:assert/strict';
import { runBasin } from '../replayBasin.mjs';

// Run the real habitat through births, deaths and inheritance. Keep the test
// independent of precise population counts so ecological tuning remains possible.
test('a seeded CPU basin replays the same organisms, lineage totals and environmental fields', async () => {
  // Keep this on current rules and allow time for a complete juvenile period.
  const settings = { habitat: 'basin', seed: 1321, steps: 2400 };
  const first = await runBasin(settings);
  const last = first.at(-1);
  assert.ok(last.births > 0 && last.deaths > 0);
  assert.ok(last.maxGeneration > 0 && last.roots <= first[0].roots);
  assert.equal(last.alive, first[0].alive + last.births - last.deaths);
  assert.deepEqual(await runBasin(settings), first);
});
