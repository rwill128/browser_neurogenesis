import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N, MovementType } from '../../js/classes/constants.js';
import { newOrganLocus } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { varyAnatomy } from '../../sim-server/public/full-sim/js/engine/foraging.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { stepWorld } from '../../js/engine/stepWorld.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';

const data = b => b.brain.brainNode.neuronData;
const motor = (b, i) => data(b).policyLayout.outputs.indexOf(b.massPoints[i].policyOrigin + '/' + N.EATER + '/EATER/0');
const edge = (p1Index, p2Index) => ({ p1Index, p2Index, restLength: 6, isRigid: false, activationIntervalGene: 1 });
const seeded = fn => withRandomSource(mulberry32(86), fn);
const child = (source, id, policy) => seeded(() => new SoftBody(id, 100, 100, source, false, policy));

// One equilateral tip made by the active extrusion operator. The marker
// identifies its motor row independently of the three surviving organs.
async function fixture(t, rules = 11) {
  const w = await createBasin({ seed: 1321, rules, scale: 1, gpu: false });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const b = w.population[0];
  b.blueprintPoints = [N.EATER, N.NEURON, N.SWIMMER].map((nodeType, i) => ({
    nodeType, relX: [0,6,3][i], relY: i === 2 ? 5.2 : 0, radius: 1, mass: 0.5,
    movementType: MovementType.NEUTRAL, dyeColor: [0,0,0], canBeGrabber: false,
    neuronDataBlueprint: i === 1 ? { hiddenLayerSize: 8 } : null, activationIntervalGene: 1, predatorRadiusGene: 3,
  }));
  b.blueprintSprings = [edge(0,1), edge(1,2), edge(2,0)];
  assert.ok(withRandomSource(() => 0.001, () => b._attemptTriangleBoundaryExtrusionMutation()));
  seeded(() => { b._instantiatePhenotypeFromBlueprint(100, 100); b.initializeBrain(); });
  assert.ok(b._evaluateBlueprintViability().ok);
  const nd = data(b);
  for (const i of [0,3]) {
    const row = motor(b, i);
    assert.ok(row >= 0);
    nd.innatePolicy.biasesO[row] = 0;
    nd.biasesO[row] = i === 0 ? 8 : 4;
  }
  const frame = Object.assign(Object.create(b), structuredClone({
    blueprintPoints: b.blueprintPoints, blueprintSprings: b.blueprintSprings,
  }));
  return { w, b, frame };
}

for (const rules of [9,11]) {
  test('replacement on the same site has ' + (rules === 9 ? 'legacy coordinate' : 'fresh locus') + ' identity', async t => {
    const { b, frame } = await fixture(t, rules);
    const draws = [0.8, 0.01, 0.99]; // no role flip, delete last tip
    withRandomSource(() => draws.shift(), () => varyAnatomy(frame, 1));
    assert.equal(frame.blueprintPoints.length, 3);
    assert.ok(withRandomSource(() => 0.001, () => frame._attemptTriangleBoundaryExtrusionMutation()));
    const c = child(frame, 84);
    assert.equal(c.blueprintPoints[3].relY, b.blueprintPoints[3].relY);
    assert.equal(data(c).biasesO[motor(c, 0)], 2);
    const tip = motor(c, 3);
    assert.ok(tip >= 0);
    assert.equal(data(c).biasesO[tip], rules === 9 ? 1 : data(c).innatePolicy.biasesO[tip]);
    const common = a => data(c).policyLayout[a].filter(key => data(b).policyLayout[a].includes(key)).length;
    assert.equal(common('inputs'), data(c).inputVectorSize - (rules === 9 ? 0 : 18));
    assert.equal(common('outputs'), data(c).outputVectorSize - (rules === 9 ? 0 : 2));
  });
}

