import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { coreColumns } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { localWidth } from '../../sim-server/public/full-sim/js/classes/localMemory.mjs';
import { varyCoreInputs } from '../../sim-server/public/full-sim/js/classes/coreInheritance.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { restSeed } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const policy = (b) => b.brain.brainNode.neuronData;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b);
const settings = { MUTATION_CHANCE_BOOL: 0.05, GLOBAL_MUTATION_RATE_MODIFIER: 1, MUTATION_RATE_PERCENT: 0.1 };
const dormant = 'organ/dev/g/5/Energy change';
function family() {
  const inputs = [
    'body/1',
    'organ/x/5/Target R',
    'seen/y/6/FOOD',
    'organ/y/6/FOOD/Target R',
    dormant,
    'organ/dev/g/5/Transmittance',
    'strain/absent',
    'body/ambiguous',
  ];
  const matches = [3, undefined, 0, 1, 2, 7, 7];
  const parent = {
    policyLayout: { inputs },
    biasesH: [0, 0],
    weightsHH: [],
    innatePolicy: { weightsHH: [] },
  };
  const base = {
    weightsIH: Array.from({ length: 3 }, () => matches.map(() => 0.05)),
    weightsHH: [
      [0.45, 0, 0],
      [0, 0.45, 0],
      [0, 0, 0.45],
    ],
    biasesH: [0, 0, 0],
  };
  const child = {
    ...structuredClone(base),
    innatePolicy: base,
    pendingGrowth: {
      inputs: new Map([
        [dormant, [0.03, 0.13, -0.1, -0.1]],
        [inputs[5], [0, 0, 0, 0]],
      ]),
    },
  };
  child.weightsIH[0][2] += 0.15;
  child.weightsHH[0][0] += 0.02;
  return { parent, child, matches };
}
function mutate(f, index, sign = 1) {
  const seq = [0, (index + 0.5) / 7, sign === 1 ? 0.75 : 0.25, 0.99];
  const events = [];
  varyCoreInputs(
    f.child,
    f.parent,
    f.matches,
    settings,
    () => seq.shift(),
    (key) => events.push(key),
  );
  assert.deepEqual(seq, []);
  return events;
}

test('each shared unit can vary one physically possible input, bias or feedback link in donor order', () => {
  for (const sign of [-1, 1])
    for (let i = 0; i < 7; i++) {
      const f = family(),
        expected = structuredClone(f.child);
      const d = 0.1 * sign,
        base = expected.innatePolicy;
      assert.deepEqual(coreColumns(f.parent.policyLayout), [0, 2, 3, 4, 6, 7]);
      if (i < 3) {
        const col = [2, 4, 0][i];
        base.weightsIH[0][col] += d;
        expected.weightsIH[0][col] += d;
      } else if (i === 3) {
        const wait = expected.pendingGrowth.inputs.get(dormant);
        wait[0] += d;
        wait[1] += d;
      } else if (i === 4) {
        base.biasesH[0] += d;
        expected.biasesH[0] += d;
      } else {
        base.weightsHH[0][i - 5] += d;
        expected.weightsHH[0][i - 5] += d;
      }
      assert.deepEqual(mutate(f, i, sign), [
        i < 3 ? 'sensoryInput' : i === 3 ? 'deferredInput' : i === 4 ? 'coreBias' : 'recurrentInput',
      ]);
      assert.deepEqual(f.child, expected);
    }
  const f = family();
  const off = () => assert.fail('mutation disabled');
  varyCoreInputs(f.child, f.parent, f.matches, { ...settings, GLOBAL_MUTATION_RATE_MODIFIER: 0 }, off, off);
});

test('feedback proposal includes living and genetic paths through local neurons, leaving all other links intact', () => {
  for (const which of ['theta', 'innate']) {
    const f = family(),
      width = localWidth(3);
    const row = { theta: Array(width).fill(0), innate: Array(width).fill(0) };
    f.child.localMemory = { rows: [row] };
    row[which][width - 3] = 0.45;
    const original = structuredClone(f.child);
    assert.deepEqual(mutate(f, 5), []);
    assert.deepEqual(f.child, original);
    assert.deepEqual(mutate(f, 5, -1), ['recurrentInput']);
    close(f.child.weightsHH[0][0], 0.37);
    close(f.child.innatePolicy.weightsHH[0][0], 0.35);
    assert.deepEqual(f.child.localMemory, original.localMemory);
  }
});

test('core variation uses its own repeatable stream for either route without consuming any other birth draws', () => {
  const id = 2 ** 47 + 91,
    tick = 2 ** 48 + 11;
  const take = (f) => Array.from({ length: 40 }, () => f());
  const a = organismDraws(123),
    b = organismDraws(123);
  const seen = [];
  for (const route of ['reproduce', 'fertilize']) {
    const x = a[route](id, tick),
      y = b[route](id, tick);
    const seq = take(x.coreInputs);
    assert.deepEqual(take(x), take(y));
    for (const name of ['growthShape', 'growthTurns', 'motorReadouts']) {
      const other = take(x[name]);
      assert.deepEqual(other, take(y[name]));
      assert.notDeepEqual(other, seq);
    }
    assert.deepEqual(take(a[route](id, tick).coreInputs), seq);
    assert.notDeepEqual(take(a[route](id + 1, tick).coreInputs), seq);
    assert.notDeepEqual(take(a[route](id, tick + 1).coreInputs), seq);
    seen.push(seq);
  }
  assert.notDeepEqual(...seen);
});

