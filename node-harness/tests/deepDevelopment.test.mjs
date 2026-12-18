import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { duplicateGrow } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { inspectMemory, pinnedNeuron } from '../../sim-server/public/observatory/neuralView.mjs';
import { expression, markSites } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { collectProofs, validProofs } from '../../sim-server/public/full-sim/js/engine/materialIdentity.mjs';
import {
  inheritedSites,
  applyGrowthPolicy,
} from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import { inspectSites, pinnedSite } from '../../sim-server/public/observatory/growthSites.mjs';
import { inspectMotors, pinnedMotor } from '../../sim-server/public/observatory/motorView.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { runtimeState, syncRuntimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';
import { initializeSpatialGrid } from '../../sim-server/public/full-sim/js/engine/initWorld.mjs';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const run = (seed, f) => withRandomSource(mulberry32(seed), f);
const gene = (i) => ({ id: 'site-750003-' + i, seed: 1, fidelity: 0 });
const source = () => ({
  growthProgramState: {},
  growthGenome: { growthProgram: [0, 1].map((i) => ({ op: 'GROW', site: gene(i) })) },
  blueprintPoints: [1, 7].map((i) => ({ policyLocus: 'locus/750003/' + i })),
  massPoints: [
    { pos: { x: 0, y: 0 }, nodeType: 3, policyOrigin: 'locus/750003/1' },
    { pos: { x: 2, y: 0 }, nodeType: 6, policyOrigin: 'locus/750003/7' },
  ],
});

// Synthetic material graph. The two surviving endpoints share ancestry,
// so recursively expanding both names would grow exponentially.
function chain(depth, rules = 38, firstRole = 3) {
  config.EVOLUTION_RULES = rules;
  const body = source();
  body.massPoints[0].nodeType = firstRole;
  for (let i = 0; i < depth; i++) {
    const op = expression(body, gene(i % 2));
    const p = { pos: { x: 4 + 2 * i, y: (i % 2) + 1 }, nodeType: 5 };
    op.mark(p, ...body.massPoints, i % 3, 'tip');
    op.commit();
    body.massPoints = [p, body.massPoints[0]];
  }
  return body;
}

test('the versioned material key bounds recursive growth, preserving every short and legacy identity', () =>
  withDevelopmentFamily(() =>
    withRandomSource(
      () => assert.fail('identity consumed RNG'),
      () => {
        assert.deepEqual(chain(2, 37), chain(2));
        assert.equal(chain(3, 37).massPoints[0].policyOrigin, undefined);
        const b = chain(120),
          p = b.massPoints[0];
        assert.equal(p.policyOrigin, 'dev/site-750003-1/59/2/0/tip/-1/~1-d22a3abec9b04b2c');
        assert.equal(p.materialProof.split('|').length, 118);
        assert.equal(p.policyOrigin, chain(120).massPoints[0].policyOrigin);
        assert.notEqual(p.policyOrigin, chain(120, 38, 4).massPoints[0].policyOrigin);
        const e = expression(b, gene(0));
        function mark([a, z], mirror = false, op = e) {
          const r = { pos: { x: 0, y: 4 } };
          op.mark(r, a, z, 0, 'brace', mirror);
          return r;
        }
        const original = mark(b.massPoints);
        assert.ok(original.materialProof);
        assert.deepEqual(original, mark(b.massPoints.slice().reverse()));
        assert.notEqual(original.policyOrigin, mark(b.massPoints, true).policyOrigin);
        b.id = 998;
        const program = b.growthGenome.growthProgram,
          copy = duplicateGrow(program, () => 0);
        program.push(copy);
        markSites(b);
        assert.notEqual(copy.site.id, program[0].site.id);
        assert.notEqual(
          original.policyOrigin,
          mark(b.massPoints, false, expression(b, copy.site)).policyOrigin,
        );
        assert.equal(mark([{ ...p, materialProof: undefined }, b.massPoints[1]]).policyOrigin, undefined);
      },
    ),
  ));

