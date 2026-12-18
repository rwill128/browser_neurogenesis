import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { varyMotorReadouts } from '../../sim-server/public/full-sim/js/classes/motorInheritance.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { restSeed } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const policy = (b) => b.brain.brainNode.neuronData;
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + ' vs ' + y);
const enabled = { MUTATION_CHANCE_BOOL: 0.05, GLOBAL_MUTATION_RATE_MODIFIER: 1, MUTATION_RATE_PERCENT: 0.1 };

test('one symmetric perturbation can change mean, precision or bias, with no novel rows or hidden columns touched', () => {
  const initial = {
    biasesH: [0, 0, 0],
    biasesO: [0, 0, 0, 0],
    weightsHO: Array.from({ length: 4 }, () => [0.2, 0.3, 0.4]),
  };
  const parent = { biasesH: [0, 0], policyLayout: { outputs: ['a', 'b', 'c', 'd'] } };
  const make = () => ({ ...structuredClone(initial), innatePolicy: structuredClone(initial) });
  for (const sign of [-1, 1])
    for (const row of [0, 1])
      for (const slot of [0, 1, 2]) {
        const nd = make();
        const draws = [0, row * 0.5, (slot + 0.5) / 3, sign > 0 ? 0.8 : 0.2];
        const matches = [2, 3, undefined, undefined];
        const base = nd.innatePolicy;
        const value = (target) => (slot === 2 ? target.biasesO[row] : target.weightsHO[row][slot]);
        const expected = structuredClone(base);
        if (slot === 2) expected.biasesO[row] += 0.1 * sign;
        else expected.weightsHO[row][slot] += 0.1 * sign;
        assert.equal(
          varyMotorReadouts(nd, parent, matches, enabled, () => draws.shift()),
          1,
        );
        assert.deepEqual(draws, []);
        assert.deepEqual(base, expected);
        assert.equal(value(nd), value(expected));
        assert.equal(nd.weightsHO[row][2], 0.4);
      }
  const off = () => assert.fail('a disabled or unmatched channel cannot consume a draw');
  for (const match of [[0, undefined], [2, 1], [1, 2], []])
    assert.equal(varyMotorReadouts(make(), parent, match, enabled, off), 0);
  assert.equal(
    varyMotorReadouts(make(), parent, [0, 1], { ...enabled, GLOBAL_MUTATION_RATE_MODIFIER: 0 }, off),
    0,
  );
  const nd = make();
  nd.innatePolicy.weightsHO[0][0] = -2.99;
  const snapshot = structuredClone(nd);
  assert.equal(
    varyMotorReadouts(nd, parent, [0, 1], enabled, () => 0),
    0,
  );
  assert.deepEqual(nd, snapshot);
});

test('readout mutation uses a separate repeatable sequence for each parent, release tick and route', () => {
  const seq = (draw) => Array.from({ length: 16 }, () => draw());
  const a = organismDraws(131),
    b = organismDraws(131);
  const [id, tick] = [2 ** 45 + 37, 2 ** 46 + 51];
  const histories = [];
  for (const route of ['reproduce', 'fertilize']) {
    const x = a[route](id, tick),
      y = b[route](id, tick);
    const motor = seq(x.motorReadouts);
    assert.deepEqual(seq(x), seq(y));
    for (const key of ['growthShape', 'growthTurns']) {
      const values = seq(x[key]);
      assert.deepEqual(values, seq(y[key]));
      assert.notDeepEqual(motor, values);
    }
    assert.deepEqual(motor, seq(a[route](id, tick).motorReadouts));
    assert.notDeepEqual(motor, seq(a[route](id + 1, tick).motorReadouts));
    assert.notDeepEqual(motor, seq(a[route](id, tick + 1).motorReadouts));
    histories.push(motor);
  }
  assert.notDeepEqual(...histories);
});

