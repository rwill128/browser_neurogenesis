import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createBasin, CURRENT_RULES } from '../../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { EyeTargetType as Eye, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { varyOrganGenes, roundCooldown } from '../../sim-server/public/full-sim/js/engine/germline.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

test('sub-tick cooldown changes can move either way without systematic truncation', () => {
  const samples = 1000;
  for (const center of [49.25, 50, 50.125, 61.125, 62.875, 100, 19999.75, 20001]) {
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const result = roundCooldown(center, () => (i + 0.5) / samples);
      assert.ok(Number.isInteger(result));
      sum += result;
    }
    assert.equal(sum / samples, Math.max(50, Math.min(20000, center)));
  }
});

test('grip, visual targets and neural capacity can change in both directions with no prescribed behavior', () => {
  const active = { ...config, GLOBAL_MUTATION_RATE_MODIFIER: 0.8 };
  const neuron = { nodeType: N.NEURON, canBeGrabber: false, neuronDataBlueprint: { hiddenLayerSize: 8 } };
  const eye = { nodeType: N.EYE, canBeGrabber: false };
  const changes = [];
  const body = { blueprintPoints: [eye, neuron], _bumpMutationStat: k => changes.push(k) };
  varyOrganGenes(body, { ...active, GLOBAL_MUTATION_RATE_MODIFIER: 0 }, () => assert.fail('mutation disabled'));
  assert.equal(changes.length, 0);
  varyOrganGenes(body, active, () => 0);
  assert.equal(eye.eyeTargetType, Eye.FOREIGN_BODY_POINT);
  assert.equal(eye.canBeGrabber, true);
  assert.equal(neuron.canBeGrabber, true);
  assert.equal(neuron.neuronDataBlueprint.hiddenLayerSize, 7);
  const draws = [0, 0, 0, 0, 0.99];
  varyOrganGenes(body, active, () => draws.shift());
  assert.equal(eye.eyeTargetType, Eye.PARTICLE);
  assert.equal(eye.canBeGrabber, false);
  assert.equal(neuron.canBeGrabber, false);
  assert.equal(neuron.neuronDataBlueprint.hiddenLayerSize, 8);
  for (let i = 0; i < 50; i++) varyOrganGenes(body, active, () => 0);
  assert.equal(neuron.neuronDataBlueprint.hiddenLayerSize, config.DEFAULT_HIDDEN_LAYER_SIZE_MIN);
});

async function digest(w) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(w)) hash.update(frame);
  return hash.digest('hex');
}

test('a legacy checkpoint retains its original rules and exact subsequent births', async t => {
  const old = await createBasin({ seed: 1321, gpu: false, rules: 1 });
  t.after(() => old.dispose());
  const bytes = Buffer.from(await new Response(saveStream(old)).arrayBuffer());
  const raw = gunzipSync(bytes);
  const header = JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE(0)));
  assert.ok(!Object.hasOwn(header, 'rules'));
  for (let i = 0; i < 60; i++) old.step();
  assert.ok(old.births > 0);
  const expected = await digest(old);
  const fresh = await createBasin({ seed: 1321, gpu: false });
  t.after(() => fresh.dispose());
  assert.equal(fresh.rules, CURRENT_RULES);
  const modified = Buffer.from(JSON.stringify({ ...header, rules: CURRENT_RULES + 1 }));
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32LE(modified.length);
  const future = gzipSync(Buffer.concat([prefix, modified, raw.subarray(4 + raw.readUInt32LE(0))]));
  await assert.rejects(loadStream(new Blob([future]).stream()), /Unsupported simulation rules/);
  assert.equal(config.EVOLUTION_RULES, CURRENT_RULES);
  const restored = await loadStream(new Blob([bytes]).stream());
  t.after(() => restored.dispose());
  assert.equal(restored.rules, 1);
  for (let i = 0; i < 60; i++) restored.step();
  assert.equal(await digest(restored), expected);
});
