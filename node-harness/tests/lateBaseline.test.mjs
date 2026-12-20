import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { retainLatePolicy } from '../../sim-server/public/full-sim/js/classes/policySnapshot.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { compareInnate, firstController } from '../../sim-server/public/observatory/firstController.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('equal inheritance counts can hide a mutation accepted only without parental learning', async t => {
  const w = await createBasin({ rules: 146, habitat: 'archipelago', scale: 1, seed: 11, gpu: false });
  const rate = config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(() => { config.GLOBAL_MUTATION_RATE_MODIFIER = rate; w.dispose(); });

  // Only the germline lacks a neuron. Give the donor one acquired change
  // in the first recurrent row, half of which reaches the ordinary copy.
  const parent = w.population[0], donor = parent.brain.brainNode.neuronData;
  const locus = parent.blueprintPoints.find(p => p.nodeType === N.NEURON);
  Object.assign(locus, { nodeType: N.EATER, neuronDataBlueprint: null });
  donor.innatePolicy.weightsHH[0].fill(0)[0] = .74;
  donor.weightsHH[0].fill(0)[0] = .96;

  function develop(baseline, propose, compare) {
    config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
    const b = withRandomSource(mulberry32(138), () => new SoftBody(1001, 300, 215, parent));
    retainLatePolicy(b, parent.id, donor);
    b.temporalGene.keepCore = .5;
    const control = firstController(w, b, baseline, () => {}, compare);
    control.begin();
    b.creatureEnergy = b.currentMaxEnergy;
    b.absoluteAgeTicks = 1;
    Object.assign(b.growthGenome, {
      growthChancePerTick: 1, growthStages: [], growthProgram: [{ op: 'GROW' }],
      growthPlan: { symmetryMode: 'none', branchDepthCap: 8 },
      nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
      newNodeTypeWeights: [{ nodeType: N.NEURON, weight: 1 }],
    });

    // Propose +0.1 on the last shared recurrent input. The new controller
    // adds about .093 of other feedback. Only .74 + .093 + .1 fits under
    // the .98 limit. With the inherited change, the row starts at .85.
    config.GLOBAL_MUTATION_RATE_MODIFIER = 1;
    const draw = mulberry32(811);
    const proposal = propose ? [0, .9999999, .999] : [];
    draw.coreInputs = () => proposal.shift() ?? .99;
    withRandomSource(draw, () => assert.ok(b._attemptGrowthStep(1 / 60)));
    control.sample(false);
    control.close();
    const row = b.brain.brainNode.neuronData.innatePolicy.weightsHH[0];
    return { ...control.result().receipt, target: row[donor.biasesH.length - 1] };
  }

  for (const propose of [false, true]) {
    const compare = compareInnate();
    const ordinary = develop(false, propose, compare);
    const baseline = develop(true, propose, compare);
    assert.equal(ordinary.count, baseline.count);
    assert.ok(ordinary.shift > 0);
    assert.equal(baseline.shift, 0);
    assert.equal(ordinary.target, 0);
    assert.equal(baseline.target, propose ? .1 : 0);
    assert.equal(ordinary.sameInnate, true);
    assert.equal(baseline.sameInnate, !propose);
  }
});
