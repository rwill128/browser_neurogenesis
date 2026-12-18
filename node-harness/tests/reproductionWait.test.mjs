import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { reproductionWait } from '../../sim-server/public/full-sim/js/engine/germline.mjs';
import { divideLink, fuseJoint } from '../../sim-server/public/full-sim/js/engine/intercalation.mjs';
import { redistributeTissue } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

test('splitting an inherited link, redistributing tissue and fusing it back preserve the wait', () => {
  const cfg = {
    GROWTH_MAX_POINTS_PER_CREATURE: 24,
    OFFSPRING_MIN_BLUEPRINT_POINTS: 3,
    NEW_SPRING_REST_LENGTH_MAX: 30,
    GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4,
  };
  const plan = {
    blueprintPoints: [0, 1, 2].map((k) => ({
      relX: k * 10,
      relY: 0,
      mass: 0.54,
      radius: 1,
      nodeType: 2,
      policyLocus: 'locus/77/' + k,
    })),
    blueprintSprings: [0, 1].map((i) => ({
      p1Index: i,
      p2Index: i + 1,
      restLength: 10,
      stiffness: 1000,
      damping: 10,
    })),
  };
  const time = (rules = 54) => reproductionWait(100, plan.blueprintPoints, rules);
  assert.equal(time(), 140);
  assert.ok(divideLink(plan, 0, false, 0.412, cfg));
  assert.equal(plan.blueprintPoints.length, 4);
  assert.equal(time(), 140);
  assert.equal(time(53), 160);
  assert.ok(redistributeTissue(plan, 0, 3, 0.05));
  assert.equal(time(), 140);
  assert.ok(fuseJoint(plan, 3, false, cfg));
  assert.equal(time(), 140);
  plan.blueprintPoints[0].mass += 0.54;
  assert.equal(time(), 160);
});

test('round material only once and preserve the historical floating point calculation for old rules', () => {
  const r = mulberry32(77);
  const points = Array.from({ length: 10 }, () => ({ mass: 0.54 }));
  assert.equal(reproductionWait(165, points, 53), 461);
  assert.equal(reproductionWait(165, points, 54), 462);
  for (let n = 1; n <= 24; n++) {
    for (const g of [50, 93, 165, 500, 19999, 20000]) {
      const mass = 0.54 * r();
      const split = [
        ...Array.from({ length: n - 1 }, () => ({ mass: 0.54 })),
        { mass },
        { mass: 0.54 - mass },
      ];
      const expected = g + Math.floor((g * (n - 1)) / 5);
      assert.equal(reproductionWait(g, split, 54), expected);
      assert.equal(reproductionWait(g, split.reverse(), 54), expected);
    }
  }
});

test('living replacements each cost a full unit, even with only a sliver of inherited tissue left', () => {
  const a = { policyOrigin: 'locus/19/0', mass: 0.15 };
  const b = { policyOrigin: 'dev/site-1-2/0/2/0/tip/1/', mass: 0.025 };
  const c = { policyOrigin: 'grown/1500/3', mass: 2 };
  assert.equal(reproductionWait(100, [a, b, c], 54), 140);
  assert.equal(reproductionWait(100, [b, c], 54), 120);
  assert.equal(reproductionWait(100, [b], 54), 100);
  assert.equal(reproductionWait(100, [], 54), 100);
});

test('only an attached bud changes the interval, with no repricing while it gains mass', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 54;
    const b = withRandomSource(mulberry32(1), () => new Founder(65, 300, 215));
    const g = b.growthGenome,
      op = g.growthProgram.find((o) => o.site);
    g.growthProgram = [op];
    op.site.fidelity = 1;
    g.growthStages = [];
    g.growthChancePerTick = 1;
    g.nodesPerGrowthWeights = [{ count: 3, weight: 1 }];
    Object.assign(g.growthPlan, {
      appendageBias: 1,
      bend: 0.04,
      continuation: 1,
      bending: 0.75,
      branchDepthCap: 5,
      symmetryMode: 'none',
      symmetryCoupling: 0,
    });
    const initial = b.massPoints.length,
      gene = b.reproductionCooldownGene;
    const check = () =>
      assert.equal(b.effectiveReproductionCooldown, reproductionWait(gene, b.massPoints, 54));
    check();
    assert.ok(grow(b, 3278));
    assert.equal(b.maturation.pending.length, 2);
    assert.equal(b.massPoints.length, initial + 1);
    check();
    withRandomSource(mulberry32(412), () => {
      for (let i = 0; i < 600 && b.maturation; i++) {
        b._attemptGrowthStep(1 / 60, null);
        check();
      }
    });
    assert.equal(b.massPoints.length, initial + 3);
  }));

test('new reproductive clocks, developing bodies and pollen resume exactly after a save', async (t) => {
  const world = await createBasin({ gpu: false, rules: 54, seed: 7319 });
  t.after(() => world.dispose());
  for (let i = 0; i < 420; i++) world.step();
  assert.ok(world.births > 0 && world.dispersal.stats.released > 0);
  const restored = await loadFrames(checkpointFrames(world), undefined, { gpu: false });
  t.after(() => restored.dispose());
  const digest = async (w) => {
    for (let i = 0; i < 150; i++) w.step();
    const hash = createHash('sha256');
    for await (const chunk of checkpointFrames(w)) hash.update(chunk);
    return hash.digest('hex');
  };
  assert.equal(await digest(world), await digest(restored));
});
