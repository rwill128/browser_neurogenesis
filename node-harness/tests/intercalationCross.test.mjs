import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType } from '../../js/classes/constants.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { divideLink, fuseJoint } from '../../sim-server/public/full-sim/js/engine/intercalation.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import {
  encodeBody,
  decodeBody,
  encodeGamete,
  decodeGamete,
} from '../../sim-server/public/observatory/specimens.mjs';
import { distances, profile } from '../../sim-server/public/observatory/formProfile.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b);
const total = (cells, field) =>
  cells.reduce((sum, p) => sum + (field === 'area' ? p.radius ** 2 : p[field]), 0);
const brain = (b) => b.brain.brainNode.neuronData;
const sample = (seed, fn) => withRandomSource(mulberry32(seed), fn);
const frame = (b) =>
  Object.assign(
    Object.create(b),
    structuredClone({ blueprintPoints: b.blueprintPoints, blueprintSprings: b.blueprintSprings }),
  );

// Divide a real founder's primary neuron. Each sibling acquires an
// independent new material identity in the same geometrical slot.
function family(world) {
  for (const b of world.population) {
    const n = b.blueprintPoints.length;
    const source = b.massPoints.indexOf(b.brain.brainNode);
    for (const [index, s] of b.blueprintSprings.entries()) {
      if (s.p1Index !== source && s.p2Index !== source) continue;
      const base = frame(b);
      for (const k of [index, (index + 1) % base.blueprintSprings.length])
        Object.assign(base.blueprintSprings[k], { isRigid: false, contractility: 0.12 });
      if (!divideLink(base, index, s.p2Index === source, 0.4, config)) continue;
      const siblings = [901, 902].map((id) =>
        sample(id, () => new SoftBody(id, 300, 220, base, false, null)),
      );
      for (const q of siblings) {
        const nd = brain(q);
        assert.ok(nd.localMemory.rows.some((r) => r.origin.startsWith('locus/' + q.id + '/' + n + '/')));
        for (const field of ['mass', 'area'])
          near(total(b.blueprintPoints, field), total(q.massPoints, field));
      }
      return { siblings, n, source: b };
    }
  }
  assert.fail('No eligible neuron in fixed founder sample');
}
function budget(nd, source) {
  const common = (a, b) => a.filter((k) => b.includes(k)).length;
  const h = Math.min(nd.hiddenLayerSize, source.hiddenLayerSize);
  const { inputs, outputs } = nd.policyLayout;
  const input = common(inputs, source.policyLayout.inputs),
    output = common(outputs, source.policyLayout.outputs);
  const local = (x) => x.localMemory?.rows.map((r) => r.origin) ?? [];
  return h * (1 + h + input) + output * (h + 1) + common(local(nd), local(source)) * (11 + 2 * h);
}
function perturb(body, amount) {
  const nd = brain(body);
  nd.biasesH[0] = nd.innatePolicy.biasesH[0] + amount;
  for (const [i, key] of nd.policyLayout.inputs.entries())
    if (key.startsWith('strain/')) nd.weightsIH[0][i] = nd.innatePolicy.weightsIH[0][i] + amount;
  for (const [i, key] of nd.policyLayout.outputs.entries())
    if (key.startsWith('muscle/')) nd.biasesO[i] = nd.innatePolicy.biasesO[i] + amount;
  for (const row of nd.localMemory.rows) row.theta[0] = row.innate[0] + amount;
  nd.hiddenState[0] = 0.9;
}
function checkTransfer(body, parent, delta) {
  const nd = brain(body),
    src = brain(parent);
  assert.equal(body.policyParentId, parent.id);
  assert.equal(nd.inheritedParameters, budget(nd, src));
  near(nd.biasesH[0] - nd.innatePolicy.biasesH[0], delta);
  const { inputs, outputs } = nd.policyLayout;
  assert.equal(inputs.filter((k) => k.startsWith('strain/')).length, body.springs.length);
  assert.equal(outputs.filter((k) => k.startsWith('muscle/')).length, 2 * body.muscles.length);
  for (const [i, key] of inputs.entries())
    if (key.startsWith('strain/'))
      near(
        nd.weightsIH[0][i] - nd.innatePolicy.weightsIH[0][i],
        src.policyLayout.inputs.includes(key) ? delta : 0,
      );
  for (const [i, key] of outputs.entries())
    if (key.startsWith('muscle/'))
      near(nd.biasesO[i] - nd.innatePolicy.biasesO[i], src.policyLayout.outputs.includes(key) ? delta : 0);
  for (const row of nd.localMemory.rows)
    near(row.theta[0] - row.innate[0], src.localMemory.rows.some((q) => q.origin === row.origin) ? delta : 0);
  assert.ok(nd.hiddenState.every((x) => x === 0) && nd.localMemory.now.every((x) => x === 0));
  assert.equal(nd.learningUpdates, 0);
  assert.deepEqual(nd.experienceBuffer, []);
}
async function setup(t) {
  const w = await createBasin({ gpu: false, rules: 31, seed: 1321 });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  return w;
}

