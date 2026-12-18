import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { bodyComparison, inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { createBasin, compareTraits, DT, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import {
  checkpointBlocks,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { toggleBrace, varyBrace, validBrace } from '../../sim-server/public/full-sim/js/engine/braces.mjs';
import { clearGeometry } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import config from '../../js/config.js';

const oldLimits = {
  NEW_EDGE_STIFFNESS_MAX: 270,
  NEW_EDGE_STIFFNESS_MIN: 120,
  NEW_SPRING_REST_LENGTH_MAX: 14,
};
function wedge(extra = [], links = []) {
  return {
    blueprintPoints: [[-5, 0], [0, 5], [5, 0], ...extra].map(([relX, relY]) => ({
      relX,
      relY,
      mass: 0.5,
      radius: 1,
    })),
    blueprintSprings: [[0, 1], [1, 2], ...links].map(([p1Index, p2Index]) => ({
      p1Index,
      p2Index,
      stiffness: 200,
      damping: 15,
      activationIntervalGene: 1,
    })),
  };
}

test('a passive closure and its inverse preserve tissue, incidents, muscles and connectivity', () => {
  const frame = wedge();
  const [s, t] = frame.blueprintSprings;
  s.contractility = 0.14;
  const original = structuredClone(frame);
  assert.ok(toggleBrace(frame, 1, 0, 2, oldLimits));
  assert.equal(frame.blueprintSprings[0], s);
  assert.equal(frame.blueprintSprings[1], t);
  const extra = frame.blueprintSprings[2];
  assert.equal(extra.restLength, 10);
  assert.equal(extra.isRigid, false);
  assert.equal(extra.contractility, undefined);
  assert.ok(validBrace(frame));
  assert.ok(clearGeometry(frame.blueprintPoints, frame.blueprintSprings));
  delete frame.planChange; // the next generation
  assert.ok(toggleBrace(frame, 1, 2, 0, oldLimits));
  assert.ok(validBrace(frame));
  assert.equal(frame.planChange.brace.added, false);
  delete frame.planChange;
  assert.deepEqual(frame, original);
  varyBrace(frame, { ...oldLimits, MUTATION_CHANCE_BOOL: 1, GLOBAL_MUTATION_RATE_MODIFIER: 0 }, () =>
    assert.fail('zero mutation drew randomness'),
  );
});

test('blocked edits leave the whole proposal untouched', () => {
  const active = wedge([], [[2, 0]]);
  active.blueprintSprings.at(-1).contractility = 0.1;
  const apart = wedge();
  apart.blueprintPoints[2].relX = 15;
  const noPath = wedge();
  noPath.blueprintSprings.shift();
  const limited = wedge([], [[2, 0]]);
  assert.equal(
    toggleBrace(limited, 1, 0, 2, { ...oldLimits, OFFSPRING_MIN_SPRING_TO_POINT_RATIO: 1 }),
    false,
  );
  assert.equal(limited.blueprintSprings.length, 3);
  const division = wedge();
  division.planChange = { division: 2 };
  const through = wedge([[0, -0.5]], [[1, 3]]);
  const cross = wedge([[0, -4]], [[1, 3]]);
  const inside = wedge([[0, 1.5]], [[1, 3]]);
  const loop = wedge(
    [[0, -5]],
    [
      [2, 3],
      [0, 3],
    ],
  );
  for (const body of [active, apart, noPath, division, through, cross, inside, loop]) {
    assert.ok(clearGeometry(body.blueprintPoints, body.blueprintSprings));
    const before = structuredClone(body);
    assert.equal(toggleBrace(body, 1, 0, 2, oldLimits), false);
    assert.deepEqual(body, before);
  }
});

async function world(t) {
  const w = await createBasin({ seed: 1321, rules: 42, gpu: false });
  t.after(() => w.dispose());
  return w;
}
const core = (b) => b.brain.brainNode.neuronData;
const spawn = (p, r) => withRandomSource(mulberry32(r), () => new SoftBody(3000 + r, 300, 200, p));

// Controlled relatives with a tagged, separate muscle and the same cell origins.
function scaffold(w, closed, id) {
  const g = structuredClone(w.population[0].exportBlueprint());
  const roles = [3, 2, 5, 6, 2];
  g.blueprintPoints = [
    [-4, 0],
    [0, 5],
    [4, 0],
    [10, 1],
    [15, 0],
  ].map(([relX, relY], i) => ({
    ...g.blueprintPoints.find((p) => p.nodeType === roles[i]),
    nodeType: roles[i],
    policyLocus: 'locus/65/' + i,
    radius: 1,
    mass: 0.5,
    relX,
    relY,
    bending: i === 1 ? 0.7 : 0,
  }));
  g.temporalGene = { mask: 8, mix: 2, rate: 0.08, halfLife: 3 };
  const L = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
  ];
  if (closed) L.unshift([0, 2]);
  g.blueprintSprings = L.map(([i, j]) => {
    const a = g.blueprintPoints[i],
      b = g.blueprintPoints[j];
    return {
      p1Index: i,
      p2Index: j,
      stiffness: 210,
      damping: 16,
      isRigid: false,
      activationIntervalGene: 1,
      restLength: Math.hypot(a.relX - b.relX, a.relY - b.relY),
      ...(i === 2 ? { contractility: 0.16 } : {}),
    };
  });
  const t = withRandomSource(mulberry32(id), () => new SoftBody(id, 200, 200, g, true));
  t.lineageRootId = 65;
  return t;
}
function tag(p) {
  const x = core(p);
  for (let i = 0; i < x.inputVectorSize; i++)
    x.weightsIH[0][i] = x.innatePolicy.weightsIH[0][i] + 0.1 + i * 0.001;
  for (let j = 0; j < x.outputVectorSize; j++) x.biasesO[j] = x.innatePolicy.biasesO[j] + 0.5 + j * 0.01;
  for (let j = 0; j < x.outputVectorSize; j++) x.weightsHO[j][0] = x.innatePolicy.weightsHO[j][0] + 0.245;
  x.temporal.weights.fill(0.04);
  x.hiddenState.fill(0.5);
  x.rewardBaseline = 10;
}

function inherited(p, child, added) {
  assert.ok(validBrace(child));
  assert.equal(child.planChange.brace.added, added);
  assert.equal(child._evaluateBlueprintViability().ok, true);
  assert.equal(child.currentMaxEnergy, p.currentMaxEnergy);
  assert.deepEqual(
    child.massPoints.map((q) => q.policyOrigin),
    p.massPoints.map((q) => q.policyOrigin),
  );
  const x = core(p),
    y = core(child);
  assert.deepEqual(y.policyLayout.outputs, x.policyLayout.outputs);
  assert.equal(y.inputVectorSize, x.inputVectorSize + (added ? 1 : -1));
  let fresh = 0;
  for (const [i, label] of y.policyLayout.inputs.entries()) {
    const j = x.policyLayout.inputs.indexOf(label);
    if (j < 0) {
      assert.match(label, /^strain\//);
      assert.equal(y.weightsIH[0][i], y.innatePolicy.weightsIH[0][i]);
      fresh++;
      continue;
    }
    const base = x.innatePolicy.weightsIH[0][j];
    assert.equal(y.innatePolicy.weightsIH[0][i], base);
    assert.equal(y.weightsIH[0][i], base + 0.25 * (x.weightsIH[0][j] - base));
  }
  assert.equal(fresh, added ? 1 : 0);
  for (let j = 0; j < x.outputVectorSize; j++) {
    const base = x.innatePolicy.biasesO[j];
    assert.equal(y.biasesO[j], base + 0.25 * (x.biasesO[j] - base));
    const initial = x.innatePolicy.weightsHO[j][0];
    assert.equal(y.weightsHO[j][0], initial + 0.25 * (x.weightsHO[j][0] - initial));
  }
  assert.ok(x.temporal.products?.length > 0 && x.temporal.weights.length > 0);
  assert.equal(y.temporal.weights.length, x.temporal.weights.length);
  assert.ok(y.temporal.weights.every((v) => v === 0.01));
  assert.equal(y.rewardBaseline, 0);
  assert.ok(y.hiddenState.every((v) => v === 0));
}

test('seeded direct mutations in both directions transfer unrelated movement and survive later growth', async (t) => {
  const w = await world(t);
  for (const [closed, seed] of [
    [true, 127],
    [false, 477],
  ]) {
    const p = scaffold(w, closed, 65);
    tag(p);
    const bytes = encodeBody(p);
    const b = spawn(p, seed);
    inherited(p, b, !closed);
    assert.deepEqual(encodeBody(p), bytes);
    assert.equal(compareTraits(p, b).anatomyChanged, false);
    assert.match(compareTraits(p, b).description, /brace/);
    const html = bodyComparison(b, inspectDevelopment(b), nodeNames, true);
    assert.match(html, closed ? /Brace released at birth/ : /Brace added at birth/);
    const [plan, living] = html.split('<figcaption>Inherited');
    assert.match(plan, /#ffe39a/);
    assert.doesNotMatch(living, /#ffe39a/);
    assert.equal(plan.includes('stroke-dasharray'), closed);
    const before = core(b),
      motor = before.policyLayout.outputs.findIndex((s) => s.startsWith('muscle/'));
    const marker = before.biasesO[motor],
      key = before.policyLayout.outputs[motor];
    assert.ok(motor >= 0);
    assert.equal(!!b.bends?.some((j) => j.c === b.massPoints[1]), closed);
    // The next generation inherits the actual mesh, not the event marker.
    const saved = config.GLOBAL_MUTATION_RATE_MODIFIER;
    try {
      config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
      const next = spawn(b, 747);
      assert.deepEqual(next.blueprintSprings, b.blueprintSprings);
      assert.notEqual(next.blueprintSprings, b.blueprintSprings);
      assert.equal(next.planChange?.brace, undefined);
      assert.deepEqual(core(next).policyLayout, before.policyLayout);
    } finally {
      config.GLOBAL_MUTATION_RATE_MODIFIER = saved;
    }
    Object.assign(b.growthGenome, {
      growthStages: [],
      growthChancePerTick: 1,
      minEnergyRatioToGrow: 0,
      nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    });
    Object.assign(b.growthGenome.growthPlan, {
      appendageBias: 1,
      branchDepthCap: 3,
      extension: 1.05,
      bend: 0.1,
      taper: 0.85,
      continuation: 1,
      symmetryMode: 'none',
      bending: 0.8,
    });
    b.creatureEnergy = b.currentMaxEnergy;
    withRandomSource(mulberry32(13), () => {
      for (let i = 0; i < 25 && !b.maturation; i++) b._attemptGrowthStep(DT);
    });
    assert.ok(b.maturation);
    assert.ok(b.totalGrowthEnergySpent > 0);
    assert.ok(validBrace(b));
    const after = core(b);
    assert.equal(after.biasesO[after.policyLayout.outputs.indexOf(key)], marker);
    const copy = decodeBody(encodeBody(b), {});
    assert.ok(validBrace(copy));
    copy.planChange.brace.added = closed;
    assert.throws(() => decodeBody(encodeBody(copy), {}));
  }
});

test('real pollen release, either brace mutation, a dormant save and germination keep mapped policy rows', async (t) => {
  const w = await world(t);
  w.fluid.reefs = null;
  w.fluid.Vx.fill(0);
  w.fluid.Vy.fill(0);
  for (const [closed, seed] of [
    [true, 386],
    [false, 308],
  ]) {
    w.state.lightField.fill(1);
    w.state.nutrientField.fill(1);
    const dad = scaffold(w, closed, 65),
      mom = scaffold(w, closed, 66);
    tag(dad);
    w.population.splice(0, w.population.length, dad, mom);
    for (const p of w.population) {
      p.creatureEnergy = p.currentMaxEnergy;
      p.effectiveReproductionCooldown = 120;
      p.ticksSinceBirth = 72;
      p.dispersalGenes = { allocation: p === dad ? 1 : 0, affinity: 0.5, tolerance: 0.3, dormancy: 0.5 };
    }
    const system = createDispersal({ state: w.state, config, rng: mulberry32(seed) });
    for (let i = 0; i < 600 && !system.motes.length; i++) system.step(DT, 1);
    const grain = system.motes[0];
    assert.ok(grain.passesPolicy);
    w.population.shift();
    const p = mom.massPoints[0].pos;
    mom.translateBody(grain.x - p.x, grain.y - p.y);
    system.step(DT, 1);
    const mote = system.motes[0];
    assert.ok(dormantSeeds.has(mote));
    const asleep = decodeBody(seedFrame(mote, encodeBody), {});
    assert.equal(asleep.policyParentId, 65);
    inherited(dad, asleep, !closed);
    Object.assign(mote, { x: 350, y: 220, landed: true, readyAt: 0 });
    const [child] = system.step(DT, 1);
    inherited(dad, child, !closed);
  }
});

test('a natural brace mutation on an admitted child survives a full checkpoint and exact continuation', async (t) => {
  const w = await world(t);
  for (let i = 0; i < 40; i++) w.step();
  const matched = w.population.find((b) => b.planChange?.brace);
  assert.ok(matched);
  const file = await new Response(saveStream(w)).blob();
  async function digest(world) {
    const h = createHash('sha256');
    for await (const block of checkpointBlocks(world)) h.update(block);
    return h.digest('hex');
  }
  for (let i = 0; i < 50; i++) w.step();
  const after = await digest(w);
  const copy = await loadStream(file.stream());
  t.after(() => copy.dispose());
  assert.ok(validBrace(copy.population.find((b) => b.id === matched.id)));
  for (let i = 0; i < 50; i++) copy.step();
  assert.equal(await digest(copy), after);
});