test('coincident copied organs keep separate learned rows through remodeling and direct birth', async t => {
  const { frame } = await fixture(t);
  // A naive duplicate retains the original marker. The second occurrence
  // must still be distinct before any future mutation moves it elsewhere.
  frame.blueprintPoints.push(structuredClone(frame.blueprintPoints[3]));
  frame.blueprintSprings.push(edge(0,4));
  const c = child(frame, 85);
  const nd = data(c), a = motor(c,3), b = motor(c,4);
  assert.ok(a >= 0 && b >= 0 && a !== b);
  for (const keys of Object.values(nd.policyLayout)) assert.equal(new Set(keys).size, keys.length);
  nd.biasesO[a] = 10;
  nd.biasesO[b] = 20;
  seeded(() => c.initializeBrain());
  assert.deepEqual([nd.biasesO[a], nd.biasesO[b]], [10,20]);
  const grandchild = child(c, 86);
  for (const j of [a,b]) {
    const base = nd.innatePolicy.biasesO[j];
    assert.equal(data(grandchild).biasesO[j], base + 0.25 * (nd.biasesO[j] - base));
  }
});

test('rotating a surviving module keeps its pollen imprint, while the new copy receives a fresh heritable locus at admission', async t => {
  const { w, b, frame } = await fixture(t);
  const imprint = snapshotPolicy(data(b));
  const copy = newOrganLocus(structuredClone(frame.blueprintPoints[3]));
  for (const p of frame.blueprintPoints) [p.relX, p.relY] = [-p.relY + 5, p.relX + 3];
  frame.blueprintPoints.push(copy);
  frame.blueprintSprings.push(edge(0,4));
  const donor = decodeGamete(encodeGamete({ genome: frame.exportBlueprint(), record: { id: b.id } }));
  const c = child(donor.genome, -1, unpackPolicy(imprint));
  const old = motor(c,3), added = motor(c,4);
  assert.equal(data(c).biasesO[old], 1);
  assert.equal(data(c).biasesO[added], data(c).innatePolicy.biasesO[added]);
  assert.equal(c.blueprintPoints[4].policyLocus, null);
  const seed = decodeBody(encodeBody(c), w.state), nd = data(seed);
  const weights = nd.weightsIH, biases = nd.biasesO;
  // Let the real seed admission path assign a stable world ID.
  w.population.length = 0;
  w.fluid.reefs = null;
  w.state.nutrientField.fill(1);
  w.state.lightField.fill(1);
  seed.dispersalGenes = { ...b.dispersalGenes };
  const next = w.state.nextSoftBodyId;
  w.dispersal.motes.push({ kind: 'seed', embryo: seed, x: 250, y: 180, age: 1, life: 9, landed: true, readyAt: 0 });
  stepWorld(w.state, DT, {
    config, rng: mulberry32(112), dispersal: w.dispersal,
    maintainCreatureFloor: false, maintainParticleFloor: false, applyEmitters: false,
  });
  assert.equal(w.population[0], seed);
  assert.equal(seed.id, next);
  assert.equal(nd.weightsIH, weights);
  assert.equal(nd.biasesO, biases);
  assert.equal(nd.pendingState, null);
  assert.equal(nd.policyLayout.inputs.some(s => s.includes('embryo/')), false);
  assert.equal(seed.massPoints[4].policyOrigin, seed.blueprintPoints[4].policyLocus);
  assert.notEqual(seed.massPoints[4].policyOrigin, b.massPoints[3].policyOrigin);
  nd.biasesO[added] += 4;
  const grandchild = child(seed, 114);
  assert.equal(data(grandchild).biasesO[motor(grandchild, 4)], nd.innatePolicy.biasesO[added] + 1);
});


test('a pollen template with an ambiguous row cannot silently substitute the last source', async t => {
  const { b } = await fixture(t);
  const copy = snapshotPolicy(data(b));
  copy.template.outputs[motor(b,3)] = copy.template.outputs[motor(b,0)];
  const nd = data(child(b, 115, unpackPolicy(copy)));
  assert.equal(nd.biasesO[motor(b,0)], nd.innatePolicy.biasesO[motor(b,0)]);
});
