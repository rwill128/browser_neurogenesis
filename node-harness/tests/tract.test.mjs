import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { MovementType as M, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const key = (i) => 'locus/18/' + i;
const draws =
  (...values) =>
  () => {
    assert(values.length, 'unexpected draw');
    return values.shift();
  };

function plan(ids, edges = []) {
  return {
    blueprintPoints: ids.map((id, i) => ({
      policyLocus: id == null ? null : key(id),
      nodeType: N.PHOTOSYNTHETIC,
      relX: i * 5,
      relY: -i,
      radius: 1 + i / 10,
      mass: 0.6,
      bending: 0.3,
      movementType: M.FLOATING,
      dyeColor: [14, 25, 60],
      canBeGrabber: false,
      activationIntervalGene: 3,
      predatorRadiusGene: 4,
      neuronDataBlueprint: null,
    })),
    blueprintSprings: edges.map(([p1Index, p2Index]) => ({ p1Index, p2Index })),
  };
}

test('a silent tract and an empty proposal are both allowed without retries', () => {
  const f = plan([0, 1], [[0, 1]]);
  const same = copyTract(f, structuredClone(f), draws(0.6, 0.8));
  assert.deepEqual(same.loci, [key(1)]);
  assert.deepEqual(same.blueprintPoints, f.blueprintPoints);
  assert.notEqual(same.blueprintPoints[1], f.blueprintPoints[1]);
  const other = structuredClone(f);
  other.blueprintPoints[1].nodeType = N.EATER;
  const empty = copyTract(f, other, draws(0.75));
  assert.deepEqual(empty.loci, []);
  assert.equal(empty.blueprintPoints, f.blueprintPoints);
  assert.deepEqual(copyTract(f, other, draws(0.6, 0)).loci, [key(0)]);
});

test('missing, provisional and duplicated identities never match, even at identical coordinates', () => {
  const a = plan([0, 1, null, 3, 3, 4, 5]),
    b = plan([2, 0, 3, null, 2, 4, 5]);
  for (const p of [a, b]) {
    p.blueprintPoints[5].policyLocus = 'embryo/5';
    p.blueprintPoints[6].policyLocus = 'locus//';
  }
  assert.deepEqual(copyTract(a, b, draws(0, 0.9)).loci, [key(0)]);
  assert.deepEqual(copyTract(b, a, draws(0, 0.9)).loci, [key(0)]);
  assert.deepEqual(copyTract(a, plan([7, null, 3]), draws()).loci, []);
});

test('only a spring present in both plans can join a tract, in either orientation', () => {
  const a = plan(
    [0, 1, 2, 3],
    [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  );
  const b = plan(
    [1, 3, 0, 2],
    [
      [0, 2],
      [2, 1],
      [1, 3],
    ],
  );
  b.blueprintPoints[1].nodeType = N.JET;
  b.blueprintPoints[3].nodeType = N.EMITTER;
  const first = copyTract(a, b, draws(0, 0));
  assert.deepEqual(first.loci, [key(0), key(1)]);
  const last = copyTract(a, b, draws(0, 0.7));
  assert.deepEqual(last.loci, [key(2), key(3)]);
  assert.deepEqual(
    last.blueprintPoints.map((p) => p.nodeType),
    [N.PHOTOSYNTHETIC, N.PHOTOSYNTHETIC, N.EMITTER, N.JET],
  );
  assert.deepEqual(copyTract(b, a, draws(0, 0.7)).loci, last.loci);
});

test('a loop gives a frontier cell one chance even if two springs reach it', () => {
  const a = plan(
    [0, 1, 2, 3, 4],
    [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
      [2, 4],
    ],
  );
  const b = plan(
    [4, 3, 2, 1, 0],
    [
      [0, 2],
      [1, 3],
      [2, 3],
      [2, 4],
      [3, 4],
    ],
  );
  // After 0 and 1, cell 2 touches both and cell 3 touches only 1.
  for (const u of [0, 0.499, 0.5, 0.999]) {
    const expected = [key(0), key(1), key(u < 0.5 ? 2 : 3)];
    assert.deepEqual(copyTract(a, b, draws(0.4, 0, 0, u)).loci, expected);
    assert.deepEqual(copyTract(b, a, draws(0.4, 0, 0, u)).loci, expected);
  }
  const all = copyTract(a, b, draws(0, 0.1, 0.75, 0.1, 0.1, 0.3));
  assert.equal(all.loci.length, 5);
  assert.equal(new Set(all.loci).size, 5);
});

test('copy germline organ alleles while retaining the frame and excluding live state', () => {
  const a = plan(
    [0, 1, 2, 3],
    [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  );
  const b = plan(
    [2, 1, 0],
    [
      [0, 1],
      [1, 2],
    ],
  );
  Object.assign(b.blueprintPoints[2], {
    nodeType: N.NEURON,
    neuronDataBlueprint: { hiddenLayerSize: 12, experience: [8] },
    neuronData: { weights: [9] },
    currentExertionLevel: 1,
    policyOrigin: 'other',
    relX: -30,
    relY: 42,
    mass: 2,
    radius: 6,
    bending: 0.77,
    movementType: M.FIXED,
    activationIntervalGene: 2,
    predatorRadiusGene: 6,
    canBeGrabber: true,
    dyeColor: [1, 2, 3],
  });
  Object.assign(b.blueprintPoints[1], { nodeType: N.EYE, eyeTargetType: 1 });
  b.blueprintPoints[0].nodeType = N.SWIMMER;
  a.blueprintPoints[2].eyeTargetType = 1;
  a.blueprintPoints[2].neuronDataBlueprint = { hiddenLayerSize: 11 };
  const before = structuredClone([a, b]);
  const { blueprintPoints: points, loci } = copyTract(a, b, draws(0, 0));
  assert.deepEqual(loci, [key(0), key(1), key(2)]);
  assert.deepEqual(points[0], {
    ...a.blueprintPoints[0],
    nodeType: N.NEURON,
    neuronDataBlueprint: { hiddenLayerSize: 12 },
    activationIntervalGene: 2,
    predatorRadiusGene: 6,
    canBeGrabber: true,
    dyeColor: [1, 2, 3],
  });
  assert.equal(points[1].eyeTargetType, 1);
  assert.equal(points[2].movementType, M.NEUTRAL);
  assert.equal(points[2].neuronDataBlueprint, null);
  assert(!Object.hasOwn(points[2], 'eyeTargetType'));
  assert.equal(points[3], a.blueprintPoints[3]);
  points[0].dyeColor[0] = 200;
  points[0].neuronDataBlueprint.hiddenLayerSize = 20;
  assert.deepEqual([a, b], before);
});

test('a real embryo owns all cells, including those outside the tract', async (t) => {
  const world = await createBasin({ seed: 7319, scale: 1, gpu: false, rules: 50 });
  const rate = config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(() => {
    config.GLOBAL_MUTATION_RATE_MODIFIER = rate;
    world.dispose();
  });
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const frame = world.population[0].exportBlueprint(),
    donor = structuredClone(frame);
  const first = donor.blueprintPoints[0];
  first.canBeGrabber = !first.canBeGrabber;
  const { blueprintPoints, loci } = copyTract(frame, donor, draws(0.6, 0));
  assert.deepEqual(loci, [first.policyLocus]);
  const input = { ...frame, blueprintPoints, id: 42, generation: 0, lineageRootId: 42 };
  const body = withRandomSource(mulberry32(7319), () => new SoftBody(-1, 300, 220, input, false, null));
  assert(body._evaluateBlueprintViability().ok);
  assert.equal(body.massPoints[0].canBeGrabber, first.canBeGrabber);
  for (const [i, p] of body.blueprintPoints.entries()) {
    assert.notEqual(p, blueprintPoints[i]);
    assert.notEqual(p.dyeColor, blueprintPoints[i].dyeColor);
    if (p.neuronDataBlueprint) assert.notEqual(p.neuronDataBlueprint, blueprintPoints[i].neuronDataBlueprint);
  }
  assert.deepEqual(
    body.blueprintSprings.map((s) => s.restLength),
    frame.blueprintSprings.map((s) => s.restLength),
  );
});
