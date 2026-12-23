import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { activeModulation, modulate } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

const neural = p => p.nodeType === N.NEURON;
const count = b => b.massPoints.filter(neural).length;
async function basin(t, controller = 'adaptive', rules) {
  const w = await createBasin({ seed: 1321, habitat: 'archipelago', scale: 4, gpu: false, controller, rules });
  t.after(() => w.dispose());
  return w;
}

for (const rules of [181, 182]) test(`R${rules} adaptive starters can have zero, one or multiple neurons`, async t => {
  const w = await basin(t, 'adaptive', rules);
  const counts = w.population.map(count);
  assert.ok(counts.includes(0) && counts.includes(1) && counts.some(n => n > 1));
  assert.ok(w.population.some(activeModulation));
  assert.ok(w.population.some(b => count(b) > 0 && !b.modulation.gene.enabled));
  assert.ok(w.population.some(b => !count(b) && b.modulation.gene.enabled));
  for (const b of w.population) {
    assert.deepEqual(b.blueprintPoints.map(neural), b.massPoints.map(neural));
    assert.ok(b.blueprintPoints.every(p => !!p.neuronDataBlueprint === neural(p)));
    assert.ok(b.massPoints.every(p => !!p.neuronData === neural(p)));
    for (const [type, n] of [[N.EYE, b.numEyeNodes], [N.SWIMMER, b.numSwimmerNodes], [N.JET, b.numJetNodes]])
      assert.equal(n, b.massPoints.filter(p => p.nodeType === type).length);
    // A repeated row can occupy every slot available for eyes or motors.
    if (rules === 181 || !b.blueprintPoints.some(p => p.organRepeat))
      assert.ok(b.numEyeNodes && (b.numSwimmerNodes || b.numJetNodes));
  }
  if (rules === 182) {
    assert.ok(w.population.some(b => !b.numEyeNodes && (b.numSwimmerNodes || b.numJetNodes)));
    assert.ok(w.population.some(b => b.numEyeNodes && !b.numSwimmerNodes && !b.numJetNodes));
  }
  // Changing the controller for one world must not leak into another.
  for (const mode of ['neural', 'genetic']) {
    const original = await basin(t, mode, rules);
    assert.ok(original.population.every(b => count(b) === 1));
  }
});

test('ordinary inherited body mutations can gain and lose the last neural site', async t => {
  const w = await basin(t);
  for (const initial of [0, 1]) {
    const parent = w.population.find(b => count(b) === initial);
    let change;
    // Exercise the complete birth constructor, including plan validation.
    for (let i = 0; i < 512 && !change; i++) {
      const b = withRandomSource(mulberry32(i), () => new SoftBody(1001, 300, 215, parent));
      if (Boolean(count(b)) !== Boolean(initial) && b._evaluateBlueprintViability().ok) change = b;
    }
    assert.ok(change);
    assert.equal(count(parent), initial);
    assert.equal(change.blueprintPoints.filter(neural).length, count(change));
    assert.ok(change.massPoints.every(p => !!p.neuronData === neural(p)));
    assert.equal(change.brain.brainNode, null);
  }
});

test('an animal born without neurons can grow and then shed its first one without rewriting its birth plan', async t => {
  const w = await basin(t);
  const b = w.population.find(b => !count(b));
  const plan = b.blueprintPoints.map(p => p.nodeType);
  Object.assign(b.modulation.gene, { enabled: true, reliance: .6 });
  assert.equal(activeModulation(b), false);
  b.creatureEnergy = b.currentMaxEnergy;
  b.absoluteAgeTicks = 1;
  b.growthCooldownRemaining = 0;
  Object.assign(b.growthGenome, {
    growthChancePerTick: 1, growthStages: [], growthProgram: [{ op: 'GROW' }],
    growthPlan: { symmetryMode: 'none', branchDepthCap: 8 },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    newNodeTypeWeights: [{ nodeType: N.NEURON, weight: 1 }],
  });
  assert.ok(withRandomSource(mulberry32(811), () => b._attemptGrowthStep(DT)));
  assert.equal(count(b), 1);
  assert.equal(b.brain.brainNode, null);
  assert.equal(activeModulation(b), true);
  assert.ok(modulate(b, 0, .6, 0, 0, .4, true));
  assert.equal(b.modulation.samples, 1);
  b.massPoints.find(neural).maxAgeTicks = 1;
  assert.equal(b._applyNodeAgingAndSenescence(), 1);
  b._recountNodeTypeCaches();
  b.initializeBrain();
  assert.equal(count(b), 0);
  assert.equal(b.brain.brainNode, null);
  assert.equal(activeModulation(b), false);
  assert.equal(b.modulation.state, null);
  assert.equal(b.modulation.samples, 1);
  assert.deepEqual(b.blueprintPoints.map(p => p.nodeType), plan);
});
