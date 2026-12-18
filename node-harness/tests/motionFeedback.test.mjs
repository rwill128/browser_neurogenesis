import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { inspectMotion, motionPanel } from '../../sim-server/public/observatory/motorView.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { validCommandColumns } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { MOTION_INPUTS, sampleSelfMotion } from '../../sim-server/public/full-sim/js/classes/selfMotion.mjs';
import { bodyHeading } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { temporalUnits } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';

const data = (b) => b.brain.brainNode.neuronData;
const start = (rules) => createBasin({ seed: 7319, rules, scale: 1, gpu: false });
const sample = (d) => d.pendingState.slice(d.motionStart, d.motionStart + 3);

test('motion connects at zero without changing the opening policy and trains from measured motion', async () => {
  async function trial(rules) {
    const w = await start(rules);
    try {
      const bodies = w.population.slice();
      for (const b of bodies) {
        const d = data(b),
          k = d.motionStart;
        if (rules < 65) {
          assert.equal(k, undefined);
          continue;
        }
        assert.deepEqual(d.policyLayout.inputs.slice(k, k + 3), MOTION_INPUTS);
        assert.ok(d.weightsIH.every((row) => row.slice(k, k + 3).every((x) => x === 0)));
        const old = { ...d, motionStart: undefined, inputVectorSize: d.inputVectorSize - 3 };
        const expected =
          (3 * (1 + d.hiddenLayerSize)) /
          (1 + old.inputVectorSize - old.commandFeedback.length + 2 * d.hiddenLayerSize + d.outputVectorSize);
        assert.ok(Math.abs(temporalUnits(d) - temporalUnits(old) - expected) < 1e-12);
      }
      await w.step();
      const opening = bodies.map((b) => [data(b).rawOutputs, data(b).currentFrameActionDetails]);
      if (rules < 65) return opening;
      const signals = bodies.map((b) => {
        const f = [];
        sampleSelfMotion(b, bodyHeading(b), f);
        return f;
      });
      assert.ok(signals.some((s) => s.every((x) => Math.abs(x) > 0.001)));
      await w.step();
      for (const [i, b] of bodies.entries()) assert.deepEqual(sample(data(b)), signals[i]);
      for (let i = 2; i < 13; i++) await w.step();
      let trained = 0;
      for (const b of bodies) {
        const d = data(b),
          k = d.motionStart;
        if (d.weightsIH.some((r) => r.slice(k, k + 3).some((x) => x !== 0))) trained++;
        assert.ok(d.innatePolicy.weightsIH.every((r) => r.slice(k, k + 3).every((x) => !x)));
      }
      assert.ok(trained > 10);
      return opening;
    } finally {
      w.dispose();
    }
  }
  assert.deepEqual(await trial(65), await trial(64));
});

test('the three motion channels survive growth and transfer weights without the last reading', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 65;
    const make = (f) => withRandomSource(mulberry32(6), f);
    const b = make(() => new Founder(65, 300, 215));
    const initial = data(b).motionStart;
    data(b).weightsIH[0][initial + 2] = 0.5;
    assert.ok(grow(b, 3283));
    const d = data(b);
    assert.notEqual(d.motionStart, initial);
    assert.equal(d.weightsIH[0][d.motionStart + 2], 0.5);
    const snapshot = snapshotPolicy(d),
      donor = unpackPolicy(snapshot);
    assert.ok(validCommandColumns(donor.policyLayout, true, undefined, 65));
    assert.equal(validCommandColumns(donor.policyLayout, true, undefined, 64), false);
    for (const source of [d, donor]) {
      const child = make(() => new SoftBody(-1, 300, 215, b, false, source));
      const n = data(child);
      assert.equal(n.weightsIH[0][n.motionStart + 2], 0.5 * child.temporalGene.keepCore);
      assert.equal(n.innatePolicy.weightsIH[0][n.motionStart + 2], 0);
      assert.equal(n.pendingState, null);
    }
  }));

test('the saved offset must identify one ordered motion block and preserve the next decision', async (t) => {
  const w = await start(65);
  t.after(() => w.dispose());
  for (let i = 0; i < 8; i++) await w.step();
  const b = w.population[0],
    frame = encodeBody(b);
  const restored = decodeBody(frame, w.state);
  assert.deepEqual(sample(data(restored)), sample(data(b)));
  assert.throws(() => decodeBody(frame, w.state, 64), /specimen/);
  for (const damage of [
    (d) => d.motionStart--,
    (d) => delete d.motionStart,
    (d) => (d.policyLayout.inputs[0] = 'motion/forward'),
    (d) => (d.policyLayout.inputs[d.motionStart + 1] = 'motion/turn'),
    (d) => (d.policyLayout.inputs[d.motionStart] = 'body/6'),
  ]) {
    const f = decodeBody(frame, w.state);
    damage(data(f));
    assert.throws(() => decodeBody(encodeBody(f), w.state, 65), /specimen/);
  }
  const clone = await loadFrames(new Response(checkpointFrames(w)).body, undefined, { gpu: false });
  t.after(() => clone.dispose());
  for (let i = 0; i < 7; i++) {
    await w.step();
    await clone.step();
  }
  assert.equal(w.population.length, clone.population.length);
  for (const x of w.population) assert.deepEqual(encodeBody(x), encodeBody(clone.living.get(x.id)));
});

test('the inspector keeps the brain’s pre-stroke observation in a live packet and a review', async (t) => {
  const w = await start(65);
  t.after(() => w.dispose());
  const b = w.population[0];
  assert.equal(inspectMotion(b).sensed, undefined);
  for (let i = 0; i < 6; i++) await w.step();
  const m = inspectMotion(b);
  assert.deepEqual(m.sensed, sample(data(b)));
  const now = [];
  sampleSelfMotion(b, bodyHeading(b), now);
  assert.notDeepEqual(now, m.sensed);
  const live = packView(w, b.id).packet;
  const recorded = await loadFrames(new Response(checkpointFrames(w)).body, undefined, {
    gpu: false,
    captureReview: (image) => packView(image, b.id).packet,
  });
  assert.deepEqual(unpackView(live).development.motion, m);
  assert.deepEqual(unpackRecording(recorded).development.motion, m);
  assert.equal(motionPanel(m).match(/<output>/g).length, 3);
  assert.doesNotMatch(motionPanel({ ...m, sensed: [NaN, 0, 0] }), /<output>|NaN/);
  assert.doesNotMatch(motionPanel({ ...m, sensed: undefined }), /Motion sensed/);
});
