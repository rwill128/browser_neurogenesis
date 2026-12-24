import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import {
  packView,
  unpackView,
  unpackRecording,
  activityBytes,
} from '../../sim-server/public/observatory/viewPacket.mjs';

import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import {
  clearGeometry,
  reshapeRepeat,
} from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { duplicateArm } from '../../sim-server/public/full-sim/js/engine/duplicateArm.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { armOrigin } from '../../sim-server/public/observatory/armOrigins.mjs';
import { inspectArms } from '../../sim-server/public/observatory/frameArms.mjs';
import { inspectDevelopment, bodyComparison } from '../../sim-server/public/observatory/development.mjs';

const settings = {
  GROWTH_MAX_POINTS_PER_CREATURE: 24,
  GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4,
  NEW_SPRING_REST_LENGTH_MAX: 14,
};
const sites = (b) => b.blueprintPoints.map((p) => p.frameSite);
const born = (b, seed) => withRandomSource(mulberry32(seed), () => new SoftBody(-1, 300, 210, b));
const make = (coords, edges) => ({
  blueprintPoints: coords.map(([relX, relY], i) => ({
    relX,
    relY,
    mass: 1,
    radius: 1,
    policyLocus: 'locus/5/' + i,
    bending: 0.8,
    neuronDataBlueprint: { hiddenLayerSize: 9 },
  })),
  blueprintSprings: edges.map(([p1Index, p2Index]) => ({
    p1Index,
    p2Index,
    restLength: 5,
    damping: 2,
    stiffness: 135,
    contractility: 0.5,
  })),
  growthGenome: { growthPlan: { branchDepthCap: 2, continuation: 1 } },
});
const mirror = () =>
  make(
    [
      [0, 0],
      [6, 0],
      [3, 5],
      [4, 10],
    ],
    [
      [0, 1],
      [0, 2],
      [1, 2],
      [2, 3],
    ],
  );
const ray = () =>
  make(
    [
      [0, 0],
      [5, 0],
      [10, 0],
    ],
    [
      [0, 1],
      [1, 2],
    ],
  );
const draws =
  (...a) =>
  () => {
    assert.ok(a.length, 'unexpected redraw');
    return a.shift();
  };

test('a reflected arm reverses the socket linkage without reversing the muscle response', () => {
  const b = mirror();
  Object.assign(b.blueprintPoints[3], {fangAngle:.2, fangSwing:-.8, touchTurn:.6, touchGain:.3, fangReach:1.4});
  assert.equal(duplicateArm(b, {...settings,EVOLUTION_RULES:200}, draws(0,0,0)), true);
  const {fangAngle,fangSwing,touchTurn,touchGain,fangReach}=b.blueprintPoints[5];
  assert.deepEqual([fangAngle,fangSwing,touchTurn,touchGain,fangReach],[-.2,.8,-.6,.3,1.4]);
});

test('a boundary triangle mirrors a chain around two fixed supports and preserves its mechanical genes', () => {
  const b = mirror(),
    before = structuredClone(b);
  assert.equal(duplicateArm(b, settings, draws(0, 0, 0)), true);
  assert.deepEqual(sites(b), [0, undefined, 17, 18, -33, -34]);
  assert.deepEqual(
    b.blueprintPoints.slice(4).map((p) => [p.relX, p.relY]),
    [
      [3, -5],
      [4, -10],
    ],
  );
  assert.deepEqual(b.blueprintSprings.slice(0, 4), before.blueprintSprings);
  assert.deepEqual(
    b.blueprintSprings.slice(4).map((s) => [s.p1Index, s.p2Index]),
    [
      [0, 4],
      [1, 4],
      [4, 5],
    ],
  );
  for (const s of b.blueprintSprings) assert.equal(s.contractility, 0.5);
  for (let i = 0; i < 4; i++)
    assert.equal(b.blueprintPoints[i].policyLocus, before.blueprintPoints[i].policyLocus);
  for (const i of [4, 5]) {
    const q = b.blueprintPoints[i],
      p = b.blueprintPoints[i - 2];
    assert.equal(q.policyLocus, undefined);
    assert.deepEqual(q.neuronDataBlueprint, p.neuronDataBlueprint);
    assert.notEqual(q.neuronDataBlueprint, p.neuronDataBlueprint);
  }
  assert.ok(validFrame(b, 88));
  assert.equal(reshapeRepeat(b, 2, 1.04, 0.1, 14), 2);
  assert.ok(validFrame(b, 88));
  assert.equal(duplicateArm(b, settings, draws()), false);
});

test('two to five rotated paths can arise on a chain without an axis edge, including shared joint edits', () => {
  for (let copies = 2; copies <= 5; copies++) {
    const b = ray();
    assert.ok(duplicateArm(b, settings, draws(0.8, (copies - 2) / 4, 0, 0)));
    assert.equal(b.blueprintPoints.length, 1 + 2 * copies);
    assert.equal(b.blueprintSprings.length, 2 * copies);
    assert.ok(validFrame(b, 88));
    assert.equal(reshapeRepeat(b, 2, 1.04, 0.1, 14), copies);
    assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
  }
});

