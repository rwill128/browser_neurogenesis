// Is the body-plan constructor intrinsically biased toward tiny frames?
// Each founder contributes one direct descendant each generation. Only
// constructor mutations and its own structural checks run. No ecology,
// brood costs, sexual inheritance, placement, postnatal growth or aging.
// This measures possible inherited frames, never survival or fertility.
// From the repo root: node scripts/neutral-frames.mjs 150 1321 82
import assert from 'node:assert/strict';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { SoftBody } from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import { withRandomSource } from '../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';

const [rules = 150, seed = 1321, generations = 82] = process.argv.slice(2).map(Number);
assert([rules, seed, generations].every(Number.isSafeInteger) && generations > 0);
const w = await createBasin({ seed, rules, habitat: 'archipelago', scale: 4, controller: 'adaptive', gpu: false });
const cohort = w.population.slice();
const history = [];
const changes = { larger: 0, smaller: 0, same: 0, gainedCells: 0, lostCells: 0 };
const count = b => b.blueprintPoints.length;

function sample(generation) {
  const sizes = cohort.map(count).sort((a, b) => a - b);
  const q = fraction => sizes[Math.floor(fraction * sizes.length)];
  history.push({
    generation, n: sizes.length, mean: sizes.reduce((a, b) => a + b, 0) / sizes.length,
    min: sizes[0], q25: q(.25), median: q(.5), q75: q(.75), max: sizes.at(-1),
    atMostFour: sizes.filter(n => n <= 4).length, atLeastEight: sizes.filter(n => n >= 8).length,
  });
}

try {
  sample(0);
  for (let g = 1; g <= generations; g++) {
    for (let i = 0; i < cohort.length; i++) {
      const parent = cohort[i], id = g * 10000 + i;
      const child = withRandomSource(mulberry32(id), () => new SoftBody(id, 300, 220, parent));
      assert.ok(child._evaluateBlueprintViability().ok, 'Invalid child in generation ' + g + ', slot ' + i);
      const delta = count(child) - count(parent);
      changes.gainedCells += Math.max(0, delta);
      changes.lostCells += Math.max(0, -delta);
      changes[delta > 0 ? 'larger' : delta < 0 ? 'smaller' : 'same']++;
      cohort[i] = child;
    }
    if (g === 1 || g % 20 === 0 || g === generations) sample(g);
  }
  console.log(JSON.stringify({ rules, seed, generations, history, changes }, null, 2));
} finally {
  w.dispose();
}
