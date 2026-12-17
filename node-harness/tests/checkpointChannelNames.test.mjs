import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointBlocks, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

async function digest(w) {
  const hash = createHash('sha256');
  for await (const block of checkpointBlocks(w)) hash.update(block);
  return hash.digest('hex');
}

test('restoring equal channel labels keeps layouts, learned weights and innate weights private', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 6 });
  t.after(() => w.dispose());
  for (let i = 0; i < 12; i++) w.step();
  const policies = w => w.population.map(b => b.brain.brainNode?.neuronData)
    .filter(d => d?.policyLayout?.inputs.length > 2 && d.policyLayout.outputs.length > 0).slice(0, 2);
  const original = policies(w);
  assert.equal(original.length, 2);
  for (const policy of original) {
    policy.policyLayout.inputs[0] = 'shared/amount';
    policy.policyLayout.inputs[1] = 'shared/' + 'π'.repeat(260);
    policy.policyLayout.outputs[0] = 'shared/effort';
  }
  const expected = await digest(w);
  const restored = await loadStream(saveStream(w));
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), expected);
  const [left, right] = policies(restored);
  for (const key of ['inputs', 'outputs']) {
    assert.notEqual(left.policyLayout[key], right.policyLayout[key]);
    const value = right.policyLayout[key][0];
    assert.equal(left.policyLayout[key][0], value);
    left.policyLayout[key][0] = 'changed';
    assert.equal(right.policyLayout[key][0], value);
  }
  for (const policy of [right, left.innatePolicy, right.innatePolicy]) {
    const weight = policy.weightsIH[0][0];
    left.weightsIH[0][0] += 1;
    assert.equal(policy.weightsIH[0][0], weight);
  }
});
