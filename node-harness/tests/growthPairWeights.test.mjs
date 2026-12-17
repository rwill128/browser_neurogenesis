import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

const body = Object.create(SoftBody.prototype);
const pair = (nodeTypeA, nodeTypeB, weight) => ({ nodeTypeA, nodeTypeB, weight });
const profile = (anchorEdgeNodePairWeights) => ({ anchorEdgeNodePairWeights });

// The old normalizer round-tripped each pair through the growth map's key.
// Use the same key and division order as an independent numerical reference.
function reference(entries) {
  const pairs = [];
  let total = 0;
  for (const entry of entries) {
    const key = body._getGrowthEdgePairKey(entry?.nodeTypeA, entry?.nodeTypeB);
    if (!key) continue;
    const [a, b] = key.split(':').map(Number);
    const weight = Math.max(0, Number(entry.weight) || 0);
    total += weight;
    pairs.push(pair(a, b, weight));
  }
  for (const p of pairs) p.weight = total <= 0 ? 1 / pairs.length : p.weight / total;
  return pairs;
}

test('growth pairs retain duplicate order, integer coercion and signed-zero behavior across stages', () => {
  const entries = [
    pair(5, 1, 0.1),
    pair(1, 5, 0.2),
    pair(1, 5, 0.9),
    null,
    pair('4.9', '-2.01', '0.3'),
    pair(-0, '-0', -1),
    pair(null, 0, NaN),
    pair(Infinity, 0, 99),
    pair(0, undefined, 1),
    pair('not numeric', 1, 5),
    pair(1e23, -1e22, 1e-15),
    pair(2, 2, 0.6),
  ];
  const stage = [pair('9', 4, 0), pair(-0, 0, -1), pair(0, 4, 0)];
  const raw = {
    ...profile(entries),
    growthStages: [{ startAgeTicks: 12, endAgeTicks: 26, profile: profile(stage) }],
  };
  const original = structuredClone(raw);
  const normalized = withRandomSource(
    () => assert.fail('unexpected fallback draw'),
    () => body._sanitizeGrowthGenome(raw),
  );
  assert.deepEqual(normalized.anchorEdgeNodePairWeights, reference(entries));
  assert.deepEqual(normalized.growthStages[0].profile.anchorEdgeNodePairWeights, reference(stage));
  assert.deepEqual(raw, original);
  assert.notEqual(normalized.anchorEdgeNodePairWeights[0], entries[0]);
});

test('all ordinary cell pairs normalize exactly with widely varying weights and repeated passes', () => {
  let entries = [];
  for (let a = 0; a < 10; a++)
    for (let b = 0; b < 10; b++) {
      entries.push(pair(a, b, Math.pow(2, (a - b) * 5) * (a + b + 0.3)));
    }
  for (let pass = 0; pass < 6; pass++) {
    const next = body._sanitizeGrowthGenome(profile(entries)).anchorEdgeNodePairWeights;
    assert.deepEqual(next, reference(entries));
    entries = next;
  }
});

test('an invalid pair table draws the same fallback once per growth profile', () => {
  const bad = profile([pair(Infinity, 2, 1), null, pair(0, NaN, 1)]);
  const raw = { ...bad, growthStages: [{ startAgeTicks: 1, endAgeTicks: 2, profile: bad }] };
  let index = 0;
  const draw = () => (++index % 101) / 101;
  const expected = withRandomSource(draw, () => [
    reference(body._createRandomGrowthEdgePairWeights()),
    reference(body._createRandomGrowthEdgePairWeights()),
  ]);
  const draws = index;
  index = 0;
  const genome = withRandomSource(draw, () => body._sanitizeGrowthGenome(raw));
  assert.equal(index, draws);
  assert.deepEqual(
    [genome.anchorEdgeNodePairWeights, genome.growthStages[0].profile.anchorEdgeNodePairWeights],
    expected,
  );
});
