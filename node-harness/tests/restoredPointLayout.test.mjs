import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { MassPoint, assignOrigin, pointFields } from '../../js/classes/MassPoint.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

test('restored body points share the fresh layout and maintain exact wire order as they age', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const fresh = withRandomSource(() => 0.125, () => new MassPoint(31, 12));
  const original = () => Object.assign(MassPoint.forRestore(),
    Object.fromEntries(pointFields(fresh).map((k) => [k, fresh[k]])),
    { activationIntervalGene: 4, actuationCooldownByChannel: {}, swimmerActuation: {} });
  for (const phase of ['early', 'funded', 'late', 'later']) {
    const p = original();
    p.branchDepth = 2;
    if (phase === 'early') p.policyOrigin = 'early';
    p.tissueEnergy = 0.75;
    if (phase === 'funded') p.policyOrigin = 'funded';
    p.__actuationEvaluatedThisTick = false;
    p.eyeTransmission = 0;
    p.eyeDyeIndex = -1;
    p.linkCount = 2;
    p.rigidLinkCount = 1;
    if (phase === 'late') p.policyOrigin = 'late';
    if (phase === 'funded') p.materialProof = 'witness';
    p.actuationCooldownByChannel.self = p;
    body.example = p;
    const bytes = encodeBody(body);
    const copy = withRandomSource(() => assert.fail('RNG during restore'), () => decodeBody(bytes, w.state));
    assert.deepEqual(Reflect.ownKeys(copy.example), Reflect.ownKeys(fresh));
    assert.equal(copy.example.actuationCooldownByChannel.self, copy.example);
    assert.equal(pointFields(copy.example).includes('materialProof'), phase === 'funded');
    assert.deepEqual(encodeBody(copy), bytes);
    if (phase === 'later') {
      assignOrigin(copy.example, 'later');
      p.policyOrigin = 'later';
      assert.deepEqual(encodeBody(copy), encodeBody(body));
    }
  }
});

test('odd order, unknown slots and explicit undefined retain the original sparse records', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const prefix = { senescenceScale: 1, activationIntervalGene: 2 };
  for (const data of [
    { ...prefix, policyOrigin: undefined },
    { ...prefix, materialProof: undefined },
    { ...prefix, fedLastTick: true, feedingContact: true, materialProof: 'late' },
    { ...prefix, eyeSeedCoat: 0.5, materialProof: 'late' },
    { ...prefix, extension: false, linkCount: 1 },
    { ...prefix, eyeDyeIndex: -1, eyeTransmission: 0 },
    { policyOrigin: 'old', ...prefix },
    { nodeType: 2, ageTicks: 0 },
  ]) {
    body.example = Object.assign(MassPoint.forRestore(), data);
    const bytes = encodeBody(body);
    const copy = decodeBody(bytes, w.state);
    assert.deepEqual(Reflect.ownKeys(copy.example), Object.keys(data));
    assert.deepEqual(encodeBody(copy), bytes);
  }
});
