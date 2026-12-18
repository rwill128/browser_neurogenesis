import { test } from 'node:test';
import { createHash } from 'node:crypto';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import assert from 'node:assert/strict';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { expression } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import {
  duplicateGrow,
  varyPeriods,
  validGrowthTiming,
} from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { runtimeState, syncRuntimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';
import { initializeSpatialGrid } from '../../sim-server/public/full-sim/js/engine/initWorld.mjs';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const RULES = 37,
  dt = 1 / 60,
  seed = 1;
const run = (seed, f) => withRandomSource(mulberry32(seed), f);

test('only a paid visit advances the pattern, and spatial retries keep independent anchors', () =>
  run(14, () => {
    const body = { massPoints: [], growthProgramState: {} };
    const site = { id: 'site-42-0', seed: 3131, fidelity: 1 };
    const sample = (attempt, paid) => {
      const e = expression(body, site, 2);
      const form = [e.roll(0), e.roll(1)];
      e.at(0, attempt, 12);
      const anchor = e.roll(2);
      form.push(e.roll(5), e.roll(6), e.roll(8));
      e.at(1, attempt, 12);
      form.push(e.roll(5));
      if (paid) e.commit();
      return { form, anchor };
    };
    const first = sample(0, true),
      second = sample(0, true),
      third = sample(4, false);
    assert.notDeepEqual(first.form, second.form);
    assert.deepEqual(first.form, third.form);
    assert.notEqual(first.anchor, third.anchor);
    assert.notDeepEqual(sample(0, false).form, first.form); // fresh attempt after a failed proposal
    assert.equal(body.growthProgramState.siteUses.get(site.id), 2);
    assert.deepEqual(sample(11, true).form, first.form);
    site.fidelity = 0;
    assert.notDeepEqual(sample(0, true).form, second.form);
  }));

test('mutation can gain, change and lose a bounded period without confusing a copied site', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = RULES;
    const b = run(seed, () => new Founder(65, 300, 215));
    const p = b.growthGenome.growthProgram,
      before = structuredClone(p),
      gained = new Set();
    assert.equal(
      varyPeriods(p, 0, () => assert.fail()),
      false,
    );
    config.GLOBAL_MUTATION_RATE_MODIFIER = 1;
    run(1321, () => {
      for (let i = 0; i < 350 && gained.size < 3; i++) {
        const { genome, didMutate } = b._mutateGrowthGenomeFromParent(b.growthGenome);
        for (const g of genome.growthProgram)
          if (g.patternPeriod) {
            assert.equal(g.op, 'GROW');
            assert.ok(didMutate);
            gained.add(g.patternPeriod);
          }
      }
    });
    assert.deepEqual(gained, new Set([1, 2, 3]));
    assert.deepEqual(p, before);
    for (const v of [0, 1.5, -1, 4, '3', NaN, null]) {
      p[0].patternPeriod = v;
      assert.ok(!validGrowthTiming(b, RULES));
      assert.equal(b._sanitizeGrowthGenome(b.growthGenome).growthProgram[0].patternPeriod, undefined);
    }
    p[0].patternPeriod = 3;
    p[1].patternPeriod = 1;
    assert.ok(!validGrowthTiming(b, RULES));
    delete p[1].patternPeriod;
    assert.ok(validGrowthTiming(b, RULES) && !validGrowthTiming(b, RULES - 1));
    const copy = duplicateGrow(p, () => 0);
    assert.equal(copy.patternPeriod, 3);
    assert.equal(copy.site.id, null);
    config.EVOLUTION_RULES--;
    assert.equal(b._sanitizeGrowthGenome(b.growthGenome).growthProgram[0].patternPeriod, undefined);
    assert.equal(b._executeGrowthProgramStep(b.growthGenome, 1).patternPeriod, undefined);
    assert.ok(varyPeriods(p, 1, () => 0));
    assert.deepEqual(p, before);
  }));

// A permissive two-slot chamber. Only geometry and growth opportunity are
// constrained. Roles, perception, motor outputs and plasticity are endogenous.
function fixture() {
  const b = run(seed, () => new Founder(65, 300, 215));
  const g = b.growthGenome,
    op = g.growthProgram[0];
  Object.assign(g, {
    growthStages: [],
    nodesPerGrowthWeights: [{ count: 2, weight: 1 }],
    distanceRangeWeights: [{ key: 'near', min: 4, max: 9, weight: 1 }],
  });
  Object.assign(g.growthPlan, {
    symmetryMode: 'none',
    appendageBias: 1,
    branchDepthCap: 2,
    bend: 0.1,
    extension: 1.05,
    taper: 0.85,
    continuation: 1,
  });
  op.site.fidelity = 1;
  Object.assign(op, { attempts: 24, patternPeriod: 1 });
  return b;
}

