import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { validCommandColumns, validCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { CONTACT, SIGHT, coreColumns, createTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const data = b => b.brain.brainNode.neuronData;
const start = rules => createBasin({ seed: 4093, scale: 1, rules, gpu: false });
const read = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
const run = (seed, fn) => withRandomSource(mulberry32(seed), fn);
function offspring(parent, donor) {
  const b = run(2314, () => new SoftBody(-1, 300, 215, parent, false, donor));
  b.id = 77;
  setOrganLoci(b, true);
  return b;
}

test('pressure replaces only silent non-eye slots and preserves the founder draws and first commands', async t => {
  const old = await start(125);
  t.after(() => old.dispose());
  const w = await start(126);
  t.after(() => w.dispose());
  assert.deepEqual(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const d = data(b), before = data(old.living.get(b.id)), layout = d.policyLayout;
    assert.equal(validCommands(b, 126), true);
    assert.equal(validCommands(b, 125), false);
    assert.equal(validCommands(old.living.get(b.id), 126), false);
    const eligible = new Set(coreColumns(layout));
    const contact = createTemporal(layout, { ...b.temporalGene, mask: CONTACT }).slots;
    const sight = createTemporal(layout, { ...b.temporalGene, mask: SIGHT }).slots;
    const reset = new Set();
    for (const [i, p] of b.massPoints.entries()) {
      const eye = p.nodeType === N.EYE;
      const first = layout.inputs.length - (b.massPoints.length - i) * ORGAN_INPUTS + 11;
      for (const [k, axis] of ['forward', 'lateral'].entries()) {
        const j = first + k;
        assert.ok(layout.inputs[j].endsWith((eye ? '/Eye ' : '/Pressure ') + axis));
        assert.equal(contact.includes(j), !eye);
        assert.equal(sight.includes(j), eye);
        assert.ok(eligible.has(j));
        if (!eye) reset.add(j);
      }
    }
    for (const [h, row] of d.weightsIH.entries()) {
      const expected = before.weightsIH[h].slice();
      for (const j of reset) expected[j] = 0;
      assert.deepEqual(row, expected);
      assert.deepEqual(d.innatePolicy.weightsIH[h], expected);
    }
  }
  old.step();
  w.step();
  for (const b of w.population) {
    const before = data(old.living.get(b.id));
    assert.deepEqual(data(b).rawOutputs, before.rawOutputs);
    assert.deepEqual(data(b).currentFrameActionDetails, before.currentFrameActionDetails);
  }
});

test('a real fang contact is replayed, learned and partially transmitted through both donor routes', async t => {
  const w = await start(126);
  t.after(() => w.dispose());
  while (w.tick < 72) w.step();
  const b = w.living.get(25), p = b.massPoints[9], d = data(b);
  assert.equal(p.nodeType, N.PREDATOR);
  assert.ok(p.impactLoad > 0 && !p.reefContact);
  const col = d.policyLayout.inputs.indexOf('organ/' + p.policyOrigin + '/' + p.nodeType + '/Pressure forward');
  const slot = d.temporal.slots.indexOf(col);
  assert.ok(slot >= 0 && d.policyLayout.outputs[0].endsWith('/SWIMMER/0'));
  const copy = await read(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(w), await digest(copy));
  w.step();
  copy.step();
  const [x, y] = d.pendingState.slice(col, col + 2);
  assert.ok(x < 0 && y > 0);
  assert.ok(Math.abs(Math.hypot(x, y) - d.pendingState[col - 2]) < 1e-12);
  assert.deepEqual(data(copy.living.get(b.id)).pendingState, d.pendingState);
  const bad = decodeBody(encodeBody(b), w.state);
  for (const v of [NaN, 0.5, '0']) {
    data(bad).pendingState[col] = v;
    for (const version of [126, undefined]) assert.throws(() => decodeBody(encodeBody(bad), w.state, version), /Invalid/);
  }
  while (w.tick < 81) { w.step(); copy.step(); }
  assert.equal(await digest(w), await digest(copy));
  const mutation = config.GLOBAL_MUTATION_RATE_MODIFIER;
  try {
    config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
    for (const policy of [undefined, unpackPolicy(snapshotPolicy(d))]) {
      const child = offspring(b, policy), next = data(child);
      assert.equal(next.pendingState, null);
      assert.ok(next.temporal.trace.every(v => v === 0));
      assert.ok(child.massPoints.every(q => q.pressureX === undefined && q.pressureY === undefined));
      for (let k = 0; k < 2; k++) {
        const j = next.policyLayout.inputs.indexOf(d.policyLayout.inputs[col + k]);
        const index = next.temporal.slots.indexOf(j);
        assert.ok(index >= 0 && d.weightsIH[0][col + k] && d.temporal.weights[slot + k]);
        assert.equal(next.innatePolicy.weightsIH[0][j], 0);
        assert.equal(next.weightsIH[0][j], child.temporalGene.keepCore * d.weightsIH[0][col + k]);
        assert.equal(next.temporal.weights[index], child.temporalGene.keepDirect * d.temporal.weights[slot + k]);
        assert.equal(next.temporal.received[index], next.temporal.weights[index]);
      }
    }
  } finally { config.GLOBAL_MUTATION_RATE_MODIFIER = mutation; }
});

test('the diagnostic input buffer refreshes both labels when an eye and another tissue exchange slots', async t => {
  const w = await start(126);
  t.after(() => w.dispose());
  const b = w.living.get(25), numeric = config.NUMERIC_POLICY_INPUTS;
  const eye = b.massPoints.findIndex(p => p.nodeType === N.EYE);
  assert.ok(eye >= 0 && b.massPoints[0].nodeType !== N.EYE);
  try {
    config.NUMERIC_POLICY_INPUTS = false;
    b.brain._gatherBrainInputs();
    const readings = b.brain.organReadings;
    for (const slot of [11, 12]) {
      const j = eye * ORGAN_INPUTS + slot;
      [readings[j], readings[slot]] = [readings[slot], readings[j]];
    }
    b.brain._gatherBrainInputs();
    for (const [i, axis] of ['forward', 'lateral'].entries()) {
      assert.equal(readings[11 + i].label, 'P0 Pressure ' + axis);
      assert.equal(readings[eye * ORGAN_INPUTS + 11 + i].label, 'P' + eye + ' Eye ' + axis);
    }
  } finally { config.NUMERIC_POLICY_INPUTS = numeric; }
});

test('a developmental pressure link waits for its tissue across a cold restore', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 126;
    const b = run(6, () => new Founder(65, 300, 215));
    b.growthGenome.growthProgram.find(g => g.op === 'GROW').site.fidelity = 1;
    const d = data(b);
    Object.assign(b.temporalGene, { mask: CONTACT, mix: 0 });
    d.temporal = createTemporal(d.policyLayout, b.temporalGene, { recordReceipt: true });
    const prior = d.policyLayout.inputs.find(k => k.endsWith('/Pressure lateral'));
    d.weightsIH[0][d.policyLayout.inputs.indexOf(prior)] = 0.125;
    const p = grow(b, 3283);
    assert.ok(p.policyOrigin.startsWith('dev/') && p.nodeType !== N.EYE);
    assert.equal(d.weightsIH[0][d.policyLayout.inputs.indexOf(prior)], 0.125);
    const key = 'organ/' + p.policyOrigin + '/' + p.nodeType + '/Pressure forward';
    const j = d.policyLayout.inputs.indexOf(key);
    assert.ok(j >= 0 && d.weightsIH.every(row => row[j] === 0));
    d.weightsIH[0][j] = 0.5;
    d.temporal.weights[d.temporal.slots.indexOf(j)] = 0.375;
    const child = decodeBody(encodeBody(offspring(b)), {});
    const next = data(child);
    assert.ok(next.pendingGrowth.inputs.has(key) && !next.policyLayout.inputs.includes(key));
    assert.equal(grow(child, 426).policyOrigin, p.policyOrigin);
    const col = next.policyLayout.inputs.indexOf(key);
    assert.equal(next.weightsIH[0][col], child.temporalGene.keepCore * 0.5);
    assert.equal(next.temporal.weights[next.temporal.slots.indexOf(col)], child.temporalGene.keepDirect * 0.375);
    assert.ok(!next.pendingGrowth?.inputs.has(key));
  }));

