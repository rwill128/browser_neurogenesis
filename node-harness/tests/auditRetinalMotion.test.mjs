import assert from 'node:assert/strict';
import test from 'node:test';
import { auditRetinalMotion, retinalAudit } from '../../scripts/audit-retinal-motion.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { EYE_REACH } from '../../sim-server/public/observatory/dimensions.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { writeRetinalChange } from '../../sim-server/public/full-sim/js/classes/retinalMotion.mjs';

const a = Object.freeze({ walkKey: 1 }), b = Object.freeze({ walkKey: 1 });
function fixture(rules = 123) {
  const w = { tick: 100, rules };
  const eye = { policyOrigin: 'test', nodeType: 6, eyeTargetType: 0, eyeSeedCoat: -1 };
  const body = { id: 5, massPoints: [eye] };
  const inputs = ['seen/test/6/0', 'distance/test/6/0', 'angle/test/6/0'];
  if (rules === 124) inputs.push('slip/test/6/0/approach', 'slip/test/6/0/clockwise');
  const brain = { brainNode: { neuronData: { policyLayout: { inputs } } }, softBody: body };
  const { observer, summary } = retinalAudit(w);
  function sample(p, range, bearing = 0, signal = 1, corrupt = false) {
    const nd = brain.brainNode.neuronData;
    const eye = body.massPoints[0];
    w.tick++;
    eye.eyeSeedCoat = p === 'seed' ? .3 : -1;
    if (p && p !== 'seed') observer.sight(body, eye, p);
    const i = nd.policyLayout.inputs.indexOf('seen/test/6/0');
    const input = Array(i).fill(0).concat(p ? [signal, signal * range / EYE_REACH, signal * bearing] : [0, 0, 0]);
    if (rules === 124) writeRetinalChange(input, i + 3, nd.pendingState, input, i, EYE_REACH);
    if (corrupt) input[i + 4] += .01;
    observer.decision(brain, Object.freeze(input));
    nd.pendingState = input;
  }
  return { sample, summary, brain, body, w };
}

test('identify a substitution by object identity only, preserving residual motion for nearby replacements', () => {
  const { sample, summary } = fixture();
  sample(a, 30);
  sample(a, 29);
  sample(b, 3);
  sample(a, 3.5);
  const r = summary();
  assert.equal(r.pairs, 3);
  assert.equal(r.continuity, 1/3);
  assert.equal(r.same.count, 1);
  assert.equal(r.switches.count, 2);
  assert.equal(r.switches.suppressed90, 1);
  assert.equal(r.switches.droppedBelow, 1);
  assert.equal(r.switches.gated.strong, 1);
  assert.ok(r.gatedSwitchShare < r.ungatedSwitchShare);
  assert.ok(Math.abs(r.same.ungated.power - .8) < 1e-12);
  assert.ok(Math.abs(r.same.retainedPower - Math.exp(-2 / 256)) < 1e-12);
  assert.equal(r.largestSwitch.tick, 103);
  assert.equal(r.largestSwitch.gatedPower, 0);
  assert.equal(r.largestResidual.tick, 104);
  assert.ok(r.largestResidual.gated[0] < 0);
});

test('blank, seed, skipped tick, controller and eye changes break identity history, a faithful remap does not', () => {
  const { sample, summary, w, brain, body } = fixture(124);
  const nd = brain.brainNode.neuronData;
  nd.pendingState = [1, .5, .1, 0, 0]; // A save carries the image but no object reference.
  sample(a, 10);
  sample(null);
  sample(b, 8);
  sample('seed', 9);
  sample(b, 10);
  w.tick++;
  sample(b, 10);
  brain.brainNode.neuronData = { ...nd };
  sample(b, 10);
  body.massPoints[0] = { ...body.massPoints[0] };
  sample(b, 10, .99);
  const current = brain.brainNode.neuronData;
  current.pendingState = [0, ...current.pendingState];
  current.policyLayout = { inputs: ['new', ...current.policyLayout.inputs] };
  sample(b, 10, -.99);
  current.pendingState = null;
  sample(a, 7);
  const r = summary();
  assert.equal(r.pairs, 1);
  assert.equal(r.same.count, 1);
  assert.equal(r.switches.count, 0);
  assert.ok(r.same.gated.meanAbsClockwise > .5);
  assert.deepEqual([r.counts.eyes, r.counts.looseToSeed, r.counts.looseToBlank], [2, 1, 1]);
  assert.equal(r.counts.unpairedLoose + r.pairs, r.counts.loose);
  assert.equal(r.counts.checked, r.counts.samples);
  assert.throws(() => sample(a, 8, .1, 1, true), /Retinal channels/);
});

test('full CPU observations preserve learning and checkpoint bytes on both sides of the input change', async () => {
  for (const rules of [123, 124]) {
    const w = await createBasin({ seed: 1321, scale: 1, habitat: 'basin', rules, gpu: false });
    let copy;
    try {
      for (let i = 0; i < 3; i++) w.step();
      copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
      const ticks = 35;
      for (let i = 0; i < ticks; i++) w.step();
      const expect = await digest(w);
      const r = await auditRetinalMotion(copy, { ticks, expect });
      assert.equal(r.digest, expect);
      assert.equal(r.counts.checked, rules === 124 ? r.counts.samples : 0);
      assert.ok(r.counts.eyes && r.counts.unpairedLoose && r.same.count && r.switches.count);
      assert.equal(r.counts.samples, r.counts.blank + r.counts.seed + r.counts.loose);
      assert.ok(r.same.retainedPower > r.switches.retainedPower);
      assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
      const grid = copy.state.spatialGrid;
      assert.ok(!('observeFood' in grid));
      await assert.rejects(auditRetinalMotion(copy, { ticks: 0 }), /Invalid horizon/);
      const active = grid.observeFood = {};
      await assert.rejects(auditRetinalMotion(copy, { ticks: 1 }), /dedicated world/);
      assert.equal(grid.observeFood, active);
      delete grid.observeFood;
      await assert.rejects(auditRetinalMotion(copy, { ticks: 1, expect: 'wrong' }), /Unexpected final digest/);
      assert.ok(!('observeFood' in grid));
    } finally { copy?.dispose(); w.dispose(); }
  }
});
