import assert from 'node:assert/strict';
import { test } from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';

function queued(t, seed, mirror = false) {
  const previous = { ...config };
  t.after(() => {
    for (const k of Object.keys(config)) if (!(k in previous)) delete config[k];
    Object.assign(config, previous);
  });
  Object.assign(config, {
    EVOLUTION_RULES: 24,
    TRANSMIT_LEARNING: true,
    RECURRENT_LEARNING: true,
    SENSORY_CONTROL: true,
    NUMERIC_POLICY_INPUTS: true,
    CONTRACTILE_SPRINGS: true,
    FORCE_ALL_SPRINGS_RIGID: false,
    GROWTH_MAX_POINTS_PER_CREATURE: 24,
    GROWTH_SIZE_COST_REFERENCE: 14,
    GROWTH_ENERGY_COST_SCALAR: 0.55,
    GROWTH_DISTANCE_MIN: 4,
    GROWTH_DISTANCE_MAX: 9,
    GROWTH_BASE_CHANCE_MIN: 0.0007,
    GROWTH_BASE_CHANCE_MAX: 0.004,
    GLOBAL_MUTATION_RATE_MODIFIER: 0,
    BODY_REPULSION_RADIUS_FACTOR: 1.65,
    WORLD_WIDTH: 600,
    WORLD_HEIGHT: 440,
  });
  const b = withRandomSource(mulberry32(seed), () => new Founder(65, 300, 215));
  if (mirror) {
    const g = b.growthGenome;
    g.growthProgram[0].site.fidelity = 1;
    g.growthStages = [];
    g.nodesPerGrowthWeights = [{ count: 3, weight: 1 }];
    g.growthChancePerTick = 1;
    Object.assign(g.growthPlan, {
      appendageBias: 1,
      symmetryMode: 'bilateral',
      symmetryCoupling: 1,
      bend: 0.2,
      continuation: 0,
      branchDepthCap: 5,
    });
  }
  b.creatureEnergy = b.currentMaxEnergy;
  withRandomSource(mulberry32(seed + 3277), () => {
    for (let i = 1; i <= 1100; i++) {
      b.absoluteAgeTicks = i;
      if (b._attemptGrowthStep(1 / 60, null)) break;
    }
  });
  assert.ok(b.maturation?.pending.length);
  return encodeBody(b);
}

function matures(bytes, lose) {
  const b = decodeBody(bytes, {});
  const { point, axis } = b.maturation.pending[0];
  assert.ok(b.massPoints.includes(axis));
  return withRandomSource(mulberry32(2), () => {
    if (lose) {
      b.massPoints.find((p) => p.policyOrigin === lose).maxAgeTicks = 1;
      assert.equal(
        b._applyNodeAgingAndSenescence(() => {}),
        1,
      );
      b._recountNodeTypeCaches();
      b.initializeBrain();
    }
    for (let i = 0; i < 300 && b.maturation; i++) b._attemptGrowthStep(1 / 60, null);
    return b.massPoints.includes(point);
  });
}

test('a queued tip follows the selected incoming edge through senescence and restore', (t) => {
  const bytes = queued(t, 13);
  const { axis, point, links } = decodeBody(bytes, {}).maturation.pending[0];
  assert.equal(links[0].p1.policyOrigin, 'locus/65/5');
  assert.ok(point.policyOrigin.endsWith('_locus/65/2.2'));
  assert.equal(axis.policyOrigin, 'locus/65/2');
  assert.equal(matures(bytes), true);
  assert.equal(matures(bytes, 'locus/65/6'), true);
  assert.equal(matures(bytes, 'locus/65/2'), false);
});

test('a mirrored tip identifies its own local maturation frame', (t) => {
  const bytes = queued(t, 1, true);
  const { point, axis } = decodeBody(bytes, {}).maturation.pending[0];
  assert.ok(point.policyOrigin.includes('/1/tip/'));
  assert.equal(axis.policyOrigin, 'locus/65/6');
  assert.ok(point.policyOrigin.endsWith('_' + axis.policyOrigin + '.' + axis.nodeType));
  assert.equal(matures(bytes), true);
  assert.equal(matures(bytes, axis.policyOrigin), false);
});