test('one failed walk, oversize body, soft clearance or obstructed spring leaves no partial annotation', () => {
  for (const reason of [
    'short',
    'overlap',
    'clearance',
    'crossing',
    'invalid material',
    'dead end',
    'wrong side',
    'limit',
    'old site',
  ]) {
    const b = mirror();
    if (reason === 'short') b.growthGenome.growthPlan.branchDepthCap = 1;
    if (reason === 'dead end') b.growthGenome.growthPlan.branchDepthCap = 3;
    if (reason === 'invalid material') b.blueprintSprings[3].restLength = 20;
    if (reason === 'wrong side') b.blueprintPoints[3].relY = -10;
    if (reason === 'old site') b.blueprintPoints[1].frameSite = 33;
    if (['overlap', 'clearance', 'crossing'].includes(reason)) {
      const [relX, relY] =
        reason === 'overlap' ? [4, -10] : reason === 'clearance' ? [4, -12.4] : [3.5, -7.5];
      b.blueprintPoints.push({ relX, relY, mass: 1, radius: reason === 'crossing' ? 0.65 : 1 });
    }
    const before = structuredClone(b);
    assert.equal(
      duplicateArm(
        b,
        reason === 'limit' ? { ...settings, GROWTH_MAX_POINTS_PER_CREATURE: 5 } : settings,
        () => 0,
      ),
      false,
      reason,
    );
    assert.deepEqual(b, before, reason);
  }
});

test('ordinary conception, dormancy and admission create independent names and one birth note', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 88 });
  t.after(() => w.dispose());
  for (const [id, seed, mirror] of [
    [20, 256, true],
    [25, 217, false],
  ]) {
    const parent = w.living.get(id),
      prior = encodeBody(parent);
    const embryo = born(parent, seed);
    const receipt = embryo.planChange.duplication;
    assert.deepEqual(receipt, { mirrored: mirror, copies: 2, rows: 2 });
    assert.deepEqual(encodeBody(parent), prior);
    assert.ok(sites(parent).every((s) => s === undefined));
    const cold = restSeed({}, embryo, 88);
    const frame = seedFrame(cold, encodeBody);
    assert.throws(() => decodeBody(frame, {}, 87));
    const b = decodeBody(frame, {}, 88);
    assert.deepEqual(encodeBody(b), frame);
    b.id = 800 + id;
    setOrganLoci(b, true);
    const origins = b.massPoints.map((p) => p.policyOrigin);
    assert.deepEqual(
      origins,
      b.blueprintPoints.map((p) => p.policyLocus),
    );
    assert.equal(new Set(origins).size, origins.length);
    assert.ok(origins.slice(-2).every((k) => k.startsWith('locus/' + b.id + '/')));
    assert.equal(inspectArms(b).linked, 2);
    const layout = b.brain.brainNode.neuronData.policyLayout;
    for (const labels of [layout.inputs, layout.outputs]) {
      assert.equal(new Set(labels).size, labels.length);
      assert.ok(labels.every((k) => !k.includes('embryo/')));
    }
    const html = bodyComparison(b, inspectDevelopment(b), nodeNames, true);
    assert.match(html, mirror ? /Mirrored a 2-cell branch/ : /Rotated a 2-cell branch/);
    const child = withRandomSource(mulberry32(61), () => {
      const rate = config.GLOBAL_MUTATION_RATE_MODIFIER;
      try {
        config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
        return new SoftBody(-1, 300, 210, b);
      } finally {
        config.GLOBAL_MUTATION_RATE_MODIFIER = rate;
      }
    });
    assert.equal(armOrigin(b, w.founders), b.id);
    child.id = b.id + 100;
    setOrganLoci(child, true);
    assert.equal(armOrigin(child, w.founders), b.id);
    assert.deepEqual(sites(child), sites(b));
    assert.equal(child.planChange, null);
    for (const change of [
      (q) => q.planChange.duplication.rows++,
      (q) => (q.planChange.division = 3),
      (q) => (q.planChange.duplication.copies = 8),
      (q) => {
        q.planChange.duplication.mirrored = !mirror;
        for (const p of q.blueprintPoints.slice(-2)) p.frameSite *= -1;
      },
    ]) {
      const copy = decodeBody(frame, {}, 88);
      change(copy);
      assert.throws(() => decodeBody(encodeBody(copy), {}, 88));
    }
  }
});

test('turning off variation keeps an irregular plan and new worlds keep the original founder draw', async (t) => {
  const seeded = async (rules) => createBasin({ rules, seed: 1321, scale: 1, gpu: false });
  const prior = await seeded(87);
  t.after(() => prior.dispose());
  const old = prior.population.map((b) => encodeBody(b));
  const current = await seeded(88);
  t.after(() => current.dispose());
  assert.deepEqual(
    current.population.map((b) => encodeBody(b)),
    old,
  );
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const parent = current.living.get(20),
    child = born(parent, 256);
  assert.deepEqual(sites(child), sites(parent));
  assert.equal(child.planChange, null);
});

test('only the birth with a duplication is discoverable, including recordings and reused packets', async (t) => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: 88 });
  t.after(() => w.dispose());
  const target = w.population.at(-1);
  const find = (view) => observeLife(view, 'duplicatedArm');
  assert.equal(find(w).count, 0);
  target.planChange = { duplication: { copies: 2, rows: 2, mirrored: true } };
  const { packet } = packView(w, target.id);
  const n = w.population.length;
  assert.equal(packet.counts.activities - activityBytes(n, 87), Math.ceil(n / 8));
  const recording = unpackRecording(structuredClone(packet));
  const live = unpackView(packet);
  for (const view of [w, live, recording]) {
    assert.equal(find(view).count, 1);
    assert.equal(find(view).body.id, target.id);
  }
  assert.ok(recording.population.every((body) => !body.shape));
  target.planChange = { repeat: { row: 1, copies: 2, bend: 0.1, stretch: 1 } };
  unpackView(packView(w, target.id, live.buffers).packet, live);
  assert.equal(find(live).count, 0);
  assert.equal(find(recording).count, 1);
  const legacy = await createBasin({ gpu: false, seed: 1321, rules: 87 });
  t.after(() => legacy.dispose());
  assert.equal(unpackView(packView(legacy).packet).hasDuplications, false);
});
