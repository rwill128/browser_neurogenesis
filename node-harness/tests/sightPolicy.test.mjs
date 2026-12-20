import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { localWidth } from '../../sim-server/public/full-sim/js/classes/localMemory.mjs';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { capturePolicy, compatiblePolicy, installPolicyTrial } from '../../scripts/sight-policy.mjs';
import { parameters } from '../../scripts/replay-learning.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const core = b => b.brain.brainNode.neuronData;
const rows = b => parameters(core(b)).map(r => Float64Array.from(r));
const until = (w, tick) => { while (w.tick < tick) w.step(); };
async function basin(t, from) {
  const w = from ? await loadFrames(checkpointFrames(from), undefined, { gpu: false })
    : await createBasin({ scale: 1, seed: 1321, rules: 122, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('live enrollment checks controller and layout identity, reload checks wiring and innate values', async t => {
  const w = await basin(t), b = w.living.get(17), early = capturePolicy(w, b);
  const grown = w.living.get(12), old = capturePolicy(w, grown);
  assert.ok(!compatiblePolicy(w, b, early));
  until(w, 10);
  assert.ok(!compatiblePolicy(w, b, early)); // no training batch yet
  until(w, 20);
  assert.ok(compatiblePolicy(w, b, early));
  assert.ok(!compatiblePolicy(w, grown, old)); // growth at tick 9
  const copy = await basin(t, w), same = copy.living.get(17), nd = core(same);
  assert.equal(await digest(w), await digest(copy));
  assert.ok(!compatiblePolicy(copy, same, early));
  const reloaded = { reloaded: true };
  assert.ok(compatiblePolicy(copy, same, structuredClone(early), reloaded));
  assert.ok(!compatiblePolicy(copy, copy.living.get(16), early, reloaded));
  assert.ok(!compatiblePolicy(copy, copy.living.get(12), old, reloaded));
  const alternate = structuredClone(early);
  alternate.rows[1][0] = NaN;
  assert.throws(() => installPolicyTrial(copy, same, alternate, { earlier: true }), /Incompatible/);
  const value = nd.innatePolicy.biasesO[0];
  nd.innatePolicy.biasesO[0] += 0.25;
  assert.ok(!compatiblePolicy(copy, same, early, reloaded));
  nd.innatePolicy.biasesO[0] = value;
  nd.policyLayout.inputs.reverse();
  assert.ok(!compatiblePolicy(copy, same, early, reloaded));
  nd.policyLayout.inputs.reverse();
  assert.ok(compatiblePolicy(copy, same, early, reloaded));
  core(b).policyLayout = structuredClone(core(b).policyLayout);
  assert.ok(!compatiblePolicy(w, b, early));
});

test('a real sighting settles the pending batch before switching. Online replay is byte identical', async t => {
  const source = await basin(t), id = 17, b0 = source.living.get(id);
  const early = capturePolicy(source, b0);
  until(source, 20);
  const organic = await basin(t, source), late = await basin(t, source), prior = await basin(t, source);
  until(source, 21);
  const afterSettlement = rows(b0);
  assert.equal(core(b0).learningUpdates, 2);
  const changed = afterSettlement.reduce((total, row, i) => total +
    row.reduce((n, v, j) => n + Number(!Object.is(v, early.rows[i][j])), 0), 0);
  assert.ok(changed > 0);
  const before = [], after = [];
  for (const w of [organic, late, prior]) {
    const b = w.living.get(id), nd = core(b), grid = w.state.spatialGrid;
    const options = { earlier: w === prior, freeze: w !== organic };
    let trial;
    const observer = {
      bite() {},
      sight(body) {
        if (body !== b || trial) return;
        assert.equal(w.tick, 21);
        assert.equal(nd.learningUpdates, 1);
        trial = installPolicyTrial(w, b, early, options);
        assert.equal(trial.stats.tick, null);
      },
      decision(brain, input) {
        if (brain !== b.brain || w.tick !== 21) return;
        assert.ok(trial);
        assert.deepEqual(rows(b), afterSettlement);
        before.push(structuredClone({ input, hidden: nd.hiddenState, prior: nd.previousHiddenState,
          memory: nd.temporal.senses, commands: nd.commandFeedback, expected: nd.expectation,
          baseline: nd.rewardBaseline, eligibility: nd.eligibility }));
        return () => {
          assert.deepEqual(rows(b), options.earlier ? early.rows : afterSettlement);
          const keys = motorKeys(nd.policyLayout.outputs);
          for (const d of nd.currentFrameActionDetails) {
            const noise = motorNoise(w.seed, id, b.absoluteAgeTicks, keys[d.outputIndex / 2]);
            assert.equal(d.sampledAction, noise * d.stdDev + d.mean);
          }
          after.push(nd.rawOutputs.slice());
        };
      },
    };
    Object.defineProperty(grid, 'observeFood', { configurable: true, value: observer });
    try {
      until(w, 42);
      assert.equal(trial.stats.tick, 21);
      assert.equal(trial.stats.updates, 2);
      assert.equal(trial.stats.temporalUpdates, 2);
      assert.equal(trial.stats.changed, changed);
      assert.equal(trial.stats.coefficients, afterSettlement.reduce((n, a) => n + a.length, 0));
      assert.equal(nd.expectation.count, 41);
      assert.equal(nd.experienceBuffer.length, 1);
      if (options.freeze) {
        assert.equal(trial.stats.frozenBatches, 2);
        assert.equal(trial.stats.withheld, 2);
        assert.deepEqual(rows(b), options.earlier ? early.rows : afterSettlement);
      } else {
        assert.equal(trial.stats.frozenBatches, 0);
        assert.notDeepEqual(rows(b), afterSettlement);
      }
    } finally {
      trial?.restore();
      delete grid.observeFood;
    }
    assert.equal(trial.restore(), trial.stats);
    assert.ok(!Object.hasOwn(b.brain, '_propagateBrainOutputs'));
    assert.ok(!Object.hasOwn(b.brain, '_trainRecurrentPolicy'));
    assert.ok(!Object.hasOwn(b.brain, 'initialize'));
  }
  assert.equal(before.length, 3);
  assert.deepEqual(before[0], before[1]);
  assert.deepEqual(before[1], before[2]);
  assert.deepEqual(after[0], after[1]);
  assert.notDeepEqual(after[1], after[2]);
  until(source, 42);
  assert.equal(await digest(organic), await digest(source));
  assert.notEqual(await digest(organic), await digest(late));
  assert.notEqual(await digest(late), await digest(prior));
  const reenabled = rows(prior.living.get(id));
  until(prior, 52);
  assert.notDeepEqual(rows(prior.living.get(id)), reenabled);
});

test('real remodeling inherits the frozen rows once, then freezes the remodeled controller', async t => {
  const w = await basin(t), b = w.living.get(38), early = capturePolicy(w, b);
  until(w, 20);
  const trial = installPolicyTrial(w, b, early, { earlier: true });
  assert.throws(() => installPolicyTrial(w, b, early), /already installed/);
  until(w, 26);
  assert.equal(trial.stats.remappedAt, 25);
  const remodeled = rows(b);
  assert.notDeepEqual(remodeled, early.rows);
  assert.ok(!compatiblePolicy(w, b, early, { reloaded: true }));
  until(w, 35);
  assert.deepEqual(rows(b), remodeled);
  assert.equal(trial.stats.frozenBatches, 1);
  assert.equal(trial.stats.replacedAt, null);
  // Model a handover to a different brain node. A later return to
  // identical wiring must not restart the intervention.
  const node = b.brain.brainNode;
  b.brain.brainNode = Object.create(node);
  until(w, 36);
  b.brain.brainNode = node;
  until(w, 42);
  assert.equal(trial.restore().replacedAt, 36);
  assert.equal(trial.stats.frozenBatches, 1);
  assert.notDeepEqual(rows(b), remodeled);
});

test('local neural tissue is distinguished by origin, offset and baseline, and included in the switch', async t => {
  const w = await basin(t), b = w.living.get(17), nd = core(b);
  // Add a single local row to isolate the identity and coefficient checks.
  const theta = new Array(localWidth(nd.hiddenLayerSize)).fill(0);
  const local = { origin: 'locus/17/0', offset: 0, theta, innate: theta.slice() };
  nd.localMemory = { rows: [local], now: [0], prior: null };
  const early = capturePolicy(w, b);
  until(w, 12);
  theta[0] = 0.25;
  assert.ok(compatiblePolicy(w, b, early));
  local.origin = 'locus/17/1';
  assert.ok(!compatiblePolicy(w, b, early));
  local.origin = 'locus/17/0';
  local.offset = 1;
  assert.ok(!compatiblePolicy(w, b, early));
  local.offset = 0;
  local.innate[0] = 0.5;
  assert.ok(!compatiblePolicy(w, b, early));
  local.innate[0] = 0;
  const trial = installPolicyTrial(w, b, early, { earlier: true });
  w.step();
  assert.equal(local.theta[0], 0);
  assert.deepEqual(rows(b), early.rows);
  trial.restore();
});
