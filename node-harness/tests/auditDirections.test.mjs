import assert from 'node:assert/strict';
import test from 'node:test';
import { auditDirections, directionAudit } from '../../scripts/audit-directions.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { actionScores } from '../../sim-server/public/full-sim/js/classes/motorScore.mjs';

const jet = 'front/7/JET/', swimmer = 'back/5/SWIMMER/';
const outputs = [jet, swimmer, 'unused/7/JET/', 'grip/2/GRABBER_TOGGLE/']
  .flatMap(s => [0, 1, 2, 3].map(n => s + n));
const draw = (outputIndex, sampledAction, stdDev = 1, scaleClamped = false) =>
  Object.freeze({ outputIndex, sampledAction, stdDev, scaleClamped, mean: 0 });

function sample(audit, ...actions) {
  const nd = Object.freeze({ policyLayout: { outputs }, currentFrameActionDetails: Object.freeze(actions),
    restingThrust: true });
  const softBody = { id: 0, massPoints: [{ policyOrigin: 'front', nodeType: 7 }, { policyOrigin: 'back', nodeType: 5 }] };
  audit.record({ brainNode: { neuronData: nd }, softBody }, 8);
}

test('record only fresh positive commands, preserving the scale derivative mask and exact width cuts', () => {
  const audit = directionAudit();
  sample(audit, draw(0, 0), draw(2, 12), draw(4, -1), draw(6, 8), draw(12, 3));
  sample(audit); // Held motors have output ports but no draw.
  assert.equal(audit.summary().largest, null);
  const wide = draw(6, 5, Math.E + 1e-6, true);
  sample(audit, draw(0, 1), draw(2, Math.PI), draw(4, .25), wide);
  sample(audit, draw(4, .8), draw(6, -2, 2));
  const { global, bins, largest, idle } = audit.summary();
  assert.deepEqual([global.count, global.jets, global.swimmers, idle], [3, 1, 2, 2]);
  assert.deepEqual([global.free, global.clamped, global.over1, global.over2, global.outsidePi], [2, 1, 2, 1, 1]);
  assert.deepEqual([global.fractionOver1, global.fractionOver2, global.fractionOutsidePi], [2/3, 1/3, 1/3]);
  assert.deepEqual(bins.map(b => b.count), [0, 1, 0, 1, 0, 1]);
  assert.equal(bins[0].meanStdDev, null);
  assert.equal(bins[1].wrapped.mean2, 0); // Exactly antipodal.
  assert.equal(bins[3].raw.mean2, 4);
  assert.equal(bins[3].raw.scale2, 0); // z = -1.
  for (const name of ['raw', 'wrapped']) {
    assert.ok(bins[5][name].q2 > 0);
    assert.equal(bins[5][name].freeQ2, 0);
    assert.equal(bins[5][name].scale2, 0);
  }
  assert.equal(bins[1].raw.scale2, ((Math.PI ** 2 - 1) / (4 * (1 - 1e-6))) ** 2);
  assert.deepEqual([largest.id, largest.tick, largest.cell, largest.port, largest.effort],
    [0, 8, 2, swimmer + 2, Math.tanh(.25)]);
  assert.deepEqual(largest.raw, actionScores(wide, swimmer + 2, false));
  assert.deepEqual(largest.wrapped, actionScores(wide, swimmer + 2, true));
  assert.equal(largest.principalDelta, 5 - 2 * Math.PI);
});

test('one turn changes the unwrapped sample while leaving the two circular scores equivalent', () => {
  const score = x => {
    const audit = directionAudit();
    sample(audit, draw(0, .6), draw(2, x, 1.8));
    return audit.summary().global;
  };
  const a = score(.25), b = score(.25 + 2 * Math.PI);
  assert.notEqual(a.raw.mean2, b.raw.mean2);
  assert.notEqual(a.raw.scale2, b.raw.scale2);
  assert.deepEqual(a.wrapped, b.wrapped);
  assert.notEqual(a.wrapped.q2, (a.wrapped.z2 - 1) ** 2);
});

test('the readout changes neither stored draws nor learning in pre-123 and 123 CPU continuations', async () => {
  for (const rules of [122, 123]) {
    const w = await createBasin({ seed: 1321, habitat: 'basin', gpu: false, scale: 1, rules });
    let copy;
    try {
      for (let i = 0; i < 4; i++) w.step();
      copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
      const ticks = 19;
      for (let i = 0; i < ticks; i++) w.step();
      const expect = await digest(w);
      const r = await auditDirections(copy, { ticks, expect });
      assert.equal(r.digest, expect);
      assert.deepEqual([r.start, r.end], [4, 23]);
      assert.ok(r.global.jets && r.global.swimmers && r.idle && r.global.clamped && r.global.outsidePi);
      assert.ok(r.global.wrapped.mean2 < r.global.raw.mean2);
      assert.equal(r.bins.reduce((n, b) => n + b.count, 0), r.global.count);
      assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
      assert.ok(copy.population.some(b => b.brain?.brainNode?.neuronData?.learningUpdates > 0));
      const grid = copy.state.spatialGrid;
      assert.ok(!('observeFood' in grid));
      await assert.rejects(auditDirections(copy, { ticks: 0 }), /Invalid horizon/);
      const active = grid.observeFood = {};
      await assert.rejects(auditDirections(copy, { ticks: 1 }), /dedicated world/);
      assert.equal(grid.observeFood, active);
      assert.equal(copy.tick, 23);
      delete grid.observeFood;
      await assert.rejects(auditDirections(copy, { ticks: 1, expect: 'wrong' }), /Unexpected final digest/);
      assert.ok(!('observeFood' in grid));
    } finally { copy?.dispose(); w.dispose(); }
  }
});
