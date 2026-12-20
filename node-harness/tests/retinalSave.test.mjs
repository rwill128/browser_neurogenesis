import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import { writeRetinalChange } from '../../sim-server/public/full-sim/js/classes/retinalMotion.mjs';
import { SIGHT, createTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { EYE_REACH } from '../../sim-server/public/observatory/dimensions.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { retinalDetail } from '../../sim-server/public/observatory/retinalView.mjs';

const data = b => b.brain.brainNode.neuronData;
const read = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function resume(t, w) {
  const copy = await read(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  return copy;
}
async function swimmer(t, rules = 124) {
  const w = await createBasin({ seed: 15, scale: 1, rules, gpu: false });
  t.after(() => w.dispose());
  while (w.tick < 12) w.step();
  return w;
}

test('a restored swimmer uses both saved rays in its next decision, with unchanged physical replay', async t => {
  const w = await swimmer(t);
  const live = data(w.living.get(4)), previous = live.pendingState.slice();
  const names = live.policyLayout.inputs;
  const eyes = names.flatMap((name, i) => name.startsWith('seen/') ? [i] : []);
  assert.equal(eyes.length, 2);
  assert.equal(live.retinalWidth, 4);
  const detail = view => retinalDetail(view.living.get(4), view.rules);
  assert.ok(detail(w));
  assert.deepEqual(await read(w, detail), detail(w));
  const copy = await resume(t, w);
  w.step();
  copy.step();
  const next = data(copy.living.get(4));
  for (const eye of eyes) {
    const start = names.indexOf('slip/' + names[eye].slice(5) + '/approach');
    assert.ok(start >= 0 && live.weightsIH.some((row, i) => row[start] !== live.innatePolicy.weightsIH[i][start]));
    const expected = [];
    writeRetinalChange(expected, 0, previous, next.pendingState, eye, EYE_REACH);
    assert.ok(expected.some(Boolean));
    assert.deepEqual(next.pendingState.slice(start, start + 2), expected);
  }
  assert.ok(next.currentFrameActionDetails.some(a => next.policyLayout.outputs[a.outputIndex].includes('/SWIMMER/')));
  assert.deepEqual(next.currentFrameActionDetails, live.currentFrameActionDetails);
  assert.equal(await digest(copy), await digest(w));
});

test('retinal addresses and pending signal, range, bearing and slip are validated together', async t => {
  const w = await swimmer(t);
  const bytes = encodeBody(w.living.get(4));
  const names = data(w.living.get(4)).policyLayout.inputs;
  const eye = names.findIndex(k => k.startsWith('seen/')), pair = names.findIndex(k => k.startsWith('slip/'));
  const bad = [
    nd => { nd.retinalWidth -= 2; },
    nd => { nd.policyLayout.inputs[0] = names[eye]; },
    nd => { nd.policyLayout.inputs[eye + 2] = names[eye + 1]; },
    nd => { nd.policyLayout.inputs[pair] = names[pair + 2]; },
    nd => { nd.pendingState.pop(); },
    nd => { nd.pendingState[eye] = 1.01; },
    nd => { nd.pendingState[eye + 1] = nd.pendingState[eye] + 0.01; },
    nd => { nd.pendingState[eye + 2] = -nd.pendingState[eye] - 0.01; },
    nd => { nd.pendingState[pair] = nd.pendingState[pair + 1] = 0.75; },
    nd => { nd.pendingState[pair + 1] = NaN; },
  ];
  for (const corrupt of bad) {
    const b = decodeBody(bytes, w.state, 124);
    corrupt(data(b));
    const invalid = encodeBody(b);
    for (const rules of [124, undefined])
      assert.throws(() => decodeBody(invalid, w.state, rules), /Invalid/, String(corrupt));
  }
  assert.throws(() => decodeBody(bytes, w.state, 123), /Invalid/);
  const old = await swimmer(t, 123);
  const copy = await resume(t, old);
  const b = copy.living.get(4);
  assert.equal(data(b).retinalWidth, undefined);
  assert.throws(() => decodeBody(encodeBody(b), old.state, 124), /Invalid/);
  data(b).policyLayout.inputs[0] = names[pair];
  assert.throws(() => decodeBody(encodeBody(b), old.state, 123), /Invalid/);
});

test('pollen and a dormant embryo carry homologous retinal weights without the donor’s previous ray', async t => {
  const w = await createBasin({ seed: 134, habitat: 'archipelago', scale: 1, rules: 124, gpu: false });
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  for (const id of [6, 3]) {
    const b = w.living.get(id);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(0.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = 0.3;
    b.dispersalGenes.allocation = Number(id === 6);
  }
  const donor = w.living.get(6), nd = data(donor);
  Object.assign(donor.temporalGene, { mask: SIGHT, mix: 0 });
  const history = nd.temporal = createTemporal(nd.policyLayout, donor.temporalGene, { recordReceipt: true });
  const col = nd.policyLayout.inputs.findIndex(key => key.startsWith('slip/'));
  const slot = history.slots.indexOf(col);
  assert.ok(slot >= 0);
  nd.weightsIH[0][col] = 0.5;
  history.weights[slot] = 0.375;
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.donor.record.id, 6);
  Object.assign(grain, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  const copy = await resume(t, w);
  const policy = unpackPolicy(copy.dispersal.motes[0].policy);
  assert.equal(policy.pendingState, undefined);
  assert.equal(policy.weightsIH[0][col], 0.5);
  assert.equal(policy.temporal.weights[slot], 0.375);
  // Preserve all dimensions and the mask, but reverse the meaning of
  // the two components. Both full and review-only loaders must reject it.
  const inputs = grain.policy.template.inputs;
  const pair = inputs.slice(col, col + 2);
  try {
    [inputs[col], inputs[col + 1]] = [pair[1], pair[0]];
    for (const capture of [undefined, view => view.tick])
      await assert.rejects(read(w, capture), /Invalid/);
  } finally {
    [inputs[col], inputs[col + 1]] = pair;
  }
  w.step();
  copy.step();
  assert.equal(await digest(copy), await digest(w));
  const cold = await resume(t, copy);
  const child = cold.dispersal.motes[0].embryo;
  assert.deepEqual([child.parentBodyId, child.pollenParentId, child.policyParentId], [3, 6, 6]);
  const inherited = data(child), gene = child.temporalGene;
  const dest = inherited.policyLayout.inputs.indexOf(nd.policyLayout.inputs[col]);
  assert.equal(inherited.pendingState, null);
  assert.equal(inherited.innatePolicy.weightsIH[0][dest], 0);
  assert.equal(inherited.weightsIH[0][dest], gene.keepCore * 0.5);
  assert.equal(inherited.temporal.weights[inherited.temporal.slots.indexOf(dest)], gene.keepDirect * 0.375);
  assert.deepEqual(inherited.temporal.received, inherited.temporal.weights);
});