test('direct and pollen offspring inherit the same learned residual with a new baseline, even on later growth', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 55;
    const parent = withRandomSource(mulberry32(202), () => new Founder(65, 300, 215));
    parent.growthGenome.growthProgram[0].site.fidelity = 1;
    const organ = grow(parent, 3479),
      donor = policy(parent);
    const m = donor.policyLayout.outputs.findIndex((k) => k.startsWith('dev/') && k.endsWith('/SWIMMER/0'));
    assert.ok(m > 0);
    const key = donor.policyLayout.outputs[m];
    donor.weightsHO[0][0] += 0.24;
    donor.weightsHO[m][0] += 0.16;
    donor.hiddenState[0] = 0.75;
    const snapshot = snapshotPolicy(donor);
    const untouched = encodeBody(parent);
    function conceive(pollen, mutate) {
      // Leave structural variation negligible. Only the readout draw is forced.
      config.GLOBAL_MUTATION_RATE_MODIFIER = 1e-8;
      const r = mulberry32(2510);
      r.motorReadouts = () => (mutate ? 0 : 0.99);
      let child = withRandomSource(r, () => new SoftBody(-1, 300, 215, parent, false, pollen));
      if (pollen) child = restSeed({ kind: 'seed' }, child).embryo;
      child.id = 77;
      setOrganLoci(child, true);
      config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
      return decodeBody(encodeBody(child), {});
    }
    for (const pollen of [undefined, unpackPolicy(snapshot)]) {
      const control = conceive(pollen, false),
        mutant = conceive(pollen, true);
      const a = policy(control),
        b = policy(mutant);
      assert.deepEqual(control.blueprintPoints, mutant.blueprintPoints);
      assert.equal(a.inheritedParameters, b.inheritedParameters);
      assert.equal(a.inheritedLearning, b.inheritedLearning);
      assert.equal(b.learningUpdates, 0);
      assert.ok(b.hiddenState.every((x) => !x));
      assert.equal(b.eligibility, undefined);
      close(b.weightsHO[0][0] - a.weightsHO[0][0], -0.1);
      close(b.innatePolicy.weightsHO[0][0] - a.innatePolicy.weightsHO[0][0], -0.1);
      assert.deepEqual(b.weightsHO[1], a.weightsHO[1]);
      const saved = b.pendingGrowth.outputs.get(key).slice();
      close(saved[0], donor.innatePolicy.weightsHO[m][0] - 0.1);
      close(saved[1] - saved[0], 0.16 * (mutant.temporalGene.keepCore ?? 0.25));
      // The same construction address can produce a different organ.
      // It must never receive the dormant swimmer motor.
      const other = decodeBody(encodeBody(mutant), {});
      const different = grow(other, 0);
      assert.equal(different.policyOrigin, organ.policyOrigin);
      assert.notEqual(different.nodeType, organ.nodeType);
      assert.ok(!policy(other).policyLayout.outputs.includes(key));
      for (const child of [control, mutant]) {
        assert.equal(grow(child, 13).policyOrigin, organ.policyOrigin);
        const nd = policy(child);
        const i = nd.policyLayout.outputs.indexOf(key);
        assert.ok(i >= 0);
        const baseline = nd.innatePolicy.weightsHO[i][0];
        if (child === mutant) {
          assert.equal(baseline, saved[0]);
          assert.equal(nd.weightsHO[i][0], saved[1]);
        }
        const r = mulberry32(19);
        r.motorReadouts = () => assert.fail('a living policy cannot mutate on rebinding');
        config.GLOBAL_MUTATION_RATE_MODIFIER = 1;
        withRandomSource(r, () => child.initializeBrain());
        config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
        assert.equal(nd.innatePolicy.weightsHO[i][0], baseline);
      }
      assert.equal(a.deferredMotorChanges, b.deferredMotorChanges);
    }
    assert.deepEqual(encodeBody(parent), untouched);
  }));

test('newborn motor variation and unhatched seeds resume without a second mutation', async (t) => {
  const w = await createBasin({ gpu: false, rules: 55, seed: 7319 });
  t.after(() => w.dispose());
  assert.equal(w.state.mutationStats.motorReadout, undefined);
  for (let i = 0; i < 600; i++) w.step();
  assert.ok(w.state.mutationStats.motorReadout > 0);
  assert.ok(w.dispersal.motes.some((m) => m.kind === 'seed'));
  const saved = w.state.mutationStats.motorReadout;
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(copy.state.mutationStats.motorReadout, saved);
  const digest = async (world) => {
    for (let i = 0; i < 120; i++) world.step();
    const hash = createHash('sha256');
    for await (const block of checkpointFrames(world)) hash.update(block);
    return hash.digest('hex');
  };
  assert.equal(await digest(w), await digest(copy));
});
