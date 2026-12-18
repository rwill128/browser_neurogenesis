import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../js/classes/SoftBody.js';
import config from '../../js/config.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import {
  clearGeometry,
  varyGeometry,
} from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import {
  divideLink,
  fuseJoint,
  varyJoints,
} from '../../sim-server/public/full-sim/js/engine/intercalation.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const limits = {
  GROWTH_MAX_POINTS_PER_CREATURE: 24,
  GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4,
  OFFSPRING_MIN_BLUEPRINT_POINTS: 3,
  NEW_SPRING_REST_LENGTH_MAX: 14,
};
function plan(points, links) {
  return {
    blueprintPoints: points.map(([relX, relY], i) => ({
      relX,
      relY,
      radius: 1,
      mass: 0.5,
      policyLocus: 'locus/0/' + i,
      dyeColor: [10, 100, 120],
    })),
    blueprintSprings: links.map(([i, j]) => ({
      p1Index: i,
      p2Index: j,
      restLength: Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]),
      isRigid: false,
      stiffness: 200,
      damping: 18,
      contractility: 0.08,
      activationIntervalGene: 3,
    })),
  };
}
const triangle = () =>
  plan(
    [
      [0, 0],
      [10, 0],
      [4, 6],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 0],
    ],
  );
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' vs ' + b);

function budget(b) {
  const p = b.blueprintPoints,
    s = b.blueprintSprings;
  return [
    p.reduce((z, p) => z + p.mass, 0),
    p.reduce((z, p) => z + p.radius * p.radius, 0),
    s.reduce((z, e) => z + e.restLength, 0),
  ];
}

test('division makes an unbraced loop and spends exactly the original tissue and unloaded length', () => {
  const b = triangle(),
    parent = structuredClone(b);
  assert.ok(divideLink(b, 0, false, 0.4, limits));
  assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
  assert.deepEqual(
    b.blueprintSprings.map((s) => [s.p1Index, s.p2Index]),
    [
      [0, 3],
      [1, 2],
      [2, 0],
      [3, 1],
    ],
  );
  budget(b).forEach((v, i) => near(v, budget(parent)[i]));
  const [a, , , c] = b.blueprintSprings;
  near(1 / a.stiffness + 1 / c.stiffness, 1 / 200);
  near(1 / a.damping + 1 / c.damping, 1 / 18);
  assert.equal(a.contractility, c.contractility);
  assert.equal(c.activationIntervalGene, 3);
  assert.equal(b.blueprintPoints[3].policyLocus, undefined);
  assert.notEqual(b.blueprintPoints[3].dyeColor, b.blueprintPoints[0].dyeColor);
  assert.ok(fuseJoint(b, 3, false, limits));
  budget(b).forEach((v, i) => near(v, budget(parent)[i]));
  near(b.blueprintSprings[0].stiffness, 200);
  near(b.blueprintSprings[0].damping, 18);
  assert.deepEqual(
    b.blueprintPoints.map((p) => p.policyLocus),
    parent.blueprintPoints.map((p) => p.policyLocus),
  );
});

test('unsafe geometry, bridges through a third cell, duplicate edges and dimensional limits are rejected atomically', () => {
  const reject = (b, fn) => {
    const original = structuredClone(b);
    assert.equal(fn(b), false);
    assert.deepEqual(b, original);
  };
  reject(triangle(), (b) => divideLink(b, 0, false, 0.5, { ...limits, GROWTH_MAX_POINTS_PER_CREATURE: 3 }));
  reject(triangle(), (b) => divideLink(b, 0, false, 0.1, limits));
  reject(triangle(), (b) => fuseJoint(b, 0, true, limits));
  const crowded = plan(
    [
      [0, 0],
      [4, 0],
      [2, 6],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 0],
    ],
  );
  reject(crowded, (b) => divideLink(b, 0, false, 0.5, limits));
  const excess = triangle();
  excess.blueprintSprings[0].restLength = 40;
  reject(excess, (b) => divideLink(b, 0, false, 0.5, limits));
  const malformed = triangle();
  malformed.blueprintSprings[0].damping = NaN;
  reject(malformed, (b) => divideLink(b, 0, false, 0.5, limits));
  const blocked = plan(
    [
      [0, 0],
      [4, 6],
      [8, 0],
      [4, 0],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ],
  );
  assert.ok(clearGeometry(blocked.blueprintPoints, blocked.blueprintSprings));
  reject(blocked, (b) => fuseJoint(b, 1, false, limits));
  const filled = plan(
    [
      [0, 0],
      [10, 0],
      [4, 6],
      [13, 0],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [1, 3],
    ],
  );
  reject(filled, (b) => fuseJoint(b, 0, false, limits));
  reject(filled, (b) => fuseJoint(b, 1, false, limits));
  varyJoints(filled, { ...limits, GLOBAL_MUTATION_RATE_MODIFIER: 0, MUTATION_CHANCE_BOOL: 1 }, () =>
    assert.fail('draw at zero mutation'),
  );
});

test('a bent path can fuse through a valid chord, retaining the recipient and remapping all other indices', () => {
  const b = plan(
    [
      [0, 0],
      [4, 5],
      [9, 0],
      [5, -5],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ],
  );
  const before = budget(b);
  assert.ok(fuseJoint(b, 1, true, limits));
  const after = budget(b);
  near(after[0], before[0]);
  near(after[1], before[1]);
  assert.ok(after[2] < before[2]);
  assert.equal(b.blueprintPoints[1].policyLocus, 'locus/0/2');
  near(b.blueprintPoints[1].mass, 1);
  assert.deepEqual(
    b.blueprintSprings.map((s) => [s.p1Index, s.p2Index]),
    [
      [1, 0],
      [1, 2],
      [2, 0],
    ],
  );
});

