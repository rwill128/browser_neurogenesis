import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { policySize, policyTable, snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { checkpointFrames, saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { censusStream } from '../ecosystemCensus.mjs';

async function digest(world) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(world)) hash.update(frame);
  return hash.digest('hex');
}

test('separate releases retain all learned layers at release time and share only an immutable template', async t => {
  const w = await createBasin({ seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const d = body.brain.brainNode.neuronData;
  const before = snapshotPolicy(d);
  for (let i = 0; i < 17; i++) w.step();
  assert.ok(d.learningUpdates >= 1);
  const after = snapshotPolicy(d);
  assert.equal(after.template, before.template);
  assert.notDeepEqual(after.live, before.live);
  assert.notEqual(after.live.buffer, before.live.buffer);
  assert.equal(policySize(after.template), after.live.length);
  assert.equal(snapshotPolicy(null), null);
  assert.equal(unpackPolicy(null), null);
  assert.throws(() => policySize({ ...after.template, hidden: 1000000000 }));
  const recovered = unpackPolicy(after);
  assert.deepEqual(recovered.policyLayout, d.policyLayout);
  for (const key of ['weightsIH', 'weightsHH', 'weightsHO', 'biasesH', 'biasesO']) {
    for (const [source, copy] of [[d, recovered], [d.innatePolicy, recovered.innatePolicy]]) {
      const values = x => key.startsWith('weights') ? x[key].map(row => Array.from(row)) : Array.from(x[key]);
      assert.deepEqual(values(copy), values(source));
    }
  }
  assert.ok(!('hiddenState' in recovered) && !('experienceBuffer' in recovered));
  d.weightsIH[0][0] = 99;
  d.innatePolicy.weightsIH[0][0] = 98;
  assert.notEqual(recovered.weightsIH[0][0], 99);
  assert.notEqual(recovered.innatePolicy.weightsIH[0][0], 98);
  const grain = policy => ({ policy, donor: { record: { id: body.id } } });
  const same = structuredClone(after);
  const table = policyTable([grain(before), grain(same)]);
  assert.equal(table.rows.length, 1);
  same.template.innate[0] += 1;
  assert.equal(policyTable([grain(before), grain(same)]).rows.length, 2);
});

test('an archive preserves each drifting policy, its channel mapping, and later training and fertilization', async t => {
  const w = await createBasin({ seed: 1321, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 90; i++) w.step();
  const grains = w.dispersal.motes.filter(m => m.policy);
  assert.ok(grains.length > 0);
  assert.ok(w.dispersal.motes.some(m => m.kind === 'pollen' && !m.passesPolicy));
  const initial = await digest(w);
  const file = await new Response(saveStream(w)).blob();
  const census = await censusStream(Readable.from([Buffer.from(await file.arrayBuffer())]));
  assert.equal(census.neuralTransfer.inFlight, grains.length);
  const initialPollinations = w.dispersal.stats.pollinated;
  let ticks = 0;
  while (ticks < 600 && (ticks < 50 || w.dispersal.stats.pollinated === initialPollinations)) {
    w.step();
    ticks++;
  }
  assert.ok(w.dispersal.stats.pollinated > initialPollinations);
  const reference = await digest(w);
  const restored = await loadStream(file.stream());
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), initial);
  for (let i = 0; i < ticks; i++) restored.step();
  assert.equal(await digest(restored), reference);
});
