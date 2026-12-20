import assert from 'node:assert/strict';
import test from 'node:test';
import { alternateSample, auditMotorScores } from '../../scripts/audit-motor-scores.mjs';
import { conditionalZ } from '../../sim-server/public/full-sim/js/classes/motorScore.mjs';
import { logPdfGaussian, sigmoid } from '../../sim-server/public/full-sim/js/utils.js';

const action = sampledAction => Object.freeze({
  mean: .25, stdDev: .8, sampledAction, logProb: logPdfGaussian(sampledAction, .25, .8),
});
const muscle = 'muscle/locus/1/0/1:locus/1/2/4/mean';
const grip = 'locus/1/0/2/GRABBER_TOGGLE/0';

test('only change the training copy of equivalent idle or grip draws, including zero muscle excitation', () => {
  for (const port of ['7/JET/0', '5/SWIMMER/0', muscle, grip]) {
    for (const raw of [-1.5, 0, .5]) {
      const a = action(raw), copy = alternateSample(a, port, true);
      if (port !== grip && raw > 0) {
        assert.equal(copy, a);
        continue;
      }
      const decode = port === grip ? x => sigmoid(x) > .5 : x => Math.max(0, Math.tanh(x));
      assert.notEqual(copy.sampledAction, raw);
      assert.equal(decode(copy.sampledAction), decode(raw));
      assert.equal(copy.logProb, logPdfGaussian(copy.sampledAction, a.mean, a.stdDev));
      assert.ok(Number.isFinite(conditionalZ(a, port)));
      assert.equal(conditionalZ(copy, port), conditionalZ(a, port));
      assert.deepEqual(a, action(raw));
    }
  }
  const a = action(-.3);
  for (const port of ['7/JET/2', '5/SWIMMER/2', '4/EMITTER/0', 'muscle/a:b/scale'])
    assert.equal(alternateSample(a, port, true), a);
  assert.equal(alternateSample(a, '7/JET/0', false), a);
});

test('same physical commands lead to identical whole worlds only with conditional scores', async () => {
  const run = rules => auditMotorScores({ rules, seed: 1321, scale: 1, ticks: 32 });
  const legacy = await run(111), current = await run(112);
  assert.deepEqual(legacy.alternate.changed, current.alternate.changed);
  const { idleJet, idleSwimmer, gripOn, gripOff } = current.alternate.changed;
  assert.ok(idleJet && idleSwimmer && gripOn && gripOff);
  for (const row of [legacy, current])
    assert.equal(row.ordinary.early, row.alternate.early);
  assert.equal(legacy.ordinary.early, current.ordinary.early);
  assert.notEqual(legacy.ordinary.finalPose, legacy.alternate.finalPose);
  assert.notEqual(legacy.ordinary.digest, legacy.alternate.digest);
  assert.equal(current.ordinary.finalPose, current.alternate.finalPose);
  assert.equal(current.ordinary.digest, current.alternate.digest);
});