test('only the chosen parent supplies learned parameters, and only to homologous joint channels', async (t) => {
  const world = await setup(t);
  for (const paternalPolicy of [false, true])
    for (const paternalMesh of [false, true]) {
      const { siblings, n } = family(world),
        [father, mother] = siblings;
      // Hold every other gene fixed when isolating the effect of a name.
      const renamed = frame(father);
      renamed.id = mother.id;
      renamed.blueprintPoints[n].policyLocus = mother.blueprintPoints[n].policyLocus;
      assert.deepEqual(distances(profile(father, 31), profile(renamed, 31)), [0, 0, 0, 0]);
      const state = { ...world.state, softBodyPopulation: siblings };
      state.fluidField.Vx.fill(0);
      state.fluidField.Vy.fill(0);
      for (const b of siblings) {
        b.ticksSinceBirth = Math.ceil(0.65 * b.effectiveReproductionCooldown);
        b.creatureEnergy = b.currentMaxEnergy;
        b.dispersalGenes = { allocation: +(b === father), affinity: 0.4, tolerance: 0.2, dormancy: 0.3 };
      }
      perturb(father, 0.5);
      perturb(mother, -1);
      const draws = [0, 0.2, 0.2, 0.3, 0.1, paternalPolicy ? 0.2 : 0.8, 0.5],
        other = mulberry32(22);
      const disp = createDispersal({ state, config, rng: () => (draws.length ? draws.shift() : other()) });
      disp.step(DT, 1);
      assert.equal(draws.length, 0);
      const [grain] = disp.motes;
      assert.equal(grain.passesPolicy, paternalPolicy);
      grain.donor = decodeGamete(encodeGamete(grain.donor));
      // Neural values in a grain belong to release time. Maternal values
      // belong to fertilization, even if the pollen donor has since died.
      perturb(father, 1.25);
      perturb(mother, -1.5);
      siblings.shift();
      Object.assign(grain, { ...mother.massPoints[0].pos, vx: 0, vy: 0 });
      draws.push(paternalMesh ? 0.75 : 0.25);
      const energy = mother.creatureEnergy;
      disp.step(DT, 1);
      const [seed] = disp.motes;
      assert.equal(seed.kind, 'seed');
      const bytes = encodeBody(seed.embryo);
      const child = decodeBody(bytes, state);
      assert.deepEqual(encodeBody(child), bytes);
      seed.embryo = child;
      assert.equal(child.id, -1);
      assert.deepEqual(
        child.seedParents.map((p) => p.id),
        [mother.id, father.id],
      );
      const material = paternalMesh ? father : mother;
      const driver = paternalPolicy ? father : mother;
      assert.equal(child.blueprintPoints[n].policyLocus, material.blueprintPoints[n].policyLocus);
      assert.equal(child.planChange, null);
      for (const field of ['mass', 'area'])
        near(total(child.massPoints, field), total(material.massPoints, field));
      checkTransfer(child, driver, paternalPolicy ? 0.125 : -0.375);
      const invested = energy - mother.creatureEnergy - mother.energyTransferredToOffspring;
      near(total(child.massPoints, 'tissueEnergy'), invested * 0.5);
      assert.ok(child.creatureEnergy <= mother.energyTransferredToOffspring + grain.energy + 1e-8);
      state.softBodyPopulation.length = 0;
      state.nutrientField.fill(1);
      state.lightField.fill(1);
      state.fluidField.reefs = null;
      Object.assign(seed, { landed: true, age: 2, readyAt: 2, x: 300, y: 220 });
      assert.equal(disp.step(DT, 1)[0], child);
      child.id = 1400;
      setOrganLoci(child, true);
      checkTransfer(child, driver, paternalPolicy ? 0.125 : -0.375);
      assert.ok(!brain(child).policyLayout.inputs.some((s) => s.includes('embryo/')));
    }
});

