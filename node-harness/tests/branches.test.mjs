import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import {
  branchGenes,
  duplicateBranch,
  extendSegment,
  mutateBranchGenes,
} from '../../sim-server/public/full-sim/js/engine/branches.mjs';
import { varyAnatomy } from '../../sim-server/public/full-sim/js/engine/foraging.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';

const limits = {
  GROWTH_MAX_POINTS_PER_CREATURE: 24,
  GROWTH_DISTANCE_MIN: 4,
  GROWTH_DISTANCE_MAX: 9,
  GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4,
};
const plan = { branchDepthCap: 4, bend: 0, continuation: 1, taper: 0.9, extension: 1.2 };
const cell = (relX, relY, policyLocus) => ({
  relX,
  relY,
  policyLocus,
  mass: 1,
  radius: 1,
  neuronDataBlueprint: { hiddenLayerSize: 8 },
});
const link = (p1Index, p2Index) => ({
  p1Index,
  p2Index,
  isRigid: false,
  restLength: 5,
  activationIntervalGene: 2,
});
const fixture = () => ({
  blueprintPoints: [cell(0, 0, 'a'), cell(5, 0, 'b'), cell(0, 5, 'c')],
  blueprintSprings: [link(0, 1), link(0, 2)],
  growthGenome: { growthPlan: { ...plan } },
  _bumpMutationStat() {},
});
function degrees(b) {
  const counts = b.blueprintPoints.map(() => 0);
  for (const e of b.blueprintSprings) {
    counts[e.p1Index]++;
    counts[e.p2Index]++;
  }
  return counts;
}

test('turns are relative to an incoming edge and commute with rotation and translation', () => {
  const genes = { ...plan, bend: -0.47 };
  const a = extendSegment(0, 0, 3, 4, 2, genes, 4, 9);
  const b = extendSegment(10, 23, -4, 3, 2, genes, 4, 9);
  assert.ok(Math.abs(10 - a.y - b.x) < 1e-12 && Math.abs(23 + a.x - b.y) < 1e-12);
  assert.equal(a.length, 6);
  assert.equal(a.radius, 1.8);
  assert.equal(extendSegment(5, 5, 0, 0, 1, genes, 4, 9), null);
  assert.equal(extendSegment(0, 0, 100, 0, 0.5, genes, 4, 9).length, 9);
  const safe = branchGenes({ extension: -1, taper: 5, bend: NaN, continuation: -0.1 });
  assert.deepEqual(safe, { extension: 0.72, taper: 1.18, bend: 0, continuation: 0 });
  assert.ok(mutateBranchGenes(safe, 1, 0.5, () => 0.8));
  assert.deepEqual(branchGenes(safe), safe);
});

test('segment copies get independent organ genes and a fresh locus, with no mandatory triangle', () => {
  const b = fixture();
  assert.equal(
    duplicateBranch(b, limits, () => 0.26),
    4,
  );
  assert.deepEqual(degrees(b), [2, 2, 1, 2, 2, 2, 1]);
  const [origin, anchor, , first] = b.blueprintPoints;
  assert.equal(origin.policyLocus, 'a');
  assert.equal(anchor.policyLocus, 'b');
  assert.equal(first.policyLocus, undefined);
  assert.equal(first.relX, 11);
  assert.equal(first.mass, 0.81);
  first.neuronDataBlueprint.hiddenLayerSize = 12;
  assert.equal(anchor.neuronDataBlueprint.hiddenLayerSize, 8);
  assert.equal(b.blueprintPoints[4].neuronDataBlueprint.hiddenLayerSize, 8);
  assert.deepEqual(b.blueprintSprings.at(-1), { ...link(5, 6), restLength: 9 });
  const draws = [0.9, 0.01, 0.995];
  withRandomSource(
    () => draws.shift(),
    () => varyAnatomy(b, 1, true),
  );
  assert.deepEqual(degrees(b), [2, 2, 1, 2, 2, 1]);
  assert.equal(
    duplicateBranch(b, { ...limits, GROWTH_MAX_POINTS_PER_CREATURE: 7 }, () => 0.93),
    1,
  );
  assert.equal(
    duplicateBranch(b, { ...limits, GROWTH_MAX_POINTS_PER_CREATURE: 7 }, () => 0.93),
    0,
  );
});

test('a repeated rod stops before crossing existing tissue or a nonincident spring', () => {
  for (const obstacle of ['cell', 'spring']) {
    const b = fixture();
    if (obstacle === 'cell') b.blueprintPoints.push(cell(14, 0, 'd'));
    else {
      b.blueprintPoints.push(cell(14, 4, 'd'), cell(14, -4, 'e'));
      b.blueprintSprings.push(link(3, 4));
    }
    assert.equal(
      duplicateBranch(b, limits, () => 0.26),
      1,
      obstacle,
    );
    assert.equal(b.blueprintPoints.at(-1).relX, 11);
  }
});

test('real births can retain a connected 24-cell plan and its inherited organ identities', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules: 12 });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 1;
  let parent = w.population[0];
  for (let gen = 0; gen < 6 && parent.blueprintPoints.length < 24; gen++) {
    parent.pointAddChance = 0.5;
    Object.assign(parent.growthGenome.growthPlan, plan, { appendageBias: 1, branchDepthCap: 5 });
    const old = structuredClone(parent.blueprintPoints);
    const candidates = Array.from({ length: 24 }, (_, k) =>
      withRandomSource(mulberry32(781 + k), () => new SoftBody(1000 + gen * 24 + k, 100, 100, parent)),
    );
    assert.deepEqual(parent.blueprintPoints, old);
    const child = candidates.sort((a, b) => b.blueprintPoints.length - a.blueprintPoints.length)[0];
    assert.ok(child._evaluateBlueprintViability().ok);
    assert.equal(child.massPoints.length, child.blueprintPoints.length);
    const loci = new Set(child.blueprintPoints.map((p) => p.policyLocus));
    assert.equal(loci.size, child.blueprintPoints.length);
    assert.ok(old.filter((p) => loci.has(p.policyLocus)).length >= old.length - 1);
    for (const key of ['relX', 'relY'])
      assert.ok(Math.abs(child.blueprintPoints.reduce((s, p) => s + p[key], 0)) < 1e-8);
    parent = child;
  }
  assert.equal(parent.blueprintPoints.length, 24);
  assert.ok(degrees(parent).includes(1));
});

test('an unforced born appendage survives saving, loading and resumed physics', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules: 12 });
  t.after(() => w.dispose());
  let b;
  for (let i = 0; i < 600 && !b; i++) {
    w.step();
    if (i % 10 === 0) b = w.population.find((x) => x.generation > 0 && degrees(x).includes(1));
  }
  assert.ok(b);
  const archive = await new Response(saveStream(w)).blob();
  const state = (body) =>
    structuredClone([
      body.blueprintPoints,
      body.blueprintSprings,
      body.growthGenome.growthPlan,
      body.massPoints.map((p) => [p.pos.x, p.pos.y, p.policyOrigin]),
    ]);
  for (let i = 0; i < 24; i++) w.step();
  const expected = state(b);
  const restored = await loadStream(archive.stream());
  t.after(() => restored.dispose());
  for (let i = 0; i < 24; i++) restored.step();
  assert.deepEqual(state(restored.population.find((x) => x.id === b.id)), expected);
});