test('a missing ancestral site, lost anchor, ambiguous proof or colliding key never releases learned tissue', () =>
  withDevelopmentFamily(() => {
    const body = chain(9);
    const [p, q] = body.massPoints;
    const proofs = collectProofs(body.massPoints);
    const input = 'organ/' + p.policyOrigin + '/5/Local R';
    const muscle = 'muscle/' + p.policyOrigin + '/5:' + q.policyOrigin + '/5/mean';
    assert.ok(validProofs(proofs));
    assert.ok(inheritedSites(body, { proofs })(muscle));
    assert.ok(!inheritedSites(body, { proofs: proofs.slice(0, 1) })(muscle));
    assert.ok(!inheritedSites(body)(input));
    assert.ok(!inheritedSites(body, { proofs: proofs.concat(proofs) })(input));
    assert.ok(!validProofs([proofs[0] + 'a']));
    const lost = structuredClone(body);
    lost.growthGenome.growthProgram.pop();
    assert.ok(!inheritedSites(lost, { proofs })(input));
    body.blueprintPoints.pop();
    assert.ok(!inheritedSites(body, { proofs })(input));
    // Simulate a colliding donor. Its label matches the newborn exactly,
    // but a different material witness must defeat the dormant lookup.
    const deliver = (prior) => {
      const nd = {
        policyLayout: { inputs: [input], outputs: [], proofs },
        pendingProofs: prior,
        biasesH: [0],
        weightsIH: [[0]],
        innatePolicy: { weightsIH: [[0]] },
        pendingGrowth: { inputs: new Map([[input, [1, 1.25]]]), outputs: new Map(), width: 1 },
      };
      applyGrowthPolicy(nd, { inputs: [], outputs: [] });
      return nd.weightsIH[0][0];
    };
    assert.equal(deliver(proofs.slice()), 1.25);
    assert.equal(deliver([p.policyOrigin + '=' + q.materialProof]), 0);
    assert.equal(deliver(undefined), 0);
    // Even a legitimate newly arrived sensor must not reconnect through
    // an unrelated already active motor with an identical digest.
    const outputs = [0, 1].map((i) => q.policyOrigin + '/SWIMMER/' + i);
    function temporal(prior) {
      const nd = {
        policyLayout: { inputs: [input], outputs, proofs },
        pendingProofs: prior,
        biasesH: [0],
        weightsIH: [[0]],
        innatePolicy: { weightsIH: [[0]] },
        temporal: { slots: [0], weights: [0] },
        pendingGrowth: {
          inputs: new Map([[input, [1, 1.25]]]),
          outputs: new Map(),
          width: 1,
          temporal: { inputs: [input], outputs, links: [0, 0, 0.125] },
        },
      };
      applyGrowthPolicy(nd, { inputs: [], outputs });
      assert.equal(nd.weightsIH[0][0], 1.25);
      return nd.temporal.weights[0];
    }
    assert.equal(temporal(proofs), 0.125);
    assert.equal(temporal([proofs[0], q.policyOrigin + '=' + p.materialProof]), 0);
  }));

test('site and motor locks follow the actual compact tip through reordering and disappear on loss', () =>
  withDevelopmentFamily(() => {
    const b = chain(7),
      p = b.massPoints[0];
    const key = inspectMotors(b)[0].key;
    const site = inspectSites(b)[0].key;
    b.massPoints.reverse();
    assert.ok(pinnedMotor({}, b, key) === p);
    assert.deepEqual(pinnedSite({}, b, site).cells, [1]);
    b.massPoints.pop();
    assert.equal(pinnedMotor({}, b, key), null);
    assert.deepEqual(pinnedSite({}, b, site).cells, []);
  }));

async function digest(w) {
  const h = createHash('sha256');
  for await (const frame of checkpointFrames(w)) h.update(frame);
  return h.digest('hex');
}

test('a queued deep bud, pollen release and deferred offspring rows survive exact continuation', async (t) => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 38 });
  t.after(() => w.dispose());
  // Long identifiers make third-tip overflow reproducible in a young world.
  for (const b of w.population) {
    const g = b.growthGenome;
    Object.assign(g, {
      growthStages: [],
      growthChancePerTick: 1,
      minEnergyRatioToGrow: 0,
      growthCooldownTicks: 1,
      nodesPerGrowthWeights: [{ count: 3, weight: 1 }],
      distanceRangeWeights: [{ key: 'near', min: 4, max: 9, weight: 1 }],
    });
    Object.assign(g.growthPlan, {
      symmetryMode: 'none',
      appendageBias: 1,
      branchDepthCap: 3,
      bend: 0.1,
      extension: 1.05,
      taper: 0.85,
      continuation: 1,
    });
    g.growthProgram[0].site = {
      ...g.growthProgram[0].site,
      id: 'site-' + (1000000000 + b.id) + '-0',
      fidelity: 1,
    };
    g.growthProgram[0].patternPeriod = 1;
    g.growthProgram[1] = { op: 'HALT' };
    b.creatureEnergy = b.currentMaxEnergy;
  }
  w.step();
  const queued = w.population.flatMap((b) => b.maturation?.pending ?? []).find((q) => q.point.materialProof);
  assert.ok(queued);
  const first = await new Response(saveStream(w)).blob();
  const proof = queued.point.materialProof;
  queued.point.materialProof += 'x';
  await assert.rejects(loadStream(saveStream(w)), /checkpoint/);
  queued.point.materialProof = proof;
  while (w.tick < 160) w.step();
  const expected = await digest(w);
  const resumed = await loadStream(first.stream());
  t.after(() => resumed.dispose());
  while (resumed.tick < 160) resumed.step();
  assert.equal(await digest(resumed), expected);
  const again = await loadStream(saveStream(resumed));
  t.after(() => again.dispose());
  assert.equal(await digest(again), expected);
  assert.ok(again.dispersal.motes.some((m) => m.policy?.template?.proofs));
  assert.ok(again.population.some((b) => b.brain.brainNode?.neuronData?.pendingProofs));
});

