import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { cleanSite, mutateSites } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import {
  validGrowthTiming,
  duplicateGrow,
} from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { tipTurn } from '../../sim-server/public/full-sim/js/engine/growthShape.mjs';
import { budSite } from '../../sim-server/public/full-sim/js/engine/growthSites.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const terms = { turnOffset: 0.22, turnDrift: 0.3, turnGradient: -0.5 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-11, a + ' vs ' + b);

test('turns follow paid uses and actual branch depth, independent of the world frame', () => {
  const anchor = { pos: { x: 1, y: 4 }, mass: 1, radius: 1.5, branchDepth: 1 };
  const incoming = { p1: { pos: { x: 1, y: -1 } }, p2: anchor, restLength: 6 };
  const plan = { extension: 1, taper: 1, bend: 0.04, site: terms, use: 1, branchDepthCap: 3 };
  const tip = budSite(anchor, incoming, plan, { min: 4, max: 9 });
  near(tip.x, 1 - 6 * Math.sin(0.16));
  near(tip.y, 4 + 6 * Math.cos(0.16));
  assert.equal(tip.length, 6);
  assert.equal(tip.depth, 2);
  assert.equal(tip.mass, 1);
  assert.equal(plan.bend, 0.04);
  near(tipTurn(0.04, terms, 0, 1), 0.26);
  near(tipTurn(0.04, terms, 2, 1), 0.46);
  near(tipTurn(0.04, terms, 2, 2), 0.21);
  near(tipTurn(0.04, terms, 1, 3), 0.41 - 1 / 3);
  assert.equal(tipTurn(1.4, { turnOffset: 0.33 }, 0, 1), Math.PI / 2);
  assert.equal(tipTurn(-1.4, { turnOffset: -0.33 }, 0, 1), -Math.PI / 2);
  assert.equal(tipTurn(0.14, {}, 1000, 8), 0.14);
});

function setup() {
  const body = withRandomSource(mulberry32(1), () => new Founder(65, 300, 215));
  const g = body.growthGenome;
  const op = g.growthProgram.find((o) => o.site);
  g.growthProgram = [op];
  Object.assign(op.site, { fidelity: 1, ...terms });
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
  body._ensureGrowthProgramState(1).siteUses = new Map([[op.site.id, 1]]);
  return body;
}
test('one paid build can produce three different elastic reference turns across save and regrowth', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 53;
    const b = setup(),
      initial = b.massPoints.length;
    const site = b.growthGenome.growthProgram[0].site;
    assert.ok(grow(b, 3278));
    assert.equal(b.maturation.pending.length, 2);
    assert.equal(b.growthProgramState.siteUses.get(site.id), 2);
    const copy = decodeBody(encodeBody(b), {});
    for (const body of [b, copy]) {
      for (let i = 0; i < 600 && body.maturation; i++) advanceMaturation(body, 1 / 60, config);
      assert.equal(body.massPoints.length, initial + 3);
      for (const [i, p] of body.massPoints.slice(initial).entries()) {
        assert.equal(p.branchDepth, i + 1);
        const joint = body.bends.find((q) => q.b === p);
        near(Math.atan2(-joint.sin, -joint.cos), [0.41, 0.16, 0.41 - 1 / 3][i]);
        if (i) assert.equal(joint.c, body.massPoints[initial + i - 1]);
      }
      assert.equal(body.growthProgramState.siteUses.get(site.id), 2);
    }
    assert.deepEqual(encodeBody(copy), encodeBody(b));
    const embryo = withRandomSource(mulberry32(41), () => new SoftBody(-1, 300, 215, b));
    assert.deepEqual(embryo.growthGenome.growthProgram[0].site, site);
    assert.ok(!embryo.growthProgramState?.siteUses?.size);
    assert.equal(embryo.growthGenome.growthPlan.bend, 0.04);
  }));

test('an obstructed proposal cannot advance the curvature schedule or spend the construction budget', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 53;
    const b = setup(),
      site = b.growthGenome.growthProgram[0].site;
    const n = b.massPoints.length;
    assert.equal(grow(b, 3278, { visible: () => [{ x: 300, y: 215, radius: 1000 }] }), undefined);
    assert.equal(b.growthProgramState.siteUses.get(site.id), 1);
    assert.equal(b.massPoints.length, n);
    assert.equal(b.totalGrowthEnergySpent, 0);
  }));

test('site mutation is distinct for a duplicate and cannot change the older draw streams', () =>
  withDevelopmentFamily(() => {
    const original = [{ op: 'GROW', site: { id: 'site-8-0', seed: 2, fidelity: 0.8, braceSkew: 0.1 } }];
    original.push(duplicateGrow(original, () => 0));
    for (const method of ['reproduce', 'fertilize']) {
      const [earlier, now] = [0, 1].map(() => organismDraws(73)[method](17, 21));
      const [before, after] = [structuredClone(original), structuredClone(original)];
      config.EVOLUTION_RULES = 52;
      mutateSites(before, 1, 0.1, earlier);
      config.EVOLUTION_RULES = 53;
      mutateSites(after, 1, 0.1, now);
      for (const [i, op] of after.entries()) {
        assert.deepEqual(cleanSite(op.site), op.site);
        const site = { ...op.site };
        for (const key of Object.keys(terms)) {
          assert.notEqual(site[key], after[1 - i].site[key]);
          delete site[key];
        }
        assert.deepEqual(site, before[i].site);
      }
      for (let i = 0; i < 8; i++) {
        assert.equal(now(), earlier());
        assert.equal(now.growthShape(), earlier.growthShape());
      }
      const b = { growthGenome: { growthProgram: after } };
      assert.equal(validGrowthTiming(b, 52), false);
      assert.equal(validGrowthTiming(b, 53), true);
      for (const value of [null, NaN, Infinity, 2, '0.5']) {
        after[1].site.turnGradient = value;
        assert.equal(validGrowthTiming(b, 53), false);
      }
    }
  }));

test('a birth sequence with curved sites survives a full checkpoint and continuation', async (t) => {
  const w = await createBasin({ gpu: false, seed: 7319, rules: 53 });
  t.after(() => w.dispose());
  for (let i = 0; i < 450; i++) w.step();
  assert.ok(
    w.population.some((b) =>
      b.growthGenome.growthProgram.some((o) => o.site && Object.keys(terms).some((k) => o.site[k])),
    ),
  );
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  async function digest(world) {
    for (let i = 0; i < 120; i++) world.step();
    const hash = createHash('sha256');
    for await (const block of checkpointFrames(world)) hash.update(block);
    return hash.digest('hex');
  }
  assert.equal(await digest(w), await digest(copy));
});