test('pollen cannot swap pressure axes, borrow eye columns or hide extra directional inputs', async t => {
  const w = await createBasin({ seed: 134, scale: 1, habitat: 'archipelago', rules: 126, gpu: false });
  t.after(() => w.dispose());
  const b = w.living.get(6);
  b.creatureEnergy = b.currentMaxEnergy;
  b.ticksSinceBirth = Math.floor(0.65 * b.effectiveReproductionCooldown);
  b.dispersalGenes.allocation = 1;
  w.step();
  const { template } = w.dispersal.motes.find(m => m.donor.record.id === 6).policy;
  const { inputs } = template;
  const col = inputs.findIndex(k => k.endsWith('/Pressure forward'));
  const eye = inputs.findIndex(k => k.endsWith('/Eye forward'));
  assert.ok(eye >= 0 && col >= 0);
  assert.equal(await read(w, v => v.tick), 1);
  for (const [i, value] of [[col, inputs[col + 1]], [eye, inputs[eye].replace('/Eye ', '/Pressure ')],
    [col, inputs[col].replace('/Pressure ', '/Eye ')], [0, inputs[col]]]) {
    const original = inputs[i];
    try {
      inputs[i] = value;
      assert.equal(validCommandColumns(template, true), false);
      for (const review of [undefined, v => v.tick]) await assert.rejects(read(w, review), /Invalid/);
    } finally { inputs[i] = original; }
  }
});
