import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import config from '../../sim-server/public/full-sim/js/config.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { compactGrowth } from '../../sim-server/public/full-sim/js/classes/growthPairs.mjs';

function mutate(parent, seed, reference) {
  const body = Object.create(SoftBody.prototype);
  const rng = mulberry32(seed);
  if (reference) {
    // The original child used a full JSON copy after the first normalization.
    body._sanitizeGrowthGenome = (raw) => {
      delete body._sanitizeGrowthGenome;
      return JSON.parse(JSON.stringify(body._sanitizeGrowthGenome(raw)));
    };
  }
  const result = withRandomSource(rng, () => body._mutateGrowthGenomeFromParent(parent));
  return { ...result, cursor: rng.getState() };
}

test('growth mutations own their stage tables and follow the full-copy draw stream', (t) => {
  const before = {
    EVOLUTION_RULES: config.EVOLUTION_RULES,
    GLOBAL_MUTATION_RATE_MODIFIER: config.GLOBAL_MUTATION_RATE_MODIFIER,
  };
  t.after(() => Object.assign(config, before));
  const body = Object.create(SoftBody.prototype);
  for (const rules of [1, 12, 24, 47, 77]) {
    config.EVOLUTION_RULES = rules;
    const parent = withRandomSource(mulberry32(735), () => body._createRandomGrowthGenome());
    const profile = structuredClone(parent);
    delete profile.growthStages;
    parent.growthStages = [{ startAgeTicks: 48, endAgeTicks: 157, profile }];
    parent.growthProgram = [
      { op: 'GROW', newNodeType: -0, site: { seed: 9, fidelity: 0.8, turnDrift: -0.02 } },
      { op: 'GROW', site: { seed: -8 } },
      { op: 'GOTO', line: 0 },
    ];
    const original = structuredClone(parent);
    const packed = compactGrowth(parent);
    for (const rate of [0, 0.8, 4]) {
      config.GLOBAL_MUTATION_RATE_MODIFIER = rate;
      const a = mutate(packed, 2301, false);
      assert.deepEqual(a, mutate(original, 2301, true));
      a.genome.growthStages[0].profile.anchorEdgeNodePairWeights[0].weight = 7;
      a.genome.newNodeTypeWeights[0].weight = 9;
      a.genome.growthPlan.symmetryMode = 'test';
      assert.deepEqual(structuredClone(packed), original);
    }
  }
});

test('a nonstandard imported label and negative type zero keep their JSON copy semantics', () => {
  const profile = {
    newNodeTypeWeights: [{ nodeType: -0, weight: 1 }],
    anchorEdgeNodePairWeights: [{ nodeTypeA: 1, nodeTypeB: 3, weight: 1 }],
    distanceRangeWeights: [{ key: { group: ['a'] }, min: 8, max: 15, weight: 1 }],
  };
  const parent = { ...profile, growthStages: [{ startAgeTicks: 2, endAgeTicks: 40, profile }] };
  const a = mutate(parent, 39, false);
  assert.deepEqual(a, mutate(parent, 39, true));
  const stage = a.genome.growthStages[0].profile;
  assert.equal(stage.newNodeTypeWeights[0].nodeType, 0);
  stage.distanceRangeWeights[0].key.group.push('b');
  assert.deepEqual(parent.distanceRangeWeights[0].key.group, ['a']);
  assert.deepEqual(a.genome.distanceRangeWeights[0].key.group, ['a']);
});