test('a delayed sensory mutation survives dispersal and waits for the exact organ, preserving the learned residual', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 56;
    const parent = withRandomSource(mulberry32(202), () => new Founder(65, 300, 215));
    parent.growthGenome.growthProgram[0].site.fidelity = 1;
    const organ = grow(parent, 3479),
      donor = policy(parent);
    const key = 'organ/' + organ.policyOrigin + '/' + organ.nodeType + '/Local light';
    const j = donor.policyLayout.inputs.indexOf(key);
    assert.ok(j >= 0);
    donor.weightsIH[0][j] += 0.16;
    const snapshot = snapshotPolicy(donor);
    const bytes = encodeBody(parent);
    function child(pollen, pos) {
      config.GLOBAL_MUTATION_RATE_MODIFIER = 1e-8;
      const random = mulberry32(2510);
      const draws = pos == null ? [] : [0, pos, 0.25];
      random.coreInputs = () => draws.shift() ?? 0.99;
      let b = withRandomSource(random, () => new SoftBody(-1, 300, 215, parent, false, pollen));
      if (pollen) b = restSeed({ kind: 'seed' }, b).embryo;
      b.id = 77;
      setOrganLoci(b, true);
      config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
      return decodeBody(encodeBody(b), {});
    }
    for (const pollen of [undefined, unpackPolicy(snapshot)]) {
      const plain = child(pollen),
        a = policy(plain);
      const available = coreColumns(donor.policyLayout)
        .map((i) => donor.policyLayout.inputs[i])
        .filter((k) => a.policyLayout.inputs.includes(k) || a.pendingGrowth.inputs.has(k));
      assert.ok(available.includes(key) && !a.policyLayout.inputs.includes(key));
      const width = Math.min(a.biasesH.length, donor.biasesH.length);
      const mutant = child(pollen, (available.indexOf(key) + 0.5) / (available.length + 1 + width)),
        b = policy(mutant);
      assert.deepEqual(plain.blueprintPoints, mutant.blueprintPoints);
      assert.equal(b.inheritedLearning, a.inheritedLearning);
      assert.equal(b.inheritedParameters, a.inheritedParameters);
      assert.equal(b.learningUpdates, 0);
      assert.ok(b.hiddenState.every((x) => x === 0));
      const pending = b.pendingGrowth.inputs.get(key).slice();
      close(pending[0], donor.innatePolicy.weightsIH[0][j] - 0.1);
      close(pending[1] - pending[0], 0.16 * (mutant.temporalGene.keepCore ?? 0.25));
      const other = decodeBody(encodeBody(mutant), {});
      const different = grow(other, 0);
      assert.equal(different.policyOrigin, organ.policyOrigin);
      assert.notEqual(different.nodeType, organ.nodeType);
      assert.ok(!policy(other).policyLayout.inputs.includes(key));
      for (const subject of [plain, mutant]) {
        assert.equal(grow(subject, 13).policyOrigin, organ.policyOrigin);
        const nd = policy(subject),
          i = nd.policyLayout.inputs.indexOf(key);
        assert.ok(i >= 0);
        if (subject === mutant) {
          assert.equal(nd.innatePolicy.weightsIH[0][i], pending[0]);
          assert.equal(nd.weightsIH[0][i], pending[1]);
        }
        const r = mulberry32(19);
        r.coreInputs = () => assert.fail('an existing core cannot reroll its genes');
        config.GLOBAL_MUTATION_RATE_MODIFIER = 1;
        withRandomSource(r, () => subject.initializeBrain());
        config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
      }
      assert.equal(a.deferredChanges, b.deferredChanges);
    }
    assert.deepEqual(encodeBody(parent), bytes);
  }));

test('unhatched and active neural variants resume the same world without a new draw', async (t) => {
  const w = await createBasin({ gpu: false, rules: 56, seed: 7319 });
  t.after(() => w.dispose());
  assert.equal(w.state.mutationStats.sensoryInput, undefined);
  for (let i = 0; i < 600; i++) w.step();
  assert.ok(w.state.mutationStats.sensoryInput > 0);
  assert.ok(w.dispersal.motes.some((m) => m.kind === 'seed'));
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.deepEqual(copy.state.mutationStats, w.state.mutationStats);
  const digest = async (world) => {
    for (let i = 0; i < 100; i++) world.step();
    const hash = createHash('sha256');
    for await (const block of checkpointFrames(world)) hash.update(block);
    return hash.digest('hex');
  };
  assert.equal(await digest(w), await digest(copy));
});