test('a divided muscle gets fresh channels and unaffected sensing and actuation survive admission and descent', async (t) => {
  const w = await createBasin({ rules: 31, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const frame = (b) =>
    Object.assign(
      Object.create(b),
      structuredClone({ blueprintPoints: b.blueprintPoints, blueprintSprings: b.blueprintSprings }),
    );
  const born = (id, b) => withRandomSource(mulberry32(id + 921), () => new SoftBody(id, 250, 220, b));
  let body, k;
  outer: for (const b of w.population) {
    if (!b.brain?.brainNode?.neuronData?.policyLayout) continue;
    for (let i = 0; i < b.blueprintSprings.length; i++) {
      if (!divideLink(frame(b), i, false, 0.4, config)) continue;
      body = frame(b);
      k = i;
      break outer;
    }
  }
  assert.ok(body);
  const keep = (k + 1) % body.blueprintSprings.length;
  for (const j of [k, keep]) Object.assign(body.blueprintSprings[j], { isRigid: false, contractility: 0.1 });
  const donor = born(710, body),
    nd = donor.brain.brainNode.neuronData;
  const strain = nd.policyLayout.inputs.filter((s) => s.startsWith('strain/'));
  const retained = strain[keep],
    lost = strain[k];
  const retainedOut = 'muscle/' + retained.slice(7) + '/mean',
    lostOut = 'muscle/' + lost.slice(7) + '/mean';
  const input = nd.policyLayout.inputs.indexOf(retained),
    output = nd.policyLayout.outputs.indexOf(retainedOut);
  assert.ok(output >= 0 && nd.policyLayout.outputs.includes(lostOut));
  nd.innatePolicy.biasesO[output] = 0.25;
  nd.biasesO[output] = 2.25;
  nd.innatePolicy.weightsIH[0][input] = 0.5;
  nd.weightsIH[0][input] = 2.5;
  const candidate = frame(donor);
  assert.ok(divideLink(candidate, k, false, 0.4, config));
  const child = born(-1, candidate);
  child.id = 711;
  setOrganLoci(child, true);
  const locus = child.blueprintPoints.at(-1).policyLocus;
  assert.ok(locus.startsWith('locus/711/'));
  const grandson = born(712, child);
  for (const [b, v] of [
    [child, 0.5],
    [grandson, 0.125],
  ]) {
    const state = b.brain.brainNode.neuronData,
      layout = state.policyLayout;
    assert.equal(new Set(layout.inputs).size, layout.inputs.length);
    assert.equal(new Set(layout.outputs).size, layout.outputs.length);
    assert.ok(!layout.inputs.includes(lost) && !layout.outputs.includes(lostOut));
    assert.equal(layout.inputs.filter((s) => s.startsWith('strain/') && s.includes(locus)).length, 2);
    assert.equal(layout.outputs.filter((s) => s.startsWith('muscle/') && s.includes(locus)).length, 4);
    near(state.biasesO[layout.outputs.indexOf(retainedOut)], 0.25 + v);
    near(state.weightsIH[0][layout.inputs.indexOf(retained)], 0.5 + v);
    assert.equal(state.learningUpdates, 0);
    assert.ok(!b.planChange);
  }
});

test('one draw can divide or absorb tissue, keeping a simultaneous reshape note', () => {
  const controls = {
    ...limits,
    GLOBAL_MUTATION_RATE_MODIFIER: 1,
    MUTATION_CHANCE_BOOL: 1,
    BODY_SCALE_MUTATION_CHANCE: 1,
    BODY_SCALE_MUTATION_MAGNITUDE: 0.1,
  };
  const draws =
    (...v) =>
    () => {
      assert.ok(v.length);
      return v.shift();
    };
  const b = triangle(),
    stats = [];
  b._bumpMutationStat = (key) => stats.push(key);
  varyJoints(b, controls, draws(0, 0.7, 0.1, 0.01, 0.5));
  assert.deepEqual(b.planChange, { division: 3 });
  varyGeometry(b, controls, draws(0, 0.75, 0.99, 0.99));
  assert.deepEqual(b.planChange, { division: 3, scale: 1.05 });
  b.planChange = null;
  varyJoints(b, controls, draws(0, 0.7, 0.9, 0.99));
  assert.deepEqual(b.planChange, { fusion: true });
  assert.deepEqual(stats, ['linkDivided', 'bodyScale', 'jointFused']);
  assert.equal(b.blueprintPoints.length, 3);
});

test('the change follows the local spring under rotation and translation', () => {
  const a = triangle(),
    b = triangle();
  for (const p of b.blueprintPoints) [p.relX, p.relY] = [21 - p.relY, 16 + p.relX];
  for (const mesh of [a, b]) assert.ok(divideLink(mesh, 0, true, 0.35, limits));
  for (let i = 0; i < a.blueprintPoints.length; i++) {
    near(b.blueprintPoints[i].relX, 21 - a.blueprintPoints[i].relY);
    near(b.blueprintPoints[i].relY, 16 + a.blueprintPoints[i].relX);
  }
  assert.deepEqual(a.blueprintSprings, b.blueprintSprings);
});
