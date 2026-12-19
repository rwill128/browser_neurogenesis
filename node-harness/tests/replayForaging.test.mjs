import test from 'node:test';
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { Propulsion } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { gatherWithRotation, replayForaging, rotationFor } from '../../scripts/replay-foraging.mjs';

test('only visible loose-particle bearings rotate, including at the branch cut and on failure', () => {
  const eye = { nodeType: 6, eyeTargetType: 0, eyeSeedCoat: -1, seesTarget: true, nearestTargetDirection: 0 };
  const eyes = [{ ...eye }, { ...eye, nearestTargetDirection: -Math.PI },
    { ...eye, eyeSeedCoat: 0 }, { ...eye, eyeTargetType: 1 }, { ...eye, seesTarget: false }, { ...eye, nodeType: 1 }];
  const before = structuredClone(eyes);
  assert.throws(() => gatherWithRotation(eyes, Math.PI, n => {
    assert.equal(n, 2);
    assert.deepEqual(eyes.map(p => p.nearestTargetDirection), [-Math.PI, 0, 0, 0, 0, 0]);
    throw Error('interrupt');
  }), /interrupt/);
  assert.deepEqual(eyes, before);
  assert.equal(rotationFor('scramble', 0, 33, 4), rotationFor('scramble', 11, 33, 4));
  assert.notEqual(rotationFor('scramble', 0, 33, 4), rotationFor('scramble', 12, 33, 4));
  assert.notEqual(rotationFor('scramble', 0, 33, 4), rotationFor('scramble', 0, 34, 4));
});

test('a reversal changes exactly the signed bearing and both projected eye channels', async t => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 103 });
  t.after(() => w.dispose());
  const b = w.living.get(43), eye = b.massPoints.find(p => p.nodeType === 6);
  Object.assign(eye, { seesTarget: true, eyeSeedCoat: -1, nearestTargetMagnitude: .3,
    nearestTargetDirection: 1.2, eyeTransmission: .75 });
  const nd = b.brain.brainNode.neuronData;
  const sample = angle => gatherWithRotation(b.massPoints, angle, () => {
    // Gathering records this derivative for the next decision.
    nd.previousEnergyChangeForNN = 0;
    return b.brain._gatherBrainInputs(w.fluid, w.state.nutrientField, w.state.lightField);
  });
  const a = sample(0), d = sample(Math.PI);
  assert.deepEqual(a.flatMap((v, i) => v === d[i] ? [] : [nd.policyLayout.inputs[i]]), [
    'angle/locus/43/4/6/0', 'organ/locus/43/4/6/0/Eye forward', 'organ/locus/43/4/6/0/Eye lateral',
  ]);
  assert.deepEqual(a, sample(0));
});

test('real forks share a control, lock both policies, and retain the actual birth receipt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'foraging-'));
  const source = join(dir, 'probe.ngz'), birth = join(dir, 'birth.ngz');
  const other = join(dir, 'fork.ngz');
  const methods = () => [Brain.prototype._trainRecurrentPolicy, Brain.prototype._gatherBrainInputs,
    Brain.prototype._applyBrainActionsToPoints, Propulsion.prototype.recoil];
  const original = methods();
  try {
    const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 103 });
    try {
      // A different received motor coefficient in an otherwise identical
      // newborn. This must survive the transplant and the fork check.
      const nd = w.living.get(43).brain.brainNode.neuronData;
      await pipeline(saveStream(w), createWriteStream(other));
      nd.biasesO[0] += .125;
      assert.notEqual(nd.biasesO[0], nd.innatePolicy.biasesO[0]);
      await pipeline(saveStream(w), createWriteStream(birth));
      for (let i = 0; i < 22; i++) w.step();
      await pipeline(saveStream(w), createWriteStream(source));
    } finally { w.dispose(); }
    const online = [], probes = [];
    const opts = { source, id: 43, ticks: 22 };
    await replayForaging(opts, row => online.push(row));
    await replayForaging({ ...opts, birth, repeats: 2 }, row => probes.push(row));
    assert.equal(online.length, 5);
    assert.equal(online.filter(r => r.noRecoil).length, 1);
    assert.ok(online[0].control && online[0].updates > 0);
    const { admission, ...sham } = probes[0];
    assert.match(admission, /^[0-9a-f]{64}$/);
    assert.deepEqual(online[0], sham);
    assert.equal(online.find(r => r.noRecoil).impulses, 0);
    assert.equal(probes.length, 13);
    assert.equal(new Set(probes.map(r => r.initial)).size, 1);
    assert.equal(new Set(probes.map(r => r.key)).size, 2);
    for (const r of probes.slice(1)) {
      assert.ok(r.withheld > 0);
      assert.equal(r.updates, 0);
    }
    assert.equal(probes.filter(r => r.vision === 'blank').length, 4);
    assert.equal(online[4].vision, 'blank');
    assert.notEqual(probes[1].endHash, probes[4].endHash);
    await assert.rejects(replayForaging({ ...opts, birth: source }, () => {}), /admission/);
    await assert.rejects(replayForaging({ ...opts, birth: other }, () => {}), /does not reproduce/);
    // Before any lifetime update the transmitted and current rows coincide.
    const initial = [];
    await replayForaging({ ...opts, source: birth, birth, ticks: 3 }, r => initial.push(r));
    for (let k = 1; k <= 3; k++) assert.equal(initial[k].endHash, initial[k + 3].endHash);
    assert.deepEqual(methods(), original);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
