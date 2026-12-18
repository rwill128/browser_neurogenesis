import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { inspectMotors } from '../../sim-server/public/observatory/motorView.mjs';
import { choicePanel } from '../../sim-server/public/observatory/motorChoice.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import config from '../../js/config.js';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { thrustEffort } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const data = (b) => b.brain.brainNode.neuronData;
const start = (rules) => createBasin({ gpu: false, seed: 7319, scale: 1, rules });

test('the decoder changes only the physical interpretation of a signed magnitude', async () => {
  assert.equal(thrustEffort({}, 0), 0.5);
  assert.equal(thrustEffort({ restingThrust: true }, 0), 0);
  for (const rules of [62, 63]) {
    const w = await start(rules);
    try {
      await w.step();
      const cases = new Set();
      for (const b of w.population) {
        const d = data(b);
        const keys = motorKeys(d.policyLayout.outputs);
        for (const row of inspectMotors(b)) {
          if (!row.choice) continue;
          const p = b.massPoints[row.index];
          const i = d.policyLayout.outputs.indexOf(p.policyOrigin + (row.jet ? '/7/JET/0' : '/5/SWIMMER/0'));
          const a = d.currentFrameActionDetails.find((a) => a.outputIndex === i);
          const draw = a.mean + a.stdDev * motorNoise(w.seed, b.id, b.absoluteAgeTicks - 1, keys[i / 2]);
          assert.equal(draw, a.sampledAction);
          const effort = rules === 63 ? Math.max(0, Math.tanh(draw)) : 1 / (1 + Math.exp(-draw));
          assert.equal(row.command, effort);
          assert.ok(Math.abs(row.choice[0] - effort) < 1e-12);
          cases.add([row.jet, draw > 0].join('/'));
          if (effort === 0) {
            assert.deepEqual(d.commandFeedback.slice(i / 2, i / 2 + 2), [0, 0]);
            assert.equal(Math.hypot(row.flow.x, row.flow.y), 0);
            assert.match(choicePanel(row), /Idle/);
            assert.doesNotMatch(choicePanel(row), /°|Turn /);
          }
        }
      }
      assert.equal(cases.size, 4);
    } finally {
      w.dispose();
    }
  }
});

test('a sampled idle motor survives detached inspection, review conversion and playback', async (t) => {
  const w = await start(63);
  t.after(() => w.dispose());
  await w.step();
  const b = w.population.find((b) => inspectMotors(b).some((r) => r.choice && !r.command));
  const rows = inspectMotors(b);
  const bytes = encodeBody(b);
  assert.throws(() => decodeBody(bytes, {}, 62), /specimen/);
  const live = packView(w, b.id).packet;
  const recorded = await loadFrames(new Response(checkpointFrames(w)).body, undefined, {
    gpu: false,
    captureReview: (image) => packView(image, b.id).packet,
  });
  assert.deepEqual(unpackView(live).development.motors, rows);
  assert.deepEqual(unpackRecording(recorded).development.motors, rows);
  const old = await start(62);
  t.after(() => old.dispose());
  const detached = decodeBody(bytes, {});
  assert.deepEqual(inspectMotors(detached).map((r) => r.choice), rows.map((r) => r.choice));
  data(detached).restingThrust = 'false';
  assert.throws(() => decodeBody(encodeBody(detached), {}), /specimen/);
  delete data(detached).restingThrust;
  assert.throws(() => decodeBody(encodeBody(detached), {}, 63), /specimen/);
});

test('both parental paths transfer the acquired parameter fraction and start with empty commands', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 63;
    const make = (f) => withRandomSource(mulberry32(6), f);
    const b = make(() => new Founder(65, 300, 215));
    const d = data(b);
    const i = d.policyLayout.outputs.findIndex((key) => key.endsWith('/JET/0'));
    assert.ok(i >= 0);
    d.commandFeedback[i / 2] = 0.75;
    // A controlled acquired offset on a homologous effector.
    const base = d.innatePolicy.biasesO[i];
    d.biasesO[i] = base + 0.5;
    const pollen = unpackPolicy(snapshotPolicy(d));
    assert.equal(pollen.restingThrust, undefined);
    assert.equal(pollen.commandFeedback, undefined);
    for (const donor of [d, pollen]) {
      const child = make(() => new SoftBody(-1, 300, 215, b, false, donor));
      const n = data(child);
      const j = n.policyLayout.outputs.indexOf(d.policyLayout.outputs[i]);
      assert.ok(j >= 0);
      assert.equal(n.restingThrust, true);
      assert.equal(n.innatePolicy.biasesO[j], base);
      assert.equal(n.biasesO[j], base + child.temporalGene.keepCore * 0.5);
      assert.ok(n.commandFeedback.every((value) => value === 0));
      assert.equal(n.pendingState, null);
    }
  }));
