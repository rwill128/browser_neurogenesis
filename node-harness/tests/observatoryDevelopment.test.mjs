import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 7) {
  const w = await createBasin({ gpu: false, seed: 1321, rules });
  t.after(() => w.dispose());
  return w;
}

test('the initial schedule spans one expected cell lifetime and remains mutable', async t => {
  const { population } = await basin(t);
  const lifetime = Math.floor((config.NODE_MAX_AGE_TICKS_MIN + config.NODE_MAX_AGE_TICKS_MAX) / 2);
  for (const b of population) {
    const g = b.growthGenome;
    assert.ok(g.growthStages.length > 1);
    assert.equal(g.growthStages.at(-1).endAgeTicks, lifetime);
    for (const stage of g.growthStages) {
      assert.ok(stage.startAgeTicks < config.NODE_MAX_AGE_TICKS_MIN);
      assert.equal(b._resolveGrowthProfileForAge(g, stage.startAgeTicks), stage.profile);
      assert.equal(b._resolveGrowthProfileForAge(g, stage.endAgeTicks), stage.profile);
    }
    assert.equal(b._resolveGrowthProfileForAge(g, lifetime + 1), g);
  }
  const b = population[0];
  const germline = structuredClone(b.growthGenome);
  germline.growthStages.at(-1).endAgeTicks += 200;
  const inherited = b._sanitizeGrowthGenome(germline);
  assert.equal(b._resolveGrowthProfileForAge(inherited, lifetime + 100), inherited.growthStages.at(-1).profile);
});

test('untargeted instructions preserve tissue weights through inheritance, execution and patching', async t => {
  const { population: [b] } = await basin(t);
  for (const value of [undefined, null, 10, -1, 1.5, 0, 9]) {
    const raw = { ...b.growthGenome, growthProgram: [{ op: 'GROW', newNodeType: value, anchorNodeType: value }] };
    const g = b._sanitizeGrowthGenome(b._sanitizeGrowthGenome(raw));
    const { growPatch } = b._executeGrowthProgramStep(g, 1);
    const target = value === 0 || value === 9 ? value : null;
    assert.equal(growPatch.newNodeType, target);
    assert.equal(growPatch.anchorNodeType, target);
    const adjusted = b._applyGrowthInstructionPatch(g, growPatch);
    for (const key of ['newNodeTypeWeights', 'anchorNodeTypeWeights']) {
      const expected = g[key].map(e => e.weight * (target === null ? 1 : e.nodeType === target ? 3 : 0.6));
      assert.deepEqual(adjusted[key].map(e => e.weight), expected);
    }
  }
});

test('a full world permits paid growth, mirrored cells consume plan slots, and energy still gates growth', async t => {
  const { population } = await basin(t);
  const n = population.length;
  // Only the global count changes. No additional body is placed near a test subject.
  population.length = config.CREATURE_POPULATION_CEILING;
  let paid = 0, paired = 0;
  withRandomSource(mulberry32(127), () => {
    for (let i = 0; i < n; ++i) {
      const b = population[i];
      const before = b.massPoints.length;
      const g = b.growthGenome;
      g.growthStages = [];
      g.growthProgram = [{ op: 'GROW' }];
      g.growthChancePerTick = 1;
      g.growthPlan = { branchDepthCap: 8, symmetryMode: 'bilateral', symmetryCoupling: 1 };
      g.nodesPerGrowthWeights = [{ count: 2, weight: 1 }];
      b.growthCooldownRemaining = 0;
      b.creatureEnergy = 0;
      assert.equal(b._attemptGrowthStep(1 / 60), false);
      assert.equal(b.growthSuppressedByEnergy, 1);
      const energy = b.creatureEnergy = b.currentMaxEnergy;
      if (b._attemptGrowthStep(1 / 60)) {
        paid++;
        assert.ok(b.totalGrowthEnergySpent > 0);
        assert.equal(b.creatureEnergy, energy - b.totalGrowthEnergySpent);
        assert.ok(b.massPoints.length <= Math.min(before + 2, config.GROWTH_MAX_POINTS_PER_CREATURE));
        if (b.massPoints.length === before + 2) paired++;
      }
      assert.equal(b.growthSuppressedByPopulation, 0);
    }
  });
  assert.ok(paid > 0 && paired > 0);
});

test('neither program length nor opcode novelty supplies energy', async t => {
  const { population: [b] } = await basin(t);
  const budget = score => {
    b.creatureEnergy = b.currentMaxEnergy * 0.5;
    b.growthProgramNoveltyScore = score;
    b._updateEnergyBudget(1 / 60, null, null, null);
    return b.creatureEnergy;
  };
  assert.equal(budget(1), budget(0));
});

test('older worlds keep their original schedule, implicit fang bias and population gate', async t => {
  const { population } = await basin(t, 6);
  const b = population[0];
  assert.equal(b.growthGenome.growthStages.at(-1).endAgeTicks, 10000);
  const { growPatch } = b._executeGrowthProgramStep(b.growthGenome, 1);
  assert.equal(growPatch.newNodeType, 0);
  assert.equal(growPatch.anchorNodeType, 0);
  b.growthProgramState.ip = 0;
  population.length = config.CREATURE_POPULATION_CEILING;
  b.growthCooldownRemaining = 0;
  b.creatureEnergy = b.currentMaxEnergy;
  assert.equal(b._attemptGrowthStep(1 / 60), false);
  assert.equal(b.growthSuppressedByPopulation, 1);
});