function mature(body, seed, observe) {
  const fluidField = new FluidField(16, 0, 0, dt, 600 / 16, 440 / 16);
  const state = { softBodyPopulation: [body], particles: [], fluidField };
  syncRuntimeState({ fluidField, softBodyPopulation: state.softBodyPopulation });
  body.setSpatialGrid(initializeSpatialGrid(state, config));
  body.setParticles(state.particles);
  body.setLightField(new Float32Array(256).fill(1));
  body.setNutrientField(new Float32Array(256).fill(1));
  body.creatureEnergy = body.currentMaxEnergy;
  Object.assign(body.growthGenome, {
    growthChancePerTick: 1,
    minEnergyRatioToGrow: 0,
    growthCooldownTicks: 1,
  });
  run(seed, () => {
    for (let t = 0; t < 540; t++) {
      rebuildSpatialGrid(state, config);
      body.updateSelf(dt, fluidField);
      fluidField.step(t);
      assert.ok(!body.isUnstable);
      observe?.(body.brain.brainNode.neuronData);
      if (body.growthEventsCompleted === 2 && !body.maturation) return;
    }
    assert.fail('two visits did not mature');
  });
  assert.ok(body.totalGrowthEnergySpent > 0);
  assert.equal(body.growthProgramState.siteUses.get('site-65-0'), 2);
  const points = body.massPoints.filter((p) => p.policyOrigin?.startsWith('dev/'));
  const from = (p) => body.springs.find((s) => s.p2 === p)?.p1;
  assert.equal(points.length, 4);
  assert.ok(from(points[1]) === points[0]);
  assert.ok(from(points[3]) === points[2]);
  assert.ok(from(points[0]) !== from(points[2]));
  return points;
}

test('two paid articulated arms express distinct inherited policy inputs on the correct tissue', async (t) => {
  const world = await createBasin({ seed: 1321, gpu: false, scale: 1, rules: RULES });
  t.after(() => world.dispose());
  const old = { ...runtimeState };
  t.after(() => syncRuntimeState(old));
  withDevelopmentFamily(() => {
    Object.assign(config, {
      EVOLUTION_RULES: RULES,
      GRID_CELL_SIZE: 25,
      GRID_COLS: 24,
      GRID_ROWS: 18,
      DYE_ECOLOGY_ENABLED: false,
    });
    const a = fixture(),
      points = mature(a, seed + 3277);
    const [u, v, x, y] = points.map((p) => p.nodeType);
    assert.notEqual(u, v);
    assert.deepEqual([u, v], [x, y]);
    const src = a.brain.brainNode.neuronData,
      pending = new Map();
    for (const p of points) {
      const j = src.policyLayout.inputs.findIndex(
        (k, i) =>
          k.startsWith('organ/' + p.policyOrigin + '/') &&
          src.weightsIH[0][i] !== src.innatePolicy.weightsIH[0][i],
      );
      assert.ok(j >= 0);
      const base = src.innatePolicy.weightsIH[0][j];
      pending.set(src.policyLayout.inputs[j], [base, base + 0.25 * (src.weightsIH[0][j] - base)]);
    }
    assert.equal(pending.size, 4);
    const b = run(seed + 2308, () => new SoftBody(-1, 300, 215, a));
    assert.deepEqual(b.growthGenome.growthProgram, a.growthGenome.growthProgram);
    assert.equal(b.growthProgramState, null);
    b.id = 77;
    setOrganLoci(b, true);
    const child = decodeBody(encodeBody(b), {});
    for (const key of pending.keys())
      assert.ok(child.brain.brainNode.neuronData.pendingGrowth.inputs.has(key));
    mature(child, seed + 3581, (nd) => {
      for (const [key, values] of pending) {
        const j = nd.policyLayout.inputs.indexOf(key);
        if (j < 0) continue;
        assert.deepEqual([nd.innatePolicy.weightsIH[0][j], nd.weightsIH[0][j]], values);
        assert.ok(!nd.pendingGrowth?.inputs.has(key));
        pending.delete(key);
      }
    });
    assert.equal(pending.size, 0);
  });
});