test('paid growth preserves inherited material and developmental growth is not recopied as a new joint', async (t) => {
  const world = await setup(t);
  const {
    siblings: [b],
    n,
  } = family(world);
  const dormant = structuredClone(b.blueprintPoints),
    before = profile(b, 31);
  const m = b.massPoints.length,
    oldK = brain(b).policyLayout.inputs.filter((x) => x.startsWith('strain/'));
  Object.assign(b.growthGenome, {
    growthStages: [],
    growthProgram: [{ op: 'GROW' }],
    growthChancePerTick: 1,
    growthPlan: {
      symmetryMode: 'none',
      appendageBias: 1,
      branchDepthCap: 3,
      bend: 0,
      extension: 1,
      taper: 0.94,
      continuation: 0,
    },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    distanceRangeWeights: [{ min: 6, max: 9, key: 'near', weight: 1 }],
    newNodeTypeWeights: [{ nodeType: NodeType.SWIMMER, weight: 1 }],
  });
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  const start = b.creatureEnergy;
  const expressed = profile(b, 31);
  assert.ok(sample(14, () => b._attemptGrowthStep(DT)));
  const { grownMass, grownRadius, seconds } = b.maturation.active;
  near(start - b.creatureEnergy, b.totalGrowthEnergySpent);
  near(b.massPoints[m].tissueEnergy, b.totalGrowthEnergySpent / 2);
  const copy = decodeBody(encodeBody(b), world.state);
  assert.equal(copy.maturation.active.point, copy.massPoints[m]);
  sample(131, () => copy._attemptGrowthStep(seconds));
  assert.equal(copy.massPoints.length, m + 1);
  assert.equal(copy.maturation, null);
  near(total(copy.massPoints, 'mass'), total(dormant, 'mass') + grownMass);
  near(total(copy.massPoints, 'area'), total(dormant, 'area') + grownRadius ** 2);
  assert.deepEqual(copy.blueprintPoints, dormant);
  assert.deepEqual(profile(copy, 31), expressed);
  assert.ok(oldK.every((key) => brain(copy).policyLayout.inputs.includes(key)));
  const child = sample(1311, () => new SoftBody(950, 300, 220, copy));
  assert.equal(child.massPoints.length, m);
  assert.equal(child.blueprintPoints[n].policyLocus, b.blueprintPoints[n].policyLocus);
  for (const field of ['mass', 'area']) near(total(child.massPoints, field), total(dormant, field));
  assert.equal(distances(before, profile(child, 31))[0], 0);
  const fused = frame(child);
  assert.ok(fuseJoint(fused, n, false, config));
  const next = sample(831, () => new SoftBody(1123, 300, 220, fused));
  assert.equal(next.massPoints.length, m - 1);
  assert.ok(!brain(next).policyLayout.inputs.some((k) => k.includes(b.blueprintPoints[n].policyLocus + '/')));
  for (const field of ['mass', 'area']) near(total(next.massPoints, field), total(dormant, field));
});
