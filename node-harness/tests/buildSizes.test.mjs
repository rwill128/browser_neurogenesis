import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import {
  hasLargeBuild,
  inspectSites,
  sitePanel,
  pinnedSite,
} from '../../sim-server/public/observatory/growthSites.mjs';
import { growthSample } from '../../sim-server/public/observatory/growthFilm.mjs';
import {
  checkpointBlocks,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';

const sizes = (g) =>
  [g, ...g.growthStages.map((s) => s.profile)].flatMap((p) => p.nodesPerGrowthWeights.map((e) => e.count));
const otherGenes = (g) => JSON.stringify(g, (k, v) => (k === 'count' ? null : v));

test('size can rise or fall in one age interval without shifting the remaining mutation stream', async (t) => {
  const w = await createBasin({ seed: 2015, scale: 1, rules: 47, gpu: false });
  t.after(() => w.dispose());
  const founder = w.population[0];
  const original = structuredClone(founder.growthGenome);
  const mutant = (g, seed, rules) => {
    config.EVOLUTION_RULES = rules;
    const rng = mulberry32(seed);
    const { genome } = withRandomSource(rng, () => founder._mutateGrowthGenomeFromParent(g));
    return { g: genome, cursor: rng.getState() };
  };
  const move = (g, from, to) => {
    for (let i = 77323; i < 78323; i++) {
      const next = mutant(g, i, 47);
      if (sizes(next.g)[5] !== to) continue;
      const old = mutant(g, i, 46);
      assert.equal(sizes(old.g)[5], from);
      assert.equal(old.cursor, next.cursor);
      assert.equal(otherGenes(old.g), otherGenes(next.g));
      return next.g;
    }
    assert.fail('requested adjacent size was inaccessible');
  };
  const four = move(original, 3, 4);
  const five = move(four, 4, 5);
  const back = move(five, 5, 4);
  assert.equal(sizes(back)[5], 4);
  assert.deepEqual(founder.growthGenome.nodesPerGrowthWeights, original.nodesPerGrowthWeights);
  assert.deepEqual(sizes(founder.growthGenome), sizes(original));
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  assert.deepEqual(sizes(mutant(five, 77323, 47).g), sizes(five));
});

test('a build can be singled out without a cycle, including a mirror, and cannot borrow cells from another build', () => {
  const id = 'site-84-0';
  const b = {
    id: 1,
    growthNodesAdded: 5,
    growthGenome: { growthProgram: [{ op: 'GROW', site: { id } }] },
    growthProgramState: { siteUses: new Map([[id, 2]]) },
    massPoints: [
      [0, 0, 0, 5],
      [0, 0, 1, 5],
      [0, 1, 0, 4],
      [0, 2, 0, 5],
      [1, 0, 0, 4],
    ].map(([use, slot, mirror, nodeType]) => ({
      nodeType,
      policyOrigin: 'dev/' + id + '/' + [use, slot, mirror, 'tip', -1].join('/'),
    })),
  };
  assert.equal(hasLargeBuild(b), true);
  const pin = 'growth-' + id + '/1';
  assert.deepEqual(pinnedSite({}, b, pin).cells, [0, 1, 2, 3]);
  const panel = sitePanel(inspectSites(b), pin, b);
  assert.match(panel, /Build 1.*Swimmer.*mirror.*Emitter.*Swimmer.*Build 2/s);
  assert.doesNotMatch(panel, /phase|undefined|NaN/i);
  b.massPoints.shift();
  assert.equal(hasLargeBuild(b), false);
  assert.deepEqual(pinnedSite({}, b, pin).cells, [0, 1, 2]);
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const block of checkpointBlocks(w)) h.update(block);
  return h.digest('hex');
}

test('a paid five-cell tip matures across save, load, filtering and filming with exact continuation', async (t) => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 47 });
  t.after(() => w.dispose());
  // Force a long proposal to test the entire existing physical pipeline. A
  // paid queue still has to extend each segment against a moving environment.
  for (const b of w.population) {
    const g = b.growthGenome;
    Object.assign(g, {
      growthStages: [],
      growthChancePerTick: 1,
      minEnergyRatioToGrow: 0,
      growthCooldownTicks: 1,
      nodesPerGrowthWeights: [{ count: 5, weight: 1 }],
      distanceRangeWeights: [{ key: 'near', min: 4, max: 9, weight: 1 }],
    });
    Object.assign(g.growthPlan, {
      symmetryMode: 'none',
      appendageBias: 1,
      branchDepthCap: 5,
      bend: 0.1,
      extension: 1.05,
      taper: 0.85,
      continuation: 1,
    });
    g.growthProgram[0].site.fidelity = 1;
    g.growthProgram[1] = { op: 'HALT' };
    b.creatureEnergy = b.currentMaxEnergy;
  }
  w.step();
  const first = w.living.get(0);
  assert.equal(first.maturation.pending.length, 4);
  assert.ok(first.totalGrowthEnergySpent > 0);
  assert.equal(hasLargeBuild(first), false);
  const pending = await new Response(saveStream(w)).blob();
  while (w.tick < 340) w.step();
  const hash = await digest(w);
  const restored = await loadStream(pending.stream());
  t.after(() => restored.dispose());
  while (restored.tick < 340) restored.step();
  assert.equal(await digest(restored), hash);
  const b = restored.living.get(0),
    row = inspectSites(b)[0];
  assert.deepEqual(
    row.cells.map((i) => b.massPoints[i].branchDepth),
    [1, 2, 3, 4, 5],
  );
  assert.equal(b.growthEventsCompleted, 1);
  assert.equal(b.totalGrowthEnergySpent, first.totalGrowthEnergySpent);
  assert.equal(b.maturation, null);
  const { packet, transfer } = packView(restored, b.id);
  const view = unpackView(structuredClone(packet, { transfer }));
  assert.equal(view.living.get(0).largeBuild, true);
  assert.equal(observeLife(view, 'largeBuild').count, observeLife(restored, 'largeBuild').count);
  const sample = growthSample(view, view.living.get(0), 1);
  assert.equal(sample.build, 1);
  assert.equal(sample.phase, null);
  assert.equal(sample.cells.length, 5);
  assert.deepEqual(view.development.sizes, [5]);
  assert.deepEqual(pinnedSite(view, view.living.get(0), sample.pin).cells, row.cells);
});
