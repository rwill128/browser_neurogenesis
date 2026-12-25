// One generation from the same 4× Tidelands founders on either side of
// rules 185 or 223 (--low-mutation). Force opportunities to reproduce, leaving admission, mutation
// and viability checks in place. Each parent contributes at most one pair.
import assert from 'node:assert/strict';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';
import { isThorn } from '../sim-server/public/full-sim/js/classes/weaponGenes.mjs';

const low = process.argv.includes('--low-mutation');
const [oldRules,newRules,oldRate,newRate] = low ? [222,223,75,10] : [184,185,80,75];

function plan(body) {
  const cells = body.blueprintPoints.map(p => [isThorn(p) ? 'thorn' : p.nodeType, p.relX, p.relY, p.radius]);
  const joints = body.blueprintSprings.map(({ p1Index: a, p2Index: b }) => [Math.min(a,b), Math.max(a,b)]).sort();
  return JSON.stringify([cells, joints]);
}

async function cohort(seed, rules) {
  const world = await createBasin({ seed, rules, gpu:false, habitat:'tidelands', scale:4,
    ...(low ? {controller:'genetic', ...launchFeatures(undefined,undefined,rules)} : {controller:'adaptive'}) });
  try {
    assert.equal(world.controls.mutation, rules === oldRules ? oldRate : newRate);
    const founders = new Map(world.population.map(b => [b.id, plan(b)]));
    for (const b of world.population) {
      b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
      b.creatureEnergy = b.currentMaxEnergy;
      b.canReproduce = true;
    }
    world.state.lightField.fill(1);
    world.state.nutrientField.fill(1);
    world.step();
    const copies = new Map();
    for (const b of world.population) {
      if (b.generation !== 1 || b.pollenParentId != null || copies.has(b.parentBodyId)) continue;
      copies.set(b.parentBodyId, founders.get(b.parentBodyId) === plan(b));
    }
    return { founders, copies };
  } finally {
    world.dispose();
  }
}

const totals = { matched:0, [`copiesAt${oldRate}`]:0, [`copiesAt${newRate}`]:0, more:0, fewer:0, tied:0 };
for (let seed = 1321; seed <= 1352; ++seed) {
  const before = await cohort(seed, oldRules);
  const after = await cohort(seed, newRules);
  assert.deepEqual(before.founders, after.founders);
  let change = 0;
  for (const [id, a] of before.copies) {
    if (!after.copies.has(id)) continue;
    const b = after.copies.get(id);
    totals.matched++;
    totals[`copiesAt${oldRate}`] += Number(a);
    totals[`copiesAt${newRate}`] += Number(b);
    change += Number(b) - Number(a);
  }
  totals[change > 0 ? 'more' : change < 0 ? 'fewer' : 'tied']++;
}
console.log(JSON.stringify(totals));
