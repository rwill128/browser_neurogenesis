import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

test('founder stage weights are private and draw from the original base in order', (t) => {
  const settings = {
    EVOLUTION_RULES: 50,
    NODE_MAX_AGE_TICKS_MIN: 1160,
    NODE_MAX_AGE_TICKS_MAX: 1610,
    GROWTH_STAGE_GENETICS_ENABLED: true,
    GROWTH_STAGE_COUNT_MIN: 3,
    GROWTH_STAGE_COUNT_MAX: 3,
  };
  const before = Object.fromEntries(Object.keys(settings).map((k) => [k, config[k]]));
  t.after(() => Object.assign(config, before));
  Object.assign(config, settings);
  const keys = [
    'nodesPerGrowthWeights',
    'newNodeTypeWeights',
    'anchorNodeTypeWeights',
    'anchorEdgeNodePairWeights',
    'distanceRangeWeights',
    'edgeTypeWeights',
  ];
  const body = Object.create(SoftBody.prototype);
  const rng = mulberry32(7319);
  const genome = withRandomSource(rng, () => body._createRandomGrowthGenome());
  assert.equal(genome.growthStages.length, 3);

  // Replay the original draw stream on the raw base, before normalization.
  const reference = mulberry32(7319);
  config.GROWTH_STAGE_GENETICS_ENABLED = false;
  const raw = Object.create(SoftBody.prototype);
  raw._sanitizeGrowthGenome = (value) => value;
  const base = withRandomSource(reference, () => raw._createRandomGrowthGenome());
  config.GROWTH_STAGE_GENETICS_ENABLED = true;
  reference(); // stage count, even when the range is fixed
  const stages = genome.growthStages.map(({ startAgeTicks, endAgeTicks }) => {
    const profile = JSON.parse(JSON.stringify(base));
    for (const key of keys) {
      for (const entry of profile[key]) entry.weight *= 0.4 + reference() * 1.6;
    }
    profile.growthChancePerTick *= 0.6 + reference() * 1.2;
    profile.minEnergyRatioToGrow *= 0.7 + reference() * 0.6;
    return { startAgeTicks, endAgeTicks, profile };
  });
  assert.equal(rng.getState(), reference.getState());
  // The same clamp is applied by the sanitizer for each valid positive value.
  assert.deepEqual(genome, body._sanitizeGrowthGenome({ ...base, growthStages: stages }));
  for (const key of keys) {
    const lists = [genome[key], ...genome.growthStages.map((stage) => stage.profile[key])];
    assert.equal(new Set(lists).size, lists.length);
    const entries = lists.flat();
    assert.equal(new Set(entries).size, entries.length);
  }
});