// One funded construction under real neural control, spring motion and
// CPU fluid. Neither the type of the tip nor its commands are prescribed.
function develop(b, seed, observe) {
  const dt = 1 / 60,
    fluidField = new FluidField(16, 0, 0, dt, 600 / 16, 440 / 16);
  const state = { softBodyPopulation: [b], particles: [], fluidField };
  syncRuntimeState({ fluidField, softBodyPopulation: state.softBodyPopulation });
  b.setSpatialGrid(initializeSpatialGrid(state, config));
  b.setParticles(state.particles);
  b.setLightField(new Float32Array(256).fill(1));
  b.setNutrientField(new Float32Array(256).fill(1));
  b.creatureEnergy = b.currentMaxEnergy;
  Object.assign(b.growthGenome, { growthChancePerTick: 1, minEnergyRatioToGrow: 0, growthCooldownTicks: 1 });
  run(seed, () => {
    for (let i = 0; i < 540; i++) {
      rebuildSpatialGrid(state, config);
      b.updateSelf(dt, fluidField);
      fluidField.step(i);
      assert.ok(!b.isUnstable);
      observe?.(b.brain.brainNode.neuronData);
      if (b.growthEventsCompleted && !b.maturation) return;
    }
    assert.fail('incomplete construction');
  });
}

test('a learned input arrives at the matching third tip after pollen capture and embryo restore', async (t) => {
  const world = await createBasin({ gpu: false, scale: 1, rules: 38, seed: 1321 });
  t.after(() => world.dispose());
  const saved = { ...runtimeState };
  t.after(() => syncRuntimeState(saved));
  withDevelopmentFamily(() => {
    Object.assign(config, {
      EVOLUTION_RULES: 38,
      GRID_CELL_SIZE: 25,
      GRID_COLS: 24,
      GRID_ROWS: 18,
      DYE_ECOLOGY_ENABLED: false,
    });
    const seed = 20;
    const b = run(seed, () => new Founder(654321, 300, 215));
    const g = b.growthGenome;
    Object.assign(g, {
      growthStages: [],
      nodesPerGrowthWeights: [{ count: 3, weight: 1 }],
      distanceRangeWeights: [{ key: 'near', min: 4, max: 9, weight: 1 }],
    });
    Object.assign(g.growthPlan, {
      symmetryMode: 'none',
      appendageBias: 1,
      branchDepthCap: 3,
      bend: 0.1,
      extension: 1.05,
      taper: 0.85,
      continuation: 1,
    });
    g.growthProgram[0].site.fidelity = 1;
    g.growthProgram[0].patternPeriod = 1;
    develop(b, seed + 3277);
    const src = b.brain.brainNode.neuronData,
      tip = b.massPoints.at(-1);
    assert.equal(tip.branchDepth, 3);
    assert.ok(tip.materialProof.length > 216);
    const j = src.policyLayout.inputs.findIndex(
      (k, i) =>
        k.startsWith('organ/' + tip.policyOrigin + '/') &&
        src.weightsIH[0][i] !== src.innatePolicy.weightsIH[0][i],
    );
    assert.ok(j >= 0);
    const key = src.policyLayout.inputs[j],
      base = src.innatePolicy.weightsIH[0][j];
    const expected = base + 0.25 * (src.weightsIH[0][j] - base);
    const unit = src.localMemory.rows.find((r) => r.origin.startsWith(tip.policyOrigin + '/unit/'));
    const memory = inspectMemory(b).find((row) => row.index === b.massPoints.length - 1);
    assert.notEqual(unit.theta[0], unit.innate[0]);
    const donor = unpackPolicy(snapshotPolicy(src));
    assert.notEqual(donor.policyLayout.proofs, src.policyLayout.proofs);
    const embryo = run(seed + 2308, () => new SoftBody(-1, 300, 215, b, false, donor));
    embryo.id = 77;
    setOrganLoci(embryo, true);
    const child = decodeBody(encodeBody(embryo), {});
    assert.ok(child.brain.brainNode.neuronData.pendingGrowth.inputs.has(key));
    let arrived = false;
    develop(child, seed + 3581, (nd) => {
      const i = nd.policyLayout.inputs.indexOf(key);
      if (arrived || i < 0) return;
      assert.equal(nd.innatePolicy.weightsIH[0][i], base);
      assert.equal(nd.weightsIH[0][i], expected);
      assert.ok(!nd.pendingGrowth?.inputs.has(key));
      const k = nd.localMemory.rows.findIndex((r) => r.origin === unit.origin);
      assert.ok(k >= 0 && !nd.localMemory.now[k]);
      assert.equal(nd.localMemory.rows[k].theta[0], unit.innate[0] + 0.25 * (unit.theta[0] - unit.innate[0]));
      assert.ok(pinnedNeuron({}, child, memory.key) === child.massPoints.at(-1));
      arrived = true;
    });
    assert.ok(arrived);
    assert.equal(child.massPoints.at(-1).materialProof, tip.materialProof);
  });
});
