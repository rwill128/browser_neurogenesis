import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function restore(t, w) {
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  return copy;
}

// Each draw selects one parent's physical frame and one neural donor.
// Replace the frame's only neuron in both the blueprint and the living
// animal. The other animal still has a working controller in every case.
async function cross(t, { seed, donor, passesPolicy, frame, rules = 146 }) {
  const w = await createBasin({ rules, seed, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  const receiver = w.living.get(0), sender = w.living.get(donor);
  const chosen = passesPolicy ? sender : receiver;
  const source = frame === donor ? receiver : sender;
  const blank = w.living.get(frame);
  const p = blank.brain.brainNode;
  const i = blank.massPoints.indexOf(p);
  Object.assign(blank.blueprintPoints[i], { nodeType: N.PHOTOSYNTHETIC, neuronDataBlueprint: null });
  Object.assign(p, { nodeType: N.PHOTOSYNTHETIC, neuronData: null });
  blank._recountNodeTypeCaches();
  blank.initializeBrain();
  assert.equal(blank.brain.brainNode, null);

  for (const b of [receiver, sender]) {
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
    Object.assign(b.dispersalGenes, { affinity: .3, allocation: Number(b === sender), mobilization: 1 });
  }
  // Distinct markers at release, fertilization and during dormancy.
  const nd = source.brain.brainNode.neuronData;
  const base = nd.innatePolicy.biasesH[0];
  nd.biasesH[0] = base + .375;
  nd.hiddenState[0] = .75;
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind, 'pollen');
  assert.equal(grain.donor.record.id, donor);
  assert.equal(grain.passesPolicy, passesPolicy);
  assert.equal(!!grain.policy, passesPolicy && chosen === source);
  nd.biasesH[0] = base - .25;
  Object.assign(grain, { ...receiver.massPoints[1].pos, vx: 0, vy: 0 });
  w.step();
  nd.biasesH[0] = base + .125;
  const [seedMote] = w.dispersal.motes;
  assert.equal(seedMote.kind, 'seed');
  assert.ok(dormantSeeds.has(seedMote));
  const saved = await restore(t, w);
  assert.ok(dormantSeeds.has(seedMote));
  assert.ok(dormantSeeds.has(saved.dispersal.motes[0]));

  const transferred = rules >= 146 && chosen === source;
  const expected = base + (passesPolicy ? .375 : -.25);
  for (const world of [w, saved]) {
    // Let the normal seed admission pass install the new ID and body.
    Object.assign(world.dispersal.motes[0], {
      x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null,
    });
    world.state.lightField.fill(1);
    world.state.nutrientField.fill(1);
    world.step();
    const b = world.population.at(-1);
    assert.deepEqual([b.parentBodyId, b.pollenParentId, b.alleleSource.frame], [0, donor, frame]);
    assert.equal(b.brain.brainNode, null);
    assert.equal(b.policyParentId, transferred ? chosen.id : undefined);
    assert.equal(!!b.latePolicy, transferred);
    if (transferred) assert.equal(unpackPolicy(b.latePolicy).biasesH[0], expected);

    // Isolate neural development from its ordinary low proposal rate.
    // Placement, tissue cost, maturation and brain assembly are unchanged.
    b.creatureEnergy = b.currentMaxEnergy;
    b.growthCooldownRemaining = 0;
    Object.assign(b.growthGenome, {
      growthChancePerTick: 1, growthStages: [], growthProgram: [{ op: 'GROW' }],
      growthPlan: { branchDepthCap: 8, symmetryMode: 'none' },
      nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
      newNodeTypeWeights: [{ nodeType: N.NEURON, weight: 1 }],
    });
    for (let i = 0; i < 12 && !b.brain.brainNode; i++) world.step();
    assert.ok(b.brain.brainNode && b.absoluteAgeTicks > 0);
    const live = b.brain.brainNode.neuronData;
    assert.equal(b.latePolicy, undefined);
    assert.equal(b.policyParentId, transferred ? chosen.id : undefined);
    assert.equal(live.latePolicyAge, transferred ? b.absoluteAgeTicks : undefined);
    assert.equal(live.inheritedParameters > 0, transferred);
    assert.ok(live.hiddenState.every(v => v === 0));
    assert.equal(live.experienceBuffer.length, 0);
    if (transferred) {
      assert.equal(live.innatePolicy.biasesH[0], base);
      assert.ok(b.temporalGene.keepCore > 0);
      assert.equal(live.biasesH[0], base + b.temporalGene.keepCore * (expected - base));
    } else {
      assert.equal(live.inheritedParameters, 0);
      assert.equal(live.biasesH[0], live.innatePolicy.biasesH[0]);
    }
  }
  assert.equal(await digest(w), await digest(saved));
}

test('a cold seed retains the pollen policy at release until its first neuron grows', t =>
  cross(t, { seed: 11, donor: 7, passesPolicy: true, frame: 0 }));
test('a cold seed retains the recipient policy at fertilization, including recipient ID zero', t =>
  cross(t, { seed: 226, donor: 7, passesPolicy: false, frame: 7 }));
test('a pollen donor without a controller never substitutes the recipient policy', t =>
  cross(t, { seed: 203, donor: 10, passesPolicy: true, frame: 10 }));
test('a recipient without a controller never substitutes the pollen policy', t =>
  cross(t, { seed: 18, donor: 4, passesPolicy: false, frame: 0 }));
test('rules 145 retain fresh initialization after the same pollen cross', t =>
  cross(t, { seed: 11, donor: 7, passesPolicy: true, frame: 0, rules: 145 }));