test('barriers, budget and point cap still veto a repeat while a timed visit and phase survive save/load', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = RULES;
    const body = fixture(),
      op = body.growthGenome.growthProgram[0];
    Object.assign(body.growthGenome, {
      growthChancePerTick: 1,
      minEnergyRatioToGrow: 0,
      growthCooldownTicks: 1,
    });
    const initial = body.massPoints.length;
    body.creatureEnergy = body.currentMaxEnergy;
    const reef = { reefs: { visible: () => [{ x: 300, y: 215, radius: 1000 }] } };
    config.GROWTH_MAX_POINTS_PER_CREATURE = initial;
    assert.equal(body._attemptGrowthStep(dt, null), false);
    assert.equal(body.growthProgramState, null);
    config.GROWTH_MAX_POINTS_PER_CREATURE = 24;
    assert.equal(
      run(4, () => body._attemptGrowthStep(dt, reef)),
      false,
    );
    assert.equal(body.growthSuppressedByPlacement, 1);
    assert.ok(body.growthProgramState.siteRetries.has(op.site.id));
    body.creatureEnergy = 1e-10;
    assert.equal(
      run(16, () => body._attemptGrowthStep(dt, null)),
      false,
    );
    assert.equal(body.growthSuppressedByEnergy, 1);
    assert.equal(body.massPoints.length, initial);
    assert.equal(body.totalGrowthEnergySpent, 0);
    assert.equal(body.growthProgramState.siteUses.size, 0);
    assert.equal(body.growthProgramState.growRemaining, 22);
    body.creatureEnergy = body.currentMaxEnergy;
    const saved = decodeBody(encodeBody(body), {});
    for (const b of [body, saved]) {
      const energy = b.creatureEnergy;
      assert.ok(run(1234, () => b._attemptGrowthStep(dt, null)));
      assert.ok(b.maturation);
      assert.equal(b.creatureEnergy, energy - b.totalGrowthEnergySpent);
      assert.equal(b.growthProgramState.growRemaining, 0);
      assert.equal(b.growthProgramState.siteUses.get(op.site.id), 1);
      assert.equal(b.growthProgramState.ip, 1);
    }
    assert.deepEqual(encodeBody(body), encodeBody(saved));
  }));

test('a mixed seed, live offspring and pollen retain their growth cycles across a full replay', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: RULES, gpu: false });
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  const original = new Map();
  for (const b of w.population) {
    const op = b.growthGenome.growthProgram[0];
    op.patternPeriod = 1 + (b.id % 3);
    op.attempts = 24;
    original.set(op.site.id, { period: op.patternPeriod, id: b.id });
  }
  function check(body) {
    const op = body.growthGenome.growthProgram[0];
    const info = original.get(op.site.id);
    assert.ok(info);
    assert.equal(op.attempts, 24);
    assert.equal(op.patternPeriod, info.period);
    return info.id;
  }
  function inspect(world) {
    assert.ok(world.population.some((b) => b.generation > 0));
    for (const b of world.population) check(b);
    const pollen = world.dispersal.motes.filter((m) => m.kind === 'pollen');
    assert.ok(pollen.length);
    for (const m of pollen) check(m.donor.genome);
    const seeds = world.dispersal.motes.filter((m) => m.kind === 'seed');
    assert.ok(seeds.length);
    for (const m of seeds) {
      const body = decodeBody(seedFrame(m, encodeBody), {});
      const parents = body.seedParents.map((p) => p.id);
      assert.equal(new Set(parents).size, 2);
      assert.ok(parents.includes(check(body)));
    }
  }
  async function advance(world) {
    for (let i = 0; i < 25; i++) world.step();
    const h = createHash('sha256');
    for await (const frame of checkpointFrames(world)) h.update(frame);
    return h.digest('hex');
  }
  for (let i = 0; i < 130; i++) w.step();
  inspect(w);
  const blob = await new Response(saveStream(w)).blob();
  const expected = await advance(w);
  const clone = await loadStream(blob.stream());
  t.after(() => clone.dispose());
  inspect(clone);
  assert.equal(await advance(clone), expected);
  const donor = clone.dispersal.motes.find((m) => m.kind === 'pollen').donor.genome;
  donor.growthGenome.growthProgram[0].patternPeriod = 4;
  await assert.rejects(loadStream(saveStream(clone)), /checkpoint/);
});
